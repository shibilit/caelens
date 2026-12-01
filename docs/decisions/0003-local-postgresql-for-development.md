# ADR 0003 — A locally installed PostgreSQL for development

**Date:** 2026-12-01
**Status:** Accepted — supersedes the Docker-first setup in ADR 0001
**Milestone:** M1 (revision)

## Context

M1 ran development against PostgreSQL in Docker Compose. PostgreSQL 19 turned out to be
installed directly on the development machine already, and a container adds a second
server, a second set of credentials and an extra daemon to remember to start.

## Decision

Development runs against the PostgreSQL server installed on the machine. The container
stays in the repository as an optional fallback.

- `infrastructure/database/local-setup.sql` provisions the `caelens` role, the `caelens`
  database and the `pgcrypto`, `citext` and `pg_trgm` extensions. It is idempotent.
- `infrastructure/scripts/setup-local-db.ps1` locates the newest installation, reads the
  port from its `postgresql.conf`, runs the SQL, then migrates and seeds.
- `pnpm db:docker:up` / `:down` still bring up the container, which publishes on 5433 so
  it can never collide with a local server.
- CI keeps using a `postgres:19-alpine` service container — a throwaway database per run
  is right there, and the version matches development.

### Port

The development machine runs PostgreSQL on **5434**, because 5432 and 5433 are held by
WSL/Docker port forwarders. The port is not hardcoded anywhere: the setup script reads it
from `postgresql.conf`, and the applications read `DATABASE_URL`.

### The role needs CREATEDB

Prisma Migrate creates and drops a shadow database to detect drift, so the application
role is granted `CREATEDB`. That is a development-only grant — migrations are applied in
production with `prisma migrate deploy`, which needs no shadow database, so the production
role should not have it.

### Schema ownership

Since PostgreSQL 15 the `public` schema belongs to `pg_database_owner` rather than being
world-writable, so the setup grants the role explicitly. Without it, Prisma fails to
create tables even though the role owns the database.

## Consequences

- One less daemon to start; the database survives `docker system prune`.
- Query latency on the health check dropped from roughly 40 ms to 2 ms.
- pgAdmin and `psql` work against the development database with no port juggling.
- Each developer provisions their own database, so the setup script is the contract. It
  must stay idempotent and must keep reading the port rather than assuming one.
- No database password is committed. The `caelens` role's password is generated on first
  run and written to the git-ignored `.env`; the superuser's is read from
  `$env:PGPASSWORD` or prompted for, and never stored. `.env.example` ships `CHANGE_ME`,
  which is the script's signal to generate a fresh one.
