-- CreateEnum
CREATE TYPE "newsletter_status" AS ENUM ('PENDING', 'CONFIRMED', 'UNSUBSCRIBED');

-- CreateTable
CREATE TABLE "newsletter_subscribers" (
    "id" UUID NOT NULL,
    "email" CITEXT NOT NULL,
    "status" "newsletter_status" NOT NULL DEFAULT 'PENDING',
    "confirm_token_hash" CHAR(64),
    "confirm_token_expires_at" TIMESTAMPTZ(3),
    "confirmation_sent_at" TIMESTAMPTZ(3),
    "unsubscribe_token" VARCHAR(64) NOT NULL,
    "source" VARCHAR(40) NOT NULL DEFAULT 'homepage',
    "confirmed_at" TIMESTAMPTZ(3),
    "unsubscribed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "newsletter_subscribers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "newsletter_subscribers_email_key" ON "newsletter_subscribers"("email");

-- CreateIndex
CREATE UNIQUE INDEX "newsletter_subscribers_confirm_token_hash_key" ON "newsletter_subscribers"("confirm_token_hash");

-- CreateIndex
CREATE UNIQUE INDEX "newsletter_subscribers_unsubscribe_token_key" ON "newsletter_subscribers"("unsubscribe_token");

-- CreateIndex
CREATE INDEX "newsletter_subscribers_status_created_at_idx" ON "newsletter_subscribers"("status", "created_at");


-- Consent has to be on record. Hand-written: Prisma's schema language cannot
-- express a CHECK, and these are the rules the mailing list's legality rests
-- on, so the database holds them rather than trusting every code path.
ALTER TABLE "newsletter_subscribers"
  ADD CONSTRAINT "newsletter_confirmed_has_consent_time"
    CHECK ("status" <> 'CONFIRMED' OR "confirmed_at" IS NOT NULL),
  ADD CONSTRAINT "newsletter_unsubscribed_has_time"
    CHECK ("status" <> 'UNSUBSCRIBED' OR "unsubscribed_at" IS NOT NULL),
  -- A confirmed or unsubscribed address no longer has a link waiting.
  ADD CONSTRAINT "newsletter_only_pending_has_token"
    CHECK ("status" = 'PENDING' OR "confirm_token_hash" IS NULL),
  ADD CONSTRAINT "newsletter_email_shape"
    CHECK ("email" ~ '^[^@\s]+@[^@\s]+$' AND length("email"::text) <= 320);
