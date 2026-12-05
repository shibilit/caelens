import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CouponKind } from '@caelens/database';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsDate,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

/** The most a fixed coupon or a cap may be: ₹1,00,000. */
const MAX_AMOUNT_PAISE = 10_000_000;

const upperTrim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().replace(/\s+/g, '').toUpperCase() : value;

/**
 * Creating or editing a coupon, from the dashboard.
 *
 * Sent whole each time: the form shows every field, and a coupon is small
 * enough that a partial update would only add ways to leave it half-changed.
 * The rules that span fields (a percentage coupon has a percentage, a fixed
 * one an amount) are checked in the service and again by the database.
 */
export class UpsertCouponDto {
  @ApiProperty({ example: 'WELCOME10', description: 'Stored and matched upper-case.' })
  @Transform(upperTrim)
  @IsString()
  @Matches(/^[A-Z0-9][A-Z0-9_-]{2,31}$/, {
    message: 'Use 3–32 letters, digits, hyphens or underscores, starting with a letter or digit',
  })
  code!: string;

  @ApiProperty({ example: '10% off your first order', description: 'Shown to the customer.' })
  @IsString()
  @MinLength(3)
  @MaxLength(160)
  description!: string;

  @ApiProperty({ enum: CouponKind })
  @IsEnum(CouponKind)
  kind!: CouponKind;

  @ApiPropertyOptional({ minimum: 1, maximum: 90, description: 'PERCENT only.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(90)
  percentOff?: number | null;

  @ApiPropertyOptional({ description: 'FIXED only. Paise.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(100)
  @Max(MAX_AMOUNT_PAISE)
  amountOffPaise?: number | null;

  @ApiPropertyOptional({ description: 'PERCENT only, optional. Paise.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(100)
  @Max(MAX_AMOUNT_PAISE)
  maxDiscountPaise?: number | null;

  @ApiPropertyOptional({ default: 0, description: 'Paise. The goods must come to at least this.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100_000_000)
  minSubtotalPaise?: number;

  @ApiPropertyOptional({ type: String, format: 'date-time' })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  startsAt?: Date | null;

  @ApiPropertyOptional({ type: String, format: 'date-time' })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  endsAt?: Date | null;

  @ApiPropertyOptional({ description: 'Total orders. Omit for no limit.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  usageLimit?: number | null;

  @ApiPropertyOptional({ description: 'Orders per customer. Omit for no limit.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  perCustomerLimit?: number | null;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({
    default: false,
    description:
      'Advertise it in the homepage banner while it is live. Turning this on for one coupon turns it off for any other.',
  })
  @IsOptional()
  @IsBoolean()
  featuredOnHomepage?: boolean;
}

/** Where a coupon stands, for the dashboard list. */
export type CouponState = 'LIVE' | 'SCHEDULED' | 'EXPIRED' | 'USED_UP' | 'OFF';

export class CouponDto {
  @ApiProperty() id!: string;
  @ApiProperty() code!: string;
  @ApiProperty() description!: string;
  @ApiProperty({ enum: CouponKind }) kind!: CouponKind;
  @ApiProperty({ nullable: true }) percentOff!: number | null;
  @ApiProperty({ nullable: true }) amountOffPaise!: number | null;
  @ApiProperty({ nullable: true }) maxDiscountPaise!: number | null;
  @ApiProperty() minSubtotalPaise!: number;
  @ApiProperty({ nullable: true }) startsAt!: string | null;
  @ApiProperty({ nullable: true }) endsAt!: string | null;
  @ApiProperty({ nullable: true }) usageLimit!: number | null;
  @ApiProperty({ nullable: true }) perCustomerLimit!: number | null;
  @ApiProperty() isActive!: boolean;
  @ApiProperty() featuredOnHomepage!: boolean;

  @ApiProperty({ enum: ['LIVE', 'SCHEDULED', 'EXPIRED', 'USED_UP', 'OFF'] })
  state!: CouponState;
  @ApiProperty({ description: 'Orders that count towards the limits right now.' })
  timesUsed!: number;
  @ApiProperty({ description: 'Paise taken off across those orders.' })
  totalDiscountPaise!: number;
  @ApiProperty({
    description:
      'Whether any order, cancelled ones included, ever used it. Such a coupon keeps its code and is switched off rather than deleted.',
  })
  everUsed!: boolean;

  @ApiProperty() createdAt!: string;
  @ApiProperty() updatedAt!: string;
}

/**
 * The coupon the homepage advertises. Only what a shopper needs to use it:
 * the limits and usage stay on the dashboard.
 */
export class FeaturedCouponDto {
  @ApiProperty() code!: string;
  @ApiProperty() description!: string;
  @ApiProperty({ nullable: true, description: 'When the offer ends, if it does.' })
  endsAt!: string | null;
  @ApiProperty({ description: 'Paise. The goods must come to at least this.' })
  minSubtotalPaise!: number;
}

export class FeaturedCouponResponseDto {
  @ApiProperty({
    type: FeaturedCouponDto,
    nullable: true,
    description: 'Null when no coupon is chosen, or the chosen one is not live.',
  })
  coupon!: FeaturedCouponDto | null;
}

/** A coupon as the bag and checkout see it. */
export class CouponQuoteDto {
  @ApiProperty() code!: string;
  @ApiProperty({ description: 'False when the code was not accepted; see message.' })
  applied!: boolean;
  @ApiProperty({ nullable: true, description: 'What it is, when it applied.' })
  description!: string | null;
  @ApiProperty({ description: 'Paise taken off the goods. Zero when not applied.' })
  discountPaise!: number;
  @ApiProperty({ nullable: true, description: 'Why it did not apply, for the customer.' })
  message!: string | null;
}
