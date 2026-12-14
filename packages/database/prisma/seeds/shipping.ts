/* eslint-disable no-console */
import type { PrismaClient } from '../../src/generated/prisma/client';

/**
 * Delivery zones for development.
 *
 * These rates are placeholders for whatever the supplier and courier actually
 * agreed (PRD §6.3) — they exist so checkout has something to quote, not
 * because anyone has committed to them. An administrator edits them in the
 * dashboard.
 *
 * The supplier is in Bangalore, so Karnataka PIN codes (56–59) are the cheap,
 * fast zone and everything else falls to the default.
 *
 * Idempotent: every write is keyed on the zone's name.
 */

const ZONES = [
  {
    name: 'Bangalore and Karnataka',
    pincodePrefixes: ['56', '57', '58', '59'],
    feePaise: 4900,
    freeAbovePaise: 149900,
    codAvailable: true,
    codFeePaise: 3900,
    minDays: 2,
    maxDays: 4,
    expressExtraPaise: 7900,
    expressMinDays: 1,
    expressMaxDays: 2,
    isDefault: false,
  },
  {
    name: 'South India',
    // Tamil Nadu, Kerala, Andhra Pradesh and Telangana.
    pincodePrefixes: ['60', '61', '62', '63', '64', '67', '68', '69', '50', '51', '52', '53'],
    feePaise: 7900,
    freeAbovePaise: 199900,
    codAvailable: true,
    codFeePaise: 4900,
    minDays: 3,
    maxDays: 6,
    expressExtraPaise: 9900,
    expressMinDays: 2,
    expressMaxDays: 3,
    isDefault: false,
  },
  {
    name: 'Rest of India',
    pincodePrefixes: [],
    feePaise: 9900,
    freeAbovePaise: 249900,
    codAvailable: true,
    codFeePaise: 4900,
    minDays: 4,
    maxDays: 9,
    expressExtraPaise: 12900,
    expressMinDays: 2,
    expressMaxDays: 4,
    // The catch-all. A PIN code no other zone claims is quoted this.
    isDefault: true,
  },
] as const;

export async function seedShipping(prisma: PrismaClient): Promise<void> {
  console.log('Seeding delivery zones...');

  // Only one zone may be the default, enforced by a partial unique index. An
  // administrator may have moved it, so clear it before writing ours rather
  // than relying on the order these happen to be applied in.
  await prisma.shippingZone.updateMany({ where: { isDefault: true }, data: { isDefault: false } });

  for (const zone of ZONES) {
    const existing = await prisma.shippingZone.findFirst({ where: { name: zone.name } });

    if (existing) {
      await prisma.shippingZone.update({
        where: { id: existing.id },
        data: { ...zone, pincodePrefixes: [...zone.pincodePrefixes] },
      });
      continue;
    }

    await prisma.shippingZone.create({
      data: { ...zone, pincodePrefixes: [...zone.pincodePrefixes] },
    });
  }

  console.log(`  ${ZONES.length} zones ready. Rates are placeholders — confirm them with the`);
  console.log('  supplier and courier before taking real orders.');
}
