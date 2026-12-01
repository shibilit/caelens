# ADR 0005 — One library for the hero's images

**Date:** 2026-12-01
**Status:** Accepted — supersedes the `hero_backdrops` table from M2
**Milestone:** M2 (revision)

## Context

M2 made the hero's backdrop admin-managed. The garment floating at the centre was
still a hard-coded file, so changing it meant a deploy. It needs the same
treatment, and M5 will add more pieces again: scene themes, 3D models, posters.

## Decision

One table, `hero_assets`, with a `kind` discriminator (`BACKDROP`, `GARMENT`)
rather than a table and a module per piece. The alternative — copying the service,
controller, DTOs and admin UI for every new kind — multiplies the places a bug can
hide, and M5 would multiply them again.

Display settings live in typed columns, not a JSON blob, so they stay queryable and
validated. Each kind ignores the other's: a backdrop has no use for `show_rings`,
a garment none for `scrim_strength`. The columns are cheap and the alternative
is an untyped bag.

### One active asset per kind

`CREATE UNIQUE INDEX ... ON hero_assets (kind) WHERE is_active`. Activation is a
two-statement write — deactivate the old, activate the new — so it runs in a
transaction. The index means a bug cannot leave two backdrops live or none.

### Renamed, not recreated

Prisma reads a renamed table as a drop and a create, which would have thrown away
the backdrop already live in development. The migration is hand-written with
`ALTER TABLE ... RENAME` so rows and ids survive.

### Rings are a property of the asset

The sand overshirt artwork already contains the gold halo and orbit ring. Drawing
the CSS rings on top of it produces two sets. Rather than detect this — which is
not reliably detectable — `show_rings` is a setting the person uploading the image
answers, defaulting to on for a bare cutout.

`mask_edges` exists for the same reason in reverse: a garment photographed on a
solid backdrop needs its rectangle feathered away, and a transparent cutout must
not be, or its sleeves fade out.

### One request for the whole hero

`GET /homepage/hero` returns the backdrop and the garment together. Two endpoints
would mean two round trips on the critical path of the first paint, for data that
is always needed together.

## Consequences

- Adding a kind in M5 is an enum value and a few columns, not a new module.
- The storefront falls back to bundled artwork per piece, so a missing garment
  does not take the backdrop down with it.
- Mixed-purpose columns need their comments to stay accurate; the schema says
  which kind each applies to.
- `hero_backdrops` and `GET /homepage/backdrop` are gone. Nothing outside this
  repository consumed either.
