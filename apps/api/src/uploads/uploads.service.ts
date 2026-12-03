import { BadRequestException, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { imageSize } from 'image-size';
import { randomBytes } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { isAbsolute, resolve } from 'node:path';

import { LocalDiskStore, R2Store, type ObjectStore } from './object-store';

export interface StoredFile {
  /** Public URL the storefront and admin render. */
  url: string;
  /** Filename within the uploads directory. */
  filename: string;
  contentType: string;
  byteSize: number;
}

export interface StoredImage extends StoredFile {
  width: number | null;
  height: number | null;
}

/**
 * Image types accepted for site imagery, keyed by the magic bytes that
 * actually identify them.
 *
 * The declared content type is attacker-controlled, so it is never trusted:
 * the file's own header decides, and the extension is derived from that.
 */
const SIGNATURES: Array<{
  contentType: string;
  extension: string;
  matches: (buffer: Buffer) => boolean;
}> = [
  {
    contentType: 'image/jpeg',
    extension: 'jpg',
    matches: (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  },
  {
    contentType: 'image/png',
    extension: 'png',
    matches: (b) => b.length > 8 && b.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')),
  },
  {
    contentType: 'image/webp',
    extension: 'webp',
    matches: (b) =>
      b.length > 12 &&
      b.subarray(0, 4).toString('ascii') === 'RIFF' &&
      b.subarray(8, 12).toString('ascii') === 'WEBP',
  },
  {
    contentType: 'image/avif',
    extension: 'avif',
    matches: (b) =>
      b.length > 12 &&
      b.subarray(4, 8).toString('ascii') === 'ftyp' &&
      ['avif', 'avis'].includes(b.subarray(8, 12).toString('ascii')),
  },
];

/**
 * glTF binary. The header is "glTF", then a little-endian version, then the
 * total length — checked rather than trusted, same as images.
 */
const GLB_MAGIC = 0x46546c67;

/**
 * Validated uploads.
 *
 * This class decides *what* may be stored — the file's own bytes decide its
 * type, never the declared one — and an ObjectStore decides *where*: local
 * disk in development, Cloudflare R2 in production. Filenames are generated,
 * never taken from the upload, so a crafted name cannot escape a directory,
 * shadow another file, or choose its own extension.
 */
@Injectable()
export class UploadsService implements OnModuleInit {
  private readonly logger = new Logger(UploadsService.name);
  private readonly directory: string;
  private readonly maxBytes: number;
  private readonly store: ObjectStore;

  constructor(config: ConfigService) {
    const configured = config.get<string>('UPLOADS_DIR', './uploads');
    this.directory = isAbsolute(configured) ? configured : resolve(process.cwd(), configured);
    this.maxBytes = config.get<number>('UPLOADS_MAX_BYTES', 8 * 1024 * 1024);

    this.store =
      config.get<string>('STORAGE_DRIVER') === 'r2'
        ? new R2Store({
            accountId: config.getOrThrow<string>('R2_ACCOUNT_ID'),
            accessKeyId: config.getOrThrow<string>('R2_ACCESS_KEY_ID'),
            secretAccessKey: config.getOrThrow<string>('R2_SECRET_ACCESS_KEY'),
            bucket: config.getOrThrow<string>('R2_BUCKET_NAME'),
            publicBaseUrl: config.getOrThrow<string>('R2_PUBLIC_BASE_URL').replace(/\/$/, ''),
          })
        : new LocalDiskStore(
            this.directory,
            config
              .get<string>('UPLOADS_PUBLIC_BASE_URL', 'http://localhost:3001/uploads')
              .replace(/\/$/, ''),
          );
  }

  async onModuleInit(): Promise<void> {
    if (this.store.kind === 'local') {
      await mkdir(this.directory, { recursive: true });
      this.logger.log(`Uploads stored on local disk: ${this.directory}`);
    } else {
      this.logger.log('Uploads stored in Cloudflare R2');
    }
  }

  get storageKind(): 'local' | 'r2' {
    return this.store.kind;
  }

  get uploadsDirectory(): string {
    return this.directory;
  }

  get maxUploadBytes(): number {
    return this.maxBytes;
  }

  async saveImage(buffer: Buffer): Promise<StoredImage> {
    if (buffer.length === 0) {
      throw new BadRequestException('The uploaded file is empty');
    }

    if (buffer.length > this.maxBytes) {
      const mb = (this.maxBytes / (1024 * 1024)).toFixed(1);
      throw new BadRequestException(`Images must be ${mb} MB or smaller`);
    }

    const signature = SIGNATURES.find((candidate) => candidate.matches(buffer));

    if (!signature) {
      throw new BadRequestException('Only JPEG, PNG, WebP and AVIF images are accepted');
    }

    let width: number | null = null;
    let height: number | null = null;
    try {
      const size = imageSize(buffer);
      width = size.width ?? null;
      height = size.height ?? null;
    } catch {
      // A readable header is enough; dimensions are a nicety.
    }

    const filename = `${Date.now().toString(36)}-${randomBytes(8).toString('hex')}.${signature.extension}`;
    const url = await this.store.put(filename, buffer, signature.contentType);

    return {
      url,
      filename,
      contentType: signature.contentType,
      byteSize: buffer.length,
      width,
      height,
    };
  }

  /**
   * Stores a glTF binary.
   *
   * A 3D model is parsed by the visitor's browser, so the same rule applies
   * as for images: the declared type is attacker-controlled and the file's
   * own header decides. Only the binary container is accepted — a .gltf with
   * external buffer and texture URIs would let an upload pull in arbitrary
   * resources at render time.
   */
  async saveModel(buffer: Buffer, maxBytes = 24 * 1024 * 1024): Promise<StoredFile> {
    if (buffer.length < 12) {
      throw new BadRequestException('That file is not a glTF binary');
    }

    if (buffer.length > maxBytes) {
      const mb = (maxBytes / (1024 * 1024)).toFixed(0);
      throw new BadRequestException(`Models must be ${mb} MB or smaller`);
    }

    if (buffer.readUInt32LE(0) !== GLB_MAGIC) {
      throw new BadRequestException(
        'Only .glb files are accepted. Export your model as glTF binary.',
      );
    }

    const version = buffer.readUInt32LE(4);
    if (version !== 2) {
      throw new BadRequestException(`glTF version ${version} is not supported. Export version 2.`);
    }

    // The header's own length field must match the file, or the browser's
    // parser will read past the end of what was uploaded.
    const declaredLength = buffer.readUInt32LE(8);
    if (declaredLength !== buffer.length) {
      throw new BadRequestException('That glTF file looks truncated or corrupt');
    }

    const filename = `${Date.now().toString(36)}-${randomBytes(8).toString('hex')}.glb`;
    const url = await this.store.put(filename, buffer, 'model/gltf-binary');

    return {
      url,
      filename,
      contentType: 'model/gltf-binary',
      byteSize: buffer.length,
    };
  }

  /**
   * Removes a stored file. Only URLs this service produced are acted on — a
   * seeded `/images/...` path or a foreign host is ignored, never deleted.
   */
  async deleteImage(url: string): Promise<void> {
    await this.store.remove(url);
  }
}
