-- Integrity the application cannot accidentally bypass.
--
-- Prisma's schema language cannot express CHECK constraints, so these are
-- hand-written. They are the invariants that would otherwise only hold while
-- every write path remembers to -- and stock accuracy and pricing are exactly
-- where a forgotten check becomes a refund.

-- Money is paise: never negative, and a "was" price that is not higher than
-- the real price is a lie to the customer.
ALTER TABLE "products"
  ADD CONSTRAINT "products_base_price_non_negative" CHECK ("base_price" >= 0);

ALTER TABLE "products"
  ADD CONSTRAINT "products_compare_at_price_higher"
  CHECK ("compare_at_price" IS NULL OR "compare_at_price" > "base_price");

ALTER TABLE "product_variants"
  ADD CONSTRAINT "product_variants_price_non_negative"
  CHECK ("price" IS NULL OR "price" >= 0);

-- Stock cannot go below zero. Overselling has to fail loudly at the database,
-- not quietly in whichever code path forgot to look.
ALTER TABLE "product_variants"
  ADD CONSTRAINT "product_variants_stock_non_negative" CHECK ("stock_quantity" >= 0);

ALTER TABLE "product_variants"
  ADD CONSTRAINT "product_variants_low_stock_non_negative"
  CHECK ("low_stock_threshold" >= 0);

-- A swatch that is not a colour breaks the storefront's filters.
ALTER TABLE "colors"
  ADD CONSTRAINT "colors_hex_code_format" CHECK ("hex_code" ~ '^#[0-9a-fA-F]{6}$');

-- A published product must have a publication date; that date is what the
-- storefront sorts "new arrivals" by.
ALTER TABLE "products"
  ADD CONSTRAINT "products_published_has_date"
  CHECK ("status" <> 'PUBLISHED' OR "published_at" IS NOT NULL);
