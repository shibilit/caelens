import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { NewsletterStatus } from '@caelens/database';
import { Transform, Type } from 'class-transformer';
import {
  IsEmail,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

const normaliseEmail = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

export class SubscribeDto {
  @ApiProperty({ example: 'customer@example.com' })
  @Transform(normaliseEmail)
  @IsEmail({}, { message: 'Enter a valid email address' })
  @MaxLength(320)
  email!: string;
}

/** The token from a link in one of our emails. */
export class NewsletterTokenDto {
  @ApiProperty()
  @IsString()
  @MinLength(10)
  @MaxLength(200)
  token!: string;
}

export class NewsletterMessageDto {
  @ApiProperty() message!: string;
}

export class SubscriberQueryDto {
  @ApiPropertyOptional({ enum: NewsletterStatus })
  @IsOptional()
  @IsEnum(NewsletterStatus)
  status?: NewsletterStatus;

  @ApiPropertyOptional({ description: 'Part of an email address.' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10_000)
  page?: number;

  @ApiPropertyOptional({ default: 25 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}

export class SubscriberDto {
  @ApiProperty() id!: string;
  @ApiProperty() email!: string;
  @ApiProperty({ enum: NewsletterStatus }) status!: NewsletterStatus;
  @ApiProperty() source!: string;
  @ApiProperty() createdAt!: string;
  @ApiProperty({ nullable: true }) confirmedAt!: string | null;
  @ApiProperty({ nullable: true }) unsubscribedAt!: string | null;
}

export class SubscriberCountsDto {
  @ApiProperty({ description: 'Confirmed: the only ones ever mailed.' }) confirmed!: number;
  @ApiProperty({ description: 'Asked, but have not followed the link yet.' }) pending!: number;
  @ApiProperty() unsubscribed!: number;
}
