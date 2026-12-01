-- =============================================================================
-- CAELENS — local PostgreSQL provisioning.
--
-- Creates the application role and database on a PostgreSQL server installed
-- directly on the developer's machine, then installs the extensions the
-- schema needs.
--
-- No password is stored in this file. One is supplied at call time:
--
--   psql -h localhost -p 5434 -U postgres -d postgres \
--        -v app_password="$APP_PASSWORD" -f infrastructure/database/local-setup.sql
--
-- Normally you do not call it directly — the wrapper generates a password,
-- records it in the git-ignored .env, and applies the migrations:
--
--   powershell -ExecutionPolicy Bypass -File infrastructure/scripts/setup-local-db.ps1
--
-- Safe to run more than once.
-- =============================================================================

\set app_user 'caelens'
\set app_db 'caelens'

\if :{?app_password}
\else
\warn 'app_password is not set. Pass -v app_password=... or use setup-local-db.ps1.'
\quit 1
\endif

-- --- Role ---------------------------------------------------------------
-- CREATE ROLE has no IF NOT EXISTS, so guard it.
SELECT format(
  'CREATE ROLE %I LOGIN PASSWORD %L',
  :'app_user', :'app_password'
)
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'app_user')
\gexec

-- Keep the stored password in step with the caller on a re-run.
SELECT format('ALTER ROLE %I WITH LOGIN PASSWORD %L', :'app_user', :'app_password')
\gexec

-- Prisma Migrate creates and drops a shadow database when it needs to detect
-- drift, so the application role needs CREATEDB on a development machine.
-- Production applies migrations with `prisma migrate deploy`, which builds no
-- shadow database — do not grant this there.
SELECT format('ALTER ROLE %I CREATEDB', :'app_user')
\gexec

-- --- Database -----------------------------------------------------------
SELECT format('CREATE DATABASE %I OWNER %I ENCODING ''UTF8''', :'app_db', :'app_user')
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = :'app_db')
\gexec

-- --- Extensions ---------------------------------------------------------
-- Installed inside the application database, as the superuser.
\connect :app_db

CREATE EXTENSION IF NOT EXISTS "pgcrypto";  -- gen_random_uuid()
CREATE EXTENSION IF NOT EXISTS "citext";    -- case-insensitive email column
CREATE EXTENSION IF NOT EXISTS "pg_trgm";   -- product search (M4)

-- The role owns the database, but the public schema has belonged to
-- pg_database_owner since PostgreSQL 15. Grant explicitly, or Prisma cannot
-- create tables.
SELECT format('GRANT ALL ON SCHEMA public TO %I', :'app_user')
\gexec

\echo ''
\echo 'CAELENS local database ready. Role and database: caelens'
\echo ''
