# ADR 0008 — How the homepage picks itself

**Date:** 2026-12-02
**Status:** Accepted
**Milestone:** M5

## Context

The PRD asks for a homepage that changes on its own (§11): campaigns that an
admin can schedule, pin, or leave to rotate on a daily, weekly or hourly
cycle, with the 3D scene from M4 re-dressing itself rather than reloading.

Three things make that harder than it sounds.

**The homepage is cached.** It is the most-visited page on the site and has
no reason to be rendered per request. But a rotation that re-rolls on every
render would mean two shoppers looking at the same shop see different windows,
and a shopper who reloads sees a third.

**There will be more than one server.** The PRD plans for horizontal scaling.
Two instances starting a new period at the same moment will both decide what
to show, and they must not disagree.

**Four ways of choosing can contradict each other.** A pinned campaign, an
open schedule and an eligible rotation can all apply at once.

## Decision

### A strict order, with no ties possible

Override → schedule → rotation → fallback. The first rule that answers wins;
the rest are never consulted. Within schedules, `priority` breaks overlaps;
within rotation, recency then priority then id — id last so that two servers
computing the same thing reach the same answer rather than flipping a coin.

Fallback is not "nothing". It is the hero assets marked live in the dashboard,
so a shop with no campaigns at all still has a homepage, and the bundled
images in `public/` are reached only when the API itself cannot be read.

### A period key, unique in the database

Rotation picks once per period, not once per request. The period is derived
from the configured time zone with `Intl.DateTimeFormat` — `2026-12-02`,
`2026-W49`, `2026-12-02T14` — and written to `homepage_rotation_history`
with a unique constraint on that key.

The constraint is the coordination mechanism. The first request of a period
picks and inserts; later requests read the row. When two instances race, both
insert, one receives `P2002`, and the loser re-reads and adopts the winner's
choice. No lock, no leader election, no scheduled job — the database already
knows how to make exactly one of several writers win.

A cron job would have been the obvious alternative. It was rejected because it
needs somewhere to run, fails silently when that somewhere restarts, and
leaves the homepage showing yesterday until someone notices. Deciding lazily
on the first request of a period cannot drift: if nobody visits, nothing needs
to have been decided.

### Recency is advisory, not binding

`avoidRecentCount` sets aside campaigns shown in recent periods. If that
leaves nothing, the rule is relaxed rather than falling through to fallback —
a shop with two campaigns and a seven-day memory must still have a homepage.

### The rail is fetched whole

The hero gets every published campaign, live one first, not one at a time.
Switching between them is then instant and the only thing that has to load is
the garment texture, which is what makes the transition in §9.4 possible at
all.

Each entry carries the same `selectionMode` and `periodKey`, because both
describe this period's selection and not the individual card. The other
campaigns in the rail were not chosen by anything; labelling them would be a
claim that is not true.

### The storefront revalidates by tag, not by time alone

The rail is cached for 60 seconds. That is right for a page nobody is editing
and wrong for the admin who just published something, so the dashboard clears
the `homepage-campaign` tag after every mutation. Time-based expiry stays as
the floor in case a change reaches the database by another route.

## Consequences

- The homepage is stable across reloads, instances and deploys within a
  period, and no scheduled job has to be running for it to change.
- `homepage_rotation_history` grows by one row per period. At hourly that is
  ~8,760 rows a year — small enough to leave alone, and useful: it is the
  answer to "why is that on the homepage?", which is otherwise guesswork.
- A campaign that is paused or archived after being recorded for the current
  period is re-selected away from rather than shown, so pausing something
  takes effect immediately instead of at the next period.
- Changing the rotation time zone changes what "today" means mid-day, which
  can end a period early. Acceptable: it is a setting an admin changes once.

## Alternatives rejected

**A `currentCampaignId` column updated by a job.** Simple to read, but it is
mutable shared state with no history, it needs the job to be alive, and two
jobs would overwrite each other with no way to tell afterwards.

**Deciding in the storefront.** Would have put the rules in a cached React
Server Component, where "once per period" is unenforceable and every instance
decides for itself.

**Advisory locks for the race.** Correct, but a lock held across a selection
query is a lock held across the slowest part of the request. The unique index
costs nothing until there is an actual collision.
