# ADR 0014 — Newsletter

**Date:** 2026-12-06
**Status:** Accepted; sending was added later by ADR 0015
**Follows:** ADR 0004 (authentication), whose one-time-token pattern it reuses

## Context

The PRD ends the homepage with a newsletter section and says no more. It
does not say how the list is kept, and nothing here sends campaigns yet. What
has to be right from the start is the list itself: who is on it, and the proof
that they agreed.

Typing an address into a form proves nothing about who owns it. Anyone can
type anyone's address, and a form that mails whatever it is given is a way to
fill a stranger's inbox.

## Decision

**Double opt-in.** The form only asks. It emails a link, and the address is
`PENDING` until its owner follows it, when it becomes `CONFIRMED`. Only
confirmed addresses may be mailed. The confirmation token is random, single
use, valid 48 hours, and stored only as a SHA-256 hash, like a password-reset
token.

**Opening a link changes nothing; pressing the button does.** `/newsletter/confirm`
and `/newsletter/unsubscribe` show a page with one button, and the button
makes the request. Mail scanners and link previews fetch every link in a
message, so a link that acted on a plain visit would confirm, or unsubscribe,
people who never clicked it.

**The form answers the same whatever the address.** New, already subscribed,
or mailed a moment ago all get one message, so it cannot be used to find out who
is on the list. An address is mailed at most once per ten minutes, and the
endpoint is rate-limited per IP, so typing someone else's address costs them
at most a few emails.

**Leaving is one click, with no account.** Each subscriber has a random
unsubscribe token kept as is. It can only unsubscribe, and it must keep
working in mail sent long ago, so it is not derived from a secret that might
be rotated. Unsubscribing is repeatable. The address is kept, marked
`UNSUBSCRIBED`, so it is never mailed again by mistake; signing up again
starts over at `PENDING`. The dashboard can erase a subscriber entirely, for
someone who asks to be forgotten.

**The database holds the consent rules.** `CONFIRMED` needs a confirmation
time, `UNSUBSCRIBED` an unsubscribe time, and only a `PENDING` address may
hold a token.

**The audit log keeps no addresses.** It records that a subscriber confirmed,
left or was erased, by id. Erasing leaves nothing behind that names them.

## Consequences

- Nothing sends campaigns. The dashboard's CSV export lists confirmed
  subscribers, each with their own unsubscribe link, for whatever tool the shop
  sends from. Anyone sending marketing mail has to offer that link.
- The export defuses cells a spreadsheet would run as formulas: an address can
  legally begin with `=`.
- The privacy policy says what is kept and for how long.
- Not built: a subscription preference page, sending from here, bounce
  handling and a one-click `List-Unsubscribe` header. Each belongs with sending.
