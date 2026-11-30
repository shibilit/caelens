import { ConfigService } from '@nestjs/config';
import { Test, type TestingModule } from '@nestjs/testing';

import { PrismaService } from '../prisma/prisma.service';
import { HealthService } from './health.service';

describe('HealthService', () => {
  let service: HealthService;
  let prisma: { ping: jest.Mock };

  beforeEach(async () => {
    prisma = { ping: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        HealthService,
        { provide: PrismaService, useValue: prisma },
        { provide: ConfigService, useValue: { get: () => 'test' } },
      ],
    }).compile();

    service = module.get(HealthService);
  });

  it('reports ok when the database answers', async () => {
    prisma.ping.mockResolvedValue(4.2);

    const result = await service.getHealth();

    expect(result.status).toBe('ok');
    expect(result.service).toBe('caelens-api');
    expect(result.dependencies.database).toEqual({ status: 'ok', latencyMs: 4.2 });
  });

  it('reports an error when the database is unreachable', async () => {
    prisma.ping.mockRejectedValue(new Error('connection refused'));

    const result = await service.getHealth();

    expect(result.status).toBe('error');
    expect(result.dependencies.database.status).toBe('error');
    // The underlying driver message must not reach the client.
    expect(result.dependencies.database.message).toBe('Database is unreachable');
  });

  it('liveness does not depend on the database', () => {
    const result = service.getLiveness();

    expect(result.status).toBe('ok');
    expect(prisma.ping).not.toHaveBeenCalled();
  });
});
