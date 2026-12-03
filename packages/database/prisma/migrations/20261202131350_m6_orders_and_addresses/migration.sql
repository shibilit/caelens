-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('PENDING', 'CONFIRMED', 'PROCESSING', 'DISPATCHED', 'DELIVERED', 'CANCELLED', 'RETURNED');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'PAID', 'FAILED', 'REFUNDED', 'PARTIALLY_REFUNDED');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('PREPAID', 'COD');

-- CreateEnum
CREATE TYPE "ReservationStatus" AS ENUM ('HELD', 'COMMITTED', 'RELEASED');

-- CreateEnum
CREATE TYPE "OrderEventKind" AS ENUM ('PLACED', 'CONFIRMED', 'PAYMENT_UPDATED', 'STATUS_CHANGED', 'CANCELLED', 'NOTE');

-- CreateTable
CREATE TABLE "addresses" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "label" VARCHAR(60),
    "full_name" VARCHAR(160) NOT NULL,
    "phone" VARCHAR(20) NOT NULL,
    "line1" VARCHAR(200) NOT NULL,
    "line2" VARCHAR(200),
    "landmark" VARCHAR(160),
    "city" VARCHAR(120) NOT NULL,
    "state" VARCHAR(120) NOT NULL,
    "postal_code" VARCHAR(12) NOT NULL,
    "country_code" VARCHAR(2) NOT NULL DEFAULT 'IN',
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "deleted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "addresses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shipping_zones" (
    "id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "pincode_prefixes" TEXT[],
    "fee_paise" INTEGER NOT NULL DEFAULT 0,
    "free_above_paise" INTEGER,
    "cod_available" BOOLEAN NOT NULL DEFAULT true,
    "cod_fee_paise" INTEGER NOT NULL DEFAULT 0,
    "min_days" INTEGER NOT NULL DEFAULT 3,
    "max_days" INTEGER NOT NULL DEFAULT 7,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "shipping_zones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orders" (
    "id" UUID NOT NULL,
    "order_number" VARCHAR(24) NOT NULL,
    "user_id" UUID,
    "status" "OrderStatus" NOT NULL DEFAULT 'PENDING',
    "payment_status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
    "payment_method" "PaymentMethod" NOT NULL,
    "contact_email" VARCHAR(320) NOT NULL,
    "contact_phone" VARCHAR(20) NOT NULL,
    "subtotal_paise" INTEGER NOT NULL,
    "discount_paise" INTEGER NOT NULL DEFAULT 0,
    "shipping_paise" INTEGER NOT NULL DEFAULT 0,
    "cod_fee_paise" INTEGER NOT NULL DEFAULT 0,
    "tax_paise" INTEGER NOT NULL DEFAULT 0,
    "total_paise" INTEGER NOT NULL,
    "paid_paise" INTEGER NOT NULL DEFAULT 0,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "shipping_address_id" UUID,
    "shipping_zone_id" UUID,
    "ship_full_name" VARCHAR(160) NOT NULL,
    "ship_phone" VARCHAR(20) NOT NULL,
    "ship_line1" VARCHAR(200) NOT NULL,
    "ship_line2" VARCHAR(200),
    "ship_landmark" VARCHAR(160),
    "ship_city" VARCHAR(120) NOT NULL,
    "ship_state" VARCHAR(120) NOT NULL,
    "ship_postal_code" VARCHAR(12) NOT NULL,
    "ship_country" VARCHAR(2) NOT NULL DEFAULT 'IN',
    "estimated_min_days" INTEGER,
    "estimated_max_days" INTEGER,
    "customer_note" VARCHAR(500),
    "internal_note" TEXT,
    "idempotency_key" VARCHAR(80),
    "tracking_token_hash" TEXT,
    "placed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "confirmed_at" TIMESTAMPTZ(3),
    "cancelled_at" TIMESTAMPTZ(3),
    "cancellation_reason" VARCHAR(300),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_items" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "variant_id" UUID,
    "product_id" UUID,
    "product_name" VARCHAR(200) NOT NULL,
    "product_slug" VARCHAR(220) NOT NULL,
    "sku" VARCHAR(64) NOT NULL,
    "size" VARCHAR(20) NOT NULL,
    "color_name" VARCHAR(80) NOT NULL,
    "color_hex" VARCHAR(7) NOT NULL,
    "image_url" VARCHAR(600),
    "unit_price_paise" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "line_total_paise" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_reservations" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "status" "ReservationStatus" NOT NULL DEFAULT 'HELD',
    "expires_at" TIMESTAMPTZ(3),
    "committed_at" TIMESTAMPTZ(3),
    "released_at" TIMESTAMPTZ(3),
    "release_reason" VARCHAR(200),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "inventory_reservations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_events" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "kind" "OrderEventKind" NOT NULL,
    "message" VARCHAR(400) NOT NULL,
    "from_status" "OrderStatus",
    "to_status" "OrderStatus",
    "actor_id" UUID,
    "is_customer_visible" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "addresses_user_id_deleted_at_idx" ON "addresses"("user_id", "deleted_at");

-- CreateIndex
CREATE INDEX "shipping_zones_is_active_idx" ON "shipping_zones"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "orders_order_number_key" ON "orders"("order_number");

-- CreateIndex
CREATE UNIQUE INDEX "orders_idempotency_key_key" ON "orders"("idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "orders_tracking_token_hash_key" ON "orders"("tracking_token_hash");

-- CreateIndex
CREATE INDEX "orders_user_id_placed_at_idx" ON "orders"("user_id", "placed_at");

-- CreateIndex
CREATE INDEX "orders_status_placed_at_idx" ON "orders"("status", "placed_at");

-- CreateIndex
CREATE INDEX "orders_payment_status_idx" ON "orders"("payment_status");

-- CreateIndex
CREATE INDEX "orders_placed_at_idx" ON "orders"("placed_at");

-- CreateIndex
CREATE INDEX "orders_contact_email_idx" ON "orders"("contact_email");

-- CreateIndex
CREATE INDEX "order_items_order_id_idx" ON "order_items"("order_id");

-- CreateIndex
CREATE INDEX "order_items_variant_id_idx" ON "order_items"("variant_id");

-- CreateIndex
CREATE INDEX "inventory_reservations_variant_id_status_idx" ON "inventory_reservations"("variant_id", "status");

-- CreateIndex
CREATE INDEX "inventory_reservations_status_expires_at_idx" ON "inventory_reservations"("status", "expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_reservations_order_id_variant_id_key" ON "inventory_reservations"("order_id", "variant_id");

-- CreateIndex
CREATE INDEX "order_events_order_id_created_at_idx" ON "order_events"("order_id", "created_at");

-- AddForeignKey
ALTER TABLE "addresses" ADD CONSTRAINT "addresses_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_shipping_address_id_fkey" FOREIGN KEY ("shipping_address_id") REFERENCES "addresses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_shipping_zone_id_fkey" FOREIGN KEY ("shipping_zone_id") REFERENCES "shipping_zones"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_reservations" ADD CONSTRAINT "inventory_reservations_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_reservations" ADD CONSTRAINT "inventory_reservations_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_events" ADD CONSTRAINT "order_events_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ===========================================================================
-- Hand-written additions. Prisma's schema language cannot express these, and
-- every one of them is a rule the application would otherwise have to be
-- trusted to remember.
-- ===========================================================================

-- Order numbers come from a sequence, so two orders placed in the same
-- millisecond cannot be given the same one. The application formats it.
CREATE SEQUENCE IF NOT EXISTS orders_number_seq AS BIGINT START WITH 1 INCREMENT BY 1;

-- Exactly one default shipping zone: it is the catch-all for any PIN code no
-- other zone claims, and two catch-alls means the fee depends on row order.
CREATE UNIQUE INDEX "shipping_zones_single_default"
    ON "shipping_zones" ((TRUE))
 WHERE "is_default";

-- One default address per customer, ignoring deleted ones.
CREATE UNIQUE INDEX "addresses_one_default_per_user"
    ON "addresses" ("user_id")
 WHERE "is_default" AND "deleted_at" IS NULL;

-- Indian PIN codes are six digits. Rejected here as well as in the DTO,
-- because a bad PIN code is an undeliverable parcel.
ALTER TABLE "addresses"
  ADD CONSTRAINT "addresses_postal_code_format"
      CHECK ("country_code" <> 'IN' OR "postal_code" ~ '^[1-9][0-9]{5}$');

ALTER TABLE "orders"
  ADD CONSTRAINT "orders_ship_postal_code_format"
      CHECK ("ship_country" <> 'IN' OR "ship_postal_code" ~ '^[1-9][0-9]{5}$');

-- Money is never negative, and a discount never exceeds what is being
-- discounted.
ALTER TABLE "orders"
  ADD CONSTRAINT "orders_amounts_non_negative"
      CHECK ("subtotal_paise"  >= 0
         AND "discount_paise"  >= 0
         AND "shipping_paise"  >= 0
         AND "cod_fee_paise"   >= 0
         AND "tax_paise"       >= 0
         AND "total_paise"     >= 0
         AND "paid_paise"      >= 0),
  ADD CONSTRAINT "orders_discount_within_subtotal"
      CHECK ("discount_paise" <= "subtotal_paise"),
  -- The total must equal its parts. An order whose total disagrees with its
  -- own lines is the single worst row this database could hold.
  ADD CONSTRAINT "orders_total_is_sum_of_parts"
      CHECK ("total_paise"
             = "subtotal_paise" - "discount_paise" + "shipping_paise"
             + "cod_fee_paise" + "tax_paise");

ALTER TABLE "order_items"
  ADD CONSTRAINT "order_items_quantity_positive"
      CHECK ("quantity" > 0),
  ADD CONSTRAINT "order_items_price_non_negative"
      CHECK ("unit_price_paise" >= 0 AND "line_total_paise" >= 0),
  ADD CONSTRAINT "order_items_line_total_is_product"
      CHECK ("line_total_paise" = "unit_price_paise" * "quantity");

ALTER TABLE "inventory_reservations"
  ADD CONSTRAINT "inventory_reservations_quantity_positive"
      CHECK ("quantity" > 0);

ALTER TABLE "shipping_zones"
  ADD CONSTRAINT "shipping_zones_fees_non_negative"
      CHECK ("fee_paise" >= 0
         AND "cod_fee_paise" >= 0
         AND ("free_above_paise" IS NULL OR "free_above_paise" >= 0)),
  ADD CONSTRAINT "shipping_zones_day_range"
      CHECK ("min_days" >= 0 AND "max_days" >= "min_days");

-- A held reservation may not exceed the stock that exists.
--
-- This is a safety net against an application bug, not against concurrency:
-- two transactions inserting at once do not see each other's uncommitted rows,
-- so genuine races are prevented by locking the variant row in the placement
-- transaction. Both together are cheap; either alone is not enough.
CREATE OR REPLACE FUNCTION assert_reservation_within_stock()
RETURNS TRIGGER AS $$
DECLARE
  available INTEGER;
  already_held INTEGER;
BEGIN
  IF NEW.status <> 'HELD' THEN
    RETURN NEW;
  END IF;

  SELECT stock_quantity INTO available
    FROM product_variants
   WHERE id = NEW.variant_id;

  SELECT COALESCE(SUM(quantity), 0) INTO already_held
    FROM inventory_reservations
   WHERE variant_id = NEW.variant_id
     AND status = 'HELD'
     AND id <> NEW.id;

  IF already_held + NEW.quantity > available THEN
    RAISE EXCEPTION
      'Reservation of % would exceed stock for variant % (% in stock, % already held)',
      NEW.quantity, NEW.variant_id, available, already_held
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER inventory_reservations_within_stock
  BEFORE INSERT OR UPDATE OF quantity, status ON "inventory_reservations"
  FOR EACH ROW EXECUTE FUNCTION assert_reservation_within_stock();
