import type { UserRole } from '@caelens/database';

/** The subset of a user that guards attach to the request. Never the hash. */
export interface AuthenticatedUser {
  id: string;
  email: string;
  role: UserRole;
}

/** Claims carried by an access token. */
export interface AccessTokenPayload {
  sub: string;
  email: string;
  role: UserRole;
}

/** Claims carried by a refresh token. `sid` identifies the session row. */
export interface RefreshTokenPayload {
  sub: string;
  sid: string;
}
