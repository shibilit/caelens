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
