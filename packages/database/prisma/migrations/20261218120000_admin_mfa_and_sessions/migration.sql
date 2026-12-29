-- Authenticator-app (TOTP) login for staff, and shorter sessions for them.

ALTER TABLE "users"
  ADD COLUMN "mfa_secret_enc" TEXT,
  ADD COLUMN "mfa_enabled_at" TIMESTAMPTZ(3),
  ADD COLUMN "mfa_last_step" INTEGER;

ALTER TABLE "refresh_sessions"
  ADD COLUMN "family_started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "admin" BOOLEAN NOT NULL DEFAULT false;

-- Recovery codes: hashed, one use each.
CREATE TABLE "mfa_recovery_codes" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "code_hash" TEXT NOT NULL,
    "used_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mfa_recovery_codes_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "mfa_recovery_codes_user_id_code_hash_key" ON "mfa_recovery_codes"("user_id", "code_hash");
CREATE INDEX "mfa_recovery_codes_user_id_idx" ON "mfa_recovery_codes"("user_id");

ALTER TABLE "mfa_recovery_codes" ADD CONSTRAINT "mfa_recovery_codes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
