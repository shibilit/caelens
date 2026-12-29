import { SetMetadata } from '@nestjs/common';

export const RECENT_AUTH_KEY = 'requiresRecentAuth';

/** The audience of the pass issued when someone re-confirms their identity. */
export const STEP_UP_AUDIENCE = 'caelens-stepup';

/**
 * Marks an action that moves money or exports personal data. Even with a valid
 * session, the person must have confirmed their password (and code) in the last
 * few minutes. A stolen or left-open session can look around the dashboard, but
 * cannot refund, pay out or download customer data without also knowing the
 * password and holding the phone.
 *
 * Applies when the dashboard has its own hostname (ADMIN_HOST) or
 * STEP_UP_REQUIRED=true; otherwise it does nothing, so existing setups behave
 * as they did.
 */
export const RequiresRecentAuth = () => SetMetadata(RECENT_AUTH_KEY, true);
