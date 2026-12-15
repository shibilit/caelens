import 'reflect-metadata';

import { ConsoleLogger, Logger, ValidationPipe } from '@nestjs/common';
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
import { Alerts } from './common/observability/alerts';
import { clientIpFromHeader } from './common/http/client-ip';
import { requestId } from './common/observability/request-id';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    // Raw body is retained so Razorpay webhook signatures can be verified
    // against the exact bytes received (M7).
    rawBody: true,
    // One JSON object per line in production, which every log host can
    // search and filter; readable coloured text on a laptop.
    logger: new ConsoleLogger({ json: process.env.NODE_ENV === 'production' }),
  });

  const config = app.get(ConfigService);
  // Hosts like Render choose the port and announce it in PORT; honouring it
  // first means the service binds where the platform's health check looks.
  const port = Number(process.env.PORT) || config.get<number>('API_PORT', 3001);
  const globalPrefix = config.get<string>('API_GLOBAL_PREFIX', 'api/v1');
  const isProduction = config.get<string>('NODE_ENV') === 'production';
  const corsOrigins = (config.get<string>('CORS_ORIGINS') ?? 'http://localhost:3000')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  // Render's load balancer (and Cloudflare, if it proxies the API) sit in
  // front of the app. Trusting exactly that many hops makes request.ip the
  // visitor's address rather than the balancer's — which matters, because the
  // rate limits are keyed on it. Without this every visitor shares one limit;
  // trusting too many lets a visitor choose their own address.
  app.set('trust proxy', config.get<number>('TRUST_PROXY_HOPS', 1));

  // Where a trusted proxy names the visitor outright, use that, so rate limits
  // and the audit log see the real address. Off unless configured.
  const clientIpHeader = config.get<string>('CLIENT_IP_HEADER');
  if (clientIpHeader) app.use(clientIpFromHeader(clientIpHeader));

  app.use(requestId);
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

  const alerts = new Alerts(
    config.get<string>('ALERT_WEBHOOK_URL') || undefined,
    config.get<string>('NODE_ENV', 'development'),
  );
  app.useGlobalFilters(new AllExceptionsFilter(alerts));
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
  logger.log(
    alerts.enabled
      ? 'Server errors are alerted to the configured webhook'
      : 'No ALERT_WEBHOOK_URL: server errors are logged only',
  );
  if (!isProduction) {
    logger.log(`API documentation at http://localhost:${port}/${globalPrefix}/docs`);
  }
}

void bootstrap();
