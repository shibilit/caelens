# ADR 0001 — Foundation stack and versions

**Date:** 2026-11-30
**Status:** Accepted
**Milestone:** M1

## Context

CAELENS needs a production-grade but lean foundation: one storefront, one admin dashboard,
one API, one database, built by a small team on a tight budget.

## Decision

A pnpm workspace containing a modular monolith.

| Choice       | Version   | Reason                                                                  |
| ------------ | --------- | ----------------------------------------------------------------------- |
| Next.js      | 16.4.6    | App Router, server components, Turbopack builds                         |
| React        | 19.3.1    | Required by Next 16                                                     |
| NestJS       | 12.6.3    | Module boundaries, DI, validation, Swagger out of the box               |
| Prisma       | 7.10.1    | Type-safe data access; v7 drops the Rust engine, so deploys are lighter |
| PostgreSQL   | 18        | Relational integrity for stock, orders and payments                     |
| Tailwind CSS | 4.3.5     | Design tokens in CSS, no config file to drift                           |
| TypeScript   | **5.9.3** | See below                                                               |

### TypeScript 5.9, not 7.0

TypeScript 7.0 is published and stable, but its native compiler does not yet support
`emitDecoratorMetadata`, which NestJS depends on for dependency injection. The whole
workspace stays on 5.9.3 so one version governs every package. Revisit once the native
compiler supports decorator metadata.

### Node 24 LTS, not 25

Development happened on Node 25.8.0 and everything works, but Prisma's preinstall and the
NestJS CLI both warn that Node 25 is outside their supported range — it is a _Current_
release, not LTS. CI pins Node 24, and production should too.

## Consequences

- One lockfile, one TypeScript version, one `.env` during development.
- No microservices, no Kubernetes, no Redis until a real workload demands them.
- Workspace packages (`@caelens/shared`, `@caelens/database`) compile to `dist/` and are
  consumed as normal packages by both applications.
