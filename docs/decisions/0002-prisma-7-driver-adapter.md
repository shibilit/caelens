# ADR 0002 — Prisma 7 configuration and driver adapter

**Date:** 2026-11-30
**Status:** Accepted
**Milestone:** M1

## Context

Prisma 7 removes the Rust query engine and changes how connections are configured. A
`url = env("DATABASE_URL")` line inside `datasource db` is now a schema validation error.

## Decision

Split the connection concern in two:

1. **Migrations and introspection** read the URL from `packages/database/prisma.config.ts`,
   which loads the repository-root `.env` through `dotenv`.
2. **Runtime** receives the URL through the `@prisma/adapter-pg` driver adapter.
   `createPrismaAdapter()` in `packages/database/src/client.ts` is the only place that reads
   `DATABASE_URL` for the client, and it throws a clear error when the variable is missing.

The generated client is emitted as TypeScript into `packages/database/src/generated/prisma`,
compiled into `dist/` with the rest of the package, and re-exported from
`@caelens/database`. The generated directory is git-ignored and recreated by the package's
`postinstall` script.

## Consequences

- Applications import Prisma types from `@caelens/database`, never from a generated path.
- `pg` is a real runtime dependency; connection pooling is a Node-side concern now.
- Deploy images are smaller — no engine binary to download or match to a platform.
- Prisma 8 is in release-candidate. Stay on 7.x until it is stable and the migration guide
  has settled.
