import { Module } from '@nestjs/common';

import { OrdersModule } from '../orders/orders.module';
import {
  AdminPaymentsController,
  PaymentsController,
  WebhooksController,
} from './payments.controller';
import { PaymentsService } from './payments.service';
import { RazorpayClient } from './razorpay.client';
import { WebhooksService } from './webhooks.service';

@Module({
  imports: [OrdersModule],
  controllers: [PaymentsController, AdminPaymentsController, WebhooksController],
  providers: [PaymentsService, WebhooksService, RazorpayClient],
  exports: [PaymentsService, RazorpayClient],
})
export class PaymentsModule {}
