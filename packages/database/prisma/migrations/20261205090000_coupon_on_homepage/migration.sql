-- A coupon can be advertised in the homepage's promotional banner.
ALTER TABLE "coupons" ADD COLUMN "featured_on_homepage" BOOLEAN NOT NULL DEFAULT false;

-- At most one at a time. Prisma's schema language cannot express a partial
-- unique index, so this is hand-written, like the single active hero
-- backdrop: promoting a coupon unpromotes the last one in the same
-- transaction, and the database refuses a second rather than trusting that.
CREATE UNIQUE INDEX "coupons_one_on_homepage_idx"
  ON "coupons" ("featured_on_homepage")
  WHERE "featured_on_homepage";
