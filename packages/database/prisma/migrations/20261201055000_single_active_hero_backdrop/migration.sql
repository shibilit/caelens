-- Only one hero backdrop may be active at a time.
--
-- Prisma's schema language cannot express a partial unique index, so this is
-- hand-written. It makes "exactly one active backdrop" a database guarantee
-- rather than something the application has to remember, which matters because
-- activation is a two-step write (deactivate the old, activate the new).
CREATE UNIQUE INDEX "hero_backdrops_one_active_idx"
  ON "hero_backdrops" ("is_active")
  WHERE "is_active";
