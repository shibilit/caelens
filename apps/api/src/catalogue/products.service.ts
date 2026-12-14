import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  InventoryReason,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Prisma,
  ProductStatus,
  ReservationStatus,
} from '@caelens/database';
import type { PaginatedResult } from '@caelens/shared';

import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import type { ProductQueryDto, CreateProductDto, UpsertProductDto } from './dto/catalogue.dto';
import { slugify, uniqueSlug } from './slug';

interface ActorContext {
  actorId: string;
  ipAddress?: string | null;
}

/** What a product card needs, and nothing more. */
export interface ProductCard {
  id: string;
  name: string;
  slug: string;
  shortDescription: string | null;
  category: { name: string; slug: string };
  /** Paise. The lowest price a customer can actually pay for this product. */
  price: number;
  compareAtPrice: number | null;
  isFeatured: boolean;
  publishedAt: string | null;
  inStock: boolean;
  colors: Array<{ name: string; slug: string; hexCode: string }>;
  sizes: string[];
  primaryImage: { url: string; altText: string } | null;
}

/**
 * Everything a product page renders. Variants are included because choosing a
 * size is the page's whole job, and fetching them separately would show the
 * customer a product they cannot yet buy.
 */
export interface ProductDetail extends Omit<ProductCard, 'primaryImage'> {
  description: string;
  material: string | null;
  careInstructions: string | null;
  images: Array<{
    id: string;
    url: string;
    altText: string;
    position: number;
    isPrimary: boolean;
    colorSlug: string | null;
  }>;
  variants: Array<{
    id: string;
    sku: string;
    size: string;
    price: number;
    inStock: boolean;
    /** How many are left, said only once they are few. Null otherwise. */
    remaining: number | null;
    color: { id: string; name: string; slug: string; hexCode: string };
  }>;
}

/** Variants and images needed to build a card or a detail payload. */
const PRODUCT_INCLUDE = {
  category: { select: { name: true, slug: true } },
  images: {
    orderBy: [{ isPrimary: 'desc' }, { position: 'asc' }],
    include: { color: { select: { slug: true } } },
  },
  variants: {
    where: { isActive: true },
    orderBy: { position: 'asc' },
    include: { color: true },
  },
} satisfies Prisma.ProductInclude;

