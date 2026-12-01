import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ProductStatus } from '@caelens/database';

import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import type { CategoryDto, ColorDto, UpsertCategoryDto, UpsertColorDto } from './dto/catalogue.dto';
import { slugify, uniqueSlug } from './slug';

interface ActorContext {
  actorId: string;
  ipAddress?: string | null;
}

/**
 * Categories and colours: the two small lookup tables the catalogue hangs off.
 *
 * They share a service because they share a shape — name, slug, ordering,
 * active flag — and splitting them would duplicate the same twenty lines.
 */
@Injectable()
export class TaxonomyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // --- Categories ----------------------------------------------------------

  /** The storefront asks for active only; the dashboard sees everything. */
  async listCategories(activeOnly: boolean): Promise<CategoryDto[]> {
    const rows = await this.prisma.category.findMany({
      where: activeOnly ? { isActive: true } : undefined,
      orderBy: [{ position: 'asc' }, { name: 'asc' }],
      include: {
        _count: { select: { products: { where: { status: ProductStatus.PUBLISHED } } } },
      },
    });

    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      slug: row.slug,
      description: row.description,
      position: row.position,
      isActive: row.isActive,
      productCount: row._count.products,
    }));
  }

  async createCategory(dto: UpsertCategoryDto, actor: ActorContext): Promise<CategoryDto> {
    const slug = await uniqueSlug(dto.slug ?? slugify(dto.name), (candidate) =>
      this.prisma.category.count({ where: { slug: candidate } }),
    );

    const row = await this.prisma.category.create({
      data: {
        name: dto.name,
        slug,
        description: dto.description ?? null,
        position: dto.position ?? 0,
        isActive: dto.isActive ?? true,
      },
    });

    await this.audit.record({
      actorId: actor.actorId,
      action: 'catalogue.category_created',
      entityType: 'category',
      entityId: row.id,
      metadata: { name: row.name, slug: row.slug },
      ipAddress: actor.ipAddress,
    });

    return { ...toCategory(row), productCount: 0 };
  }

  async updateCategory(
    id: string,
    dto: UpsertCategoryDto,
    actor: ActorContext,
  ): Promise<CategoryDto> {
    const existing = await this.prisma.category.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Category not found');

    const slug =
      dto.slug && dto.slug !== existing.slug
        ? await uniqueSlug(dto.slug, (candidate) =>
            this.prisma.category.count({ where: { slug: candidate, id: { not: id } } }),
          )
        : existing.slug;

    const row = await this.prisma.category.update({
      where: { id },
      data: {
        name: dto.name,
        slug,
        description: dto.description ?? null,
        position: dto.position ?? existing.position,
        isActive: dto.isActive ?? existing.isActive,
      },
      include: {
        _count: { select: { products: { where: { status: ProductStatus.PUBLISHED } } } },
      },
    });

    await this.audit.record({
      actorId: actor.actorId,
      action: 'catalogue.category_updated',
      entityType: 'category',
      entityId: id,
      metadata: { name: row.name },
      ipAddress: actor.ipAddress,
    });

    return { ...toCategory(row), productCount: row._count.products };
  }

  /**
   * Deleting a category that still holds products would orphan them, and the
   * foreign key is required. Hiding it is almost always what was meant.
   */
  async deleteCategory(id: string, actor: ActorContext): Promise<void> {
    const category = await this.prisma.category.findUnique({
      where: { id },
      include: { _count: { select: { products: true } } },
    });

    if (!category) throw new NotFoundException('Category not found');

    if (category._count.products > 0) {
      throw new BadRequestException(
        `${category._count.products} product(s) are in this category. Move them first, or hide the category instead.`,
      );
    }

    await this.prisma.category.delete({ where: { id } });

    await this.audit.record({
      actorId: actor.actorId,
      action: 'catalogue.category_deleted',
      entityType: 'category',
      entityId: id,
      metadata: { name: category.name },
      ipAddress: actor.ipAddress,
    });
  }

  // --- Colours -------------------------------------------------------------

  async listColors(activeOnly: boolean): Promise<ColorDto[]> {
    const rows = await this.prisma.color.findMany({
      where: activeOnly ? { isActive: true } : undefined,
      orderBy: [{ position: 'asc' }, { name: 'asc' }],
    });

    return rows.map(toColor);
  }

  async createColor(dto: UpsertColorDto, actor: ActorContext): Promise<ColorDto> {
    const slug = await uniqueSlug(dto.slug ?? slugify(dto.name), (candidate) =>
      this.prisma.color.count({ where: { slug: candidate } }),
    );

    const row = await this.prisma.color.create({
      data: {
        name: dto.name,
        slug,
        hexCode: dto.hexCode.toLowerCase(),
        position: dto.position ?? 0,
        isActive: dto.isActive ?? true,
      },
    });

    await this.audit.record({
      actorId: actor.actorId,
      action: 'catalogue.color_created',
      entityType: 'color',
      entityId: row.id,
      metadata: { name: row.name, hexCode: row.hexCode },
      ipAddress: actor.ipAddress,
    });

    return toColor(row);
  }

  async updateColor(id: string, dto: UpsertColorDto, actor: ActorContext): Promise<ColorDto> {
    const existing = await this.prisma.color.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Colour not found');

    const row = await this.prisma.color.update({
      where: { id },
      data: {
        name: dto.name,
        hexCode: dto.hexCode.toLowerCase(),
        position: dto.position ?? existing.position,
        isActive: dto.isActive ?? existing.isActive,
      },
    });

    await this.audit.record({
      actorId: actor.actorId,
      action: 'catalogue.color_updated',
      entityType: 'color',
      entityId: id,
      metadata: { name: row.name, hexCode: row.hexCode },
      ipAddress: actor.ipAddress,
    });

    return toColor(row);
  }

  async deleteColor(id: string, actor: ActorContext): Promise<void> {
    const color = await this.prisma.color.findUnique({
      where: { id },
      include: { _count: { select: { variants: true } } },
    });

    if (!color) throw new NotFoundException('Colour not found');

    if (color._count.variants > 0) {
      throw new BadRequestException(
        `${color._count.variants} variant(s) use this colour. Hide it instead of deleting it.`,
      );
    }

    await this.prisma.color.delete({ where: { id } });

    await this.audit.record({
      actorId: actor.actorId,
      action: 'catalogue.color_deleted',
      entityType: 'color',
      entityId: id,
      metadata: { name: color.name },
      ipAddress: actor.ipAddress,
    });
  }
}

function toCategory(row: {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  position: number;
  isActive: boolean;
}): Omit<CategoryDto, 'productCount'> {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    position: row.position,
    isActive: row.isActive,
  };
}

function toColor(row: {
  id: string;
  name: string;
  slug: string;
  hexCode: string;
  position: number;
  isActive: boolean;
}): ColorDto {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    hexCode: row.hexCode,
    position: row.position,
    isActive: row.isActive,
  };
}
