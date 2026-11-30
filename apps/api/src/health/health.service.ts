import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { DependencyHealth, HealthResponse } from '@caelens/shared';

import { PrismaService } from '../prisma/prisma.service';

const SERVICE_NAME = 'caelens-api';
const SERVICE_VERSION = '0.1.0';

@Injectable()
export class HealthService {
  private readonly logger = new Logger(HealthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  /** Liveness: the process is up. Does not touch any dependency. */
  getLiveness(): { status: 'ok'; timestamp: string } {
    return { status: 'ok', timestamp: new Date().toISOString() };
  }

  /** Readiness: the process is up *and* its dependencies answer. */
  async getHealth(): Promise<HealthResponse> {
    const database = await this.checkDatabase();

    return {
      status: database.status === 'ok' ? 'ok' : 'error',
      service: SERVICE_NAME,
      version: SERVICE_VERSION,
      environment: this.config.get<string>('NODE_ENV') ?? 'development',
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
      dependencies: { database },
    };
  }

  private async checkDatabase(): Promise<DependencyHealth> {
    try {
      const latencyMs = await this.prisma.ping();
      return { status: 'ok', latencyMs };
    } catch (error) {
      this.logger.error(
        'Database health check failed',
        error instanceof Error ? error.stack : error,
      );
      return { status: 'error', message: 'Database is unreachable' };
    }
  }
}
