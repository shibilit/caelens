import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@caelens/database';

import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import type { UpsertSupplierDto, UpsertSupplierProductDto } from './dto/fulfilment.dto';

interface ActorContext {
  actorId: string;
  ipAddress?: string | null;
}

/**
 * Suppliers and what they charge.
 *
 * Deliberately a small module. PRD §5.4 asks for "a simple supplier module for
 * the initial single Bangalore supplier" and says not to build a procurement
 * system — so there is no quoting, no purchase ordering and no multi-supplier
 * allocation. Adding a second supplier is a row, not a rewrite, and that is as
 * far as it goes.
 */
@Injectable()
export class SuppliersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list() {
    return this.prisma.supplier.findMany({
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
      include: { _count: { select: { products: true, dispatches: true } } },
    });
  }

  async get(id: string) {
    const supplier = await this.prisma.supplier.findUnique({
      where: { id },
      include: {
        products: {
          where: { isActive: true },
          include: {
            variant: {
              select: {
                id: true,
                sku: true,
                size: true,
                product: { select: { name: true } },
                color: { select: { name: true } },
              },
            },
          },
          orderBy: { createdAt: 'desc' },
          take: 200,
        },
      },
    });

    if (!supplier) throw new NotFoundException('Supplier not found');
    return supplier;
  }

  async create(dto: UpsertSupplierDto, actor: ActorContext) {
    try {
      const supplier = await this.prisma.supplier.create({ data: this.fields(dto) });

      await this.audit.record({
        actorId: actor.actorId,
        action: 'fulfilment.supplier_created',
        entityType: 'supplier',
        entityId: supplier.id,
        metadata: { code: supplier.code, name: supplier.name },
        ipAddress: actor.ipAddress,
      });

      return supplier;
    } catch (error) {
      throw this.translate(error, dto);
    }
  }

  async update(id: string, dto: UpsertSupplierDto, actor: ActorContext) {
    await this.mustFind(id);

    try {
      const supplier = await this.prisma.supplier.update({ where: { id }, data: this.fields(dto) });

      await this.audit.record({
        actorId: actor.actorId,
        action: 'fulfilment.supplier_updated',
        entityType: 'supplier',
        entityId: id,
        metadata: { code: supplier.code },
        ipAddress: actor.ipAddress,
      });

      return supplier;
    } catch (error) {
      throw this.translate(error, dto);
    }
  }

  // -------------------------------------------------------------------------
  // What a variant costs
  // -------------------------------------------------------------------------

  /**
   * Sets a supplier's price for a variant.
   *
   * Upserted on the pair, so recording a price twice updates it rather than
   * failing — which is what somebody pasting in a price list expects.
   */
  async setPrice(supplierId: string, dto: UpsertSupplierProductDto, actor: ActorContext) {
    await this.mustFind(supplierId);

    const variant = await this.prisma.productVariant.findUnique({
      where: { id: dto.variantId },
      select: { id: true, sku: true },
    });

    if (!variant) throw new NotFoundException('Variant not found');

    const listing = await this.prisma.supplierProduct.upsert({
      where: { supplierId_variantId: { supplierId, variantId: dto.variantId } },
      create: {
        supplierId,
        variantId: dto.variantId,
        supplierSku: dto.supplierSku?.trim() || null,
        costPricePaise: dto.costPricePaise,
        isPreferred: dto.isPreferred ?? true,
      },
      update: {
        supplierSku: dto.supplierSku?.trim() || null,
        costPricePaise: dto.costPricePaise,
        isPreferred: dto.isPreferred ?? true,
        isActive: true,
      },
    });

    await this.audit.record({
      actorId: actor.actorId,
      action: 'fulfilment.supplier_price_set',
      entityType: 'supplier',
      entityId: supplierId,
      metadata: { sku: variant.sku, costPricePaise: dto.costPricePaise },
      ipAddress: actor.ipAddress,
    });

    return listing;
  }

  /**
   * Stops offering a variant from a supplier.
   *
   * Deactivated rather than deleted: a past dispatch's cost was computed from
   * it, and losing the row loses the explanation for a figure somebody will
   * eventually query.
   */
  async removePrice(supplierId: string, variantId: string, actor: ActorContext) {
    const listing = await this.prisma.supplierProduct.findUnique({
      where: { supplierId_variantId: { supplierId, variantId } },
    });

    if (!listing) throw new NotFoundException('That variant is not listed for this supplier');

    await this.prisma.supplierProduct.update({
      where: { id: listing.id },
      data: { isActive: false },
    });

    await this.audit.record({
      actorId: actor.actorId,
      action: 'fulfilment.supplier_price_removed',
      entityType: 'supplier',
      entityId: supplierId,
      metadata: { variantId },
      ipAddress: actor.ipAddress,
    });
  }

  /**
   * Variants on an order that nobody has priced.
   *
   * Surfaced in the dashboard before a dispatch is raised, because a missing
   * cost price silently understates what CAELENS will owe — the dispatch still
   * works, and the payable just comes out too small.
   */
  async unpricedForOrder(orderId: string, supplierId: string) {
    const items = await this.prisma.orderItem.findMany({
      where: { orderId },
      select: { variantId: true, sku: true, productName: true, size: true },
    });

    const variantIds = items
      .map((item) => item.variantId)
      .filter((id): id is string => id !== null);

    if (variantIds.length === 0) return [];

    const priced = await this.prisma.supplierProduct.findMany({
      where: { supplierId, variantId: { in: variantIds }, isActive: true },
      select: { variantId: true },
    });

    const have = new Set(priced.map((row) => row.variantId));

    return items.filter((item) => item.variantId && !have.has(item.variantId));
  }

  // -------------------------------------------------------------------------

  private fields(dto: UpsertSupplierDto) {
    return {
      name: dto.name.trim(),
      code: dto.code.trim().toUpperCase(),
      contactName: dto.contactName?.trim() || null,
      email: dto.email?.trim().toLowerCase() || null,
      phone: dto.phone?.replace(/[^0-9]/g, '').slice(-10) || null,
      addressLine1: dto.addressLine1?.trim() || null,
      city: dto.city?.trim() || null,
      state: dto.state?.trim() || null,
      postalCode: dto.postalCode?.trim() || null,
      paymentTerms: dto.paymentTerms?.trim() || null,
      settlementDays: dto.settlementDays ?? 0,
      isActive: dto.isActive ?? true,
    };
  }

  private async mustFind(id: string) {
    const supplier = await this.prisma.supplier.findUnique({ where: { id } });
    if (!supplier) throw new NotFoundException('Supplier not found');
    return supplier;
  }

  private translate(error: unknown, dto: UpsertSupplierDto): unknown {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return new ConflictException(`A supplier with the code ${dto.code.toUpperCase()} exists.`);
    }

    if (error instanceof BadRequestException) return error;
    return error;
  }
}
