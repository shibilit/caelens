-- CreateEnum
CREATE TYPE "CampaignStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'PAUSED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "SelectionMode" AS ENUM ('OVERRIDE', 'SCHEDULED', 'ROTATION', 'FALLBACK');

-- CreateEnum
CREATE TYPE "SelectionStrategy" AS ENUM ('ROUND_ROBIN', 'WEIGHTED');

-- CreateEnum
CREATE TYPE "RotationInterval" AS ENUM ('HOUR', 'DAY', 'WEEK');

-- CreateEnum
CREATE TYPE "OverrideStatus" AS ENUM ('ACTIVE', 'CANCELLED');

-- CreateTable
CREATE TABLE "homepage_scene_themes" (
    "id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "background_color" VARCHAR(7) NOT NULL DEFAULT '#171411',
    "ring_enabled" BOOLEAN NOT NULL DEFAULT true,
    "ring_color" VARCHAR(7) NOT NULL DEFAULT '#dda66d',
    "ring_speed" DOUBLE PRECISION NOT NULL DEFAULT 0.08,
    "light_intensity" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "homepage_scene_themes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "homepage_campaigns" (
    "id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "slug" VARCHAR(180) NOT NULL,
    "status" "CampaignStatus" NOT NULL DEFAULT 'DRAFT',
    "product_id" UUID,
    "garment_asset_id" UUID NOT NULL,
    "backdrop_asset_id" UUID,
    "theme_id" UUID,
    "overline" VARCHAR(80) NOT NULL DEFAULT '',
    "heading_top" VARCHAR(60) NOT NULL,
    "heading_bottom" VARCHAR(60) NOT NULL,
    "subtitle" VARCHAR(240) NOT NULL DEFAULT '',
    "button_text" VARCHAR(40) NOT NULL DEFAULT 'Shop Now',
    "button_url" VARCHAR(300) NOT NULL DEFAULT '/shop',
    "priority" INTEGER NOT NULL DEFAULT 0,
    "rotationWeight" INTEGER NOT NULL DEFAULT 1,
    "is_eligible_for_rotation" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "homepage_campaigns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "homepage_campaign_schedules" (
    "id" UUID NOT NULL,
    "campaign_id" UUID NOT NULL,
    "start_at" TIMESTAMPTZ(3) NOT NULL,
    "end_at" TIMESTAMPTZ(3) NOT NULL,
    "timezone" VARCHAR(64) NOT NULL DEFAULT 'Asia/Kolkata',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "homepage_campaign_schedules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "homepage_overrides" (
    "id" UUID NOT NULL,
    "campaign_id" UUID NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "status" "OverrideStatus" NOT NULL DEFAULT 'ACTIVE',
    "note" VARCHAR(300),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "homepage_overrides_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "homepage_rotation_settings" (
    "id" VARCHAR(20) NOT NULL DEFAULT 'default',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "interval" "RotationInterval" NOT NULL DEFAULT 'DAY',
    "interval_count" INTEGER NOT NULL DEFAULT 1,
    "avoid_recent_count" INTEGER NOT NULL DEFAULT 7,
    "strategy" "SelectionStrategy" NOT NULL DEFAULT 'ROUND_ROBIN',
    "timezone" VARCHAR(64) NOT NULL DEFAULT 'Asia/Kolkata',
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "homepage_rotation_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "homepage_rotation_history" (
    "id" UUID NOT NULL,
    "period_key" VARCHAR(32) NOT NULL,
    "campaign_id" UUID NOT NULL,
    "product_id" UUID,
    "mode" "SelectionMode" NOT NULL,
    "active_date" DATE NOT NULL,
    "selected_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "homepage_rotation_history_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "homepage_scene_themes_name_key" ON "homepage_scene_themes"("name");

-- CreateIndex
CREATE UNIQUE INDEX "homepage_campaigns_slug_key" ON "homepage_campaigns"("slug");

-- CreateIndex
CREATE INDEX "homepage_campaigns_status_priority_idx" ON "homepage_campaigns"("status", "priority");

-- CreateIndex
CREATE INDEX "homepage_campaigns_status_is_eligible_for_rotation_idx" ON "homepage_campaigns"("status", "is_eligible_for_rotation");

-- CreateIndex
CREATE INDEX "homepage_campaign_schedules_start_at_end_at_idx" ON "homepage_campaign_schedules"("start_at", "end_at");

-- CreateIndex
CREATE INDEX "homepage_campaign_schedules_campaign_id_idx" ON "homepage_campaign_schedules"("campaign_id");

-- CreateIndex
CREATE INDEX "homepage_overrides_status_expires_at_idx" ON "homepage_overrides"("status", "expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "homepage_rotation_history_period_key_key" ON "homepage_rotation_history"("period_key");

-- CreateIndex
CREATE INDEX "homepage_rotation_history_campaign_id_selected_at_idx" ON "homepage_rotation_history"("campaign_id", "selected_at");

-- CreateIndex
CREATE INDEX "homepage_rotation_history_active_date_idx" ON "homepage_rotation_history"("active_date");

-- AddForeignKey
ALTER TABLE "homepage_campaigns" ADD CONSTRAINT "homepage_campaigns_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "homepage_campaigns" ADD CONSTRAINT "homepage_campaigns_garment_asset_id_fkey" FOREIGN KEY ("garment_asset_id") REFERENCES "hero_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "homepage_campaigns" ADD CONSTRAINT "homepage_campaigns_backdrop_asset_id_fkey" FOREIGN KEY ("backdrop_asset_id") REFERENCES "hero_assets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "homepage_campaigns" ADD CONSTRAINT "homepage_campaigns_theme_id_fkey" FOREIGN KEY ("theme_id") REFERENCES "homepage_scene_themes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "homepage_campaign_schedules" ADD CONSTRAINT "homepage_campaign_schedules_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "homepage_campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "homepage_overrides" ADD CONSTRAINT "homepage_overrides_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "homepage_campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "homepage_rotation_history" ADD CONSTRAINT "homepage_rotation_history_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "homepage_campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;
