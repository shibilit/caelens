import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength } from 'class-validator';

/** The fields that come with the photograph. The file itself is sent as `file`. */
export class SaveBannerPanelDto {
  @ApiPropertyOptional({ description: 'What the photograph shows, for screen readers.' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(300)
  altText?: string;
}

export class BannerPanelResponseDto {
  @ApiProperty({ description: '1 is the left panel, 3 the right.' }) position!: number;
  @ApiProperty() imageUrl!: string;
  @ApiProperty() altText!: string;
}
