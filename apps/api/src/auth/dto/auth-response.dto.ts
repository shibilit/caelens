import { ApiProperty } from '@nestjs/swagger';
import { UserRole } from '@caelens/database';

export class AuthUserDto {
  @ApiProperty() id!: string;
  @ApiProperty() email!: string;
  @ApiProperty({ enum: UserRole }) role!: UserRole;
  @ApiProperty({ nullable: true }) firstName!: string | null;
  @ApiProperty({ nullable: true }) lastName!: string | null;
  @ApiProperty({ nullable: true, description: 'Ten digits.' }) phone!: string | null;
}

export class AuthSessionDto {
  @ApiProperty({ type: AuthUserDto }) user!: AuthUserDto;
  /**
   * Also returned in the body for non-browser clients. Browsers should use the
   * httpOnly cookie that accompanies this response and ignore this field.
   */
  @ApiProperty() accessToken!: string;
}

/** Sent instead of a session when a staff password was right but a code is still needed. */
export class MfaChallengeResponseDto {
  @ApiProperty({ example: true }) mfaRequired!: true;
  @ApiProperty({
    enum: ['verify', 'enroll'],
    description: 'verify: enter a code. enroll: set up the authenticator first.',
  })
  mode!: 'verify' | 'enroll';
  @ApiProperty() mfaToken!: string;
}

export class MfaSetupResponseDto {
  @ApiProperty({ description: 'The secret, for typing into an authenticator app by hand.' })
  secret!: string;
  @ApiProperty({ description: 'The otpauth:// address the QR code encodes.' })
  otpauthUri!: string;
}

export class MfaEnrolledResponseDto extends AuthSessionDto {
  @ApiProperty({ type: [String], description: 'Shown once. Each works one time.' })
  recoveryCodes!: string[];
}
