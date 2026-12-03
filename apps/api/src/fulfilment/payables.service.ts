import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PayableStatus } from '@caelens/database';

import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import type { AdjustPayableDto, SettlePayablesDto } from './dto/fulfilment.dto';

interface ActorContext {
  actorId: string;
  ipAddress?: string | null;
}

/**
 * What CAELENS owes its supplier, and when.
 *
 * The rule from PRD §6.2, restated because it is the whole reason this exists:
 * a payable is not eligible because the customer paid. It is eligible because
 * the parcel was delivered. Those are different events, often days apart, and
 * sometimes only one of them happens.
 */
@Injectable()
export class PayablesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(filter: { supplierId?: string; status?: PayableStatus }) {
    const rows = await this.prisma.supplierPayable.findMany({
      where: {
        ...(filter.supplierId ? { supplierId: filter.supplierId } : {}),
        ...(filter.status ? { status: filter.status } : {}),
      },
      orderBy: [{ status: 'asc' }, { eligibleAt: 'asc' }],
      take: 200,
      include: {
        order: { select: { orderNumber: true, placedAt: true, totalPaise: true, status: true } },
        supplier: { select: { id: true, name: true, code: true } },
        settlement: { select: { id: true, reference: true, paidAt: true } },
      },
    });

    return rows.map((row) => ({ ...row, eligibleAt: row.eligibleAt?.toISOString() ?? null }));
  }

  /** Totals per supplier, which is what a settlement run is decided from. */
  async summary() {
    const grouped = await this.prisma.supplierPayable.groupBy({
      by: ['supplierId', 'status'],
      _sum: { payablePaise: true },
      _count: { _all: true },
    });

    const suppliers = await this.prisma.supplier.findMany({
      select: { id: true, name: true, code: true },
    });

    return suppliers.map((supplier) => {
      const rows = grouped.filter((row) => row.supplierId === supplier.id);
      const total = (status: PayableStatus) =>
        rows.find((row) => row.status === status)?._sum.payablePaise ?? 0;

      return {
        supplier,
        // Owed and payable now.
        eligiblePaise: total(PayableStatus.ELIGIBLE),
        // Dispatched but not yet delivered, so not owed yet.
        pendingPaise: total(PayableStatus.PENDING),
        onHoldPaise: total(PayableStatus.ON_HOLD),
        settledPaise: total(PayableStatus.SETTLED),
        eligibleCount: rows.find((row) => row.status === PayableStatus.ELIGIBLE)?._count._all ?? 0,
      };
    });
  }

  /**
   * Withholds a payable, with a reason.
   *
   * A damaged item, a short delivery, a return in flight. The reason is
   * required — the database insists — because "on hold" with no explanation is
   * an argument waiting to happen with a supplier who is owed money.
   */
  async hold(id: string, reason: string, actor: ActorContext) {
    const payable = await this.mustFind(id);

    if (payable.status === PayableStatus.SETTLED) {
      throw new BadRequestException('This payable has already been settled.');
    }

    const updated = await this.prisma.supplierPayable.update({
      where: { id },
      data: { status: PayableStatus.ON_HOLD, holdReason: reason.slice(0, 300) },
    });

    await this.audit.record({
      actorId: actor.actorId,
      action: 'fulfilment.payable_held',
      entityType: 'supplier_payable',
      entityId: id,
      metadata: { reason, payablePaise: payable.payablePaise },
      ipAddress: actor.ipAddress,
    });

    return updated;
  }

  /** Lifts a hold. Goes back to eligible only if it was eligible before. */
  async release(id: string, actor: ActorContext) {
    const payable = await this.mustFind(id);

    if (payable.status !== PayableStatus.ON_HOLD) {
      throw new BadRequestException('This payable is not on hold.');
    }

    const updated = await this.prisma.supplierPayable.update({
      where: { id },
      data: {
        // If the delivery condition was met the hold was blocking a payment;
        // if it was not, it goes back to waiting for one.
        status: payable.eligibleAt ? PayableStatus.ELIGIBLE : PayableStatus.PENDING,
        holdReason: null,
      },
    });

    await this.audit.record({
      actorId: actor.actorId,
      action: 'fulfilment.payable_released',
      entityType: 'supplier_payable',
      entityId: id,
      ipAddress: actor.ipAddress,
    });

    return updated;
  }

  /**
   * Adjusts what is owed — a deduction, or a shipping charge moving between
   * the parties.
   *
   * The total is recomputed here rather than nudged, so it cannot drift from
   * its parts; the database refuses the row otherwise.
   */
  async adjust(id: string, dto: AdjustPayableDto, actor: ActorContext) {
    const payable = await this.mustFind(id);

    if (payable.status === PayableStatus.SETTLED) {
      throw new BadRequestException('A settled payable cannot be adjusted.');
    }

    const deductionPaise = dto.deductionPaise ?? payable.deductionPaise;
    const shippingAdjustmentPaise = dto.shippingAdjustmentPaise ?? payable.shippingAdjustmentPaise;

    if (deductionPaise > payable.amountPaise + shippingAdjustmentPaise) {
      throw new BadRequestException(
        'The deduction is more than the payable is worth. Record the rest as a separate claim.',
      );
    }

    if (deductionPaise > 0 && !dto.deductionNote && !payable.deductionNote) {
      throw new BadRequestException('Say why the deduction is being made.');
    }

    const updated = await this.prisma.supplierPayable.update({
      where: { id },
      data: {
        deductionPaise,
        shippingAdjustmentPaise,
        deductionNote: dto.deductionNote?.slice(0, 400) ?? payable.deductionNote,
        payablePaise: payable.amountPaise + shippingAdjustmentPaise - deductionPaise,
      },
    });

    await this.audit.record({
      actorId: actor.actorId,
      action: 'fulfilment.payable_adjusted',
      entityType: 'supplier_payable',
      entityId: id,
      metadata: {
        deductionPaise,
        shippingAdjustmentPaise,
        payablePaise: updated.payablePaise,
        note: dto.deductionNote,
      },
      ipAddress: actor.ipAddress,
    });

    return updated;
  }

  /**
   * Records a payment to a supplier covering a set of payables.
   *
   * The amount is the sum of the payables, computed here — not taken from the
   * request. A settlement whose total disagrees with what it covers is a
   * reconciliation nobody can close.
   *
   * Only eligible payables may be settled. Paying for a parcel that has not
   * arrived is exactly the thing PRD §6.2 exists to prevent, so it is refused
   * here rather than left to whoever is clicking.
   */
  async settle(dto: SettlePayablesDto, actor: ActorContext) {
    const payables = await this.prisma.supplierPayable.findMany({
      where: { id: { in: dto.payableIds } },
      include: { order: { select: { orderNumber: true } } },
    });

    if (payables.length !== dto.payableIds.length) {
      throw new NotFoundException('One of those payables no longer exists.');
    }

    const suppliers = new Set(payables.map((row) => row.supplierId));
    if (suppliers.size !== 1) {
      throw new BadRequestException('A settlement covers one supplier at a time.');
    }

    // Already paid is a different mistake from not yet owed, and saying so
    // saves somebody hunting for a delivery that already happened.
    const alreadySettled = payables.filter((row) => row.status === PayableStatus.SETTLED);
    if (alreadySettled.length > 0) {
      throw new BadRequestException(
        `${alreadySettled.map((row) => row.order.orderNumber).join(', ')} ` +
          `${alreadySettled.length === 1 ? 'has' : 'have'} already been settled.`,
      );
    }

    const onHold = payables.filter((row) => row.status === PayableStatus.ON_HOLD);
    if (onHold.length > 0) {
      throw new BadRequestException(
        `${onHold.map((row) => row.order.orderNumber).join(', ')} ` +
          `${onHold.length === 1 ? 'is' : 'are'} on hold. Release ` +
          `${onHold.length === 1 ? 'it' : 'them'} first, or leave ` +
          `${onHold.length === 1 ? 'it' : 'them'} out of this run.`,
      );
    }

    const notEligible = payables.filter((row) => row.status !== PayableStatus.ELIGIBLE);
    if (notEligible.length > 0) {
      throw new BadRequestException(
        `${notEligible.length} of these is not eligible yet — ` +
          `${notEligible.map((row) => row.order.orderNumber).join(', ')}. ` +
          'A payable becomes eligible when the parcel is delivered.',
      );
    }

    const amountPaise = payables.reduce((total, row) => total + row.payablePaise, 0);

    if (amountPaise <= 0) {
      throw new BadRequestException('There is nothing to settle.');
    }

    const settlement = await this.prisma.$transaction(async (tx) => {
      const created = await tx.supplierSettlement.create({
        data: {
          supplierId: payables[0]!.supplierId,
          reference: dto.reference.trim().slice(0, 120),
          method: dto.method?.slice(0, 40) ?? null,
          amountPaise,
          paidAt: dto.paidAt ? new Date(dto.paidAt) : new Date(),
          note: dto.note?.slice(0, 2000) ?? null,
          actorId: actor.actorId,
        },
      });

      await tx.supplierPayable.updateMany({
        where: { id: { in: dto.payableIds } },
        data: {
          status: PayableStatus.SETTLED,
          settledAt: created.paidAt,
          settlementId: created.id,
        },
      });

      return created;
    });

    await this.audit.record({
      actorId: actor.actorId,
      action: 'fulfilment.settlement_recorded',
      entityType: 'supplier_settlement',
      entityId: settlement.id,
      metadata: {
        reference: settlement.reference,
        amountPaise,
        orders: payables.map((row) => row.order.orderNumber),
      },
      ipAddress: actor.ipAddress,
    });

    return settlement;
  }

  async settlements(supplierId?: string) {
    return this.prisma.supplierSettlement.findMany({
      where: supplierId ? { supplierId } : undefined,
      orderBy: { paidAt: 'desc' },
      take: 100,
      include: {
        supplier: { select: { name: true, code: true } },
        _count: { select: { payables: true } },
      },
    });
  }

  private async mustFind(id: string) {
    const payable = await this.prisma.supplierPayable.findUnique({ where: { id } });
    if (!payable) throw new NotFoundException('Payable not found');
    return payable;
  }
}
