# Health endpoints

Base URL: `http://localhost:3001/api/v1`

## `GET /health` — readiness

Checks the process **and** its dependencies. Use this for load-balancer readiness and
uptime monitoring.

```json
{
  "status": "ok",
  "service": "caelens-api",
  "version": "0.1.0",
  "environment": "development",
  "uptimeSeconds": 42,
  "timestamp": "2026-11-30T10:57:46.260Z",
  "dependencies": {
    "database": { "status": "ok", "latencyMs": 2.48 }
  }
}
```

`status` is `ok` only when every dependency answers. When PostgreSQL is unreachable the
dependency reports `{"status": "error", "message": "Database is unreachable"}` — the
underlying driver message is logged server-side and never returned to the client.

## `GET /health/live` — liveness

Returns `{"status":"ok","timestamp":"..."}` as long as the process is running. It touches
no dependency, so a database outage does not cause the container to be restarted.

## Response shape

Typed as `HealthResponse` in `@caelens/shared` and validated by `healthResponseSchema`
(Zod). Both the API and the storefront import that one definition.
