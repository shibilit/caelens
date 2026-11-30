import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createPrismaAdapter, PrismaClient } from '@caelens/database';

/**
 * Single Prisma connection shared by the whole application.
 *
 * Nest owns the lifecycle: the client connects when the module starts and
 * disconnects cleanly on shutdown so no pooled connection is left dangling.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor(config: ConfigService) {
    const isProduction = config.get<string>('NODE_ENV') === 'production';

    super({
      adapter: createPrismaAdapter(config.getOrThrow<string>('DATABASE_URL')),
      log: isProduction ? ['warn', 'error'] : ['warn', 'error'],
    });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
    this.logger.log('Database connection established');
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
    this.logger.log('Database connection closed');
  }

  /**
   * Cheap round-trip used by the health endpoint.
   * Returns the latency in milliseconds, or throws if the database is unreachable.
   */
  async ping(): Promise<number> {
    const startedAt = performance.now();
    await this.$queryRaw`SELECT 1`;
    return Math.round((performance.now() - startedAt) * 100) / 100;
  }
}
