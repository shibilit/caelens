# ADR 0010 — Payment, and who is owed what

**Date:** 2026-12-03
**Status:** Accepted
**Milestone:** M7

## Context

M7 is end-to-end fulfilment (PRD §21): Razorpay, webhooks, payment
verification, COD, supplier dispatch, tracking, delivery confirmation,
supplier payables, settlement, and returns and refunds.

Two questions run through all of it, and getting either wrong costs real
money rather than causing a bug report.

**When is an order paid?** A browser can say anything. A gateway callback can
be replayed. A webhook arrives more than once, out of order, and sometimes
hours late.

**When is the supplier owed?** CAELENS is paid by the customer up front and
pays the supplier afterwards, on delivery. PRD §6.2 says in as many words: do
not mark a supplier payable settled merely because the customer paid.

## Decision

### An order is paid because the gateway said so, verified

Nothing else sets `paymentStatus` to PAID. Two things can carry that news —
the signed Checkout callback and a signed webhook — and both land in one
function, `applyGatewayPayment`, which **re-reads the payment from Razorpay's
API** rather than believing the figures in either message.

That one choice answers several problems at once. A replayed callback tells
us nothing new. A forged amount in a webhook body is ignored, because the
body is a nudge and the API is the source. And because every event causes a
fresh read, events arriving out of order — Razorpay does not guarantee order,
and `payment.authorized` can follow `payment.captured` — cannot walk a
payment backwards.

Two secrets are involved and they are deliberately different:

| Signature         | Over                      | With               |
| ----------------- | ------------------------- | ------------------ |
| Webhook           | the **raw request bytes** | the webhook secret |
| Checkout callback | `order_id\|payment_id`    | the API key secret |

The config refuses them being equal, and both verifiers fail closed when
unset — a missing secret must never read as "no checking needed".

The Checkout callback does **not** accept `razorpay_order_id`. Razorpay's own
documentation warns about this, and the reason is worth stating plainly: a
caller who supplies both the order id and the signature supplies a matched
pair of their own making, and the check becomes theatre. The order id is read
from our `payments` table instead.

### Webhooks are written before they are acted on

Each event is inserted into `webhook_events` keyed on Razorpay's own
`x-razorpay-event-id`, which is unique. A second delivery is a constraint
violation, caught, and turned into a counter increment — not a second refund.

An unverified body is **not** stored. It is not evidence of anything, and
keeping attacker-controlled payloads invites someone to read them later as
though they were real.

### Refunds are idempotent at the gateway too

The refund row is written before Razorpay is called, so a request that times
out leaves a PENDING refund somebody can chase rather than a silent maybe.
Its id derives the `X-Refund-Idempotency` key, so a retry joins the original
request instead of paying out twice. The refunded total is **recomputed by
summing rows**, never accumulated, so a duplicate event cannot drift it.

### A supplier is owed on delivery, and on nothing else

`SupplierPayable` is created PENDING when an order is dispatched, and becomes
ELIGIBLE only when a shipment is confirmed delivered. The customer's payment
status is never consulted. Settlement refuses anything not ELIGIBLE, and says
which orders and why — "a payable becomes eligible when the parcel is
delivered" — rather than silently skipping them.

The settlement amount is **summed from the payables**, not supplied by the
caller. A transfer whose total disagrees with what it covers is a
reconciliation nobody can close.

Five states live in five places and none is derived from another:
`Order.status`, `Order.paymentStatus`, `Shipment.status`, `SupplierPayable`
and `Return`.

### A dispatch with no cost price is held, not zero

If no supplier price is recorded for the variants, the payable would come to
zero — and a zero payable looks like a closed account. It is created ON_HOLD
with a reason instead, so it is visible and refuses to be settled. The
dashboard also warns before the dispatch is raised.

### Returns: agree, receive, inspect, then refund

In that order, enforced by the state machine rather than by remembering.
`RESOLVED` is reachable only from `RECEIVED`, so nothing is refunded before
somebody has seen what arrived; and approval cannot be withdrawn once given,
because that is a conversation, not a status change.

Only an item confirmed GOOD is restocked, and only once. The database refuses
the row otherwise (`return_items_only_good_restocked`) — restocking something
damaged is how a shop sells a broken garment twice. A damaged return puts the
supplier's payable on hold automatically; deciding the deduction stays a
person's job.

### Return to origin cancels the payable, and does not auto-refund

The goods go back to the supplier, so there is nothing to restock and nothing
to pay for. A prepaid customer is owed their money, and that is left for a
person: refunding automatically on a courier status would be trusting a
courier feed with the till.

## Consequences

- An order can be paid, dispatched, tracked, delivered, settled with the
  supplier, returned, restocked and refunded. All of it is recorded, and
  every money figure is derived rather than asserted.
- `webhook_events` grows by one row per event. It is the only account of what
  the gateway actually said, which is what matters when a payment is disputed.
- Prepaid checkout is built but **not verified against Razorpay**: that needs
  test-mode keys, which are not configured. Signature verification, webhook
  idempotency and the raw-body path are verified locally and over HTTP.
  Without keys the storefront says online payment is not set up and offers
  cash on delivery.
- Razorpay's `refund.*` event names could not be confirmed from the
  documentation pages that cover the signature flow. Unrecognised events are
  stored and ignored rather than guessed at, and refund totals come from our
  own rows, so a wrong name degrades gracefully — but the Dashboard's Active
  Events list should be checked before going live.

## Deliberately not built

- **Shiprocket or a courier API.** PRD §6.3 asks for a manual workflow first.
  `ShipmentEvent.source` already distinguishes a hand-typed line from a feed.
- **Multi-supplier allocation.** PRD §5.4 says not to build a procurement
  system. One payable and one dispatch per order; a second supplier is a row.
- **Exchanges as a distinct flow.** `ReturnKind.EXCHANGE` exists and is
  recorded, but it resolves like a refund. Sending a replacement is a new
  order, and tying the two together is not in M7's scope.
