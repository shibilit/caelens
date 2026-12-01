-- Generalise hero_backdrops into hero_assets.
--
-- Written by hand rather than generated: Prisma sees a renamed table as a drop
-- and a create, which would throw away the backdrop an admin has already made
-- live. ALTER ... RENAME keeps the rows and their ids.

-- CreateEnum
CREATE TYPE "HeroAssetKind" AS ENUM ('BACKDROP', 'GARMENT');

-- Rename the table and everything attached to it, so the names match the model.
ALTER TABLE "hero_backdrops" RENAME TO "hero_assets";
ALTER TABLE "hero_assets" RENAME CONSTRAINT "hero_backdrops_pkey" TO "hero_assets_pkey";
ALTER TABLE "hero_assets"
  RENAME CONSTRAINT "hero_backdrops_uploaded_by_id_fkey" TO "hero_assets_uploaded_by_id_fkey";

-- Everything that exists today is a backdrop.
ALTER TABLE "hero_assets" ADD COLUMN "kind" "HeroAssetKind" NOT NULL DEFAULT 'BACKDROP';

-- Garment display settings. Defaults suit a bare cutout: draw the rings, no
-- edge mask, full size.
ALTER TABLE "hero_assets" ADD COLUMN "show_rings" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "hero_assets" ADD COLUMN "mask_edges" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "hero_assets" ADD COLUMN "scale_percent" INTEGER NOT NULL DEFAULT 100;
ALTER TABLE "hero_assets" ADD COLUMN "offset_y_percent" INTEGER NOT NULL DEFAULT 0;

-- Indexes: one active asset *per kind*, not one overall.
DROP INDEX "hero_backdrops_one_active_idx";
DROP INDEX "hero_backdrops_is_active_idx";
DROP INDEX "hero_backdrops_created_at_idx";

CREATE UNIQUE INDEX "hero_assets_one_active_per_kind_idx"
  ON "hero_assets" ("kind")
  WHERE "is_active";

CREATE INDEX "hero_assets_kind_is_active_idx" ON "hero_assets" ("kind", "is_active");
CREATE INDEX "hero_assets_kind_created_at_idx" ON "hero_assets" ("kind", "created_at");
