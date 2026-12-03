import { Module } from '@nestjs/common';

import {
  AdminPaymentsController,
  PaymentsController,
  WebhooksController,
} from './payments.controller';
import { PaymentsService } from './payments.service';
import { RazorpayClient } from './razorpay.client';
import { WebhooksService } from './webhooks.service';

@Module({
  controllers: [PaymentsController, AdminPaymentsController, WebhooksController],
  providers: [PaymentsService, WebhooksService, RazorpayClient],
  exports: [PaymentsService, RazorpayClient],
})
export class PaymentsModule {}
