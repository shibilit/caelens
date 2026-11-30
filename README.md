# CAELENS

Premium men's fashion e-commerce platform — storefront, admin dashboard and a dynamic 3D homepage campaign system.

Built as a **modular monolith**: one Next.js application (storefront + admin), one NestJS API, one PostgreSQL database, managed in a pnpm workspace.

---

## Status

| Milestone | Scope                                                                       | State        |
| --------- | --------------------------------------------------------------------------- | ------------ |
| **M1**    | Foundation — monorepo, Next.js, NestJS, PostgreSQL, Prisma, health endpoint | **Complete** |
| M2        | Design system and authentication                                            | Not started  |
| M3        | Products and inventory                                                      | Not started  |
| M4        | Storefront and 3D foundation                                                | Not started  |
| M5        | Dynamic campaign system                                                     | Not started  |
| M6        | Checkout and orders                                                         | Not started  |
| M7        | Payment and supplier workflow                                               | Not started  |
| M8        | Production and launch                                                       | Not started  |

Nothing in this repository processes real payments or real orders yet.

---

## Requirements

| Tool           | Version                                                  |
| -------------- | -------------------------------------------------------- |
| Node.js        | **24 LTS recommended** (20.19+ / 22.12+ / 24+ supported) |
| pnpm           | 12.x — `npm install -g pnpm`                             |
| Docker Desktop | for the local PostgreSQL container                       |
| Git            | any recent version                                       |

> **Note on Node 25.** This repository was built and verified on Node 25.8.0 and everything
> works, but Prisma and the NestJS CLI both print "unsupported engine" warnings: Node 25 is a
> _Current_ release, not LTS. Move to Node 24 LTS before production deployment.

---

## Quick start

```bash
# 1. Install dependencies (also generates the Prisma client)
pnpm install

# 2. Create your local environment file
cp .env.example .env          # Windows PowerShell: Copy-Item .env.example .env

# 3. Start PostgreSQL
pnpm db:up

# 4. Apply migrations
pnpm db:migrate

# 5. Seed the initial admin record (optional)
pnpm db:seed

# 6. Run both applications
pnpm dev
```

| Service            | URL                                 |
| ------------------ | ----------------------------------- |
| Storefront         | http://localhost:3000               |
| API                | http://localhost:3001/api/v1        |
| API docs (Swagger) | http://localhost:3001/api/v1/docs   |
| Health check       | http://localhost:3001/api/v1/health |
| PostgreSQL         | `localhost:5433`                    |

The homepage renders a **System status** panel. If it shows the API and database as `ok`,
the whole chain — Next.js → NestJS → PostgreSQL — is working.

> **Why port 5433?** Port 5432 was already in use on the development machine. The container
> publishes on 5433 to avoid the clash. Change `POSTGRES_PORT` in `.env` if you prefer 5432.

---

## Branching and CI/CD

| Branch    | Role                                            | Deploys to |
| --------- | ----------------------------------------------- | ---------- |
| `main`    | Production-ready. Release merges only.          | production |
| `develop` | Integration branch. Day-to-day work lands here. | staging    |

Day-to-day: branch from `develop`, open a pull request back into `develop`, and
merge `develop` into `main` when a milestone is ready to release.

### Workflows

| Workflow           | Trigger                                  | What it does                                                                       |
| ------------------ | ---------------------------------------- | ---------------------------------------------------------------------------------- |
| `ci.yml`           | push / PR on `main` and `develop`        | Postgres service, migrate, build, typecheck, lint, unit + e2e tests                |
| `cd.yml`           | after CI succeeds on `main` or `develop` | Fires the deploy hook for production (`main`) or staging (`develop`)               |
| `sync-develop.yml` | push to `main`                           | Fast-forwards `develop` to `main`, or opens a sync pull request if it has diverged |

CD never runs on a commit whose CI failed.

### Deploy secrets

CD steps **skip** (they do not fail) while their secret is missing, so the
pipeline is already wired and begins deploying the moment you add these in
**Settings → Secrets and variables → Actions**:

| Secret                          | Used for              |
| ------------------------------- | --------------------- |
| `VERCEL_DEPLOY_HOOK_PRODUCTION` | Storefront, `main`    |
| `VERCEL_DEPLOY_HOOK_STAGING`    | Storefront, `develop` |
| `RENDER_DEPLOY_HOOK_PRODUCTION` | API, `main`           |
| `RENDER_DEPLOY_HOOK_STAGING`    | API, `develop`        |

### Visual Studio

