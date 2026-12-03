import { Module } from '@nestjs/common';

import { OrdersModule } from '../orders/orders.module';
import { PaymentsModule } from '../payments/payments.module';
import { DispatchService } from './dispatch.service';
import {
  AdminFulfilmentController,
  AdminReturnsController,
  AdminSuppliersController,
  ReturnsController,
} from './fulfilment.controller';
import { PayablesService } from './payables.service';
import { ReturnsService } from './returns.service';
import { SuppliersService } from './suppliers.service';

@Module({
  // OrdersModule for the reservation service — dispatch is where stock
  // actually leaves. PaymentsModule for refunds, which a return issues.
  imports: [OrdersModule, PaymentsModule],
  controllers: [
    AdminSuppliersController,
    AdminFulfilmentController,
    AdminReturnsController,
    ReturnsController,
  ],
  providers: [SuppliersService, DispatchService, PayablesService, ReturnsService],
  exports: [SuppliersService, DispatchService, PayablesService, ReturnsService],
})
export class FulfilmentModule {}