type ProductWithRelations = Prisma.ProductGetPayload<{ include: typeof PRODUCT_INCLUDE }>;

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // -------------------------------------------------------------------------
  // Storefront
  // -------------------------------------------------------------------------

  /**
   * Published products, filtered and paged.
   *
   * Colour, size and stock all live on variants, so those filters are written
   * as `variants: { some: ... }` — a product matches when *one* of its
   * variants does, which is what a shopper means by "show me the olive ones".
   */
  async search(query: ProductQueryDto): Promise<PaginatedResult<ProductCard>> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 24;

    if (query.minPrice !== undefined && query.maxPrice !== undefined) {
      if (query.minPrice > query.maxPrice) {
        throw new BadRequestException('minPrice cannot be greater than maxPrice');
      }
    }

    const variantConditions: Prisma.ProductVariantWhereInput = { isActive: true };
    if (query.colors?.length) variantConditions.color = { slug: { in: query.colors } };
    if (query.sizes?.length) variantConditions.size = { in: query.sizes };

    const where: Prisma.ProductWhereInput = {
      status: ProductStatus.PUBLISHED,
      ...(query.category ? { category: { slug: query.category } } : {}),
      ...(query.featured ? { isFeatured: true } : {}),
      ...(query.minPrice !== undefined || query.maxPrice !== undefined
        ? {
            basePrice: {
              ...(query.minPrice !== undefined ? { gte: query.minPrice } : {}),
              ...(query.maxPrice !== undefined ? { lte: query.maxPrice } : {}),
            },
          }
        : {}),
      ...(query.q
        ? {
            OR: [
              { name: { contains: query.q, mode: 'insensitive' } },
              { shortDescription: { contains: query.q, mode: 'insensitive' } },
              { description: { contains: query.q, mode: 'insensitive' } },
            ],
          }
        : {}),
      // Always require at least one sellable variant, so the grid never shows
      // a product with nothing behind it.
      variants: { some: variantConditions },
    };

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.product.count({ where }),
      this.prisma.product.findMany({
        where,
        include: PRODUCT_INCLUDE,
        orderBy: this.orderBy(query.sort),
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    await this.setAsideHeld(rows);

    return {
      items: rows.map((row) => toCard(row)),
      meta: {
        page,
        pageSize,
        totalItems: total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
        hasNextPage: page * pageSize < total,
      },
    };
  }

  async findBySlug(slug: string): Promise<ProductDetail> {
    const product = await this.prisma.product.findFirst({
      where: { slug, status: ProductStatus.PUBLISHED },
      include: PRODUCT_INCLUDE,
    });

    if (!product) throw new NotFoundException('Product not found');

    await this.setAsideHeld([product]);

    return toDetail(product);
  }

  /**
   * Takes what other orders are holding off the stock of each size, so a piece
   * is not offered as available when checkout would turn it away. Counted as
   * checkout counts it.
   */
  private async setAsideHeld(products: ProductWithRelations[]): Promise<void> {
    const variants = products.flatMap((product) => product.variants);
    if (variants.length === 0) return;

    const holds = await this.prisma.inventoryReservation.groupBy({
      by: ['variantId'],
      where: {
        variantId: { in: variants.map((variant) => variant.id) },
        status: ReservationStatus.HELD,
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
      orderBy: { variantId: 'asc' },
      _sum: { quantity: true },
    });
    const held = new Map(holds.map((row) => [row.variantId, row._sum?.quantity ?? 0]));

    for (const variant of variants) {
      variant.stockQuantity = Math.max(0, variant.stockQuantity - (held.get(variant.id) ?? 0));
    }
  }

  /**
   * Units sold per product, most first, over the last `days` (all time when
   * null).
   *
   * A sale is an order that was not cancelled and is either cash on delivery
   * or actually paid: an online order nobody paid for, or one refunded in
   * full, sold nothing. The storefront and the dashboard both rank from here,
   * so they never disagree about what is selling.
   */
  async unitsSold(
    options: { days?: number | null; limit?: number } = {},
  ): Promise<Array<{ productId: string; units: number; revenuePaise: number }>> {
    const since =
      options.days != null ? new Date(Date.now() - options.days * 24 * 60 * 60 * 1000) : null;

    const rows = await this.prisma.orderItem.groupBy({
      by: ['productId'],
      where: {
        productId: { not: null },
        order: {
          status: { not: OrderStatus.CANCELLED },
          OR: [
            { paymentMethod: PaymentMethod.COD },
            { paymentStatus: { in: [PaymentStatus.PAID, PaymentStatus.PARTIALLY_REFUNDED] } },
          ],
          ...(since ? { placedAt: { gte: since } } : {}),
        },
      },
      _sum: { quantity: true, lineTotalPaise: true },
      orderBy: [{ _sum: { quantity: 'desc' } }, { productId: 'asc' }],
      ...(options.limit ? { take: options.limit } : {}),
    });

    return rows.map((row) => ({
      productId: row.productId!,
      units: row._sum.quantity ?? 0,
      revenuePaise: row._sum.lineTotalPaise ?? 0,
    }));
  }

  /**
   * The best-selling published products, for the storefront.
   *
   * Only products that have actually sold are returned — at launch that is
   * none, and the homepage hides the row rather than call the newest
   * products best sellers.
   */
  async bestSellers(limit = 4, days = 90): Promise<ProductCard[]> {
    // Ranked over more than are needed: a top seller may since have been
    // archived or emptied of sizes, and is skipped.
    const ranked = await this.unitsSold({ days, limit: limit * 3 });
    if (ranked.length === 0) return [];

    const products = await this.prisma.product.findMany({
      where: {
        id: { in: ranked.map((row) => row.productId) },
        status: ProductStatus.PUBLISHED,
        variants: { some: { isActive: true } },
      },
      include: PRODUCT_INCLUDE,
    });

    await this.setAsideHeld(products);

    const byId = new Map(products.map((product) => [product.id, product]));

    return ranked
      .map((row) => byId.get(row.productId))
      .filter((product): product is NonNullable<typeof product> => product !== undefined)
      .slice(0, limit)
      .map((product) => toCard(product));
  }

  /** Other published products from the same category. */
  async related(slug: string, limit = 4): Promise<ProductCard[]> {
    const product = await this.prisma.product.findUnique({
      where: { slug },
      select: { id: true, categoryId: true },
    });

    if (!product) return [];

    const rows = await this.prisma.product.findMany({
      where: {
        status: ProductStatus.PUBLISHED,
        categoryId: product.categoryId,
        id: { not: product.id },
        variants: { some: { isActive: true } },
      },
      include: PRODUCT_INCLUDE,
      orderBy: { publishedAt: 'desc' },
      take: limit,
    });

    await this.setAsideHeld(rows);

    return rows.map((row) => toCard(row));
  }

  /** The option values the storefront's filter panel offers. */
  async filterOptions(categorySlug?: string): Promise<{
    sizes: string[];
    colors: Array<{ name: string; slug: string; hexCode: string }>;
    priceRange: { min: number; max: number };
  }> {
    const productWhere: Prisma.ProductWhereInput = {
      status: ProductStatus.PUBLISHED,
      ...(categorySlug ? { category: { slug: categorySlug } } : {}),
    };

    const [variants, aggregate] = await this.prisma.$transaction([
      this.prisma.productVariant.findMany({
        where: { isActive: true, product: productWhere },
        select: { size: true, color: { select: { name: true, slug: true, hexCode: true } } },
      }),
      this.prisma.product.aggregate({
        where: productWhere,
        _min: { basePrice: true },
        _max: { basePrice: true },
      }),
    ]);

    const colors = new Map<string, { name: string; slug: string; hexCode: string }>();
    const sizes = new Set<string>();

    for (const variant of variants) {
      sizes.add(variant.size);
      colors.set(variant.color.slug, variant.color);
    }

    return {
      // Alphabetical would put "10" before "9" and "L" before "M"; neither is
      // what a shopper expects, so sort numerically when every size is a number.
      sizes: sortSizes([...sizes]),
      colors: [...colors.values()].sort((a, b) => a.name.localeCompare(b.name)),
      priceRange: { min: aggregate._min.basePrice ?? 0, max: aggregate._max.basePrice ?? 0 },
    };
  }

  // -------------------------------------------------------------------------
  // Dashboard
  // -------------------------------------------------------------------------

  async listForAdmin(options: {
    q?: string;
    status?: ProductStatus;
    page?: number;
    pageSize?: number;
  }): Promise<PaginatedResult<AdminProductRow>> {
    const page = options.page ?? 1;
    const pageSize = options.pageSize ?? 25;

    const where: Prisma.ProductWhereInput = {
      ...(options.status ? { status: options.status } : {}),
      ...(options.q
        ? {
            OR: [
              { name: { contains: options.q, mode: 'insensitive' } },
              { slug: { contains: options.q, mode: 'insensitive' } },
              { variants: { some: { sku: { contains: options.q, mode: 'insensitive' } } } },
            ],
          }
        : {}),
    };

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.product.count({ where }),
      this.prisma.product.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          category: { select: { name: true, slug: true } },
          images: { where: { isPrimary: true }, take: 1 },
          variants: { select: { stockQuantity: true, isActive: true } },
        },
      }),
    ]);

    return {
      items: rows.map((row) => ({
        id: row.id,
        name: row.name,
        slug: row.slug,
        status: row.status,
        basePrice: row.basePrice,
        isFeatured: row.isFeatured,
        category: row.category,
        variantCount: row.variants.length,
        totalStock: row.variants.reduce((sum, variant) => sum + variant.stockQuantity, 0),
        primaryImageUrl: row.images[0]?.url ?? null,
        updatedAt: row.updatedAt.toISOString(),
      })),
      meta: {
        page,
        pageSize,
        totalItems: total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
        hasNextPage: page * pageSize < total,
      },
    };
  }

  /**
   * Full record for the editor, including drafts and inactive variants.
   *
   * Unlike the storefront payload this carries real stock counts: the
   * dashboard needs the number, the shopper only needs to know whether a size
   * is available.
   */
  async findForAdmin(id: string): Promise<AdminProductDetail> {
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: {
        category: { select: { name: true, slug: true } },
        images: PRODUCT_INCLUDE.images,
        variants: {
          orderBy: { position: 'asc' },
          include: {
            color: true,
            _count: { select: { stockAlerts: { where: { notifiedAt: null } } } },
          },
        },
      },
    });

    if (!product) throw new NotFoundException('Product not found');

    return {
      ...toDetail(product),
      status: product.status,
      variants: product.variants.map((variant) => ({
        id: variant.id,
        sku: variant.sku,
        size: variant.size,
        price: priceOf(product, variant.price),
        inStock: variant.stockQuantity > 0,
        remaining: null,
        stockQuantity: variant.stockQuantity,
        waiting: variant._count.stockAlerts,
        lowStockThreshold: variant.lowStockThreshold,
        isActive: variant.isActive,
        color: {
          id: variant.color.id,
          name: variant.color.name,
          slug: variant.color.slug,
          hexCode: variant.color.hexCode,
        },
      })),
    };
  }

  async create(dto: CreateProductDto, actor: ActorContext): Promise<{ id: string; slug: string }> {
    this.assertPricing(dto.basePrice, dto.compareAtPrice ?? null);

    const wanted = dto.variants ?? [];
    this.assertNoRepeats(wanted);

    if (dto.status === ProductStatus.PUBLISHED && wanted.length === 0) {
      throw new BadRequestException('Add at least one size before publishing this product.');
    }

    const slug = await uniqueSlug(dto.slug ?? slugify(dto.name), (candidate) =>
      this.prisma.product.count({ where: { slug: candidate } }),
    );

    const status = dto.status ?? ProductStatus.DRAFT;

    const variants = await this.newVariants(slug, wanted);

    const product = await this.prisma.product.create({
      data: {
        // Made in the same write as the product, so there is never a product
        // with half its sizes. Opening stock is recorded like any other arrival.
        variants: {
          create: variants.map(({ stock, ...variant }) => ({
            ...variant,
            stockQuantity: stock,
            ...(stock > 0
              ? {
                  movements: {
                    create: {
                      delta: stock,
                      balance: stock,
                      reason: InventoryReason.RECEIPT,
                      note: 'Opening stock',
                      actorId: actor.actorId,
                    },
                  },
                }
              : {}),
          })),
        },
        name: dto.name,
        slug,
        description: dto.description,
        shortDescription: dto.shortDescription ?? null,
        categoryId: dto.categoryId,
        basePrice: dto.basePrice,
        compareAtPrice: dto.compareAtPrice ?? null,
        material: dto.material ?? null,
        careInstructions: dto.careInstructions ?? null,
        isFeatured: dto.isFeatured ?? false,
        status,
        // The database refuses a published product without a date, so set it
        // here rather than letting the constraint report it as a crash.
        publishedAt: status === ProductStatus.PUBLISHED ? new Date() : null,
      },
    });

    await this.audit.record({
      actorId: actor.actorId,
      action: 'catalogue.product_created',
      entityType: 'product',
      entityId: product.id,
      metadata: { name: product.name, slug: product.slug },
      ipAddress: actor.ipAddress,
    });

    return { id: product.id, slug: product.slug };
  }

  async update(id: string, dto: UpsertProductDto, actor: ActorContext): Promise<{ id: string }> {
    const existing = await this.prisma.product.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Product not found');

    this.assertPricing(dto.basePrice, dto.compareAtPrice ?? null);

    const slug =
      dto.slug && dto.slug !== existing.slug
        ? await uniqueSlug(dto.slug, (candidate) =>
            this.prisma.product.count({ where: { slug: candidate, id: { not: id } } }),
          )
        : existing.slug;

    const status = dto.status ?? existing.status;

    await this.prisma.product.update({
      where: { id },
      data: {
        name: dto.name,
        slug,
        description: dto.description,
        shortDescription: dto.shortDescription ?? null,
        categoryId: dto.categoryId,
        basePrice: dto.basePrice,
        compareAtPrice: dto.compareAtPrice ?? null,
        material: dto.material ?? null,
        careInstructions: dto.careInstructions ?? null,
        isFeatured: dto.isFeatured ?? existing.isFeatured,
        status,
        publishedAt:
          status === ProductStatus.PUBLISHED ? (existing.publishedAt ?? new Date()) : null,
      },
    });

    await this.audit.record({
      actorId: actor.actorId,
      action: 'catalogue.product_updated',
      entityType: 'product',
      entityId: id,
      metadata: { name: dto.name, status },
      ipAddress: actor.ipAddress,
    });

    return { id };
  }

  /**
   * Publishing requires something to sell. A product with no active variant
   * would appear in the grid and then refuse to go in a basket.
   */
  async setStatus(id: string, status: ProductStatus, actor: ActorContext): Promise<void> {
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: { variants: { where: { isActive: true }, select: { id: true } } },
    });

    if (!product) throw new NotFoundException('Product not found');

    if (status === ProductStatus.PUBLISHED && product.variants.length === 0) {
      throw new BadRequestException('Add at least one active size before publishing this product.');
    }

    await this.prisma.product.update({
      where: { id },
      data: {
        status,
        publishedAt:
          status === ProductStatus.PUBLISHED ? (product.publishedAt ?? new Date()) : null,
      },
    });

    await this.audit.record({
      actorId: actor.actorId,
      action: `catalogue.product_${status.toLowerCase()}`,
      entityType: 'product',
      entityId: id,
      metadata: { name: product.name },
      ipAddress: actor.ipAddress,
    });
  }

  /**
   * Archives rather than deletes.
   *
   * From M6 an order line will reference what was bought; deleting the product
   * would orphan that history. Archiving removes it from the storefront and
   * keeps the record.
   */
  async archive(id: string, actor: ActorContext): Promise<void> {
    await this.setStatus(id, ProductStatus.ARCHIVED, actor);
  }

  private assertNoRepeats(variants: ReadonlyArray<{ colorId: string; size: string }>): void {
    const seen = new Set<string>();

    for (const variant of variants) {
      const key = `${variant.colorId}|${variant.size.trim().toUpperCase()}`;
      if (seen.has(key)) {
        throw new BadRequestException(`Size ${variant.size} is listed twice for one colour.`);
      }
      seen.add(key);
    }
  }

  /** Gives each new colour and size a stock code nothing else is using. */
  private async newVariants(
    slug: string,
    wanted: ReadonlyArray<{ colorId: string; size: string; stock: number }>,
  ) {
    if (wanted.length === 0) return [];

    const colors = await this.prisma.color.findMany({
      where: { id: { in: wanted.map((variant) => variant.colorId) } },
      select: { id: true, slug: true },
    });
    const codeOf = (value: string, length?: number) =>
      value
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '')
        .slice(0, length);
    const colorCode = new Map(colors.map((color) => [color.id, codeOf(color.slug, 3)]));

    const prefix = `CAE-${codeOf(slug, 6)}-`;
    const taken = new Set(
      (
        await this.prisma.productVariant.findMany({
          where: { sku: { startsWith: prefix } },
          select: { sku: true },
        })
      ).map((row) => row.sku),
    );

    return wanted.map((variant, position) => {
      const code = colorCode.get(variant.colorId);
      if (!code) throw new BadRequestException('Choose a colour from the list.');

      const stem = `${prefix}${code}-${codeOf(variant.size) || position}`;
      let sku = stem;
      for (let n = 2; taken.has(sku); n += 1) sku = `${stem}-${n}`;
      taken.add(sku);

      return {
        sku,
        size: variant.size.trim(),
        colorId: variant.colorId,
        stock: variant.stock,
        position,
      };
    });
  }

  private assertPricing(basePrice: number, compareAtPrice: number | null): void {
    if (compareAtPrice !== null && compareAtPrice <= basePrice) {
      throw new BadRequestException(
        'The compare-at price must be higher than the price, or left empty.',
      );
    }
  }

  private orderBy(sort: ProductQueryDto['sort']): Prisma.ProductOrderByWithRelationInput[] {
    switch (sort) {
      case 'price-asc':
        return [{ basePrice: 'asc' }, { name: 'asc' }];
      case 'price-desc':
        return [{ basePrice: 'desc' }, { name: 'asc' }];
      case 'name':
        return [{ name: 'asc' }];
      case 'newest':
      default:
        return [{ publishedAt: 'desc' }, { createdAt: 'desc' }];
    }
  }
}

