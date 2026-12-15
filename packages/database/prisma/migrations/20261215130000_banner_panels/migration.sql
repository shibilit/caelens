-- The photographs for the home page banner, set from the dashboard.
CREATE TABLE "banner_panels" (
  "id" UUID NOT NULL,
  "position" SMALLINT NOT NULL,
  "image_url" VARCHAR(600) NOT NULL,
  "alt_text" VARCHAR(300) NOT NULL DEFAULT '',
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,

  CONSTRAINT "banner_panels_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "banner_panels_position_key" ON "banner_panels" ("position");

-- Three places, left to right.
ALTER TABLE "banner_panels"
  ADD CONSTRAINT "banner_panels_position_is_one_to_three" CHECK ("position" BETWEEN 1 AND 3);
