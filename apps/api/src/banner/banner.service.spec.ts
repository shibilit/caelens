import { BadRequestException, NotFoundException } from '@nestjs/common';

import type { AuditService } from '../audit/audit.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { UploadsService } from '../uploads/uploads.service';
import { BannerService } from './banner.service';

/**
 * What matters about the banner photographs: a replaced or removed file is
 * not left behind in storage, and a failed save does not strand the new one.
 */

const ACTOR = { actorId: 'staff-1', ipAddress: null };
const FILE = Buffer.from('image');

function row(position: number, imageUrl = `https://media.test/old-${position}.jpg`) {
  return { id: `id-${position}`, position, imageUrl, altText: 'old text' };
}

function build(options: { existing?: ReturnType<typeof row>; writeFails?: boolean } = {}) {
  const upsert = options.writeFails
    ? jest.fn().mockRejectedValue(new Error('database down'))
    : jest
        .fn()
        .mockImplementation(({ create }: { create: { position: number } }) =>
          Promise.resolve({ id: 'id-new', ...create, imageUrl: 'https://media.test/new.jpg' }),
        );
  const update = jest.fn().mockResolvedValue(row(1));
  const del = jest.fn().mockResolvedValue({});
  const deleteImage = jest.fn().mockResolvedValue(undefined);

  const prisma = {
    bannerPanel: {
      findUnique: jest.fn().mockResolvedValue(options.existing ?? null),
      findMany: jest.fn().mockResolvedValue([]),
      upsert,
      update,
      delete: del,
    },
  } as unknown as PrismaService;

  const uploads = {
    saveImage: jest.fn().mockResolvedValue({ url: 'https://media.test/new.jpg' }),
    deleteImage,
  } as unknown as UploadsService;

  const service = new BannerService(prisma, uploads, {
    record: jest.fn(),
  } as unknown as AuditService);

  return { service, upsert, update, del, deleteImage };
}

describe('BannerService', () => {
  it('only has three places', async () => {
    const { service } = build();

    await expect(service.save(0, FILE, undefined, ACTOR)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(service.save(4, FILE, undefined, ACTOR)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(service.remove(7, ACTOR)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('deletes the old file once a new one has replaced it', async () => {
    const { service, deleteImage } = build({ existing: row(2) });

    await service.save(2, FILE, 'New', ACTOR);

    expect(deleteImage).toHaveBeenCalledWith('https://media.test/old-2.jpg');
    expect(deleteImage).not.toHaveBeenCalledWith('https://media.test/new.jpg');
  });

  it('deletes the new file again when the save fails', async () => {
    const { service, deleteImage } = build({ existing: row(2), writeFails: true });

    await expect(service.save(2, FILE, undefined, ACTOR)).rejects.toThrow('database down');

    expect(deleteImage).toHaveBeenCalledWith('https://media.test/new.jpg');
    expect(deleteImage).not.toHaveBeenCalledWith('https://media.test/old-2.jpg');
  });

  it('changes only the description when no file is sent', async () => {
    const { service, update, upsert } = build({ existing: row(1) });

    await service.save(1, undefined, 'A white shirt', ACTOR);

    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { altText: 'A white shirt' } }),
    );
    expect(upsert).not.toHaveBeenCalled();
  });

  it('asks for a photograph when an empty place gets only words', async () => {
    const { service } = build();

    await expect(service.save(1, undefined, 'words', ACTOR)).rejects.toThrow(/photograph/i);
  });

  it('removes a photograph and its file, and says so when there was none', async () => {
    const { service, del, deleteImage } = build({ existing: row(3) });
    await service.remove(3, ACTOR);

    expect(del).toHaveBeenCalled();
    expect(deleteImage).toHaveBeenCalledWith('https://media.test/old-3.jpg');

    const empty = build();
    await expect(empty.service.remove(3, ACTOR)).rejects.toBeInstanceOf(NotFoundException);
  });
});