/** The editor's view: everything the storefront sees, plus real stock. */
export interface AdminProductDetail extends Omit<ProductDetail, 'variants'> {
  status: ProductStatus;
  variants: Array<
    ProductDetail['variants'][number] & {
      /** People who asked to be told when it is back. */
      waiting: number;
      stockQuantity: number;
      lowStockThreshold: number;
      isActive: boolean;
    }
  >;
}

export interface AdminProductRow {
  id: string;
  name: string;
  slug: string;
  status: ProductStatus;
  basePrice: number;
  isFeatured: boolean;
  category: { name: string; slug: string };
  variantCount: number;
  totalStock: number;
  primaryImageUrl: string | null;
  updatedAt: string;
}

/** Numeric sizes sort numerically; everything else by the usual run of sizes. */
export function sortSizes(sizes: string[]): string[] {
  const order = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'];

  return [...sizes].sort((a, b) => {
    const numericA = Number(a);
    const numericB = Number(b);

    if (!Number.isNaN(numericA) && !Number.isNaN(numericB)) return numericA - numericB;

    const indexA = order.indexOf(a.toUpperCase());
    const indexB = order.indexOf(b.toUpperCase());

    if (indexA !== -1 && indexB !== -1) return indexA - indexB;
    if (indexA !== -1) return -1;
    if (indexB !== -1) return 1;

    return a.localeCompare(b);
  });
}

