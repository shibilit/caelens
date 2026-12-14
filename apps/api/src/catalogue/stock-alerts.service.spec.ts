import type { ConfigService } from '@nestjs/config';

import type { MailService, OutgoingMail } from '../mail/mail.service';
import type { PrismaService } from '../prisma/prisma.service';
import { StockAlertsService } from './stock-alerts.service';

/**
 * Who is told a size is back, and who is not.
 *
 * The mistakes that matter are telling somebody about a piece that other
 * orders are still holding, and marking them told when nothing was sent.
 */

function waiting(id: string, variantId: string, stockQuantity: number) {
  return {
    id,
    email: `${id}@example.test`,
    variantId,
    variant: {
      id: variantId,
      size: 'M',
      stockQuantity,
      color: { name: 'Olive' },
      product: { name: 'Linen Shirt', slug: 'linen-shirt' },
    },
  };
}

function build(options: { held?: Record<string, number>; delivers?: boolean } = {}) {
  const update = jest.fn().mockResolvedValue({});
  const send = jest.fn().mockResolvedValue(options.delivers ?? true);
  const prisma = {
    stockAlert: {
      findMany: jest.fn().mockResolvedValue([waiting('a', 'v1', 3), waiting('b', 'v2', 1)]),
      update,
    },
    inventoryReservation: {
      groupBy: jest.fn().mockResolvedValue(
        Object.entries(options.held ?? {}).map(([variantId, quantity]) => ({
          variantId,
          _sum: { quantity },
        })),
      ),
    },
  } as unknown as PrismaService;

  /** What the nth email said. */
  const sentMail = (n: number) => (send.mock.calls as Array<[OutgoingMail]>)[n]![0];

  const service = new StockAlertsService(
    prisma,
    { send } as unknown as MailService,
    { get: () => 'https://caelens.com' } as unknown as ConfigService,
  );

  return { service, send, sentMail, update };
}

describe('StockAlertsService', () => {
  it('emails everyone waiting for something that can be bought, once', async () => {
    const { service, send, sentMail, update } = build();

    await expect(service.sendDue()).resolves.toBe(2);

    expect(send).toHaveBeenCalledTimes(2);
    expect(sentMail(0).text).toContain('https://caelens.com/products/linen-shirt');
    expect(update).toHaveBeenCalledTimes(2);
  });

  it('says nothing while other orders hold every piece', async () => {
    const { service, send, sentMail } = build({ held: { v2: 1 } });

    await expect(service.sendDue()).resolves.toBe(1);

    expect(send).toHaveBeenCalledTimes(1);
    expect(sentMail(0).to).toBe('a@example.test');
  });

  it('keeps somebody waiting when the email did not go', async () => {
    const { service, update } = build({ delivers: false });

    await expect(service.sendDue()).resolves.toBe(0);

    expect(update).not.toHaveBeenCalled();
  });
});
