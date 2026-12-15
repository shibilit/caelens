import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEmail,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class StartPaymentDto {
  @ApiProperty({ example: 'CL-2612-00001' })
  @IsString()
  @MaxLength(24)
  orderNumber!: string;

  /**
   * How a guest shows the order is theirs: the link token from their
   * confirmation page, or the email address the order was placed with. An
   * order number alone proves nothing — they run in sequence, so anyone can
   * guess the next one. A signed-in customer needs neither: their session is
   * the proof.
   */
  @ApiPropertyOptional({ description: 'The tracking token from a guest order link.' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  @Matches(/^[A-Za-z0-9_-]+$/, { message: 'Not a valid tracking token' })
  trackingToken?: string;

  @ApiPropertyOptional({ description: 'The email address the order was placed with.' })
  @IsOptional()
  @IsEmail()
  @MaxLength(320)
  contactEmail?: string;
}

export class ConfirmPaymentDto {
  @ApiProperty({ example: 'CL-2612-00001' })
  @IsString()
  @MaxLength(24)
  orderNumber!: string;

  @ApiProperty({ example: 'pay_29QQoUBi66xm2f' })
  @IsString()
  @MaxLength(80)
  @Matches(/^pay_[A-Za-z0-9]+$/, { message: 'Not a Razorpay payment id' })
  razorpayPaymentId!: string;

  /**
   * Note that `razorpay_order_id` is deliberately *not* accepted. The order id
   * used to verify this signature is read from our own records; taking it from
   * the same payload as the signature would let a caller supply a matched pair
   * of their own making.
   */
  @ApiProperty({ description: 'The signature Checkout returned.' })
  @IsString()
  @MaxLength(256)
  @Matches(/^[a-f0-9]{64}$/, { message: 'Not a valid signature' })
  razorpaySignature!: string;
}

export class RefundDto {
  @ApiPropertyOptional({
    description: 'Paise. Omit to refund everything still refundable.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100_000_000)
  amountPaise?: number;

  @ApiPropertyOptional({ description: 'Shown to the customer.' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}

export class CheckoutSessionDto {
  @ApiProperty({ description: 'Publishable key id for the Checkout script.' })
  keyId!: string;

  @ApiProperty({ example: 'order_29QQoUBi66xm2f' })
  gatewayOrderId!: string;

  @ApiProperty({ description: 'Paise.' })
  amountPaise!: number;

  @ApiProperty() currency!: string;
  @ApiProperty() orderNumber!: string;
  @ApiProperty() contactEmail!: string;
  @ApiProperty() contactPhone!: string;
}
