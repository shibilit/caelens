-- Invariants the selection logic relies on.
--
-- Prisma cannot express a CHECK or a partial unique index, so these are
-- hand-written. Each turns a rule the application would otherwise have to
-- remember into something the database refuses to break.

-- A window that ends before it starts is never open: a campaign that
-- silently never appears, with nothing to show for why.
ALTER TABLE "homepage_campaign_schedules"
  ADD CONSTRAINT "schedule_ends_after_start" CHECK ("end_at" > "start_at");

ALTER TABLE "homepage_overrides"
  ADD CONSTRAINT "override_expires_after_start" CHECK ("expires_at" > "starts_at");

-- Only one override active at a time (PRD §11.8). An expired override stays
-- ACTIVE in the row and is filtered by date, so this is a partial index on
-- the status alone: cancelling is what frees the slot.
CREATE UNIQUE INDEX "homepage_overrides_one_active_idx"
  ON "homepage_overrides" ("status")
  WHERE "status" = 'ACTIVE';

-- A weight of zero under WEIGHTED means a campaign that can never be chosen,
-- which is what is_eligible_for_rotation is for.
ALTER TABLE "homepage_campaigns"
  ADD CONSTRAINT "campaign_rotation_weight_positive" CHECK ("rotation_weight" > 0);

-- Settings that would never advance, or look back a negative number of
-- periods.
ALTER TABLE "homepage_rotation_settings"
  ADD CONSTRAINT "rotation_interval_count_positive" CHECK ("interval_count" > 0);

ALTER TABLE "homepage_rotation_settings"
  ADD CONSTRAINT "rotation_avoid_recent_non_negative" CHECK ("avoid_recent_count" >= 0);

-- Exactly one default theme, by the same partial-index trick as the active
-- hero asset.
CREATE UNIQUE INDEX "homepage_scene_themes_one_default_idx"
  ON "homepage_scene_themes" ("is_default")
  WHERE "is_default";
