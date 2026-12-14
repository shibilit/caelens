-- Express delivery: an extra charge and a faster estimate per zone, and the
-- speed each order was placed with.
CREATE TYPE "DeliverySpeed" AS ENUM ('STANDARD', 'EXPRESS');

ALTER TABLE "shipping_zones"
  ADD COLUMN "express_extra_paise" INTEGER,
  ADD COLUMN "express_min_days" INTEGER,
  ADD COLUMN "express_max_days" INTEGER;

ALTER TABLE "orders"
  ADD COLUMN "delivery_speed" "DeliverySpeed" NOT NULL DEFAULT 'STANDARD';

-- A zone offers express completely or not at all. The IS NOT NULL checks matter:
-- a comparison with a null is neither true nor false, and a check lets that pass.
ALTER TABLE "shipping_zones"
  ADD CONSTRAINT "shipping_zones_express_is_whole" CHECK (
    ("express_extra_paise" IS NULL AND "express_min_days" IS NULL AND "express_max_days" IS NULL)
    OR (
      "express_extra_paise" IS NOT NULL
      AND "express_min_days" IS NOT NULL
      AND "express_max_days" IS NOT NULL
      AND "express_extra_paise" >= 0
      AND "express_min_days" >= 0
      AND "express_max_days" >= "express_min_days"
    )
  );
