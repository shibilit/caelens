import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { ShippingZone } from '@caelens/database';

import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import type { UpsertShippingZoneDto } from './dto/shipping.dto';

interface ActorContext {
  actorId: string;
  ipAddress?: string | null;
}

/** Indian PIN codes: six digits, never starting with zero. */
export const PIN_CODE = /^[1-9][0-9]{5}$/;

export interface DeliveryQuote {
  /** False when no zone covers this PIN code and there is no catch-all. */
  serviceable: boolean;
  zoneId: string | null;
  zoneName: string | null;
  /** Paise, before any free-delivery threshold. */
  feePaise: number;
  freeAbovePaise: number | null;
  codAvailable: boolean;
  codFeePaise: number;
  /** Null where cash on delivery has no upper limit. */
  codMaxPaise: number | null;
  minDays: number;
  maxDays: number;
  /** Null where express is not offered. */
  express: ExpressTerms | null;
}

export interface ExpressTerms {
  /** Paise, on top of the standard charge. */
  extraPaise: number;
  minDays: number;
  maxDays: number;
}

/** A zone's express terms, which the database holds as all three or none. */
function expressOf(zone: ShippingZone): ExpressTerms | null {
  const { expressExtraPaise, expressMinDays, expressMaxDays } = zone;

  return expressExtraPaise !== null && expressMinDays !== null && expressMaxDays !== null
    ? { extraPaise: expressExtraPaise, minDays: expressMinDays, maxDays: expressMaxDays }
    : null;
}

const UNSERVICEABLE: DeliveryQuote = {
  serviceable: false,
  zoneId: null,
  zoneName: null,
  feePaise: 0,
  freeAbovePaise: null,
  codAvailable: false,
  codFeePaise: 0,
  codMaxPaise: null,
  minDays: 0,
  maxDays: 0,
  express: null,
};

/**
 * What it costs to deliver somewhere, and whether COD is offered there.
 *
 * Rates are rows, not code (PRD §6.3): the supplier books the courier at
 * launch and the real figures are whatever was negotiated, so they have to be
 * editable without a deploy.
 */
