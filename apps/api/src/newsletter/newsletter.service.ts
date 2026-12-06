import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NewsletterStatus, Prisma, type NewsletterSubscriber } from '@caelens/database';
import type { PaginatedResult } from '@caelens/shared';
import { createHash, randomBytes } from 'node:crypto';

import { AuditService } from '../audit/audit.service';
import { MailService } from '../mail/mail.service';
import { newsletterConfirmMail } from '../mail/templates';
import { PrismaService } from '../prisma/prisma.service';
import type { SubscriberCountsDto, SubscriberDto, SubscriberQueryDto } from './dto/newsletter.dto';

/** How long the emailed confirmation link works. */
export const CONFIRM_TTL_MS = 48 * 60 * 60 * 1000;

/**
 * The least time between two confirmation emails to one address. Typing
 * someone else's address into the form is free, so without this the form
 * is a way to fill their inbox.
 */
export const RESEND_COOLDOWN_MS = 10 * 60 * 1000;

interface RequestContext {
  ipAddress: string | null;
}

interface ActorContext {
  actorId: string;
  ipAddress: string | null;
}

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const newToken = () => randomBytes(32).toString('base64url');

/**
 * The newsletter's list, kept by double opt-in.
 *
 * An address typed into a form proves nothing about who owns it, so it is
 * only PENDING until its owner follows the link we email, and only CONFIRMED
 * addresses are ever mailed. Leaving is one click and needs no account.
 */
@Injectable()
export class NewsletterService {
  private readonly logger = new Logger(NewsletterService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly mail: MailService,
    private readonly config: ConfigService,
  ) {}

  // -------------------------------------------------------------------------
  // Visitors
  // -------------------------------------------------------------------------

  /**
   * Asks for a subscription and emails a confirmation link.
   *
   * Resolves the same way whatever happens — new, already subscribed, or
   * mailed a moment ago — so the form cannot be used to learn who is on the
   * list.
   */
  async subscribe(email: string, context: RequestContext, now = new Date()): Promise<void> {
    const existing = await this.prisma.newsletterSubscriber.findUnique({ where: { email } });

    if (existing?.status === NewsletterStatus.CONFIRMED) return;

    if (
      existing?.status === NewsletterStatus.PENDING &&
      existing.confirmationSentAt &&
      now.getTime() - existing.confirmationSentAt.getTime() < RESEND_COOLDOWN_MS
    ) {
      return;
    }

    const token = newToken();
    const fresh = {
      status: NewsletterStatus.PENDING,
      confirmTokenHash: hashToken(token),
      confirmTokenExpiresAt: new Date(now.getTime() + CONFIRM_TTL_MS),
      confirmationSentAt: now,
      // Someone who left and is asking again has to confirm again.
      confirmedAt: null,
      unsubscribedAt: null,
    };

    let subscriber: NewsletterSubscriber;
    try {
      subscriber = existing
        ? await this.prisma.newsletterSubscriber.update({ where: { id: existing.id }, data: fresh })
        : await this.prisma.newsletterSubscriber.create({
            data: { email, ...fresh, unsubscribeToken: newToken() },
          });
    } catch (error) {
      // Two sign-ups for one new address at the same moment: the other one
      // is mailing it.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return;
      throw error;
    }

    await this.audit.record({
      action: existing ? 'newsletter.resubscribe_requested' : 'newsletter.subscribe_requested',
      entityType: 'newsletter_subscriber',
      entityId: subscriber.id,
      ipAddress: context.ipAddress,
    });

    const delivered = await this.mail.send({
      to: email,
      ...newsletterConfirmMail({
        confirmUrl: `${this.siteUrl()}/newsletter/confirm?token=${encodeURIComponent(token)}`,
        expiresInHours: CONFIRM_TTL_MS / 3_600_000,
      }),
    });
    if (!delivered) this.logger.warn(`Newsletter confirmation for ${subscriber.id} was not sent`);
  }

  /** Completes the opt-in. The link works once. */
  async confirm(token: string, context: RequestContext, now = new Date()): Promise<void> {
    const subscriber = await this.prisma.newsletterSubscriber.findUnique({
      where: { confirmTokenHash: hashToken(token) },
    });

    if (
      !subscriber ||
      subscriber.status !== NewsletterStatus.PENDING ||
      !subscriber.confirmTokenExpiresAt ||
      subscriber.confirmTokenExpiresAt <= now
    ) {
      throw new BadRequestException(
        'This confirmation link has already been used or has expired. Sign up again to get a new one.',
      );
    }

    await this.prisma.newsletterSubscriber.update({
      where: { id: subscriber.id },
      data: {
        status: NewsletterStatus.CONFIRMED,
        confirmedAt: now,
        confirmTokenHash: null,
        confirmTokenExpiresAt: null,
      },
    });

    await this.audit.record({
      action: 'newsletter.confirmed',
      entityType: 'newsletter_subscriber',
      entityId: subscriber.id,
      ipAddress: context.ipAddress,
    });
  }

