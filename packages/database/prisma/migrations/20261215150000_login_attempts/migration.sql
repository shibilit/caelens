-- Failed sign-ins per email address, to slow guessing that comes from many addresses at once.
CREATE TABLE "login_attempts" (
  "email" CITEXT NOT NULL,
  "failures" INTEGER NOT NULL DEFAULT 0,
  "window_started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "locked_until" TIMESTAMPTZ(3),
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "login_attempts_pkey" PRIMARY KEY ("email")
);

CREATE INDEX "login_attempts_updated_at_idx" ON "login_attempts" ("updated_at");

ALTER TABLE "login_attempts"
  ADD CONSTRAINT "login_attempts_failures_not_negative" CHECK ("failures" >= 0);