@Injectable()
export class ShippingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /**
   * The zone covering a PIN code.
   *
   * The longest matching prefix wins, so a specific zone always beats a
   * broader one — "560" for Bangalore city beats "56" for Karnataka, whatever
   * order the rows happen to be in. The zone marked default catches anything
   * unmatched; with no default, the address is simply not served.
   */
  async quote(postalCode: string): Promise<DeliveryQuote> {
    if (!PIN_CODE.test(postalCode)) {
      throw new BadRequestException('Enter a six-digit PIN code.');
    }

    const zones = await this.prisma.shippingZone.findMany({ where: { isActive: true } });

    let best: ShippingZone | null = null;
    let bestLength = -1;

    for (const zone of zones) {
      for (const prefix of zone.pincodePrefixes) {
        if (postalCode.startsWith(prefix) && prefix.length > bestLength) {
          best = zone;
          bestLength = prefix.length;
        }
      }
    }

    best ??= zones.find((zone) => zone.isDefault) ?? null;

    if (!best) return UNSERVICEABLE;

    return {
      serviceable: true,
      zoneId: best.id,
      zoneName: best.name,
      feePaise: best.feePaise,
      freeAbovePaise: best.freeAbovePaise,
      codAvailable: best.codAvailable,
      codFeePaise: best.codFeePaise,
      codMaxPaise: best.codMaxPaise,
      minDays: best.minDays,
      maxDays: best.maxDays,
      express: expressOf(best),
    };
  }

  /**
   * The delivery terms a shopper can read before checking out.
   *
   * What the shipping policy page shows, so the policy is generated from the
   * same rows checkout charges by rather than restated by hand and left to
   * drift. Prefixes are left out: they are an implementation detail, and the
   * PIN-code check at checkout is the answer for any one address.
   */
  async publicZones() {
    const zones = await this.prisma.shippingZone.findMany({
      where: { isActive: true },
      orderBy: [{ isDefault: 'asc' }, { feePaise: 'asc' }],
    });

    return zones.map((zone) => ({
      name: zone.name,
      feePaise: zone.feePaise,
      freeAbovePaise: zone.freeAbovePaise,
      codAvailable: zone.codAvailable,
      codFeePaise: zone.codFeePaise,
      codMaxPaise: zone.codMaxPaise,
      minDays: zone.minDays,
      maxDays: zone.maxDays,
      express: expressOf(zone),
      isDefault: zone.isDefault,
    }));
  }

  // -------------------------------------------------------------------------
  // Dashboard
  // -------------------------------------------------------------------------

  async list(): Promise<ShippingZone[]> {
    return this.prisma.shippingZone.findMany({
      orderBy: [{ isDefault: 'asc' }, { name: 'asc' }],
    });
  }

  async create(dto: UpsertShippingZoneDto, actor: ActorContext): Promise<ShippingZone> {
    this.assertSaneRange(dto);

    const zone = await this.prisma.$transaction(async (tx) => {
      // Only one zone may be the catch-all, enforced by a partial unique
      // index. Clearing the old one here turns what would be a constraint
      // error into the thing the administrator plainly meant.
      if (dto.isDefault) {
        await tx.shippingZone.updateMany({
          where: { isDefault: true },
          data: { isDefault: false },
        });
      }

      return tx.shippingZone.create({ data: this.writableFields(dto) });
    });

    await this.audit.record({
      actorId: actor.actorId,
      action: 'shipping.zone_created',
      entityType: 'shipping_zone',
      entityId: zone.id,
      metadata: { name: zone.name, feePaise: zone.feePaise },
      ipAddress: actor.ipAddress,
    });

    return zone;
  }

  async update(id: string, dto: UpsertShippingZoneDto, actor: ActorContext): Promise<ShippingZone> {
    this.assertSaneRange(dto);

    const existing = await this.prisma.shippingZone.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Delivery zone not found');

    if (existing.isDefault && dto.isDefault === false) {
      throw new BadRequestException(
        'Make another zone the default first — one zone must catch PIN codes the others do not.',
      );
    }

    const zone = await this.prisma.$transaction(async (tx) => {
      if (dto.isDefault) {
        await tx.shippingZone.updateMany({
          where: { isDefault: true, id: { not: id } },
          data: { isDefault: false },
        });
      }

      return tx.shippingZone.update({ where: { id }, data: this.writableFields(dto) });
    });

    await this.audit.record({
      actorId: actor.actorId,
      action: 'shipping.zone_updated',
      entityType: 'shipping_zone',
      entityId: id,
      metadata: { name: zone.name, feePaise: zone.feePaise },
      ipAddress: actor.ipAddress,
    });

    return zone;
  }

  /**
   * Removes a zone, unless it is the catch-all.
   *
   * Deleting the default would leave PIN codes nothing to match, and checkout
   * would start telling people their address is not served.
   */
  async remove(id: string, actor: ActorContext): Promise<void> {
    const zone = await this.prisma.shippingZone.findUnique({
      where: { id },
      include: { _count: { select: { orders: true } } },
    });

    if (!zone) throw new NotFoundException('Delivery zone not found');

    if (zone.isDefault) {
      throw new BadRequestException(
        'This is the default zone. Make another zone the default before removing it.',
      );
    }

    // An order points at the zone it was quoted under. Deactivate rather than
    // delete so that record survives.
    if (zone._count.orders > 0) {
      await this.prisma.shippingZone.update({ where: { id }, data: { isActive: false } });
    } else {
      await this.prisma.shippingZone.delete({ where: { id } });
    }

    await this.audit.record({
      actorId: actor.actorId,
      action: zone._count.orders > 0 ? 'shipping.zone_deactivated' : 'shipping.zone_deleted',
      entityType: 'shipping_zone',
      entityId: id,
      metadata: { name: zone.name },
      ipAddress: actor.ipAddress,
    });
  }

  // -------------------------------------------------------------------------

  private assertSaneRange(dto: UpsertShippingZoneDto): void {
    const minDays = dto.minDays ?? 3;
    const maxDays = dto.maxDays ?? 7;

    if (maxDays < minDays) {
      throw new BadRequestException('The latest delivery day cannot come before the earliest.');
    }

    if (dto.expressExtraPaise === undefined || dto.expressExtraPaise === null) return;

    const { expressMinDays, expressMaxDays } = dto;

    if (typeof expressMinDays !== 'number' || typeof expressMaxDays !== 'number') {
      throw new BadRequestException('Say how many days express delivery takes.');
    }

    if (expressMaxDays < expressMinDays) {
      throw new BadRequestException('The latest express day cannot come before the earliest.');
    }

    if (expressMaxDays > maxDays) {
      throw new BadRequestException('Express delivery cannot be slower than standard delivery.');
    }
  }

  /** No express charge means no express at all, so its day counts go too. */
  private expressFields(dto: UpsertShippingZoneDto) {
    const offered = dto.expressExtraPaise !== undefined && dto.expressExtraPaise !== null;

    return {
      expressExtraPaise: offered ? dto.expressExtraPaise : null,
      expressMinDays: offered ? (dto.expressMinDays ?? null) : null,
      expressMaxDays: offered ? (dto.expressMaxDays ?? null) : null,
    };
  }

  private writableFields(dto: UpsertShippingZoneDto) {
    return {
      name: dto.name.trim(),
      // Normalised and de-duplicated: "56" twice is not two zones' worth of
      // coverage, and a stray space would never match a PIN code.
      pincodePrefixes: [...new Set((dto.pincodePrefixes ?? []).map((p) => p.trim()))].filter(
        (prefix) => prefix.length > 0,
      ),
      feePaise: dto.feePaise ?? 0,
      freeAbovePaise: dto.freeAbovePaise ?? null,
      codAvailable: dto.codAvailable ?? true,
      codFeePaise: dto.codFeePaise ?? 0,
      codMaxPaise: dto.codMaxPaise ?? null,
      minDays: dto.minDays ?? 3,
      maxDays: dto.maxDays ?? 7,
      ...this.expressFields(dto),
      isDefault: dto.isDefault ?? false,
      isActive: dto.isActive ?? true,
    };
  }
}
