import { BadRequestException } from '@nestjs/common';
import { OrderStatus, PaymentMethod, PaymentStatus } from '@caelens/database';

import { ALLOWED_TRANSITIONS, CUSTOMER_CANCELLABLE, OrdersService } from './orders.service';
import type { CheckoutService } from './checkout.service';
import type { ReservationsService } from './reservations.service';
import type { AddressesService } from '../addresses/addresses.service';
import type { ConfigService } from '@nestjs/config';

import type { CouponsService } from '../coupons/coupons.service';
import type { AuditService } from '../audit/audit.service';
import type { MailService } from '../mail/mail.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { ShippingService } from '../shipping/shipping.service';

/**
 * The rules about what may happen to an order.
 *
 * These matter because every one of them protects either money or stock: an
 * order that can be marked paid by hand, dispatched twice, or cancelled after
 * the parcel has gone is a loss that only shows up at reconciliation.
 */

function order(overrides: Record<string, unknown> = {}) {
  return {
    id: 'order-1',
    orderNumber: 'CL-2612-00001',
    status: OrderStatus.CONFIRMED,
    paymentStatus: PaymentStatus.PENDING,
    paymentMethod: PaymentMethod.COD,
    totalPaise: 302900,
    paidPaise: 0,
    confirmedAt: new Date('2026-12-02T06:00:00Z'),
    ...overrides,
  };
}

function buildService(current: ReturnType<typeof order> | null) {
  const commit = jest.fn().mockResolvedValue(undefined);
  const release = jest.fn().mockResolvedValue(undefined);
  const events: Array<Record<string, unknown>> = [];
  const updates: Array<Record<string, unknown>> = [];

  const tx = {
    // The per-order lock. Nothing to wait for in a test with one caller.
    $executeRaw: jest.fn().mockResolvedValue(0),
    order: {
      findUnique: jest.fn().mockResolvedValue(current),
      findUniqueOrThrow: jest.fn().mockImplementation(() =>
        Promise.resolve({
          ...order(),
          ...current,
          ...Object.assign({}, ...updates),
          items: [],
          events: [],
          shipFullName: 'Test',
          shipPhone: '9876543210',
          shipLine1: '1 Road',
          shipLine2: null,
          shipLandmark: null,
          shipCity: 'Bengaluru',
          shipState: 'Karnataka',
          shipPostalCode: '560025',
          shipCountry: 'IN',
          subtotalPaise: 299000,
          discountPaise: 0,
          shippingPaise: 0,
          codFeePaise: 3900,
          taxPaise: 0,
          currency: 'INR',
          contactEmail: 'a@b.com',
          contactPhone: '9876543210',
          estimatedMinDays: 2,
          estimatedMaxDays: 4,
          customerNote: null,
          cancellationReason: null,
          placedAt: new Date('2026-12-02T06:00:00Z'),
          cancelledAt: null,
        }),
      ),
      update: jest.fn().mockImplementation(({ data }: { data: Record<string, unknown> }) => {
        updates.push(data);
        return Promise.resolve({ ...order(), ...current, ...data });
      }),
    },
    orderEvent: {
      create: jest.fn().mockImplementation(({ data }: { data: Record<string, unknown> }) => {
        events.push(data);
        return Promise.resolve(data);
      }),
    },
  };

  const prisma = {
    $transaction: jest.fn().mockImplementation((fn: (client: unknown) => unknown) => fn(tx)),
    order: {
      findUnique: jest.fn().mockResolvedValue(current),
      findFirst: jest.fn().mockResolvedValue(current),
    },
  } as unknown as PrismaService;

  const service = new OrdersService(
    prisma,
    {} as CheckoutService,
    { commit, release } as unknown as ReservationsService,
    {} as AddressesService,
    {} as ShippingService,
    { record: jest.fn() } as unknown as AuditService,
    { send: jest.fn().mockResolvedValue(true) } as unknown as MailService,
    { get: jest.fn((_key: string, fallback?: unknown) => fallback) } as unknown as ConfigService,
    {} as CouponsService,
  );

  return { service, commit, release, events, updates };
}

const ACTOR = { actorId: 'staff-1', ipAddress: null };