function priceOf(product: { basePrice: number }, variantPrice: number | null): number {
  return variantPrice ?? product.basePrice;
}

function toCard(product: ProductWithRelations): ProductCard {
  const sellable = product.variants.filter((variant) => variant.isActive);
  const prices = sellable.map((variant) => priceOf(product, variant.price));

  const colors = new Map<string, { name: string; slug: string; hexCode: string }>();
  for (const variant of sellable) {
    colors.set(variant.color.slug, {
      name: variant.color.name,
      slug: variant.color.slug,
      hexCode: variant.color.hexCode,
    });
  }

  const primary = product.images.find((image) => image.isPrimary) ?? product.images[0];

  return {
    id: product.id,
    name: product.name,
    slug: product.slug,
    shortDescription: product.shortDescription,
    category: product.category,
    price: prices.length > 0 ? Math.min(...prices) : product.basePrice,
    compareAtPrice: product.compareAtPrice,
    isFeatured: product.isFeatured,
    publishedAt: product.publishedAt?.toISOString() ?? null,
    inStock: sellable.some((variant) => variant.stockQuantity > 0),
    colors: [...colors.values()],
    // One entry per size, not one per size-and-colour: a card shows the
    // sizes a product comes in, not how many ways it can be bought.
    sizes: sortSizes([...new Set(sellable.map((variant) => variant.size))]),
    primaryImage: primary ? { url: primary.url, altText: primary.altText } : null,
  };
}

function toDetail(product: ProductWithRelations): ProductDetail {
  // A detail payload carries the whole gallery, so the card's single
  // primaryImage would be a second, redundant source of truth.
  const { primaryImage, ...rest } = toCard(product);
  void primaryImage;

  return {
    ...rest,
    description: product.description,
    material: product.material,
    careInstructions: product.careInstructions,
    images: product.images.map((image) => ({
      id: image.id,
      url: image.url,
      altText: image.altText,
      position: image.position,
      isPrimary: image.isPrimary,
      colorSlug: image.color?.slug ?? null,
    })),
    variants: product.variants.map((variant) => ({
      id: variant.id,
      sku: variant.sku,
      size: variant.size,
      price: priceOf(product, variant.price),
      inStock: variant.stockQuantity > 0,
      // The same line the dashboard calls "running low".
      remaining:
        variant.stockQuantity > 0 && variant.stockQuantity <= variant.lowStockThreshold
          ? variant.stockQuantity
          : null,
      color: {
        id: variant.color.id,
        name: variant.color.name,
        slug: variant.color.slug,
        hexCode: variant.color.hexCode,
      },
    })),
  };
}
