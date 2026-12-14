import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class UpsertShippingZoneDto {
  @ApiProperty({ example: 'Bangalore and Karnataka' })
  @IsString()
  @MaxLength(120)
  name!: string;

  @ApiPropertyOptional({
    description: 'Leading digits of the PIN codes this zone covers. Empty on the default zone.',
    example: ['56', '57'],
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  // Digits only, and never the whole PIN code's worth of specificity by
  // accident: a six-digit "prefix" is a single address, which is almost always
  // a typo rather than a zone.
  @Matches(/^[0-9]{1,5}$/, {
    each: true,
    message: 'Each prefix must be between one and five digits',
  })
  pincodePrefixes?: string[];

  @ApiPropertyOptional({ description: 'Paise.', default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10_000_000)
  feePaise?: number;

  @ApiPropertyOptional({ description: 'Paise. Subtotals at or above this ship free.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1_000_000_000)
  freeAbovePaise?: number | null;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  codAvailable?: boolean;

  @ApiPropertyOptional({ description: 'Paise.', default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10_000_000)
  codFeePaise?: number;

  @ApiPropertyOptional({
    description: 'Paise. Orders worth more than this cannot be paid in cash. Omit for no limit.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1_000_000_000)
  codMaxPaise?: number | null;

  @ApiPropertyOptional({ default: 3 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(90)
  minDays?: number;

  @ApiPropertyOptional({ default: 7 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(90)
  maxDays?: number;

  @ApiPropertyOptional({
    description: 'Paise added for express delivery. Omit or null where express is not offered.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10_000_000)
  expressExtraPaise?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(90)
  expressMinDays?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(90)
  expressMaxDays?: number | null;

  @ApiPropertyOptional({
    description: 'The catch-all for PIN codes no other zone claims. Only one zone may be it.',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class DeliveryQuoteDto {
  @ApiProperty() serviceable!: boolean;
  @ApiProperty({ nullable: true }) zoneId!: string | null;
  @ApiProperty({ nullable: true }) zoneName!: string | null;
  @ApiProperty({ description: 'Paise.' }) feePaise!: number;
  @ApiProperty({ nullable: true, description: 'Paise.' }) freeAbovePaise!: number | null;
  @ApiProperty() codAvailable!: boolean;
  @ApiProperty({ description: 'Paise.' }) codFeePaise!: number;
  @ApiProperty() minDays!: number;
  @ApiProperty() maxDays!: number;
}
