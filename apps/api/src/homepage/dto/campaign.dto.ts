import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  CampaignStatus,
  RotationInterval,
  SelectionMode,
  SelectionStrategy,
} from '@caelens/database';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const HEX = /^#[0-9a-fA-F]{6}$/;

// ---------------------------------------------------------------------------
// Campaigns
// ---------------------------------------------------------------------------

export class UpsertCampaignDto {
  @ApiProperty({ example: 'Sand overshirt, December' })
  @IsString()
  @MaxLength(160)
  name!: string;

  @ApiPropertyOptional({ description: 'Derived from the name when omitted.' })
  @IsOptional()
  @IsString()
  @MaxLength(180)
  @Matches(SLUG, { message: 'Slug must be lower-case words separated by hyphens' })
  slug?: string;

  @ApiProperty({ description: 'The garment shown in the hero.' })
  @IsUUID()
  garmentAssetId!: string;

  @ApiPropertyOptional({ description: 'Overrides the active backdrop for this campaign.' })
  @IsOptional()
  @IsUUID()
  backdropAssetId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  themeId?: string | null;

  @ApiPropertyOptional({ description: 'The product being featured.' })
  @IsOptional()
  @IsUUID()
  productId?: string | null;

  @ApiPropertyOptional({ example: "Men's Fashion" })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  overline?: string;

  @ApiProperty({ example: 'Elevate' })
  @IsString()
  @MaxLength(60)
  headingTop!: string;

  @ApiProperty({ example: 'Your Style' })
  @IsString()
  @MaxLength(60)
  headingBottom!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(240)
  subtitle?: string;

  @ApiPropertyOptional({ default: 'Shop Now' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  buttonText?: string;

  @ApiPropertyOptional({ default: '/shop' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  // Site-relative only: a campaign button is not a place to send shoppers off
  // the storefront, and an absolute URL here would be an open redirect an
  // admin could set by accident.
  @Matches(/^\/[^\s]*$/, { message: 'The button must link to a path on this site, such as /shop' })
  buttonUrl?: string;

  @ApiPropertyOptional({ description: 'Higher wins when two schedules overlap.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1000)
  priority?: number;

  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  rotationWeight?: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isEligibleForRotation?: boolean;
}

export class SetCampaignStatusDto {
  @ApiProperty({ enum: CampaignStatus })
  @IsEnum(CampaignStatus)
  status!: CampaignStatus;
}

// ---------------------------------------------------------------------------
// Schedules
// ---------------------------------------------------------------------------

export class CreateScheduleDto {
  @ApiProperty({ example: '2026-12-10T00:00:00+05:30' })
  @IsDateString()
  startAt!: string;

  @ApiProperty({ example: '2026-12-25T00:00:00+05:30' })
  @IsDateString()
  endAt!: string;

  @ApiPropertyOptional({ default: 'Asia/Kolkata' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string;
}

// ---------------------------------------------------------------------------
// Overrides
// ---------------------------------------------------------------------------

export class CreateOverrideDto {
  @ApiProperty()
  @IsUUID()
  campaignId!: string;

  @ApiProperty({ description: 'When the pin lifts. Required: an override is temporary.' })
  @IsDateString()
  expiresAt!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}

// ---------------------------------------------------------------------------
// Rotation
// ---------------------------------------------------------------------------

export class UpdateRotationDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @ApiPropertyOptional({ enum: RotationInterval })
  @IsOptional()
  @IsEnum(RotationInterval)
  interval?: RotationInterval;

  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(52)
  intervalCount?: number;

  @ApiPropertyOptional({ minimum: 0, default: 7 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(365)
  avoidRecentCount?: number;

  @ApiPropertyOptional({ enum: SelectionStrategy })
  @IsOptional()
  @IsEnum(SelectionStrategy)
  strategy?: SelectionStrategy;

  @ApiPropertyOptional({ default: 'Asia/Kolkata' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string;
}

// ---------------------------------------------------------------------------
// Themes
// ---------------------------------------------------------------------------

export class UpsertThemeDto {
  @ApiProperty()
  @IsString()
  @MaxLength(120)
  name!: string;

  @ApiPropertyOptional({ example: '#171411' })
  @IsOptional()
  @Matches(HEX, { message: 'Use a six-digit hex colour' })
  backgroundColor?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  ringEnabled?: boolean;

  @ApiPropertyOptional({ example: '#dda66d' })
  @IsOptional()
  @Matches(HEX, { message: 'Use a six-digit hex colour' })
  ringColor?: string;

  @ApiPropertyOptional({ minimum: 0, maximum: 2, default: 0.08 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(2)
  ringSpeed?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 3, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(3)
  lightIntensity?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}

// ---------------------------------------------------------------------------
// Responses
// ---------------------------------------------------------------------------

export class CampaignThemeDto {
  @ApiProperty() backgroundColor!: string;
  @ApiProperty() ringEnabled!: boolean;
  @ApiProperty() ringColor!: string;
  @ApiProperty() ringSpeed!: number;
  @ApiProperty() lightIntensity!: number;
}

export class CampaignGarmentDto {
  @ApiProperty() imageUrl!: string;
  @ApiProperty({ nullable: true }) modelUrl!: string | null;
  @ApiProperty() altText!: string;
  @ApiProperty() showRings!: boolean;
  @ApiProperty() maskEdges!: boolean;
  @ApiProperty() scalePercent!: number;
  @ApiProperty() offsetYPercent!: number;
}

export class CampaignBackdropDto {
  @ApiProperty() imageUrl!: string;
  @ApiProperty() focalPoint!: string;
  @ApiProperty() scrimStrength!: number;
  @ApiProperty() altText!: string;
}

/** What the storefront renders. Matches the contract in PRD §12. */
export class ActiveCampaignDto {
  @ApiProperty({ nullable: true }) campaignId!: string | null;
  @ApiProperty({ enum: SelectionMode }) selectionMode!: SelectionMode;
  /** Identifies the rotation period, so a client can cache to its edge. */
  @ApiProperty() periodKey!: string;

  @ApiProperty() overline!: string;
  @ApiProperty() headingTop!: string;
  @ApiProperty() headingBottom!: string;
  @ApiProperty() subtitle!: string;
  @ApiProperty() buttonText!: string;
  @ApiProperty() buttonUrl!: string;

  @ApiProperty({ nullable: true })
  product!: { id: string; name: string; slug: string } | null;

  @ApiProperty({ type: CampaignGarmentDto, nullable: true })
  garment!: CampaignGarmentDto | null;

  @ApiProperty({ type: CampaignBackdropDto, nullable: true })
  backdrop!: CampaignBackdropDto | null;

  @ApiProperty({ type: CampaignThemeDto })
  theme!: CampaignThemeDto;
}
