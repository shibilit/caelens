# ADR 0011 — What "production-ready" means here

**Date:** 2026-12-03
**Status:** Accepted
**Milestone:** M8

## Context

M8 is production and launch (PRD §21): security tests, payment tests, 3D
performance, mobile optimisation, SEO, backups, monitoring, deployment, domain
and SSL, and real-order testing.

About half of that list can only be finished with the owner's accounts: a
domain's DNS, a hosting bill, payment keys, a real order. So M8 draws a line.
Everything the code can guarantee, it guarantees — including refusing to run
when the accounts are set up wrongly. Everything it cannot, it writes down as
a checklist (README → Going live), and does not pretend otherwise.

Working through M8 also turned up four production faults in earlier
milestones. They are listed first because they would each have reached
customers.

## Faults found and fixed

1. **Password-reset links were written to the server log.** A stopgap from
   M2. In production, anyone with log access could have taken over any
   account. Now emailed; production refuses to boot with the log transport.
2. **Uploads went to local disk.** Render wipes the disk on every deploy, so
   every product photograph would have vanished at the next release while the
   database still pointed at it. Now Cloudflare R2; production refuses local
   disk.
3. **Rate limits keyed on the load balancer's address.** Without `trust
proxy`, every visitor shares one address behind Render — so ten orders a
   minute would have been the limit for the whole shop. Now configured, with
   the hop count explicit because trusting too many lets a visitor choose
   their own address.
4. **The error filter dropped checkout's `adjustments`.** When a bag changed
   mid-checkout, the customer saw the error but the page never re-priced.

## Decisions

### Production refuses to start rather than fail later

The environment check now includes a production-only pass that refuses local
storage, the log mail transport, localhost CORS origins, a non-https
`SITE_URL`, a missing cookie domain, and Razorpay keys without the webhook
secret. Every one of these boots fine and fails quietly in front of
customers. A service that will not start is noticed in minutes; one that
loses images is noticed in days. All problems are reported at once, not one
per restart. Verified by booting a production build both ways.

### Security is tested against the running API

`apps/api/test/security.e2e-spec.ts` boots the real application against a
real database and tries 44 things that should fail: every admin route as an
anonymous visitor and as a customer, one customer reading, cancelling or
shipping to another's order and address, guest lookup with half the
credentials, a price field in an order, a role field at sign-up, an unsigned
or wrongly signed webhook, a forged Checkout confirmation. It builds and
removes its own fixtures, so it runs the same in CI and on a working database.

### Backups prove themselves

A backup is a dump that has been restored. `backup-and-verify.sh` dumps,
restores into a throwaway database and compares row counts table by table
before keeping anything; the nightly workflow runs it against production,
encrypts the result and stores it in a private bucket. A dump that does not
restore is never kept.

### Error monitoring without a subscription

The PRD asks for error monitoring and a lean budget. A request id on every
response, JSON logs in production, and a rate-limited post to a Slack or
Discord webhook on every 5xx cover the need for nothing. The alert names the
route and the request id — never the request's content, because a chat
channel has more readers than the logs.

### Policies are drafted from the code, and say so

The shipping, return, privacy and terms pages describe what the system
actually does, quoting the same constants the API enforces (the return
window, the payment hold) and the same delivery-zone rows checkout charges
by. What the code cannot know — legal name, address, grievance officer — is
left blank rather than invented, and the pages show a visible **Draft**
notice until it is filled in.

## Not done, and why

- **Content-Security-Policy.** Next.js inline scripts and Razorpay's checkout
  need a nonce-based policy; a permissive one would only look secure.
  (Since done: ADR 0012.)
- **Contacting Razorpay, R2 and Resend.** Each needs the owner's account. The
  code paths are tested with doubles and, for R2, by booting with a full
  configuration.
- **DNS, SSL, hosting and the real-order test.** The owner's to do; the README
  checklist lists each step.
