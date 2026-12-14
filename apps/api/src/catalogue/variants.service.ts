import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InventoryReason, Prisma } from '@caelens/database';

import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { UploadsService } from '../uploads/uploads.service';
import { StockAlertsService } from './stock-alerts.service';
import type {
  CreateProductImageDto,
  UpdateProductImageDto,
  UpsertVariantDto,
} from './dto/catalogue.dto';

interface ActorContext {
  actorId: string;
  ipAddress?: string | null;
}

export interface AdjustStockInput {
  delta: number;
  reason: InventoryReason;
  note?: string;
}

@Injectable()
export class VariantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly uploads: UploadsService,
    private readonly audit: AuditService,
    private readonly stockAlerts: StockAlertsService,
  ) {}

  // -------------------------------------------------------------------------
  // Variants
  // -------------------------------------------------------------------------

  async create(productId: string, dto: UpsertVariantDto, actor: ActorContext) {
    await this.mustFindProduct(productId);

    try {
      const variant = await this.prisma.productVariant.create({
        data: {
          productId,
          sku: dto.sku.toUpperCase(),
          size: dto.size.trim(),
          colorId: dto.colorId,
          price: dto.price ?? null,
          lowStockThreshold: dto.lowStockThreshold ?? 3,
          isActive: dto.isActive ?? true,
          position: dto.position ?? 0,
        },
        include: { color: true },
      });

      await this.audit.record({
        actorId: actor.actorId,
        action: 'catalogue.variant_created',
        entityType: 'product_variant',
        entityId: variant.id,
        metadata: { sku: variant.sku, size: variant.size, productId },
        ipAddress: actor.ipAddress,
      });

      return variant;
    } catch (error) {
      throw this.translateUniqueViolation(error, dto);
    }
  }

  async update(id: string, dto: UpsertVariantDto, actor: ActorContext) {
    const existing = await this.prisma.productVariant.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Variant not found');

    try {
      const variant = await this.prisma.productVariant.update({
        where: { id },
        data: {
          sku: dto.sku.toUpperCase(),
          size: dto.size.trim(),
          colorId: dto.colorId,
          price: dto.price ?? null,
          lowStockThreshold: dto.lowStockThreshold ?? existing.lowStockThreshold,
          isActive: dto.isActive ?? existing.isActive,
          position: dto.position ?? existing.position,
        },
        include: { color: true },
      });

      await this.audit.record({
        actorId: actor.actorId,
        action: 'catalogue.variant_updated',
        entityType: 'product_variant',
        entityId: id,
        metadata: { sku: variant.sku },
        ipAddress: actor.ipAddress,
      });

      return variant;
    } catch (error) {
      throw this.translateUniqueViolation(error, dto);
    }
  }

  /**
   * Removes a variant that has never held stock; deactivates one that has.
   *
   * Deleting cascades its inventory movements, and from M6 an order line will
   * point at it. Losing why stock moved is not worth the tidier list.
   */
  async remove(id: string, actor: ActorContext): Promise<{ deactivated: boolean }> {
    const variant = await this.prisma.productVariant.findUnique({
      where: { id },
      include: { _count: { select: { movements: true } } },
    });

    if (!variant) throw new NotFoundException('Variant not found');

    const hasHistory = variant._count.movements > 0;

    if (hasHistory) {
      await this.prisma.productVariant.update({ where: { id }, data: { isActive: false } });
    } else {
      await this.prisma.productVariant.delete({ where: { id } });
    }

    await this.audit.record({
      actorId: actor.actorId,
      action: hasHistory ? 'catalogue.variant_deactivated' : 'catalogue.variant_deleted',
      entityType: 'product_variant',
      entityId: id,
      metadata: { sku: variant.sku },
      ipAddress: actor.ipAddress,
    });

    return { deactivated: hasHistory };
  }

  // -------------------------------------------------------------------------
  // Stock
  // -------------------------------------------------------------------------

  /**
   * Moves stock and records why, in one transaction.
   *
   * The running total and its explanation must never disagree, so they are
   * written together or not at all. The new level is computed inside the
   * transaction from the row as it is read, not from a value the caller sent —
   * two admins adjusting at once would otherwise lose one of the changes.
   */
  async adjustStock(variantId: string, input: AdjustStockInput, actor: ActorContext) {
    if (input.delta === 0) {
      throw new BadRequestException('Enter an amount to add or remove.');
    }

    const moved = await this.prisma.$transaction(async (tx) => {
      const variant = await tx.productVariant.findUnique({ where: { id: variantId } });
      if (!variant) throw new NotFoundException('Variant not found');

      const balance = variant.stockQuantity + input.delta;

      if (balance < 0) {
        throw new BadRequestException(
          `Only ${variant.stockQuantity} in stock for ${variant.sku}; cannot remove ${Math.abs(input.delta)}.`,
        );
      }

      const updated = await tx.productVariant.update({
        where: { id: variantId },
        data: { stockQuantity: balance },
      });

      await tx.inventoryMovement.create({
        data: {
          variantId,
          delta: input.delta,
          balance,
          reason: input.reason,
          note: input.note ?? null,
          actorId: actor.actorId,
        },
      });

      await this.audit.record({
        actorId: actor.actorId,
        action: 'inventory.adjusted',
        entityType: 'product_variant',
        entityId: variantId,
        metadata: { sku: variant.sku, delta: input.delta, balance, reason: input.reason },
        ipAddress: actor.ipAddress,
      });

      return updated;
    });

    // Not waited for: saving stock should not take as long as the emails do.
    if (input.delta > 0) void this.stockAlerts.sendDue();

    return moved;
  }

  /** Variants at or below their threshold, worst first. */
  async lowStock(limit = 50) {
    const rows = await this.prisma.$queryRaw<
      Array<{
        id: string;
        sku: string;
        size: string;
        stock_quantity: number;
        low_stock_threshold: number;
        product_name: string;
        product_id: string;
        color_name: string;
      }>
    >`
      SELECT v.id,
             v.sku,
             v.size,
             v.stock_quantity,
             v.low_stock_threshold,
             p.name AS product_name,
             p.id   AS product_id,
             c.name AS color_name
        FROM product_variants v
        JOIN products p ON p.id = v.product_id
        JOIN colors   c ON c.id = v.color_id
       WHERE v.is_active
         AND v.stock_quantity <= v.low_stock_threshold
       ORDER BY v.stock_quantity ASC, p.name ASC
       LIMIT ${limit}
    `;

    return rows.map((row) => ({
      id: row.id,
      sku: row.sku,
      size: row.size,
      stockQuantity: row.stock_quantity,
      lowStockThreshold: row.low_stock_threshold,
      productId: row.product_id,
      productName: row.product_name,
      colorName: row.color_name,
    }));
  }

  async movements(variantId: string, limit = 50) {
    const rows = await this.prisma.inventoryMovement.findMany({
      where: { variantId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });

    return rows.map((row) => ({
      id: row.id,
      delta: row.delta,
      balance: row.balance,
      reason: row.reason,
      note: row.note,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  // -------------------------------------------------------------------------
  // Images
  // -------------------------------------------------------------------------

  async addImage(productId: string, file: Buffer, dto: CreateProductImageDto, actor: ActorContext) {
    await this.mustFindProduct(productId);

    const stored = await this.uploads.saveImage(file);

    try {
      const count = await this.prisma.productImage.count({ where: { productId } });
      // The first image uploaded becomes the primary one, so a product is
      // never left with a gallery and no card image.
      const isPrimary = dto.isPrimary ?? count === 0;

      const image = await this.prisma.$transaction(async (tx) => {
        if (isPrimary) {
          await tx.productImage.updateMany({
            where: { productId, isPrimary: true },
            data: { isPrimary: false },
          });
        }

        return tx.productImage.create({
          data: {
            productId,
            url: stored.url,
            altText: dto.altText ?? '',
            colorId: dto.colorId ?? null,
            isPrimary,
            position: count,
            width: stored.width,
            height: stored.height,
            byteSize: stored.byteSize,
            contentType: stored.contentType,
          },
        });
      });

      await this.audit.record({
        actorId: actor.actorId,
        action: 'catalogue.image_added',
        entityType: 'product',
        entityId: productId,
        metadata: { imageId: image.id, byteSize: stored.byteSize },
        ipAddress: actor.ipAddress,
      });

      return image;
    } catch (error) {
      // Do not leave an orphaned file behind if the row could not be written.
      await this.uploads.deleteImage(stored.url);
      throw error;
    }
  }

  async updateImage(id: string, dto: UpdateProductImageDto, actor: ActorContext) {
    const existing = await this.prisma.productImage.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Image not found');

    const image = await this.prisma.$transaction(async (tx) => {
      if (dto.isPrimary) {
        await tx.productImage.updateMany({
          where: { productId: existing.productId, isPrimary: true, id: { not: id } },
          data: { isPrimary: false },
        });
      }

      return tx.productImage.update({
        where: { id },
        data: {
          altText: dto.altText ?? existing.altText,
          // Undefined leaves it alone; null takes the colour off.
          colorId: dto.colorId === undefined ? existing.colorId : dto.colorId,
          position: dto.position ?? existing.position,
          isPrimary: dto.isPrimary ?? existing.isPrimary,
        },
      });
    });

    await this.audit.record({
      actorId: actor.actorId,
      action: 'catalogue.image_updated',
      entityType: 'product',
      entityId: existing.productId,
      metadata: { imageId: id },
      ipAddress: actor.ipAddress,
    });

    return image;
  }

  async removeImage(id: string, actor: ActorContext): Promise<void> {
    const image = await this.prisma.productImage.findUnique({ where: { id } });
    if (!image) throw new NotFoundException('Image not found');

    await this.prisma.$transaction(async (tx) => {
      await tx.productImage.delete({ where: { id } });

      // Promote the next image so the product keeps a card image.
      if (image.isPrimary) {
        const next = await tx.productImage.findFirst({
          where: { productId: image.productId },
          orderBy: { position: 'asc' },
        });

        if (next) {
          await tx.productImage.update({ where: { id: next.id }, data: { isPrimary: true } });
        }
      }
    });

    await this.uploads.deleteImage(image.url);

    await this.audit.record({
      actorId: actor.actorId,
      action: 'catalogue.image_deleted',
      entityType: 'product',
      entityId: image.productId,
      metadata: { imageId: id },
      ipAddress: actor.ipAddress,
    });
  }

  // -------------------------------------------------------------------------

  private async mustFindProduct(productId: string): Promise<void> {
    const exists = await this.prisma.product.count({ where: { id: productId } });
    if (exists === 0) throw new NotFoundException('Product not found');
  }

  /** Turns a unique-constraint crash into a message that names the problem. */
  private translateUniqueViolation(error: unknown, dto: UpsertVariantDto): unknown {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const target = (error.meta?.target as string[] | undefined) ?? [];

      if (target.includes('sku')) {
        return new ConflictException(`SKU ${dto.sku.toUpperCase()} is already in use.`);
      }

      return new ConflictException(`This product already has a ${dto.size} in that colour.`);
    }

    return error;
  }
}