describe('the order lifecycle', () => {
  describe('the transition table', () => {
    it('lets nothing leave a finished order', () => {
      expect(ALLOWED_TRANSITIONS[OrderStatus.DELIVERED]).toHaveLength(0);
      expect(ALLOWED_TRANSITIONS[OrderStatus.CANCELLED]).toHaveLength(0);
      expect(ALLOWED_TRANSITIONS[OrderStatus.RETURNED]).toHaveLength(0);
    });

    it('allows cancellation right up to dispatch, and not after', () => {
      for (const status of [OrderStatus.PENDING, OrderStatus.CONFIRMED, OrderStatus.PROCESSING]) {
        expect(ALLOWED_TRANSITIONS[status]).toContain(OrderStatus.CANCELLED);
      }

      // The parcel has gone; stopping it is a return, which M7 handles.
      expect(ALLOWED_TRANSITIONS[OrderStatus.DISPATCHED]).not.toContain(OrderStatus.CANCELLED);
    });

    it('never reaches RETURNED by a plain status change', () => {
      // A return has to restock and refund. Letting the status move on its own
      // would leave an order claiming to be returned with the money collected
      // and the stock still gone.
      for (const from of Object.values(OrderStatus)) {
        expect(ALLOWED_TRANSITIONS[from]).not.toContain(OrderStatus.RETURNED);
      }
    });

    it('agrees with what the customer is told they can cancel', () => {
      for (const status of CUSTOMER_CANCELLABLE) {
        expect(ALLOWED_TRANSITIONS[status]).toContain(OrderStatus.CANCELLED);
      }
    });
  });

  describe('moving an order along', () => {
    it('refuses a jump the table does not allow', async () => {
      const { service } = buildService(order({ status: OrderStatus.PENDING }));

      await expect(
        service.updateStatus('order-1', OrderStatus.DELIVERED, undefined, ACTOR),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('refuses to repeat the status it is already in', async () => {
      const { service } = buildService(order({ status: OrderStatus.PROCESSING }));

      await expect(
        service.updateStatus('order-1', OrderStatus.PROCESSING, undefined, ACTOR),
      ).rejects.toThrow(/already processing/i);
    });

    it('explains that returns are not a status change', async () => {
      const { service } = buildService(order({ status: OrderStatus.DELIVERED }));

      await expect(
        service.updateStatus('order-1', OrderStatus.RETURNED, undefined, ACTOR),
      ).rejects.toThrow(/returns workflow/i);
    });

    it('commits stock at dispatch, and only at dispatch', async () => {
      const dispatching = buildService(order({ status: OrderStatus.PROCESSING }));
      await dispatching.service.updateStatus('order-1', OrderStatus.DISPATCHED, undefined, ACTOR);
      expect(dispatching.commit).toHaveBeenCalledTimes(1);

      const processing = buildService(order({ status: OrderStatus.CONFIRMED }));
      await processing.service.updateStatus('order-1', OrderStatus.PROCESSING, undefined, ACTOR);
      expect(processing.commit).not.toHaveBeenCalled();
    });

    it('records the move on the order timeline', async () => {
      const { service, events } = buildService(order({ status: OrderStatus.CONFIRMED }));

      await service.updateStatus('order-1', OrderStatus.PROCESSING, 'Sent to the supplier', ACTOR);

      expect(events[0]).toMatchObject({
        fromStatus: OrderStatus.CONFIRMED,
        toStatus: OrderStatus.PROCESSING,
        message: 'Sent to the supplier',
      });
    });
  });

  describe('cancelling', () => {
    it('gives the stock back', async () => {
      const { service, release } = buildService(order({ status: OrderStatus.CONFIRMED }));

      await service.cancelAsStaff('order-1', 'Out of stock at the supplier', ACTOR);

      expect(release).toHaveBeenCalledWith(
        expect.anything(),
        'order-1',
        'Out of stock at the supplier',
      );
    });

    it('refuses once the parcel has gone', async () => {
      const { service, release } = buildService(order({ status: OrderStatus.DISPATCHED }));

      await expect(service.cancelAsStaff('order-1', undefined, ACTOR)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(release).not.toHaveBeenCalled();
    });

    it('is refused to a customer whose order is already being prepared', async () => {
      const { service } = buildService(order({ status: OrderStatus.PROCESSING }));

      await expect(service.cancelAsCustomer('user-1', 'CL-2612-00001', undefined)).rejects.toThrow(
        /already on its way/i,
      );
    });
  });

  describe('recording payment', () => {
    it('will not mark a prepaid order paid by hand', async () => {
      const { service } = buildService(order({ paymentMethod: PaymentMethod.PREPAID }));

      // PRD §7.1: only a verified gateway event may do this. A dashboard
      // button that overrides it is a button for marking unpaid orders paid.
      await expect(
        service.recordCodCollection('order-1', 302900, undefined, ACTOR),
      ).rejects.toThrow(/payment gateway/i);
    });

    it('refuses more than the order is worth', async () => {
      const { service } = buildService(order());

      await expect(
        service.recordCodCollection('order-1', 400000, undefined, ACTOR),
      ).rejects.toThrow(/more than the order total/i);
    });

    it('marks a fully collected order paid', async () => {
      const { service, updates } = buildService(order());

      await service.recordCodCollection('order-1', 302900, undefined, ACTOR);

      expect(updates[0]).toMatchObject({
        paidPaise: 302900,
        paymentStatus: PaymentStatus.PAID,
      });
    });

    it('leaves a short collection unpaid rather than calling it settled', async () => {
      const { service, updates } = buildService(order());

      await service.recordCodCollection('order-1', 200000, undefined, ACTOR);

      // The courier handed over less than the order is worth. Someone has to
      // look at that, so it must not read as closed.
      expect(updates[0]).toMatchObject({
        paidPaise: 200000,
        paymentStatus: PaymentStatus.PENDING,
      });
    });

    it('will not collect twice', async () => {
      const { service } = buildService(order({ paymentStatus: PaymentStatus.PAID }));

      await expect(
        service.recordCodCollection('order-1', 302900, undefined, ACTOR),
      ).rejects.toThrow(/already recorded as paid/i);
    });
  });
});
