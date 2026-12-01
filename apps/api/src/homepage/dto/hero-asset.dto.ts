import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { HeroAssetKind } from '@caelens/database';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

/**
 * A CSS object-position: two lengths or percentages, or the usual keywords.
 * Constrained so the value can be interpolated into a style attribute safely.
 */
const OBJECT_POSITION =
  /^(left|right|center|top|bottom|-?\d{1,4}(\.\d+)?(%|px))\s+(left|right|center|top|bottom|-?\d{1,4}(\.\d+)?(%|px))$/;

/** Multipart form fields arrive as strings; accept the usual spellings. */
const toBoolean = ({ value }: { value: unknown }) => {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') return ['true', '1', 'on', 'yes'].includes(value.toLowerCase());
  return value;
};

export class CreateHeroAssetDto {
  @ApiProperty({ enum: HeroAssetKind })
  @IsEnum(HeroAssetKind)
  kind!: HeroAssetKind;

  @ApiProperty({ example: 'Boutique at golden hour' })
  @IsString()
  @MaxLength(160)
  name!: string;

  @ApiPropertyOptional({ description: 'Leave empty if the image is decorative.' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  altText?: string;

  // --- Backdrop ------------------------------------------------------------
  @ApiPropertyOptional({ example: '50% 50%' })
  @IsOptional()
  @IsString()
  @Matches(OBJECT_POSITION, { message: 'Focal point must look like "50% 50%"' })
  focalPoint?: string;

  @ApiPropertyOptional({ minimum: 0, maximum: 100, default: 70 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  scrimStrength?: number;

  // --- Garment -------------------------------------------------------------
  @ApiPropertyOptional({
    default: true,
    description: 'Draw the halo and orbit rings. Turn off when the artwork already has them.',
  })
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  showRings?: boolean;

  @ApiPropertyOptional({
    default: false,
    description: 'Soften the edges of a shot that is not a transparent cutout.',
  })
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  maskEdges?: boolean;

  @ApiPropertyOptional({ minimum: 40, maximum: 200, default: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(40)
  @Max(200)
  scalePercent?: number;

  @ApiPropertyOptional({ minimum: -40, maximum: 40, default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(-40)
  @Max(40)
  offsetYPercent?: number;
}

/** Kind is fixed at upload: an asset does not change what it is. */
export class UpdateHeroAssetDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  altText?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Matches(OBJECT_POSITION, { message: 'Focal point must look like "50% 50%"' })
  focalPoint?: string;

  @ApiPropertyOptional({ minimum: 0, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  scrimStrength?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  showRings?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  maskEdges?: boolean;

  @ApiPropertyOptional({ minimum: 40, maximum: 200 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(40)
  @Max(200)
  scalePercent?: number;

  @ApiPropertyOptional({ minimum: -40, maximum: 40 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(-40)
  @Max(40)
  offsetYPercent?: number;
}

export class HeroAssetDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: HeroAssetKind }) kind!: HeroAssetKind;
  @ApiProperty() name!: string;
  @ApiProperty() imageUrl!: string;
  @ApiProperty() altText!: string;
  @ApiProperty() isActive!: boolean;
  @ApiProperty() focalPoint!: string;
  @ApiProperty() scrimStrength!: number;
  @ApiProperty({ nullable: true }) modelUrl!: string | null;
  @ApiProperty({ nullable: true }) modelByteSize!: number | null;
  @ApiProperty() showRings!: boolean;
  @ApiProperty() maskEdges!: boolean;
  @ApiProperty() scalePercent!: number;
  @ApiProperty() offsetYPercent!: number;
  @ApiProperty({ nullable: true }) width!: number | null;
  @ApiProperty({ nullable: true }) height!: number | null;
  @ApiProperty({ nullable: true }) byteSize!: number | null;
  @ApiProperty() createdAt!: string;
}

/** Everything the homepage hero needs, in one request. */
export class HeroCompositionDto {
  @ApiProperty({ type: HeroAssetDto, nullable: true })
  backdrop!: HeroAssetDto | null;

  @ApiProperty({ type: HeroAssetDto, nullable: true })
  garment!: HeroAssetDto | null;
}
