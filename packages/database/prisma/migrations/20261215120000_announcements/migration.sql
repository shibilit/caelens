-- Offers and notices for the strip above the header, set from the dashboard.
CREATE TABLE "announcements" (
  "id" UUID NOT NULL,
  "message" VARCHAR(120) NOT NULL,
  "link_url" VARCHAR(300),
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "starts_at" TIMESTAMPTZ(3),
  "ends_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,

  CONSTRAINT "announcements_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "announcements_is_active_starts_at_ends_at_idx"
  ON "announcements" ("is_active", "starts_at", "ends_at");

-- A blank message would draw an empty black strip.
ALTER TABLE "announcements"
  ADD CONSTRAINT "announcements_message_not_blank" CHECK (length(btrim("message")) > 0);

-- Only a page on this site, or a secure address: never a script or a protocol-relative link.
ALTER TABLE "announcements"
  ADD CONSTRAINT "announcements_link_is_safe" CHECK (
    "link_url" IS NULL
    OR "link_url" ~ '^(/([^/[:space:]][^[:space:]]*)?|https://[^[:space:]]+)$'
  );

-- IS NULL checks are spelled out: a comparison with a null passes a CHECK either way.
ALTER TABLE "announcements"
  ADD CONSTRAINT "announcements_ends_after_it_starts" CHECK (
    "starts_at" IS NULL OR "ends_at" IS NULL OR "ends_at" > "starts_at"
  );
