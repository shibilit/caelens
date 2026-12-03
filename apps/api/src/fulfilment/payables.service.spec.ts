import { BadRequestException, NotFoundException } from '@nestjs/common';
import { DispatchStatus, PayableStatus } from '@caelens/database';

import { DISPATCH_TRANSITIONS } from './dispatch.service';
import { PayablesService } from './payables.service';
import type { AuditService } from '../audit/audit.service';
import type { PrismaService } from '../prisma/prisma.service';

/**
 * What CAELENS owes, and when.
 *
 * PRD §6.2 in test form. Every case here is a way a dropshipping business
 * pays for a parcel it should not have paid for.
 */

const ACTOR = { actorId: 'staff-1', ipAddress: null };

function payable(overrides: Record<string, unknown> = {}) {
  return {
    id: 'payable-1',
    orderId: 'order-1',
    supplierId: 'supplier-1',
    status: PayableStatus.ELIGIBLE,
    amountPaise: 100000,
    shippingAdjustmentPaise: 0,
    deductionPaise: 0,
    deductionNote: null,
    payablePaise: 100000,
    eligibleAt: new Date('2026-12-02T00:00:00Z'),
    order: { orderNumber: 'CL-2612-00001' },
    ...overrides,
  };
}

function buildService(rows: Array<ReturnType<typeof payable>>) {
  const settlements: Array<Record<string, unknown>> = [];
  const updates: Array<Record<string, unknown>> = [];

  const tx = {
    supplierSettlement: {
      create: jest.fn().mockImplementation(({ data }: { data: Record<string, unknown> }) => {
        settlements.push(data);
        return Promise.resolve({ ...data, id: 'settlement-1', paidAt: data.paidAt ?? new Date() });
      }),
    },
    supplierPayable: {
      updateMany: jest.fn().mockImplementation(({ data }: { data: Record<string, unknown> }) => {
        updates.push(data);
        return Promise.resolve({ count: rows.length });
      }),
    },
  };

  const prisma = {
    supplierPayable: {
      findMany: jest.fn().mockResolvedValue(rows),
      findUnique: jest.fn().mockResolvedValue(rows[0] ?? null),
      update: jest.fn().mockImplementation(({ data }: { data: Record<string, unknown> }) => {
        updates.push(data);
        return Promise.resolve({ ...(rows[0] ?? {}), ...data });
      }),
    },
    $transaction: jest.fn().mockImplementation((fn: (c: unknown) => unknown) => fn(tx)),
  } as unknown as PrismaService;

  const audit = { record: jest.fn() } as unknown as AuditService;

  return { service: new PayablesService(prisma, audit), settlements, updates };
}

