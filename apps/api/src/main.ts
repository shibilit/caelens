import 'reflect-metadata';

import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { isAbsolute, resolve } from 'node:path';

import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    // Raw body is retained so Razorpay webhook signatures can be verified
    // against the exact bytes received (M7).
    rawBody: true,
  });

  const config = app.get(ConfigService);
  const port = config.get<number>('API_PORT', 3001);
  const globalPrefix = config.get<string>('API_GLOBAL_PREFIX', 'api/v1');
  const isProduction = config.get<string>('NODE_ENV') === 'production';
  const corsOrigins = (config.get<string>('CORS_ORIGINS') ?? 'http://localhost:3000')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(compression());
  app.use(cookieParser());

  // Uploaded site imagery. Cloudflare R2 serves this in production; locally
  // the API serves the same paths so the storefront code is identical.
  const uploadsDir = config.get<string>('UPLOADS_DIR', './uploads');
  app.useStaticAssets(isAbsolute(uploadsDir) ? uploadsDir : resolve(process.cwd(), uploadsDir), {
    prefix: '/uploads',
    // Generated filenames are unique per upload, so they can be cached hard.
    maxAge: '365d',
    immutable: true,
    index: false,
    dotfiles: 'deny',
  });

  app.enableCors({
    origin: corsOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  });

  app.setGlobalPrefix(globalPrefix);

  app.useGlobalPipes(
    new ValidationPipe({
      // Strip properties the DTO does not declare, and reject the request when
      // unknown properties are present. Client input is never trusted.
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
    }),
  );

  app.useGlobalFilters(new AllExceptionsFilter());
  app.enableShutdownHooks();

  if (!isProduction) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('CAELENS API')
      .setDescription('Backend API for the CAELENS men’s fashion storefront and admin dashboard.')
      .setVersion('0.2.0')
      .addBearerAuth()
      .addCookieAuth('caelens_access')
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup(`${globalPrefix}/docs`, app, document);
  }

  await app.listen(port, '0.0.0.0');

  const logger = new Logger('Bootstrap');
  logger.log(`CAELENS API listening on http://localhost:${port}/${globalPrefix}`);
  if (!isProduction) {
    logger.log(`API documentation at http://localhost:${port}/${globalPrefix}/docs`);
  }
}

void bootstrap();
