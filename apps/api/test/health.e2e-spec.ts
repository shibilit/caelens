import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { HealthResponse } from '@caelens/shared';

import { AppModule } from '../src/app.module';

/**
 * End-to-end check that the API boots and reaches a real database.
 * Requires `pnpm db:up` and an applied migration.
 */
describe('Health (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/v1/health returns a healthy report', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    const body = response.body as HealthResponse;

    expect(body.status).toBe('ok');
    expect(body.service).toBe('caelens-api');
    expect(body.dependencies.database.status).toBe('ok');
  });

  it('GET /api/v1/health/live returns ok', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/health/live').expect(200);
    const body = response.body as { status: string };

    expect(body.status).toBe('ok');
  });
});
