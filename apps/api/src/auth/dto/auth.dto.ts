import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';

import { INDIAN_PHONE } from '../../addresses/dto/address.dto';

/** Normalises an email for storage and comparison. */
const normaliseEmail = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

/** The Turnstile token, where the check is switched on. */
const CAPTCHA_LIMIT = 4096;

export class RegisterDto {
  @ApiProperty({ required: false, description: 'Turnstile token.' })
  @IsOptional()
  @IsString()
  @MaxLength(CAPTCHA_LIMIT)
  captchaToken?: string;

  @ApiProperty({ example: 'customer@example.com' })
  @Transform(normaliseEmail)
  @IsEmail({}, { message: 'Enter a valid email address' })
  @MaxLength(320)
  email!: string;

  @ApiProperty({ minLength: 10, description: 'At least 10 characters.' })
  @IsString()
  // Length, not composition rules: long passphrases beat short complex ones,
  // and composition rules push people towards predictable substitutions.
  @Length(10, 200, { message: 'Password must be between 10 and 200 characters' })
  password!: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  firstName?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  lastName?: string;
}

export class LoginDto {
  @ApiProperty({
    required: false,
    description: 'Turnstile token, asked for after repeated failures.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(CAPTCHA_LIMIT)
  captchaToken?: string;

  @ApiProperty({ example: 'customer@example.com' })
  @Transform(normaliseEmail)
  @IsEmail({}, { message: 'Enter a valid email address' })
  @MaxLength(320)
  email!: string;

  @ApiProperty()
  @IsString()
  @MinLength(1, { message: 'Enter your password' })
  @MaxLength(200)
  password!: string;
}

export class ForgotPasswordDto {
  @ApiProperty({ required: false, description: 'Turnstile token.' })
  @IsOptional()
  @IsString()
  @MaxLength(CAPTCHA_LIMIT)
  captchaToken?: string;

  @ApiProperty()
  @Transform(normaliseEmail)
  @IsEmail({}, { message: 'Enter a valid email address' })
  @MaxLength(320)
  email!: string;
}

export class ResetPasswordDto {
  @ApiProperty()
  @IsString()
  @MaxLength(400)
  token!: string;

  @ApiProperty({ minLength: 10 })
  @IsString()
  @Length(10, 200, { message: 'Password must be between 10 and 200 characters' })
  password!: string;
}

const trimmed = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/**
 * The customer's own details, from /account/profile. Sent whole; an empty
 * name or phone clears it. The email is not here: changing it needs proof the
 * new address is theirs, which this form cannot give.
 */
export class UpdateProfileDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @MaxLength(120)
  firstName?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @MaxLength(120)
  lastName?: string;

  @ApiProperty({ required: false, description: 'A ten-digit Indian mobile. Empty clears it.' })
  @IsOptional()
  @Transform(trimmed)
  @IsString()
  // Empty is allowed and clears it; anything else must be a real mobile.
  @ValidateIf((dto: UpdateProfileDto) => dto.phone !== '')
  @Matches(INDIAN_PHONE, { message: 'Enter a ten-digit Indian mobile number' })
  phone?: string;
}

export class ChangeEmailDto {
  @ApiProperty({ example: 'new-address@example.com' })
  @Transform(normaliseEmail)
  @IsEmail({}, { message: 'Enter a valid email address' })
  @MaxLength(320)
  newEmail!: string;

  @ApiProperty()
  @IsString()
  @MinLength(1, { message: 'Enter your current password' })
  @MaxLength(200)
  currentPassword!: string;
}

export class ConfirmEmailDto {
  @ApiProperty()
  @IsString()
  @MaxLength(400)
  token!: string;
}

export class ChangePasswordDto {
  @ApiProperty()
  @IsString()
  @MinLength(1, { message: 'Enter your current password' })
  @MaxLength(200)
  currentPassword!: string;

  @ApiProperty({ minLength: 10 })
  @IsString()
  @Length(10, 200, { message: 'Password must be between 10 and 200 characters' })
  newPassword!: string;
}

/** Re-confirming before a sensitive action: the password, and the code if one is set up. */
export class ReauthDto {
  @ApiProperty()
  @IsString()
  @MinLength(1, { message: 'Enter your password' })
  @MaxLength(200)
  password!: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @Matches(/^(\d{6}|[A-Za-z0-9]{5}-?[A-Za-z0-9]{5})$/, { message: 'Enter the code from your app' })
  code?: string;
}

/** The proof, from the password step, that lets someone attempt the second step. */
export class MfaChallengeDto {
  @ApiProperty()
  @IsString()
  @MaxLength(2000)
  mfaToken!: string;
}

/** A six-digit code from the authenticator app, or a recovery code. */
export class MfaCodeDto extends MfaChallengeDto {
  @ApiProperty({ example: '123456' })
  @IsString()
  @Matches(/^(\d{6}|[A-Za-z0-9]{5}-?[A-Za-z0-9]{5})$/, { message: 'Enter the code from your app' })
  code!: string;
}
