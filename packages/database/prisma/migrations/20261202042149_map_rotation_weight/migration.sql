-- Rename, not drop-and-add.
--
-- Prisma generates a DROP/ADD for a renamed column, which would discard every
-- campaign's weight. The table is empty today, but a migration that destroys
-- data when run against a populated database is a migration that will one day
-- be run against one.
ALTER TABLE "homepage_campaigns" RENAME COLUMN "rotationWeight" TO "rotation_weight";
