import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsDate,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';

import { MAX_MESSAGE, SAFE_LINK } from '../announcement-rules';

/** An empty box means no link. */
const blankToNull = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || null : value;

export class UpsertAnnouncementDto {
  @ApiProperty({ example: 'Free delivery this weekend' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(3)
  @MaxLength(MAX_MESSAGE)
  message!: string;

  @ApiPropertyOptional({
    nullable: true,
    example: '/shop?sort=newest',
    description: 'A page on this site, or an https address. Empty for none.',
  })
  @Transform(blankToNull)
  @ValidateIf((_object, value) => value !== null && value !== undefined)
  @IsString()
  @MaxLength(300)
  @Matches(SAFE_LINK, { message: 'Enter a link starting with / or https://' })
  linkUrl?: string | null;

  @ApiProperty({ default: true })
  @IsBoolean()
  isActive!: boolean;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  startsAt?: Date | null;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  endsAt?: Date | null;
}

export class CurrentAnnouncementDto {
  @ApiProperty() message!: string;
  @ApiProperty({ nullable: true }) linkUrl!: string | null;
}

export class CurrentAnnouncementResponseDto {
  @ApiProperty({ type: CurrentAnnouncementDto, nullable: true })
  announcement!: CurrentAnnouncementDto | null;
}

export class AnnouncementDto {
  @ApiProperty() id!: string;
  @ApiProperty() message!: string;
  @ApiProperty({ nullable: true }) linkUrl!: string | null;
  @ApiProperty() isActive!: boolean;
  @ApiProperty({ nullable: true }) startsAt!: string | null;
  @ApiProperty({ nullable: true }) endsAt!: string | null;
  @ApiProperty({ enum: ['SHOWING', 'COVERED', 'SCHEDULED', 'ENDED', 'OFF'] }) state!: string;
  @ApiProperty() createdAt!: string;
}
