import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { DeliverySpeed, OrderStatus, PaymentMethod, PaymentStatus } from '@caelens/database';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEmail,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

import { INDIAN_PHONE, UpsertAddressDto } from '../../addresses/dto/address.dto';
import { CouponQuoteDto } from '../../coupons/dto/coupon.dto';

/** The most distinct variants one order may contain. */
const MAX_LINES = 50;
/** The most of any one variant, matching the storefront's per-line cap. */
const MAX_PER_LINE = 10;

// ---------------------------------------------------------------------------
// Requests
// ---------------------------------------------------------------------------

/**
 * One line, as the browser sends it.
 *
 * Note what is *not* here: no price, no product name, no size. The server
 * reads all of that from the catalogue. A client that could state a price
 * could state any price (PRD §7.3).
 */
export class CartLineDto {
  @ApiProperty()
  @IsUUID()
  variantId!: string;

  @ApiProperty({ minimum: 1, maximum: MAX_PER_LINE })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PER_LINE)
  quantity!: number;

  @ApiPropertyOptional({
    description:
      'Paise the bag was showing. Compared only, so the customer can be told the price moved — never used to price the order.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100_000_000)
  displayedUnitPricePaise?: number;
}

export class CheckoutQuoteRequestDto {
  @ApiProperty({ type: [CartLineDto] })
  @IsArray()
  @ArrayMaxSize(MAX_LINES)
  @ValidateNested({ each: true })
  @Type(() => CartLineDto)
  items!: CartLineDto[];

  @ApiPropertyOptional({
    description: 'Omit before an address is chosen; delivery is then unquoted.',
    example: '560025',
  })
  @IsOptional()
  @IsString()
  @Matches(/^[1-9][0-9]{5}$/, { message: 'Enter a six-digit PIN code' })
  postalCode?: string;

  @ApiPropertyOptional({ enum: PaymentMethod, default: PaymentMethod.PREPAID })
  @IsOptional()
  @IsEnum(PaymentMethod)
  paymentMethod?: PaymentMethod;

  @ApiPropertyOptional({ enum: DeliverySpeed, default: DeliverySpeed.STANDARD })
  @IsOptional()
  @IsEnum(DeliverySpeed)
  deliverySpeed?: DeliverySpeed;

  @ApiPropertyOptional({
    description:
      'A coupon code as typed. The server decides whether it applies and what it is worth.',
    example: 'WELCOME10',
  })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  couponCode?: string;
}

export class PlaceOrderDto {
  @ApiProperty({ type: [CartLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_LINES)
  @ValidateNested({ each: true })
  @Type(() => CartLineDto)
  items!: CartLineDto[];

  @ApiProperty({ enum: PaymentMethod })
  @IsEnum(PaymentMethod)
  paymentMethod!: PaymentMethod;

  @ApiPropertyOptional({ enum: DeliverySpeed, default: DeliverySpeed.STANDARD })
  @IsOptional()
  @IsEnum(DeliverySpeed)
  deliverySpeed?: DeliverySpeed;

  @ApiPropertyOptional({
    description: 'A saved address. Signed-in customers only; send `address` instead as a guest.',
  })
  @IsOptional()
  @IsUUID()
  addressId?: string;

  @ApiPropertyOptional({ type: UpsertAddressDto, description: 'A one-off delivery address.' })
  @IsOptional()
  @ValidateNested()
  @Type(() => UpsertAddressDto)
  address?: UpsertAddressDto;

  @ApiProperty({ description: 'Where the confirmation goes.' })
  @IsEmail()
  @MaxLength(320)
  contactEmail!: string;

  @ApiProperty()
  @IsString()
  @Matches(INDIAN_PHONE, { message: 'Enter a ten-digit Indian mobile number' })
  contactPhone!: string;

  @ApiPropertyOptional({ description: 'Delivery instructions from the customer.' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  customerNote?: string;

  @ApiPropertyOptional({
    description:
      'A coupon code as typed. The server decides whether it applies and what it is worth.',
    example: 'WELCOME10',
  })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  couponCode?: string;

  @ApiPropertyOptional({
    description:
      'Save this address to the account. Ignored for guests, who are never given an account.',
  })
  @IsOptional()
  saveAddress?: boolean;

  @ApiProperty({
    description:
      'One key per attempt to check out, repeated on every retry: the same order is returned rather than a second one placed. Required, so a double click or a flaky connection can never charge twice.',
  })
  @IsString()
  @MinLength(16)
  @MaxLength(80)
  @Matches(/^[A-Za-z0-9_-]+$/, { message: 'Use letters, digits, hyphens and underscores' })
  idempotencyKey!: string;
}

export class TrackOrderDto {
  @ApiProperty({ example: 'CL-2612-00001' })
  @IsString()
  @MaxLength(24)
  orderNumber!: string;

  @ApiProperty({ description: 'The address the confirmation was sent to.' })
  @IsEmail()
  @MaxLength(320)
  contactEmail!: string;
}

export class CancelOrderDto {
  @ApiPropertyOptional({ description: 'Shown to the customer.' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}

export class UpdateOrderStatusDto {
  @ApiProperty({ enum: OrderStatus })
  @IsEnum(OrderStatus)
  status!: OrderStatus;

  @ApiPropertyOptional({ description: 'Added to the order timeline.' })
  @IsOptional()
  @IsString()
  @MaxLength(400)
  note?: string;
}

export class RecordCodCollectionDto {
  @ApiProperty({ description: 'Paise actually collected by the courier.' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  amountPaise!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(400)
  note?: string;
}

export class AddOrderNoteDto {
  @ApiProperty()
  @IsString()
  @MaxLength(400)
  message!: string;

  @ApiPropertyOptional({
    description: 'False keeps the note staff-only.',
    default: false,
  })
  @IsOptional()
  isCustomerVisible?: boolean;
}

// ---------------------------------------------------------------------------
// Responses
// ---------------------------------------------------------------------------

/** Why a quote differs from what the browser had. */
export type QuoteAdjustmentKind =
  'PRICE_CHANGED' | 'QUANTITY_REDUCED' | 'OUT_OF_STOCK' | 'UNAVAILABLE';

export class QuoteAdjustmentDto {
  @ApiProperty() variantId!: string;
  @ApiProperty({ enum: ['PRICE_CHANGED', 'QUANTITY_REDUCED', 'OUT_OF_STOCK', 'UNAVAILABLE'] })
  kind!: QuoteAdjustmentKind;
  /** Written for the customer, naming the product. */
  @ApiProperty() message!: string;
}

export class QuoteLineDto {
  @ApiProperty() variantId!: string;
  @ApiProperty({ nullable: true }) productId!: string | null;
  @ApiProperty() productName!: string;
  @ApiProperty() productSlug!: string;
  @ApiProperty() sku!: string;
  @ApiProperty() size!: string;
  @ApiProperty() colorName!: string;
  @ApiProperty() colorHex!: string;
  @ApiProperty({ nullable: true }) imageUrl!: string | null;
  @ApiProperty({ description: 'Paise, from the catalogue.' }) unitPricePaise!: number;
  @ApiProperty() quantity!: number;
  @ApiProperty({ description: 'Paise.' }) lineTotalPaise!: number;
  /** What could still be added, after other shoppers' holds. */
  @ApiProperty() availableQuantity!: number;
}

export class OrderTotalsDto {
  @ApiProperty() subtotalPaise!: number;
  @ApiProperty() discountPaise!: number;
  @ApiProperty() shippingPaise!: number;
  @ApiProperty() codFeePaise!: number;
  @ApiProperty() taxPaise!: number;
  @ApiProperty() totalPaise!: number;
  @ApiProperty() freeShippingApplied!: boolean;
}

export class DeliveryOptionDto {
  @ApiProperty({ description: 'Paise, for this bag.' }) paise!: number;
  @ApiProperty() minDays!: number;
  @ApiProperty() maxDays!: number;
}

export class DeliveryEstimateDto {
  @ApiProperty() serviceable!: boolean;
  @ApiProperty({ nullable: true }) zoneName!: string | null;
  @ApiProperty() minDays!: number;
  @ApiProperty() maxDays!: number;
  @ApiProperty() codAvailable!: boolean;
  @ApiProperty({ description: 'Paise. What paying in cash adds.' }) codFeePaise!: number;
  @ApiProperty({ nullable: true, description: 'Paise. Cash is refused above this.' })
  codMaxPaise!: number | null;
  @ApiProperty({ enum: DeliverySpeed, description: 'The speed the totals were worked out for.' })
  speed!: DeliverySpeed;
  @ApiProperty({ type: DeliveryOptionDto }) standard!: DeliveryOptionDto;
  @ApiProperty({ type: DeliveryOptionDto, nullable: true }) express!: DeliveryOptionDto | null;
}

export class CheckoutQuoteDto {
  @ApiPropertyOptional({ description: 'False until the shop can take money online.' })
  onlinePayments?: boolean;

  @ApiProperty({ type: [QuoteLineDto] })
  lines!: QuoteLineDto[];

  @ApiProperty({
    type: [QuoteAdjustmentDto],
    description: 'Differences from what was sent. Show these before taking payment.',
  })
  adjustments!: QuoteAdjustmentDto[];

  @ApiProperty({ type: OrderTotalsDto })
  totals!: OrderTotalsDto;

  @ApiProperty({ type: DeliveryEstimateDto, nullable: true })
  delivery!: DeliveryEstimateDto | null;

  @ApiProperty({
    type: CouponQuoteDto,
    nullable: true,
    description: 'The coupon sent, applied or not. Null when none was sent.',
  })
  coupon!: CouponQuoteDto | null;

  @ApiProperty({ description: 'False when nothing orderable is left.' })
  canPlaceOrder!: boolean;
}

export class OrderItemDto {
  @ApiProperty() id!: string;
  @ApiProperty({ nullable: true }) variantId!: string | null;
  @ApiProperty() productName!: string;
  @ApiProperty() productSlug!: string;
  @ApiProperty() sku!: string;
  @ApiProperty() size!: string;
  @ApiProperty() colorName!: string;
  @ApiProperty() colorHex!: string;
  @ApiProperty({ nullable: true }) imageUrl!: string | null;
  @ApiProperty() unitPricePaise!: number;
  @ApiProperty() quantity!: number;
  @ApiProperty() lineTotalPaise!: number;
}

export class TrackingUpdateDto {
  @ApiProperty() id!: string;
  @ApiProperty() status!: string;
  @ApiProperty() description!: string;
  @ApiProperty({ nullable: true }) location!: string | null;
  @ApiProperty() occurredAt!: string;
}

/** Where the parcel has got to. Nothing about the supplier or what it cost. */
export class OrderTrackingDto {
  @ApiProperty({ nullable: true }) packedAt!: string | null;
  @ApiProperty({ nullable: true }) shippedAt!: string | null;
  @ApiProperty({ nullable: true }) deliveredAt!: string | null;
  @ApiProperty({ nullable: true }) expectedAt!: string | null;
  @ApiProperty({ nullable: true }) courierName!: string | null;
  @ApiProperty({ nullable: true }) trackingNumber!: string | null;
  @ApiProperty({ nullable: true }) trackingUrl!: string | null;
  @ApiProperty({ type: [TrackingUpdateDto] }) updates!: TrackingUpdateDto[];
}

export class OrderEventDto {
  @ApiProperty() id!: string;
  @ApiProperty() kind!: string;
  @ApiProperty() message!: string;
  @ApiProperty() createdAt!: string;
}

export class OrderDto {
  @ApiProperty() id!: string;
  @ApiProperty() orderNumber!: string;
  @ApiProperty({ enum: OrderStatus }) status!: OrderStatus;
  @ApiProperty({ enum: PaymentStatus }) paymentStatus!: PaymentStatus;
  @ApiProperty({ enum: PaymentMethod }) paymentMethod!: PaymentMethod;
  @ApiProperty({ enum: DeliverySpeed }) deliverySpeed!: DeliverySpeed;

  @ApiProperty() contactEmail!: string;
  @ApiProperty() contactPhone!: string;

  @ApiProperty({ type: OrderTotalsDto }) totals!: OrderTotalsDto;
  @ApiProperty({ nullable: true, description: 'The coupon used, as it was typed in.' })
  couponCode!: string | null;
  @ApiProperty() paidPaise!: number;
  @ApiProperty() currency!: string;

  @ApiProperty() shippingAddress!: {
    fullName: string;
    phone: string;
    line1: string;
    line2: string | null;
    landmark: string | null;
    city: string;
    state: string;
    postalCode: string;
    countryCode: string;
  };

  @ApiProperty({ nullable: true }) estimatedMinDays!: number | null;
  @ApiProperty({ nullable: true }) estimatedMaxDays!: number | null;
  @ApiProperty({ nullable: true }) customerNote!: string | null;
  @ApiProperty({ nullable: true }) cancellationReason!: string | null;

  @ApiProperty({ type: [OrderItemDto] }) items!: OrderItemDto[];
  @ApiProperty({ type: [OrderEventDto] }) events!: OrderEventDto[];
  @ApiProperty({ type: OrderTrackingDto }) tracking!: OrderTrackingDto;

  @ApiProperty() placedAt!: string;
  @ApiProperty({ nullable: true }) confirmedAt!: string | null;
  @ApiProperty({ nullable: true }) cancelledAt!: string | null;

  /** True while the customer may still stop it themselves. */
  @ApiProperty() isCancellable!: boolean;

  /**
   * Returned once, when a guest places an order, so the confirmation page can
   * link straight back to it. Never returned by a later read.
   */
  @ApiPropertyOptional() trackingToken?: string;
}

export class OrderSummaryDto {
  @ApiProperty() id!: string;
  @ApiProperty() orderNumber!: string;
  @ApiProperty({ enum: OrderStatus }) status!: OrderStatus;
  @ApiProperty({ enum: PaymentStatus }) paymentStatus!: PaymentStatus;
  @ApiProperty({ enum: PaymentMethod }) paymentMethod!: PaymentMethod;
  @ApiProperty() totalPaise!: number;
  @ApiProperty() itemCount!: number;
  @ApiProperty() placedAt!: string;
  @ApiProperty({ nullable: true }) firstItemImageUrl!: string | null;
  @ApiProperty() firstItemName!: string;
}

export { MAX_LINES, MAX_PER_LINE };
