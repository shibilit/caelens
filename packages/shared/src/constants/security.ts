/**
 * Argon2id parameters, in one place so the API and the database seed cannot
 * drift apart and produce hashes the other cannot verify.
 *
 * OWASP's 2024 baseline: 19 MiB of memory, 2 iterations, 1 lane. Raising
 * `memoryCost` is the lever if the hosting tier allows it.
 */
export const ARGON2_PARAMS = {
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
} as const;

/** Minimum password length. Length beats composition rules. */
export const MIN_PASSWORD_LENGTH = 10;
export const MAX_PASSWORD_LENGTH = 200;
