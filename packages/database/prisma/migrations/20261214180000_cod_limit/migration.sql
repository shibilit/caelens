-- The largest order a delivery zone will let somebody pay for in cash.
ALTER TABLE "shipping_zones" ADD COLUMN "cod_max_paise" INTEGER;

ALTER TABLE "shipping_zones"
  ADD CONSTRAINT "shipping_zones_cod_max_is_not_negative" CHECK ("cod_max_paise" IS NULL OR "cod_max_paise" >= 0);
