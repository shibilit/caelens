import { Module } from '@nestjs/common';

import { AddressesModule } from '../addresses/addresses.module';
import { CouponsModule } from '../coupons/coupons.module';
import { ShippingModule } from '../shipping/shipping.module';
import { AdminOrdersController } from './admin-orders.controller';
import { AdminOrdersService } from './admin-orders.service';
import { CheckoutService } from './checkout.service';
import { CheckoutController, OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';
import { ReservationsService } from './reservations.service';

@Module({
  imports: [ShippingModule, AddressesModule, CouponsModule],
  controllers: [CheckoutController, OrdersController, AdminOrdersController],
  providers: [OrdersService, AdminOrdersService, CheckoutService, ReservationsService],
  exports: [OrdersService, CheckoutService, ReservationsService],
})
export class OrdersModule {}
