import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';

import { AddressesModule } from './addresses/addresses.module';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { CatalogueModule } from './catalogue/catalogue.module';
import { ConfigModule } from './config/config.module';
import { AnnouncementsModule } from './announcements/announcements.module';
import { BannerModule } from './banner/banner.module';
import { CouponsModule } from './coupons/coupons.module';
import { ReportsModule } from './reports/reports.module';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { RecentAuthGuard } from './common/guards/recent-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { FulfilmentModule } from './fulfilment/fulfilment.module';
import { HealthModule } from './health/health.module';
import { HomepageModule } from './homepage/homepage.module';
import { MailModule } from './mail/mail.module';
import { NewsletterModule } from './newsletter/newsletter.module';
import { OrdersModule } from './orders/orders.module';
import { PaymentsModule } from './payments/payments.module';
import { PrismaModule } from './prisma/prisma.module';
import { ShippingModule } from './shipping/shipping.module';
import { UploadsModule } from './uploads/uploads.module';

@Module({
  imports: [
    ConfigModule,
    // Baseline rate limit for every route. Auth endpoints tighten it further
    // with their own @Throttle settings.
    ThrottlerModule.forRoot({
      throttlers: [{ name: 'default', ttl: 60_000, limit: 120 }],
    }),
    JwtModule.register({}),
    PrismaModule,
    AuditModule,
    MailModule,
    AuthModule,
    UploadsModule,
    CatalogueModule,
    HomepageModule,
    AddressesModule,
    ShippingModule,
    CouponsModule,
    AnnouncementsModule,
    BannerModule,
    ReportsModule,
    NewsletterModule,
    OrdersModule,
    PaymentsModule,
    FulfilmentModule,
    HealthModule,
  ],
  providers: [
    // Order matters: throttle, then authenticate, then authorise, then re-confirm.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    // Last: refunds and exports of personal data want a recent re-confirmation.
    { provide: APP_GUARD, useClass: RecentAuthGuard },
  ],
})
export class AppModule {}
