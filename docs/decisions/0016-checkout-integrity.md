# ADR 0016 — Checkout integrity: price, stock, payment and double charges

**Date:** 2026-12-29
**Status:** Accepted
**Follows:** ADR 0009 (orders and stock) and ADR 0010 (payment and fulfilment)

Four ways a shop loses money at checkout, and what stops each. Every one is
covered by `apps/api/test/checkout-integrity.e2e-spec.ts`, which runs against a
real database and a stand-in for Razorpay.

## 1. Price tampering

The browser sends variant ids and quantities. It never sends a price that is
used.

- Every price, discount, delivery fee and total is worked out on the server from
  the catalogue, inside the order transaction. A price the browser _displayed_ is
  only compared, so the shopper is told it moved (HTTP 409) — never charged it.
- A request that names a price, total, subtotal, discount or shipping fee is
  refused (the validation pipe forbids fields a request does not declare).
- **The database holds the same rules a second time.** An order's total must equal
  its parts and its subtotal must equal its lines (checked when the transaction
  commits). A payment row must be for exactly the order's total, in its currency.
- A capture only settles an order if the gateway's amount and currency match the
  payment we opened and the order's total. A mismatch is recorded with a note
  only staff can see, and is left for a person.

## 2. Overselling

- The variant rows are locked (`FOR UPDATE`, in id order) while an order is
  placed, so two buyers of the last piece queue. A database trigger refuses a hold
  larger than the stock as a backstop.
- **An unpaid online order holds its stock for 10 minutes** (`PREPAID_HOLD_MINUTES`).
  Starting a payment renews that, up to 30 minutes in total from placement
  (`PREPAID_HOLD_MAX_MINUTES`), so a customer on their bank's page is not cut off
  and nobody can keep an item for ever by pressing Pay.
- Starting a payment re-takes the stock if the hold lapsed. If the piece has sold
  it says so **before any money is asked for**, and the order is released.
- **A payment that arrives after the hold lapsed** (a slow bank, a closed tab)
  takes the stock back if there is any. If there is not, the order is cancelled
  and the payment refunded automatically, and the customer is emailed. The order
  is never confirmed for a piece the shop no longer has.

## 3. The payment verification gap

An order becomes paid for one reason: the payment provider said so, in a way we
checked. Three things can carry that news, and all three end in the same
function, which re-reads the payment from the provider:

1. the signed browser callback,
2. the signed webhook, and
3. **"Check my payment"** — a button for the customer
   (`POST /payments/verify`) and one for staff
   (`POST /admin/payments/orders/:id/verify`) that ask the provider what happened
   to every gateway order opened for this order.

Also:

- **A webhook whose first attempt failed is processed again** when the provider
  retries it. Before, the retry was treated as an already-handled duplicate and
  the order stayed unpaid. A stuck, never-finished event is picked up after a
  minute, and only one of several simultaneous retries wins the claim.
- A late "failed" message about an earlier attempt can no longer undo a payment
  that has already been captured.
- A payment the bank has _authorised_ but nobody captured is captured (for exactly
  the order's amount), because the bank would otherwise return it after a few days.
- The browser callback is checked against every gateway order the order has had,
  not only the newest.

## 4. Double charges

- **Placing:** the idempotency key is now **required**. Two submits of one
  checkout (a double click, two tabs, a retry after a dropped connection) return
  the same order. This is checked before the work, again under the stock lock
  (so the second of two simultaneous submits returns the first's order rather
  than failing on the stock it just took), and finally by a unique constraint.
- **Paying:** the order is locked while a gateway order is opened, so six
  simultaneous presses of Pay open one. An open gateway order is reused. The
  database allows only one open payment per order. A payment row is written
  _before_ the gateway is called and the lock is dropped before the network call,
  so a slow gateway never holds up other shoppers. No new payment is opened while
  one is authorised or captured and still being applied.
- **Duplicate money:** if a second payment is captured for an order that is already
  paid, or a payment arrives after the order was cancelled, it is refunded
  automatically. "Which payment is the real one" is decided from the rows (the
  earliest capture), so every message about the same payment reaches the same
  answer and exactly one refund is made.
- **Refunds:** staff pressing Refund together cannot each be told the full amount
  is still there. Amounts already asked for, even unconfirmed ones, are subtracted
  under the order lock. An order's money status is derived from all its payments,
  so refunding a duplicate does not make a paid order look refunded.

## What this does not do

- Razorpay's behaviour is exercised against a stand-in, not the real gateway.
  Run a test-mode payment (including a deliberately cancelled one and a
  double-click) with test keys before taking real money.
- A customer who cancels an order that was already paid is not refunded
  automatically; staff refund it from the order page, as before.
- The stock hold is judged when someone acts (placing, paying), not by a timer.
  That is deliberate (ADR 0009): nothing has to be running for a hold to lapse.
