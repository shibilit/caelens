# ADR 0004 — Authentication

**Date:** 2026-12-01
**Status:** Accepted
**Milestone:** M2

## Context

CAELENS needs sessions for customers and for the dashboard, on a platform that
will later hold addresses, orders and payment references. The storefront is
server-rendered, so the session has to be readable during a server render as
well as from the browser.

## Decision

### Cookies, not localStorage

Both tokens live in httpOnly cookies. JavaScript cannot read them, so an XSS bug
in a product page cannot walk away with a session. `SameSite=Lax` rather than
`Strict`: the session must survive the browser arriving back from a payment
provider's redirect in M7, and Lax still blocks cross-site POSTs.

The access token is also returned in the response body. Browsers should ignore
it and use the cookie; it exists for API clients that have no cookie jar.

### Argon2id via @node-rs/argon2

`@node-rs/argon2` ships prebuilt binaries, so there is no node-gyp toolchain to
install on a Windows development machine or in CI. Parameters follow OWASP's
2024 baseline and live in `@caelens/shared`, because both the API and the
database seed produce hashes and they must interoperate.

### Refresh rotation with replay detection

Every refresh issues a new token and revokes its predecessor, chained through
`replacedById`. Presenting a token that was already rotated means it leaked, so
**every** session for that user is revoked — the attacker and the victim are
both signed out, and the victim notices.

Only the SHA-256 hash of a refresh token is stored. SHA-256 rather than Argon2
is right here: the token is 256 bits of entropy, so there is nothing to
brute-force, and refresh happens often enough that a slow hash would hurt.

### Deny by default

`JwtAuthGuard` and `RolesGuard` are global. A route is public only if it says
`@Public()`. The failure mode of forgetting a decorator is a locked endpoint,
not an exposed one.

### The proxy is not the boundary

`apps/web/src/proxy.ts` (Next 16's rename of `middleware`) redirects signed-out
visitors early. It checks only that a cookie is present, because verifying a
signature there would mean shipping the signing secret into the proxy runtime.
Every protected page re-checks with the API, and the API enforces roles on every
request. The proxy improves the experience; it never decides access.

### Not building our own identity provider

No OAuth, no magic links, no MFA yet. Email and password with a recovery flow
covers what the store needs to launch. Admin MFA is in the M8 checklist, and
social sign-in can be added without disturbing any of this.

## Consequences

- An admin account exists from the seed; its password is generated and shown
  once rather than written anywhere.
- The reset link is logged rather than emailed until M6 adds the mailer. That is
  acceptable in development and must not ship: the M6 checklist covers it.
- Access tokens are not revocable before they expire — that is the trade for not
  hitting the database on every request. Fifteen minutes bounds the damage, and
  anything that must take effect immediately (password reset, deactivation)
  revokes the refresh family so the session cannot be renewed.
- Email uniqueness relies on the `citext` column, so casing can never create a
  second account for the same person.
