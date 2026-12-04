-- CreateEnum
CREATE TYPE "coupon_kind" AS ENUM ('PERCENT', 'FIXED');

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "coupon_code" VARCHAR(32);

-- CreateTable
CREATE TABLE "coupons" (
    "id" UUID NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "description" VARCHAR(160) NOT NULL,
    "kind" "coupon_kind" NOT NULL,
    "percent_off" INTEGER,
    "amount_off_paise" INTEGER,
    "max_discount_paise" INTEGER,
    "min_subtotal_paise" INTEGER NOT NULL DEFAULT 0,
    "starts_at" TIMESTAMPTZ(3),
    "ends_at" TIMESTAMPTZ(3),
    "usage_limit" INTEGER,
    "per_customer_limit" INTEGER DEFAULT 1,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "coupons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "coupon_redemptions" (
    "id" UUID NOT NULL,
    "coupon_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "user_id" UUID,
    "email" VARCHAR(320) NOT NULL,
    "discount_paise" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "coupon_redemptions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "coupons_code_key" ON "coupons"("code");

-- CreateIndex
CREATE INDEX "coupons_is_active_idx" ON "coupons"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "coupon_redemptions_order_id_key" ON "coupon_redemptions"("order_id");

-- CreateIndex
CREATE INDEX "coupon_redemptions_coupon_id_idx" ON "coupon_redemptions"("coupon_id");

-- CreateIndex
CREATE INDEX "coupon_redemptions_coupon_id_user_id_idx" ON "coupon_redemptions"("coupon_id", "user_id");

-- CreateIndex
CREATE INDEX "coupon_redemptions_coupon_id_email_idx" ON "coupon_redemptions"("coupon_id", "email");

-- AddForeignKey
ALTER TABLE "coupons" ADD CONSTRAINT "coupons_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coupon_redemptions" ADD CONSTRAINT "coupon_redemptions_coupon_id_fkey" FOREIGN KEY ("coupon_id") REFERENCES "coupons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coupon_redemptions" ADD CONSTRAINT "coupon_redemptions_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coupon_redemptions" ADD CONSTRAINT "coupon_redemptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- -----------------------------------------------------------------------------
-- Rules the application also enforces, held here so a bug cannot break them.
-- -----------------------------------------------------------------------------

ALTER TABLE "coupons"
  -- Codes are matched upper-case; a lower-case row would never be found.
  ADD CONSTRAINT "coupons_code_upper_case"
      CHECK ("code" = upper("code") AND "code" ~ '^[A-Z0-9][A-Z0-9_-]{2,31}$'),
  -- A percentage coupon has a percentage and no fixed amount, and the other
  -- way round. 90% is the ceiling: a 100% coupon is a free order, which is a
  -- decision for a person, not a typo in a form.
  ADD CONSTRAINT "coupons_value_matches_kind"
      CHECK (
        ("kind" = 'PERCENT' AND "percent_off" BETWEEN 1 AND 90 AND "amount_off_paise" IS NULL)
        OR
        ("kind" = 'FIXED' AND "amount_off_paise" > 0 AND "percent_off" IS NULL
                          AND "max_discount_paise" IS NULL)
      ),
  ADD CONSTRAINT "coupons_cap_positive"
      CHECK ("max_discount_paise" IS NULL OR "max_discount_paise" > 0),
  ADD CONSTRAINT "coupons_min_subtotal_non_negative"
      CHECK ("min_subtotal_paise" >= 0),
  ADD CONSTRAINT "coupons_limits_positive"
      CHECK (("usage_limit" IS NULL OR "usage_limit" > 0)
         AND ("per_customer_limit" IS NULL OR "per_customer_limit" > 0)),
  ADD CONSTRAINT "coupons_window_in_order"
      CHECK ("starts_at" IS NULL OR "ends_at" IS NULL OR "ends_at" > "starts_at");

ALTER TABLE "coupon_redemptions"
  ADD CONSTRAINT "coupon_redemptions_discount_positive"
      CHECK ("discount_paise" > 0);

-- An order that names a coupon took something off, and one that took
-- something off says which coupon.
ALTER TABLE "orders"
  ADD CONSTRAINT "orders_coupon_matches_discount"
      CHECK (("coupon_code" IS NULL) = ("discount_paise" = 0));
