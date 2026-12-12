import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  NewsletterCampaignStatus,
  NewsletterDeliveryStatus,
  NewsletterStatus,
  type NewsletterCampaign,
} from '@caelens/database';
import { setTimeout as sleep } from 'node:timers/promises';

import { AuditService } from '../audit/audit.service';
import { MailService } from '../mail/mail.service';
import { newsletterCampaignMail } from '../mail/templates';
import { PrismaService } from '../prisma/prisma.service';
import type { CampaignDto, CampaignListDto, UpsertCampaignDto } from './dto/campaign.dto';

/** The gap between two sends: the mail provider allows about two a second. */
const SEND_INTERVAL_MS = 600;

interface Actor {
  actorId: string;
  ipAddress: string | null;
}

/**
 * Newsletters, written in the dashboard and mailed to confirmed subscribers.
 *
 * Sending takes longer than a request should, so it happens afterwards, in
 * this process. Every recipient is written down before the first mail goes,
 * and each is ticked off as it is tried: a restart carries on with those left
 * and nobody is mailed twice.
 */
@Injectable()
export class CampaignsService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(CampaignsService.name);
  private readonly running = new Set<string>();
  private stopping = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly mail: MailService,
    private readonly config: ConfigService,
  ) {}

  /** Picks up anything a restart interrupted. */
  async onApplicationBootstrap(): Promise<void> {
    const unfinished = await this.prisma.newsletterCampaign.findMany({
      where: { status: NewsletterCampaignStatus.SENDING },
      select: { id: true },
    });
    for (const { id } of unfinished) void this.deliver(id);
  }

  onModuleDestroy(): void {
    this.stopping = true;
  }

  async list(): Promise<CampaignListDto> {
    const [campaigns, subscriberCount] = await Promise.all([
      this.prisma.newsletterCampaign.findMany({ orderBy: { createdAt: 'desc' }, take: 50 }),
      this.prisma.newsletterSubscriber.count({ where: { status: NewsletterStatus.CONFIRMED } }),
    ]);

    return { items: await this.withCounts(campaigns), subscriberCount };
  }

  async create(input: UpsertCampaignDto, actor: Actor): Promise<CampaignDto> {
    const campaign = await this.prisma.newsletterCampaign.create({
      data: { subject: input.subject, body: input.body, createdById: actor.actorId },
    });
    await this.record('newsletter.campaign_created', campaign.id, actor);
    return this.get(campaign.id);
  }

  async update(id: string, input: UpsertCampaignDto, actor: Actor): Promise<CampaignDto> {
    const changed = await this.prisma.newsletterCampaign.updateMany({
      where: { id, status: NewsletterCampaignStatus.DRAFT },
      data: { subject: input.subject, body: input.body },
    });
    if (changed.count === 0) await this.refuseNonDraft(id);

    await this.record('newsletter.campaign_updated', id, actor);
    return this.get(id);
  }

  async remove(id: string, actor: Actor): Promise<void> {
    // What has been sent stays on record.
    const removed = await this.prisma.newsletterCampaign.deleteMany({
      where: { id, status: NewsletterCampaignStatus.DRAFT },
    });
    if (removed.count === 0) await this.refuseNonDraft(id);

    await this.record('newsletter.campaign_deleted', id, actor);
  }

  /** The draft, mailed to one address so its writer can read it first. */
  async sendTest(id: string, to: string): Promise<void> {
    const campaign = await this.find(id);
    const delivered = await this.mail.send({
      to,
      ...newsletterCampaignMail({
        subject: `[Test] ${campaign.subject}`,
        body: campaign.body,
        unsubscribeUrl: `${this.siteUrl()}/newsletter/unsubscribe`,
      }),
    });
    if (!delivered) throw new BadRequestException('The test email could not be sent.');
  }

  /** Fixes the recipients and starts mailing them. A campaign is sent once. */
  async send(id: string, actor: Actor): Promise<CampaignDto> {
    const recipients = await this.prisma.$transaction(async (tx) => {
      // Claiming the draft first means two presses of "Send" send it once.
      const claimed = await tx.newsletterCampaign.updateMany({
        where: { id, status: NewsletterCampaignStatus.DRAFT },
        data: { status: NewsletterCampaignStatus.SENDING, queuedAt: new Date() },
      });
      if (claimed.count === 0) await this.refuseNonDraft(id);

      const subscribers = await tx.newsletterSubscriber.findMany({
        where: { status: NewsletterStatus.CONFIRMED },
        select: { id: true },
      });
      if (subscribers.length === 0) {
        throw new BadRequestException('Nobody has confirmed a subscription yet.');
      }

      await tx.newsletterDelivery.createMany({
        data: subscribers.map((subscriber) => ({ campaignId: id, subscriberId: subscriber.id })),
      });
      return subscribers.length;
    });

    await this.record('newsletter.campaign_sent', id, actor, { recipients });
    void this.deliver(id);
    return this.get(id);
  }

  /** Tries again for those the provider refused or could not be reached for. */
  async retryFailed(id: string, actor: Actor): Promise<CampaignDto> {
    const retried = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.newsletterDelivery.updateMany({
        where: { campaignId: id, status: NewsletterDeliveryStatus.FAILED },
        data: { status: NewsletterDeliveryStatus.PENDING },
      });
      if (count === 0) throw new BadRequestException('Nothing to retry.');

      // Only once it has finished: a queue still running will reach them.
      const reopened = await tx.newsletterCampaign.updateMany({
        where: { id, status: NewsletterCampaignStatus.SENT },
        data: { status: NewsletterCampaignStatus.SENDING, sentAt: null },
      });
      if (reopened.count === 0) throw new ConflictException('This campaign is still sending.');

      return count;
    });

    await this.record('newsletter.campaign_retried', id, actor, { recipients: retried });
    void this.deliver(id);
    return this.get(id);
  }

  // -------------------------------------------------------------------------

  private async deliver(id: string): Promise<void> {
    if (this.running.has(id)) return;
    this.running.add(id);

    try {
      const campaign = await this.find(id);

      while (!this.stopping) {
        // One at a time, read just before mailing: someone who unsubscribes
        // while the queue is running must not get it.
        const next = await this.prisma.newsletterDelivery.findFirst({
          where: { campaignId: id, status: NewsletterDeliveryStatus.PENDING },
          orderBy: { id: 'asc' },
          include: { subscriber: true },
        });
        if (!next) break;

        let status: NewsletterDeliveryStatus = NewsletterDeliveryStatus.SKIPPED;
        if (next.subscriber.status === NewsletterStatus.CONFIRMED) {
          const token = encodeURIComponent(next.subscriber.unsubscribeToken);
          const unsubscribeUrl = `${this.siteUrl()}/newsletter/unsubscribe?token=${token}`;
          const delivered = await this.mail.send({
            to: next.subscriber.email,
            ...newsletterCampaignMail({
              subject: campaign.subject,
              body: campaign.body,
              unsubscribeUrl,
            }),
            headers: this.unsubscribeHeaders(token, unsubscribeUrl),
            idempotencyKey: `newsletter:${id}:${next.subscriberId}`,
          });
          status = delivered ? NewsletterDeliveryStatus.SENT : NewsletterDeliveryStatus.FAILED;
          if (this.mail.delivers) await sleep(SEND_INTERVAL_MS);
        }

        // updateMany: the subscriber may have been erased a moment ago.
        await this.prisma.newsletterDelivery.updateMany({
          where: { id: next.id },
          data: {
            status,
            sentAt: status === NewsletterDeliveryStatus.SENT ? new Date() : null,
          },
        });
      }

      if (!this.stopping) {
        await this.prisma.newsletterCampaign.updateMany({
          where: { id, status: NewsletterCampaignStatus.SENDING },
          data: { status: NewsletterCampaignStatus.SENT, sentAt: new Date() },
        });
      }
    } catch (error) {
      // It stays SENDING and is picked up again at the next start.
      this.logger.error(
        `Sending campaign ${id} stopped: ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      this.running.delete(id);
    }
  }

  /**
   * Lets a mail program offer its own "unsubscribe" button. With a public API
   * address it can do it in one press (RFC 8058); without one it opens the
   * unsubscribe page.
   */
  private unsubscribeHeaders(token: string, pageUrl: string): Record<string, string> {
    const api = this.config.get<string>('API_PUBLIC_URL')?.replace(/\/$/, '');
    if (!api?.startsWith('https://')) return { 'List-Unsubscribe': `<${pageUrl}>` };

    const prefix = this.config.get<string>('API_GLOBAL_PREFIX', 'api/v1');
    return {
      'List-Unsubscribe': `<${api}/${prefix}/newsletter/one-click?token=${token}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    };
  }

  private async find(id: string): Promise<NewsletterCampaign> {
    const campaign = await this.prisma.newsletterCampaign.findUnique({ where: { id } });
    if (!campaign) throw new NotFoundException('Campaign not found');
    return campaign;
  }

  private async get(id: string): Promise<CampaignDto> {
    const [dto] = await this.withCounts([await this.find(id)]);
    return dto!;
  }

  private async refuseNonDraft(id: string): Promise<never> {
    await this.find(id);
    throw new ConflictException('This campaign has already been sent and cannot be changed.');
  }

  private async withCounts(campaigns: NewsletterCampaign[]): Promise<CampaignDto[]> {
    const rows = await this.prisma.newsletterDelivery.groupBy({
      by: ['campaignId', 'status'],
      where: { campaignId: { in: campaigns.map((campaign) => campaign.id) } },
      _count: { _all: true },
    });

    return campaigns.map((campaign) => {
      const mine = rows.filter((row) => row.campaignId === campaign.id);
      const count = (status: NewsletterDeliveryStatus) =>
        mine.find((row) => row.status === status)?._count._all ?? 0;

      return {
        id: campaign.id,
        subject: campaign.subject,
        body: campaign.body,
        status: campaign.status,
        createdAt: campaign.createdAt.toISOString(),
        sentAt: campaign.sentAt?.toISOString() ?? null,
        recipientCount: mine.reduce((total, row) => total + row._count._all, 0),
        sentCount: count(NewsletterDeliveryStatus.SENT),
        failedCount: count(NewsletterDeliveryStatus.FAILED),
        skippedCount: count(NewsletterDeliveryStatus.SKIPPED),
      };
    });
  }

  private async record(
    action: string,
    entityId: string,
    actor: Actor,
    metadata?: Record<string, number>,
  ): Promise<void> {
    await this.audit.record({
      actorId: actor.actorId,
      action,
      entityType: 'newsletter_campaign',
      entityId,
      ...(metadata ? { metadata } : {}),
      ipAddress: actor.ipAddress,
    });
  }

  private siteUrl(): string {
    return this.config.get<string>('SITE_URL', 'http://localhost:3000').replace(/\/$/, '');
  }
}
