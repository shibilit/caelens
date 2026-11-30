import { Module } from '@nestjs/common';
import { ConfigModule as NestConfigModule } from '@nestjs/config';
import { join } from 'node:path';

import { appConfiguration } from './configuration';
import { validateEnv } from './env.validation';

/** Repository root, three levels up from apps/api/src/config. */
const MONOREPO_ROOT = join(__dirname, '..', '..', '..', '..');

@Module({
  imports: [
    NestConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      // A single .env at the repository root keeps web and api in step during
      // development. In production the platform injects real environment vars.
      envFilePath: [join(MONOREPO_ROOT, '.env')],
      validate: validateEnv,
      load: [appConfiguration],
    }),
  ],
})
export class ConfigModule {}
