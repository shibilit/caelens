import {
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ProductStatus, ReservationStatus } from '@caelens/database';

import { MailService } from '../mail/mail.service';
import { stockBackMail } from '../mail/templates';
import { PrismaService } from '../prisma/prisma.service';

/** How often to look for sizes that have come back by themselves. */
const SWEEP_MS = 10 * 60_000;
/** The most emails one look sends; the rest go on the next. */
const BATCH = 200;

/**
 * "Email me when it's back."
 *
 * A size comes back in several ways: stock arrives, a return is accepted, an
 * order is cancelled or an unpaid one lets go of what it held. Rather than
 * hook each of those, this looks at what can be bought now, both straight
 * after stock is added and every few minutes.
 */
@Injectable()
export class StockAlertsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(StockAlertsService.name);
  private timer: NodeJS.Timeout | undefined;
  private sending = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly config: ConfigService,
  ) {}

  onModuleInit(): void {
    this.timer = setInterval(() => void this.sendDue(), SWEEP_MS);
    // Waiting for the next look must never keep the process alive.
    this.timer.unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  /** Remembers who wants to know. Asking twice is one request. */
  async request(variantId: string, email: string): Promise<void> {
    const variant = await this.prisma.productVariant.findFirst({
      where: { id: variantId, isActive: true, product: { status: ProductStatus.PUBLISHED } },
      select: { id: true },
    });

    if (!variant) throw new NotFoundException('That size is no longer sold.');

    await this.prisma.stockAlert.upsert({
      where: { variantId_email: { variantId, email } },
      create: { variantId, email },
      // Somebody told once who asks again wants to be told again.
      update: { notifiedAt: null },
    });
  }

  /** Emails everyone waiting for a size that can be bought again. Returns how many. */
  async sendDue(): Promise<number> {
    // Two looks at once would email the same people twice.
    if (this.sending) return 0;
    this.sending = true;

    try {
      return await this.deliver();
    } catch (error) {
      this.logger.error(
        `Back-in-stock emails did not go: ${error instanceof Error ? error.message : String(error)}`,
      );
      return 0;
    } finally {
      this.sending = false;
    }
  }

  private async deliver(): Promise<number> {
    const waiting = await this.prisma.stockAlert.findMany({
      where: {
        notifiedAt: null,
        variant: {
          isActive: true,
          stockQuantity: { gt: 0 },
          product: { status: ProductStatus.PUBLISHED },
        },
      },
      include: { variant: { include: { color: true, product: true } } },
      orderBy: { createdAt: 'asc' },
      take: BATCH,
    });
    if (waiting.length === 0) return 0;

    // On the shelf is not the same as for sale: other orders may hold it all.
    const holds = await this.prisma.inventoryReservation.groupBy({
      by: ['variantId'],
      where: {
        variantId: { in: waiting.map((alert) => alert.variantId) },
        status: ReservationStatus.HELD,
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
      orderBy: { variantId: 'asc' },
      _sum: { quantity: true },
    });
    const held = new Map(holds.map((row) => [row.variantId, row._sum?.quantity ?? 0]));
    const site = this.config.get<string>('SITE_URL', 'http://localhost:3000').replace(/\/$/, '');

    let sent = 0;
    for (const alert of waiting) {
      const { variant } = alert;
      if (variant.stockQuantity - (held.get(variant.id) ?? 0) <= 0) continue;

      const delivered = await this.mail.send({
        to: alert.email,
        ...stockBackMail({
          productName: variant.product.name,
          size: variant.size,
          colorName: variant.color.name,
          productUrl: `${site}/products/${variant.product.slug}`,
        }),
      });

      // Left waiting if the email did not go, to be tried again.
      if (delivered) {
        await this.prisma.stockAlert.update({
          where: { id: alert.id },
          data: { notifiedAt: new Date() },
        });
        sent += 1;
      }
    }

    return sent;
  }
}
