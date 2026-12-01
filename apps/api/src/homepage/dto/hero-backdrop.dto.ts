import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';

/**
 * A CSS object-position: two lengths or percentages, or the usual keywords.
 * Constrained so the value can be interpolated into a style attribute safely.
 */
const OBJECT_POSITION =
  /^(left|right|center|top|bottom|-?\d{1,4}(\.\d+)?(%|px))\s+(left|right|center|top|bottom|-?\d{1,4}(\.\d+)?(%|px))$/;

export class CreateHeroBackdropDto {
  @ApiProperty({ example: 'Boutique at golden hour' })
  @IsString()
  @MaxLength(160)
  name!: string;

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

  @ApiPropertyOptional({ description: 'Leave empty if the image is decorative.' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  altText?: string;
}

export class UpdateHeroBackdropDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  name?: string;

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
  @IsString()
  @MaxLength(300)
  altText?: string;
}

export class HeroBackdropDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() imageUrl!: string;
  @ApiProperty() focalPoint!: string;
  @ApiProperty() scrimStrength!: number;
  @ApiProperty() altText!: string;
  @ApiProperty() isActive!: boolean;
  @ApiProperty({ nullable: true }) width!: number | null;
  @ApiProperty({ nullable: true }) height!: number | null;
  @ApiProperty({ nullable: true }) byteSize!: number | null;
  @ApiProperty() createdAt!: string;
}
