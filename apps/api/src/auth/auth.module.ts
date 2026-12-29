import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';

import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { LoginGuardService } from './login-guard.service';
import { MfaService } from './mfa/mfa.service';
import { TurnstileService } from './turnstile.service';
import { PasswordService } from './password.service';
import { TokenService } from './token.service';

@Module({
  // Secrets are passed per-sign and per-verify, never registered globally, so
  // access and refresh tokens can never be validated with the wrong key.
  imports: [JwtModule.register({})],
  controllers: [AuthController],
  providers: [
    AuthService,
    LoginGuardService,
    MfaService,
    PasswordService,
    TokenService,
    TurnstileService,
  ],
  exports: [AuthService, PasswordService, TokenService],
})
export class AuthModule {}
