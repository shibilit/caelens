import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Address } from '@caelens/database';

import { PrismaService } from '../prisma/prisma.service';
import type { AddressDto, UpsertAddressDto } from './dto/address.dto';

/** The most addresses one account may keep. Past this it is a data-entry bug. */
const MAX_PER_USER = 20;

/**
 * A customer's address book.
 *
 * Addresses are soft-deleted, never removed: an order points at the entry it
 * was placed from, and a customer tidying their book must not change what a
 * past order says it was delivered to. The order carries its own flattened
 * snapshot as well, so this link is a convenience rather than the record.
 */
@Injectable()
export class AddressesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string): Promise<AddressDto[]> {
    const rows = await this.prisma.address.findMany({
      where: { userId, deletedAt: null },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
    });

    return rows.map(toDto);
  }

  async get(userId: string, id: string): Promise<AddressDto> {
    return toDto(await this.mustOwn(userId, id));
  }

  async create(userId: string, dto: UpsertAddressDto): Promise<AddressDto> {
    const count = await this.prisma.address.count({ where: { userId, deletedAt: null } });

    if (count >= MAX_PER_USER) {
      throw new BadRequestException(
        `You already have ${MAX_PER_USER} saved addresses. Remove one before adding another.`,
      );
    }

    // The first address saved becomes the default, so checkout always has one
    // pre-selected rather than making a customer choose from a list of one.
    const isDefault = dto.isDefault ?? count === 0;

    const address = await this.prisma.$transaction(async (tx) => {
      if (isDefault) await clearDefault(tx, userId);

      return tx.address.create({ data: { ...writableFields(dto), userId, isDefault } });
    });

    return toDto(address);
  }

  async update(userId: string, id: string, dto: UpsertAddressDto): Promise<AddressDto> {
    const existing = await this.mustOwn(userId, id);
    const isDefault = dto.isDefault ?? existing.isDefault;

    const address = await this.prisma.$transaction(async (tx) => {
      if (isDefault && !existing.isDefault) await clearDefault(tx, userId);

      return tx.address.update({
        where: { id },
        data: { ...writableFields(dto), isDefault },
      });
    });

    return toDto(address);
  }

  /**
   * Hides an address.
   *
   * If it was the default, the next one takes over — a customer with saved
   * addresses should never be left with none selected at checkout.
   */
  async remove(userId: string, id: string): Promise<void> {
    const existing = await this.mustOwn(userId, id);

    await this.prisma.$transaction(async (tx) => {
      await tx.address.update({
        where: { id },
        data: { deletedAt: new Date(), isDefault: false },
      });

      if (!existing.isDefault) return;

      const next = await tx.address.findFirst({
        where: { userId, deletedAt: null },
        orderBy: { createdAt: 'desc' },
      });

      if (next) await tx.address.update({ where: { id: next.id }, data: { isDefault: true } });
    });
  }

  async makeDefault(userId: string, id: string): Promise<AddressDto> {
    await this.mustOwn(userId, id);

    const address = await this.prisma.$transaction(async (tx) => {
      await clearDefault(tx, userId);
      return tx.address.update({ where: { id }, data: { isDefault: true } });
    });

    return toDto(address);
  }

  /**
   * An address, confirmed to belong to this customer.
   *
   * Used by checkout. Answering "not found" rather than "forbidden" for
   * someone else's address is deliberate: a 403 would confirm the id exists.
   */
  async mustOwn(userId: string, id: string): Promise<Address> {
    const address = await this.prisma.address.findFirst({
      where: { id, userId, deletedAt: null },
    });

    if (!address) throw new NotFoundException('Address not found');
    return address;
  }
}

type TxClient = Parameters<Parameters<PrismaService['$transaction']>[0]>[0];

async function clearDefault(tx: TxClient, userId: string): Promise<void> {
  await tx.address.updateMany({
    where: { userId, isDefault: true },
    data: { isDefault: false },
  });
}

function writableFields(dto: UpsertAddressDto) {
  return {
    label: dto.label?.trim() || null,
    fullName: dto.fullName.trim(),
    // Stored as the ten digits, however it was typed, so two spellings of one
    // number are one number.
    phone: dto.phone.replace(/[^0-9]/g, '').slice(-10),
    line1: dto.line1.trim(),
    line2: dto.line2?.trim() || null,
    landmark: dto.landmark?.trim() || null,
    city: dto.city.trim(),
    state: dto.state.trim(),
    postalCode: dto.postalCode.trim(),
  };
}

function toDto(address: Address): AddressDto {
  return {
    id: address.id,
    label: address.label,
    fullName: address.fullName,
    phone: address.phone,
    line1: address.line1,
    line2: address.line2,
    landmark: address.landmark,
    city: address.city,
    state: address.state,
    postalCode: address.postalCode,
    countryCode: address.countryCode,
    isDefault: address.isDefault,
    createdAt: address.createdAt.toISOString(),
  };
}