Both branches track `origin`, so **Git Changes** shows Fetch / Pull / Push once
you open the folder. Switch branches from the branch picker in the status bar.

---

## Replacing the placeholder content

The homepage is built to the reference design, but some assets are stand-ins.
Each one is isolated so swapping it does not touch the layout:

| Placeholder                                 | Where                                                  | Replaced by                                                |
| ------------------------------------------- | ------------------------------------------------------ | ---------------------------------------------------------- |
| Hero garment photo                          | `apps/web/public/images/hero/garment-jacket-black.png` | The real 3D scene in M4; drop in a different PNG meanwhile |
| Hero backdrop (CSS gradients)               | `components/home/hero.tsx`                             | Campaign photography                                       |
| Hero slides, swatches, categories, products | `apps/web/src/data/storefront-placeholders.ts`         | Live API data in M3 / M5                                   |
| Product tiles (drawn silhouettes)           | `components/home/garment-silhouette.tsx`               | Product photography on R2 in M3                            |
| Collection-film thumbnail                   | `components/home/hero.tsx`                             | Lookbook poster frame                                      |

Nothing on the page is wired to the API yet except `/status`.

---

## Repository layout

```
caelens/
├── apps/
│   ├── web/                 Next.js 16 — storefront (and admin, from M2)
│   │   └── src/
│   │       ├── app/         App Router routes
│   │       ├── components/  UI components
│   │       └── lib/         API client, env access, utilities
│   └── api/                 NestJS 12 — REST API
│       └── src/
│           ├── config/      Environment validation and typed config
│           ├── common/      Filters, guards, interceptors, pipes
│           ├── prisma/      Database connection lifecycle
│           └── health/      Liveness and readiness probes
├── packages/
│   ├── database/            Prisma schema, migrations, generated client, seed
│   ├── shared/              Types, constants and Zod schemas shared by both apps
│   └── config/              Shared TypeScript configurations
├── infrastructure/
│   └── database/init/       SQL run once when the Postgres volume is created
├── docs/                    Architecture decisions and reference documentation
└── docker-compose.yml       Local PostgreSQL
```

---

## Scripts

Run from the repository root.

| Command                         | Purpose                                             |
| ------------------------------- | --------------------------------------------------- |
| `pnpm dev`                      | Run storefront and API together                     |
| `pnpm dev:web` / `pnpm dev:api` | Run one application                                 |
| `pnpm build`                    | Build packages, then applications                   |
| `pnpm typecheck`                | TypeScript check across every workspace             |
| `pnpm lint`                     | ESLint across every workspace                       |
| `pnpm test`                     | Unit tests                                          |
| `pnpm format`                   | Prettier write                                      |
| `pnpm db:up` / `pnpm db:down`   | Start / stop PostgreSQL                             |
| `pnpm db:migrate`               | Create and apply a migration                        |
| `pnpm db:generate`              | Regenerate the Prisma client                        |
| `pnpm db:studio`                | Open Prisma Studio                                  |
| `pnpm db:seed`                  | Run the seed script                                 |
| `pnpm db:reset`                 | Drop, recreate and re-migrate (destroys local data) |

---

## Technology

**Frontend** — Next.js 16 (App Router, Turbopack), React 19, TypeScript 5.9, Tailwind CSS 4.
Three.js / React Three Fiber, GSAP and Framer Motion arrive in M4.

**Backend** — NestJS 12, Prisma 7, PostgreSQL 18, Swagger, Helmet, class-validator,
rate limiting via `@nestjs/throttler`.

**Prisma 7 note.** Prisma 7 has no Rust query engine. The connection URL is _not_ in
`schema.prisma`: migrations read it from `packages/database/prisma.config.ts`, and the runtime
client receives it through the `@prisma/adapter-pg` driver adapter
(`createPrismaAdapter` in `packages/database/src/client.ts`).

---

## Environment variables

Copy `.env.example` to `.env`. A single file at the repository root serves both applications
during development; production platforms inject their own values.

The API validates its environment at boot with Zod (`apps/api/src/config/env.validation.ts`)
and refuses to start when something required is missing — a misconfigured service should fail
loudly at startup, not quietly during a customer's checkout.

**Never commit a filled-in `.env`.** `.gitignore` already excludes it.

---

## Conventions

- Business logic lives in services, not in React components or controllers.
- All API input is validated server-side with DTOs; client-supplied prices are never trusted.
- Timestamps are stored in UTC; campaign and reporting logic evaluates in `Asia/Kolkata`.
- Database columns use `snake_case`; Prisma models use `camelCase` via `@map`.
- The 3D hero is never required for cart, checkout or payment to work.
