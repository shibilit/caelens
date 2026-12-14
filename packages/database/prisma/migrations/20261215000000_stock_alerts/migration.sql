-- Who to email when a sold-out size comes back.
CREATE TABLE "stock_alerts" (
  "id" UUID NOT NULL,
  "variant_id" UUID NOT NULL,
  "email" CITEXT NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "notified_at" TIMESTAMPTZ(3),

  CONSTRAINT "stock_alerts_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "stock_alerts_variant_id_email_key" ON "stock_alerts" ("variant_id", "email");
CREATE INDEX "stock_alerts_notified_at_idx" ON "stock_alerts" ("notified_at");

ALTER TABLE "stock_alerts"
  ADD CONSTRAINT "stock_alerts_variant_id_fkey" FOREIGN KEY ("variant_id")
  REFERENCES "product_variants" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
