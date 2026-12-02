import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

/** Indian mobile numbers: ten digits starting 6-9, optionally +91 prefixed. */
export const INDIAN_PHONE = /^(?:\+?91[- ]?)?[6-9][0-9]{9}$/;

export class UpsertAddressDto {
  @ApiPropertyOptional({ example: 'Home' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  label?: string;

  @ApiProperty({ example: 'Arun Menon' })
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  fullName!: string;

  @ApiProperty({ example: '9876543210' })
  @IsString()
  @Matches(INDIAN_PHONE, { message: 'Enter a ten-digit Indian mobile number' })
  phone!: string;

  @ApiProperty({ example: '12 Residency Road' })
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  line1!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  line2?: string;

  @ApiPropertyOptional({ example: 'Opposite the Mayo Hall' })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  landmark?: string;

  @ApiProperty({ example: 'Bengaluru' })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  city!: string;

  @ApiProperty({ example: 'Karnataka' })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  state!: string;

  @ApiProperty({ example: '560025' })
  @IsString()
  @Matches(/^[1-9][0-9]{5}$/, { message: 'Enter a six-digit PIN code' })
  postalCode!: string;

  @ApiPropertyOptional({
    description: 'Use this address unless another is chosen.',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}

export class AddressDto {
  @ApiProperty() id!: string;
  @ApiProperty({ nullable: true }) label!: string | null;
  @ApiProperty() fullName!: string;
  @ApiProperty() phone!: string;
  @ApiProperty() line1!: string;
  @ApiProperty({ nullable: true }) line2!: string | null;
  @ApiProperty({ nullable: true }) landmark!: string | null;
  @ApiProperty() city!: string;
  @ApiProperty() state!: string;
  @ApiProperty() postalCode!: string;
  @ApiProperty() countryCode!: string;
  @ApiProperty() isDefault!: boolean;
  @ApiProperty() createdAt!: string;
}
