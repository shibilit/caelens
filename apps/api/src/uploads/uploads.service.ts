import { BadRequestException, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { imageSize } from 'image-size';
import { randomBytes } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { isAbsolute, join, resolve } from 'node:path';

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
 * Local-disk image storage.
 *
 * Deliberately behind a narrow interface: swapping this for Cloudflare R2 is a
 * change to this one class. Filenames are generated, never taken from the
 * upload, so a crafted name cannot escape the directory or shadow another file.
 */
@Injectable()
export class UploadsService implements OnModuleInit {
  private readonly logger = new Logger(UploadsService.name);
  private readonly directory: string;
  private readonly publicBaseUrl: string;
  private readonly maxBytes: number;

  constructor(config: ConfigService) {
    const configured = config.get<string>('UPLOADS_DIR', './uploads');
    this.directory = isAbsolute(configured) ? configured : resolve(process.cwd(), configured);
    this.publicBaseUrl = config
      .get<string>('UPLOADS_PUBLIC_BASE_URL', 'http://localhost:3001/uploads')
      .replace(/\/$/, '');
    this.maxBytes = config.get<number>('UPLOADS_MAX_BYTES', 8 * 1024 * 1024);
  }

  async onModuleInit(): Promise<void> {
    await mkdir(this.directory, { recursive: true });
    this.logger.log(`Uploads directory: ${this.directory}`);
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

    await mkdir(this.directory, { recursive: true });
    await writeFile(join(this.directory, filename), buffer);

    return {
      url: `${this.publicBaseUrl}/${filename}`,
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

    await mkdir(this.directory, { recursive: true });
    await writeFile(join(this.directory, filename), buffer);

    return {
      url: `${this.publicBaseUrl}/${filename}`,
      filename,
      contentType: 'model/gltf-binary',
      byteSize: buffer.length,
    };
  }

  /** Removes a stored file. Only accepts names this service generated. */
  async deleteImage(url: string): Promise<void> {
    if (!url.startsWith(`${this.publicBaseUrl}/`)) return;

    const filename = url.slice(this.publicBaseUrl.length + 1);

    // Belt and braces: the name came from our own URL, but never let a path
    // separator through to the filesystem.
    if (!/^[A-Za-z0-9._-]+$/.test(filename)) return;

    try {
      await unlink(join(this.directory, filename));
    } catch (error) {
      this.logger.warn(`Could not delete upload ${filename}: ${String(error)}`);
    }
  }
}
