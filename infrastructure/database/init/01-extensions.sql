-- Extensions CAELENS relies on. Runs once, when the data volume is first created.
CREATE EXTENSION IF NOT EXISTS "pgcrypto";   -- gen_random_uuid()
CREATE EXTENSION IF NOT EXISTS "citext";     -- case-insensitive email column
CREATE EXTENSION IF NOT EXISTS "pg_trgm";    -- product search (M4)
