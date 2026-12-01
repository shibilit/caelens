import { SetMetadata } from '@nestjs/common';
import type { UserRole } from '@caelens/database';

export const ROLES_KEY = 'caelens:roles';

/** Restricts a route to the listed roles. Enforced by RolesGuard. */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);
