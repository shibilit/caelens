-- CreateEnum
CREATE TYPE "DispatchStatus" AS ENUM ('REQUESTED', 'CONFIRMED', 'PACKED', 'DISPATCHED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ShipmentStatus" AS ENUM ('PENDING', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED', 'FAILED', 'RTO');

-- CreateEnum
CREATE TYPE "ShippingPayer" AS ENUM ('CAELENS', 'SUPPLIER', 'CUSTOMER');

-- CreateEnum
CREATE TYPE "PayableStatus" AS ENUM ('PENDING', 'ELIGIBLE', 'ON_HOLD', 'SETTLED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ReturnKind" AS ENUM ('REFUND', 'EXCHANGE');

-- CreateEnum
CREATE TYPE "ReturnStatus" AS ENUM ('REQUESTED', 'APPROVED', 'REJECTED', 'IN_TRANSIT', 'RECEIVED', 'RESOLVED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ReturnedCondition" AS ENUM ('GOOD', 'DAMAGED', 'WRONG_ITEM');

-- CreateTable
CREATE TABLE "suppliers" (
    "id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "contact_name" VARCHAR(160),
    "email" VARCHAR(320),
    "phone" VARCHAR(20),
    "address_line1" VARCHAR(200),
    "city" VARCHAR(120),
    "state" VARCHAR(120),
    "postal_code" VARCHAR(12),
    "payment_terms" TEXT,
    "settlement_days" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_products" (
    "id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "supplier_sku" VARCHAR(80),
    "cost_price_paise" INTEGER NOT NULL,
    "is_preferred" BOOLEAN NOT NULL DEFAULT true,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "supplier_products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_dispatches" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "status" "DispatchStatus" NOT NULL DEFAULT 'REQUESTED',
    "cost_paise" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT,
    "supplier_note" TEXT,
    "rejection_reason" VARCHAR(300),
    "requested_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "confirmed_at" TIMESTAMPTZ(3),
    "packed_at" TIMESTAMPTZ(3),
    "dispatched_at" TIMESTAMPTZ(3),
    "actor_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "supplier_dispatches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shipments" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "dispatch_id" UUID,
    "status" "ShipmentStatus" NOT NULL DEFAULT 'PENDING',
    "courier_name" VARCHAR(120),
    "tracking_number" VARCHAR(120),
    "tracking_url" VARCHAR(600),
    "shipping_cost_paise" INTEGER NOT NULL DEFAULT 0,
    "shipping_paid_by" "ShippingPayer" NOT NULL DEFAULT 'SUPPLIER',
    "shipping_recovered_paise" INTEGER NOT NULL DEFAULT 0,
    "shipped_at" TIMESTAMPTZ(3),
    "delivered_at" TIMESTAMPTZ(3),
    "expected_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "shipments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shipment_events" (
    "id" UUID NOT NULL,
    "shipment_id" UUID NOT NULL,
    "status" "ShipmentStatus" NOT NULL,
    "description" VARCHAR(400) NOT NULL,
    "location" VARCHAR(160),
    "occurred_at" TIMESTAMPTZ(3) NOT NULL,
    "source" VARCHAR(40) NOT NULL DEFAULT 'MANUAL',
    "actor_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shipment_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_payables" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "dispatch_id" UUID,
    "status" "PayableStatus" NOT NULL DEFAULT 'PENDING',
    "amount_paise" INTEGER NOT NULL,
    "shipping_adjustment_paise" INTEGER NOT NULL DEFAULT 0,
    "deduction_paise" INTEGER NOT NULL DEFAULT 0,
    "deduction_note" VARCHAR(400),
    "payable_paise" INTEGER NOT NULL,
    "eligible_at" TIMESTAMPTZ(3),
    "settled_at" TIMESTAMPTZ(3),
    "hold_reason" VARCHAR(300),
    "settlement_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "supplier_payables_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_settlements" (
    "id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "reference" VARCHAR(120) NOT NULL,
    "method" VARCHAR(40),
    "amount_paise" INTEGER NOT NULL,
    "paid_at" TIMESTAMPTZ(3) NOT NULL,
    "note" TEXT,
    "actor_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supplier_settlements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "returns" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "return_number" VARCHAR(24) NOT NULL,
    "kind" "ReturnKind" NOT NULL DEFAULT 'REFUND',
    "status" "ReturnStatus" NOT NULL DEFAULT 'REQUESTED',
    "reason" VARCHAR(300) NOT NULL,
    "customer_note" VARCHAR(500),
    "internal_note" TEXT,
    "rejection_reason" VARCHAR(300),
    "approved_refund_paise" INTEGER,
    "requested_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approved_at" TIMESTAMPTZ(3),
    "received_at" TIMESTAMPTZ(3),
    "resolved_at" TIMESTAMPTZ(3),
    "actor_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "returns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "return_items" (
    "id" UUID NOT NULL,
    "return_id" UUID NOT NULL,
    "order_item_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "condition" "ReturnedCondition",
    "restocked" BOOLEAN NOT NULL DEFAULT false,
    "restocked_at" TIMESTAMPTZ(3),
    "note" VARCHAR(400),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "return_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "suppliers_code_key" ON "suppliers"("code");

-- CreateIndex
CREATE INDEX "suppliers_is_active_idx" ON "suppliers"("is_active");

-- CreateIndex
CREATE INDEX "supplier_products_variant_id_is_preferred_idx" ON "supplier_products"("variant_id", "is_preferred");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_products_supplier_id_variant_id_key" ON "supplier_products"("supplier_id", "variant_id");

-- CreateIndex
CREATE INDEX "supplier_dispatches_supplier_id_status_idx" ON "supplier_dispatches"("supplier_id", "status");

-- CreateIndex
CREATE INDEX "supplier_dispatches_status_requested_at_idx" ON "supplier_dispatches"("status", "requested_at");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_dispatches_order_id_key" ON "supplier_dispatches"("order_id");

-- CreateIndex
CREATE INDEX "shipments_order_id_idx" ON "shipments"("order_id");

-- CreateIndex
CREATE INDEX "shipments_status_idx" ON "shipments"("status");

-- CreateIndex
CREATE INDEX "shipments_tracking_number_idx" ON "shipments"("tracking_number");

-- CreateIndex
CREATE INDEX "shipment_events_shipment_id_occurred_at_idx" ON "shipment_events"("shipment_id", "occurred_at");

-- CreateIndex
CREATE INDEX "supplier_payables_supplier_id_status_idx" ON "supplier_payables"("supplier_id", "status");

-- CreateIndex
CREATE INDEX "supplier_payables_status_eligible_at_idx" ON "supplier_payables"("status", "eligible_at");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_payables_order_id_key" ON "supplier_payables"("order_id");

-- CreateIndex
CREATE INDEX "supplier_settlements_supplier_id_paid_at_idx" ON "supplier_settlements"("supplier_id", "paid_at");

-- CreateIndex
CREATE UNIQUE INDEX "returns_return_number_key" ON "returns"("return_number");

-- CreateIndex
CREATE INDEX "returns_order_id_idx" ON "returns"("order_id");

-- CreateIndex
CREATE INDEX "returns_status_requested_at_idx" ON "returns"("status", "requested_at");

-- CreateIndex
CREATE INDEX "return_items_order_item_id_idx" ON "return_items"("order_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "return_items_return_id_order_item_id_key" ON "return_items"("return_id", "order_item_id");

-- AddForeignKey
ALTER TABLE "supplier_products" ADD CONSTRAINT "supplier_products_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_products" ADD CONSTRAINT "supplier_products_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_dispatches" ADD CONSTRAINT "supplier_dispatches_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_dispatches" ADD CONSTRAINT "supplier_dispatches_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_dispatch_id_fkey" FOREIGN KEY ("dispatch_id") REFERENCES "supplier_dispatches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shipment_events" ADD CONSTRAINT "shipment_events_shipment_id_fkey" FOREIGN KEY ("shipment_id") REFERENCES "shipments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_payables" ADD CONSTRAINT "supplier_payables_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_payables" ADD CONSTRAINT "supplier_payables_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_payables" ADD CONSTRAINT "supplier_payables_settlement_id_fkey" FOREIGN KEY ("settlement_id") REFERENCES "supplier_settlements"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_settlements" ADD CONSTRAINT "supplier_settlements_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "returns" ADD CONSTRAINT "returns_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "return_items" ADD CONSTRAINT "return_items_return_id_fkey" FOREIGN KEY ("return_id") REFERENCES "returns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "return_items" ADD CONSTRAINT "return_items_order_item_id_fkey" FOREIGN KEY ("order_item_id") REFERENCES "order_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ===========================================================================
-- Hand-written additions. Mostly rules about money owed, which is the part of
-- this schema that costs real cash when the application forgets something.
-- ===========================================================================

-- Return numbers come from their own sequence, like order numbers.
CREATE SEQUENCE IF NOT EXISTS returns_number_seq AS BIGINT START WITH 1 INCREMENT BY 1;

ALTER TABLE "supplier_products"
  ADD CONSTRAINT "supplier_products_cost_non_negative"
      CHECK ("cost_price_paise" >= 0);

ALTER TABLE "supplier_dispatches"
  ADD CONSTRAINT "supplier_dispatches_cost_non_negative"
      CHECK ("cost_paise" >= 0);

ALTER TABLE "shipments"
  ADD CONSTRAINT "shipments_amounts_non_negative"
      CHECK ("shipping_cost_paise" >= 0 AND "shipping_recovered_paise" >= 0);

-- The payable must equal its parts. A settlement run adds these up, so one
-- that disagrees with its own arithmetic is money paid by accident.
ALTER TABLE "supplier_payables"
  ADD CONSTRAINT "supplier_payables_amounts_non_negative"
      CHECK ("amount_paise" >= 0 AND "deduction_paise" >= 0),
  ADD CONSTRAINT "supplier_payables_total_is_sum_of_parts"
      CHECK ("payable_paise"
             = "amount_paise" + "shipping_adjustment_paise" - "deduction_paise"),
  -- Deducting more than the goods were worth would mean the supplier owes us,
  -- which this table cannot express and must not pretend to.
  ADD CONSTRAINT "supplier_payables_deduction_within_amount"
      CHECK ("deduction_paise" <= "amount_paise" + "shipping_adjustment_paise"),
  -- A payable cannot be settled without a settlement to point at, and cannot
  -- be eligible without the moment it became eligible. The status and the
  -- evidence for it travel together.
  ADD CONSTRAINT "supplier_payables_settled_has_settlement"
      CHECK ("status" <> 'SETTLED' OR ("settlement_id" IS NOT NULL AND "settled_at" IS NOT NULL)),
  ADD CONSTRAINT "supplier_payables_eligible_has_timestamp"
      CHECK ("status" NOT IN ('ELIGIBLE', 'SETTLED') OR "eligible_at" IS NOT NULL),
  ADD CONSTRAINT "supplier_payables_hold_has_reason"
      CHECK ("status" <> 'ON_HOLD' OR "hold_reason" IS NOT NULL);

ALTER TABLE "supplier_settlements"
  ADD CONSTRAINT "supplier_settlements_amount_positive"
      CHECK ("amount_paise" > 0);

ALTER TABLE "return_items"
  ADD CONSTRAINT "return_items_quantity_positive"
      CHECK ("quantity" > 0),
  -- Only an item confirmed good goes back into stock. Restocking something
  -- damaged is how a shop sells a broken garment twice.
  ADD CONSTRAINT "return_items_only_good_restocked"
      CHECK (NOT "restocked" OR "condition" = 'GOOD');

ALTER TABLE "returns"
  ADD CONSTRAINT "returns_refund_non_negative"
      CHECK ("approved_refund_paise" IS NULL OR "approved_refund_paise" >= 0),
  ADD CONSTRAINT "returns_rejected_has_reason"
      CHECK ("status" <> 'REJECTED' OR "rejection_reason" IS NOT NULL);