  /** Leaves the list. Safe to repeat. */
  async unsubscribe(token: string, context: RequestContext, now = new Date()): Promise<void> {
    const subscriber = await this.prisma.newsletterSubscriber.findUnique({
      where: { unsubscribeToken: token },
    });

    if (!subscriber) {
      throw new BadRequestException('This unsubscribe link is not valid.');
    }
    if (subscriber.status === NewsletterStatus.UNSUBSCRIBED) return;

    await this.prisma.newsletterSubscriber.update({
      where: { id: subscriber.id },
      data: {
        status: NewsletterStatus.UNSUBSCRIBED,
        unsubscribedAt: now,
        confirmTokenHash: null,
        confirmTokenExpiresAt: null,
      },
    });

    await this.audit.record({
      action: 'newsletter.unsubscribed',
      entityType: 'newsletter_subscriber',
      entityId: subscriber.id,
      ipAddress: context.ipAddress,
    });
  }

  // -------------------------------------------------------------------------
  // The dashboard
  // -------------------------------------------------------------------------

  async list(
    query: SubscriberQueryDto,
  ): Promise<PaginatedResult<SubscriberDto> & { counts: SubscriberCountsDto }> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;

    const where: Prisma.NewsletterSubscriberWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.q ? { email: { contains: query.q, mode: 'insensitive' } } : {}),
    };

    const [rows, totalItems, byStatus] = await Promise.all([
      this.prisma.newsletterSubscriber.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.newsletterSubscriber.count({ where }),
      this.prisma.newsletterSubscriber.groupBy({ by: ['status'], _count: { _all: true } }),
    ]);

    const count = (status: NewsletterStatus) =>
      byStatus.find((row) => row.status === status)?._count._all ?? 0;
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));

    return {
      items: rows.map(toSubscriberDto),
      meta: { page, pageSize, totalItems, totalPages, hasNextPage: page < totalPages },
      counts: {
        confirmed: count(NewsletterStatus.CONFIRMED),
        pending: count(NewsletterStatus.PENDING),
        unsubscribed: count(NewsletterStatus.UNSUBSCRIBED),
      },
    };
  }

  /**
   * Confirmed subscribers as CSV — the only people the shop may mail.
   *
   * Each row carries that person's own unsubscribe link, for the mail-merge
   * tool that sends the campaign to put in every message. Anyone sending
   * marketing mail has to offer one.
   */
  async exportConfirmed(actor: ActorContext): Promise<string> {
    const rows = await this.prisma.newsletterSubscriber.findMany({
      where: { status: NewsletterStatus.CONFIRMED },
      orderBy: { confirmedAt: 'asc' },
      select: { email: true, confirmedAt: true, source: true, unsubscribeToken: true },
    });

    await this.audit.record({
      actorId: actor.actorId,
      action: 'newsletter.exported',
      entityType: 'newsletter_subscriber',
      metadata: { count: rows.length },
      ipAddress: actor.ipAddress,
    });

    const site = this.siteUrl();

    return [
      'email,confirmed_at,source,unsubscribe_url',
      ...rows.map((row) =>
        [
          row.email,
          row.confirmedAt?.toISOString() ?? '',
          row.source,
          `${site}/newsletter/unsubscribe?token=${encodeURIComponent(row.unsubscribeToken)}`,
        ]
          .map(csvCell)
          .join(','),
      ),
    ].join('\r\n');
  }

  /** Erases a subscriber entirely, for someone who asks to be forgotten. */
  async remove(id: string, actor: ActorContext): Promise<void> {
    const found = await this.prisma.newsletterSubscriber.findUnique({ where: { id } });
    if (!found) throw new NotFoundException('Subscriber not found');

    await this.prisma.newsletterSubscriber.delete({ where: { id } });

    // The address itself is not copied into the log.
    await this.audit.record({
      actorId: actor.actorId,
      action: 'newsletter.subscriber_deleted',
      entityType: 'newsletter_subscriber',
      entityId: id,
      metadata: { status: found.status },
      ipAddress: actor.ipAddress,
    });
  }

  private siteUrl(): string {
    return this.config.get<string>('SITE_URL', 'http://localhost:3000').replace(/\/$/, '');
  }
}

/**
 * A CSV cell, quoted, and defanged if a spreadsheet would read it as a
 * formula: an address can legally start with `=`, and this file is opened in
 * Excel.
 */
function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

function toSubscriberDto(row: NewsletterSubscriber): SubscriberDto {
  return {
    id: row.id,
    email: row.email,
    status: row.status,
    source: row.source,
    createdAt: row.createdAt.toISOString(),
    confirmedAt: row.confirmedAt?.toISOString() ?? null,
    unsubscribedAt: row.unsubscribedAt?.toISOString() ?? null,
  };
}
