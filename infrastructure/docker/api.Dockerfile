# syntax=docker/dockerfile:1.7
#
# The CAELENS API. Build from the repository root:
#   docker build -f infrastructure/docker/api.Dockerfile -t caelens-api .
#
# Three targets:
#   runtime  (default)  what runs in production: production dependencies only
#   migrate             adds the database tooling, to apply migrations by hand
#
# Node is pinned to a major version here. Before each production build, pin the
# exact image by digest (docker buildx imagetools inspect node:24-bookworm-slim)
# so a rebuilt image can never silently pick up a different base.

ARG NODE_IMAGE=node:24-bookworm-slim

# --- Build ------------------------------------------------------------------
FROM ${NODE_IMAGE} AS build
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true
RUN npm install --global pnpm@12.23.0

WORKDIR /app

# Prisma's generate step reads this while installing. The value is a placeholder:
# nothing connects to it, and the real one is supplied at run time.
ENV DATABASE_URL=postgresql://build:build@localhost:5432/build

COPY pnpm-lock.yaml pnpm-workspace.yaml package.json .npmrc ./
COPY packages ./packages
COPY apps/api ./apps/api
# Only the manifest: pnpm checks the lockfile against every workspace package.
COPY apps/web/package.json ./apps/web/package.json

RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --filter "@caelens/api..."

RUN pnpm --filter "./packages/*" build && pnpm --filter @caelens/api build

# --- Migrations: a one-off job, never started automatically -----------------
FROM build AS migrate
WORKDIR /app/packages/database
CMD ["pnpm", "exec", "prisma", "migrate", "deploy"]

# --- Production dependencies only -------------------------------------------
# pnpm deploy writes a self-contained copy of the API with just what it needs to
# run: no test runner, compiler or Nest CLI. Install scripts are skipped because
# the database client was already generated, and re-running its generator would
# need the Prisma CLI, which is a development tool.
FROM build AS prune
RUN pnpm --filter @caelens/api deploy --prod --ignore-scripts /out

# --- Runtime ----------------------------------------------------------------
FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production
WORKDIR /app

# The base image is rebuilt only now and then, so it can lag behind Debian's own
# security fixes. Apply whatever has been released since, and leave nothing behind.
RUN apt-get update \
    && apt-get upgrade -y --no-install-recommends \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/*

# A running container has no use for a package manager, and npm's own bundled
# packages are what vulnerability scanners flag in the Node base image. Without
# it there is nothing for an attacker to install more tools with, either.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
           /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
           /opt/yarn* /usr/local/bin/yarn /usr/local/bin/yarnpkg

# Source files, tests and build tooling stay behind; only what runs is copied.
COPY --from=prune --chown=node:node /out/node_modules ./node_modules
COPY --from=prune --chown=node:node /out/dist ./dist
COPY --from=prune --chown=node:node /out/package.json ./package.json

# Not root. The API writes nothing to disk: images go to R2.
USER node
EXPOSE 3001

# The readiness probe checks the database as well as the process.
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3001/api/v1/health/live').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "dist/main.js"]