describe('supplier payables', () => {
  describe('settling', () => {
    it('refuses a payable that is not eligible yet', async () => {
      // The whole point: a dispatched-but-undelivered parcel is not owed for.
      const { service } = buildService([payable({ status: PayableStatus.PENDING })]);

      await expect(
        service.settle({ payableIds: ['payable-1'], reference: 'UTR123' }, ACTOR),
      ).rejects.toThrow(/not eligible yet/i);
    });

    it('says which orders are not eligible, and why', async () => {
      const { service } = buildService([
        payable({ status: PayableStatus.PENDING, order: { orderNumber: 'CL-2612-00009' } }),
      ]);

      await expect(
        service.settle({ payableIds: ['payable-1'], reference: 'UTR123' }, ACTOR),
      ).rejects.toThrow(/CL-2612-00009/);
    });

    it('refuses one that is on hold, and says to release it', async () => {
      const { service } = buildService([
        payable({ status: PayableStatus.ON_HOLD, holdReason: 'damaged' }),
      ]);

      const settling = service.settle({ payableIds: ['payable-1'], reference: 'UTR123' }, ACTOR);

      await expect(settling).rejects.toBeInstanceOf(BadRequestException);
      await expect(settling).rejects.toThrow(/on hold. Release it first/i);
    });

    it('says plainly when one has already been paid', async () => {
      // Distinct from "not eligible yet": otherwise somebody goes hunting for
      // a delivery that already happened.
      const { service } = buildService([payable({ status: PayableStatus.SETTLED })]);

      await expect(
        service.settle({ payableIds: ['payable-1'], reference: 'UTR123' }, ACTOR),
      ).rejects.toThrow(/already been settled/i);
    });

    it('sums the payables itself rather than taking an amount', async () => {
      const { service, settlements } = buildService([
        payable({ id: 'p1', payablePaise: 100000 }),
        payable({ id: 'p2', payablePaise: 250000 }),
      ]);

      await service.settle({ payableIds: ['p1', 'p2'], reference: 'UTR123' }, ACTOR);

      // A settlement whose total disagrees with what it covers is a
      // reconciliation nobody can close.
      expect(settlements[0]).toMatchObject({ amountPaise: 350000, reference: 'UTR123' });
    });

    it('covers one supplier at a time', async () => {
      const { service } = buildService([
        payable({ id: 'p1', supplierId: 'supplier-1' }),
        payable({ id: 'p2', supplierId: 'supplier-2' }),
      ]);

      await expect(
        service.settle({ payableIds: ['p1', 'p2'], reference: 'UTR123' }, ACTOR),
      ).rejects.toThrow(/one supplier at a time/i);
    });

    it('refuses when one of the payables has vanished', async () => {
      const { service } = buildService([payable({ id: 'p1' })]);

      await expect(
        service.settle({ payableIds: ['p1', 'p2'], reference: 'UTR123' }, ACTOR),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('refuses to record a transfer of nothing', async () => {
      const { service } = buildService([payable({ payablePaise: 0 })]);

      await expect(
        service.settle({ payableIds: ['payable-1'], reference: 'UTR123' }, ACTOR),
      ).rejects.toThrow(/nothing to settle/i);
    });

    it('marks the payables settled against the transfer', async () => {
      const { service, updates } = buildService([payable()]);

      await service.settle({ payableIds: ['payable-1'], reference: 'UTR123' }, ACTOR);

      expect(updates[0]).toMatchObject({
        status: PayableStatus.SETTLED,
        settlementId: 'settlement-1',
      });
    });
  });

  describe('adjusting', () => {
    it('recomputes the total rather than nudging it', async () => {
      const { service, updates } = buildService([payable()]);

      await service.adjust(
        'payable-1',
        { deductionPaise: 25000, deductionNote: 'One item damaged' },
        ACTOR,
      );

      expect(updates[0]).toMatchObject({ deductionPaise: 25000, payablePaise: 75000 });
    });

    it('refuses a deduction larger than the payable', async () => {
      const { service } = buildService([payable()]);

      // Otherwise the supplier would owe CAELENS, which this table cannot
      // express and must not pretend to.
      await expect(
        service.adjust('payable-1', { deductionPaise: 200000, deductionNote: 'x' }, ACTOR),
      ).rejects.toThrow(/more than the payable is worth/i);
    });

    it('insists on a reason for a deduction', async () => {
      const { service } = buildService([payable()]);

      await expect(service.adjust('payable-1', { deductionPaise: 5000 }, ACTOR)).rejects.toThrow(
        /say why/i,
      );
    });

    it('refuses to adjust something already paid', async () => {
      const { service } = buildService([payable({ status: PayableStatus.SETTLED })]);

      await expect(
        service.adjust('payable-1', { deductionPaise: 1000, deductionNote: 'x' }, ACTOR),
      ).rejects.toThrow(/settled payable cannot be adjusted/i);
    });

    it('adds a shipping charge to what is owed', async () => {
      const { service, updates } = buildService([payable()]);

      await service.adjust('payable-1', { shippingAdjustmentPaise: 9900 }, ACTOR);

      expect(updates[0]).toMatchObject({ shippingAdjustmentPaise: 9900, payablePaise: 109900 });
    });
  });

  describe('holding', () => {
    it('refuses to hold something already settled', async () => {
      const { service } = buildService([payable({ status: PayableStatus.SETTLED })]);

      await expect(service.hold('payable-1', 'dispute', ACTOR)).rejects.toThrow(
        /already been settled/i,
      );
    });

    it('releases back to eligible when delivery had happened', async () => {
      const { service, updates } = buildService([
        payable({ status: PayableStatus.ON_HOLD, eligibleAt: new Date() }),
      ]);

      await service.release('payable-1', ACTOR);

      expect(updates[0]).toMatchObject({ status: PayableStatus.ELIGIBLE, holdReason: null });
    });

    it('releases back to pending when it had not', async () => {
      const { service, updates } = buildService([
        payable({ status: PayableStatus.ON_HOLD, eligibleAt: null }),
      ]);

      await service.release('payable-1', ACTOR);

      // A hold lifted on an undelivered parcel goes back to waiting, not to
      // payable.
      expect(updates[0]).toMatchObject({ status: PayableStatus.PENDING });
    });

    it('refuses to release something that is not on hold', async () => {
      const { service } = buildService([payable()]);

      await expect(service.release('payable-1', ACTOR)).rejects.toThrow(/not on hold/i);
    });
  });
});

describe('the dispatch transition table', () => {
  it('lets nothing leave a finished dispatch', () => {
    expect(DISPATCH_TRANSITIONS[DispatchStatus.DISPATCHED]).toHaveLength(0);
    expect(DISPATCH_TRANSITIONS[DispatchStatus.REJECTED]).toHaveLength(0);
    expect(DISPATCH_TRANSITIONS[DispatchStatus.CANCELLED]).toHaveLength(0);
  });

  it('only lets a requested dispatch be rejected', () => {
    // A supplier who has already confirmed cannot un-confirm; that is a
    // cancellation, and it needs a person.
    expect(DISPATCH_TRANSITIONS[DispatchStatus.REQUESTED]).toContain(DispatchStatus.REJECTED);
    expect(DISPATCH_TRANSITIONS[DispatchStatus.CONFIRMED]).not.toContain(DispatchStatus.REJECTED);
  });

  it('reaches dispatched only from packed', () => {
    // Stock leaves the catalogue at dispatch, so it must not be reachable by
    // skipping the steps that confirm the goods exist.
    const reaching = Object.values(DispatchStatus).filter((from) =>
      DISPATCH_TRANSITIONS[from].includes(DispatchStatus.DISPATCHED),
    );

    expect(reaching).toEqual([DispatchStatus.PACKED]);
  });
});
