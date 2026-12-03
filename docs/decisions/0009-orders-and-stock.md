# ADR 0009 — Orders, stock holds and who decides the price

**Date:** 2026-12-03
**Status:** Accepted
**Milestone:** M6

## Context

M6 is the order lifecycle (PRD §21): checkout, addresses, shipping calculation,
order creation, inventory reservations, order history and admin order
management. Payment and the supplier workflow are M7.

Three decisions here are difficult to change later, because every order ever
placed depends on them.

**Who decides what things cost.** The bag lives in the browser (M4) and holds a
snapshot of each line, prices included. That snapshot is a convenience for
display and nothing more — a price held in a browser is a price the customer
can edit.

**What "in stock" means while an order is being paid for.** Two shoppers must
not both be sold the last piece, and an abandoned checkout must not keep that
piece off the shop for the rest of the day.

**How many states an order has.** The PRD is explicit (§6.2): the customer
paying CAELENS, the parcel moving, and CAELENS owing the supplier are three
different facts, and conflating them is how a dropshipping business loses
money.

## Decision

### The browser sends ids and quantities. Nothing else.

`POST /checkout/quote` and `POST /orders` accept a variant id and a quantity
per line. Every name, size, colour and price is read from the catalogue inside
the request. The one exception is `displayedUnitPricePaise`, which exists
solely so the server can _tell the customer the price moved_ — it is compared
and never used in arithmetic.

Where the answer differs from what the shopper had, the difference is reported
rather than applied silently. Checkout shows it; placing an order with a stale
bag is refused with a `409` listing exactly what changed. Being charged a
different figure than the one agreed to is worse than being asked to confirm
twice.

The arithmetic itself lives in `orders/pricing.ts` with nothing injected — no
database, no clock, no HTTP — and the database holds the same arithmetic as a
check constraint (`orders_total_is_sum_of_parts`). A total that disagrees with
its own parts is the worst row this database could hold, so two independent
things refuse it.

### Stock is held, not moved, until the parcel goes

An `InventoryReservation` sets stock aside without changing `stockQuantity`.
What a shopper may buy is `stockQuantity` minus live holds. Stock actually
leaves at dispatch, when the holds become `InventoryMovement` rows in the same
transaction as the status change.

The alternative — decrementing at checkout and adding back on cancellation —
was rejected because every cancellation then needs a compensating correction,
and a correction that fails leaves the count wrong with no way to tell from the
history whether the stock exists.

Three things guard against overselling, and all three are needed:

1. **A row lock.** Placement takes `SELECT … FOR UPDATE` on the variant rows,
   ordered by id so two orders sharing variants cannot deadlock. This is what
   actually serialises two shoppers racing for the last piece — verified by
   placing two concurrent orders for a variant with two in stock: one got the
   order, the other a clear message.
2. **A database trigger.** `assert_reservation_within_stock` refuses a hold
   that exceeds stock. This catches an application bug, not a race — two
   uncommitted inserts cannot see each other — which is why the lock is not
   optional.
3. **A unique index** on `(order_id, variant_id)`, so a retry cannot
   double-reserve.

A prepaid hold lapses after 30 minutes. Lapsed holds are released inside the
placement transaction for the variants being bought, rather than by a scheduled
sweep: a sweep that has to be running is one restart away from quietly keeping
stock unsellable.

### Payment status is never inferred from order status

`Order.status` and `Order.paymentStatus` move independently. A cash-on-delivery
order is `CONFIRMED` and unpaid from the moment it is placed; a prepaid order is
`PENDING` and unpaid until M7's gateway says otherwise.

The dashboard can record cash collected on a COD order. It **cannot** mark a
prepaid order paid: PRD §7.1 step 9 says only verified payment confirmation may
do that, and a button that overrides it is a button for marking unpaid orders
paid. A short collection stays `PENDING` rather than reading as settled,
because someone has to look at it.

`RETURNED` is unreachable by a plain status change. A return has to restock and
refund; letting the status move on its own would leave an order claiming to be
returned with the money collected and the stock gone.

### Order lines are snapshots, addresses too

Every descriptive field on an `OrderItem` is a copy, not a join (PRD §8.1), and
the delivery address is flattened onto the order in its own columns. A product
that is renamed, repriced or archived, and an address a customer later edits or
deletes, must not change what an old invoice says. The `variantId` and
`shippingAddressId` links are kept for stock and convenience, and both are
`SET NULL` rather than cascading.

### Delivery rates are rows, not code

The supplier books the courier at launch (PRD §6.3) and the real figures are
whatever was negotiated, so `ShippingZone` is a table an admin edits. A PIN code
matches the zone with the longest matching prefix, so a city zone always beats a
state one whatever order the rows are in; one zone is the catch-all and cannot
be deleted. The seeded rates are placeholders and say so.

### Guests get a token, not an account

Checking out never creates an account. A guest order carries a SHA-256 hash of a
random tracking token — never the token — so the database cannot be read to look
up other people's orders. That token is also what lets a guest cancel: they have
no session to prove the order is theirs, and without it their only recourse
would be to email and wait while a COD order nobody wants ties up stock.

Order lookup by number and email is the second route (PRD §4.7). A wrong number
and a wrong email give the same answer, and the endpoint is rate-limited to five
attempts a minute, so the pair cannot be searched for.

### Order numbers come from a sequence

`CL-2612-00001`: the month, so a number read over the phone places the order in
time, and a serial from a Postgres sequence, so two orders placed in the same
millisecond cannot share one. The sequence is global rather than per month, so
the count is not a figure a competitor can read off an invoice.

## Consequences

- An order can be placed, cancelled, prepared, dispatched and delivered, and
  the stock behind it is correct at every step. Nothing is paid for yet.
- Prepaid orders accumulate as `PENDING` with lapsing holds until M7 connects
  the gateway. They are not broken; they are waiting.
- Two code paths now price a bag — the quote and the placement — and both call
  the same function against the same catalogue, deliberately, so the figure
  shown and the figure charged cannot drift.
- `inventory_reservations` grows by one row per line per order. It is the
  answer to "why can nobody buy this?", which is otherwise guesswork.

## Deliberately not built

- **Server-side carts.** PRD §8 lists `carts` and `cart_items`. The bag stays
  in the browser and checkout revalidates it, which is what §4.5 actually
  requires. Server carts buy cross-device bags and abandoned-cart recovery, and
  cost a guest-cart token and a merge-on-sign-in path. Not in M6's scope; the
  checkout contract does not change when they arrive.
- **Coupons.** Launch-required (§19) but unassigned in the roadmap (§21). The
  order carries a `discountPaise` column and the totals function takes a
  discount, so adding them is a coupon table and a validation step rather than
  a change to how an order is shaped.
- **GST.** `taxPaise` exists and is zero. Catalogue prices are treated as
  tax-inclusive until the GST treatment is confirmed in writing. Inventing a
  rate would be worse than carrying a zero.
- **Returns, refunds, supplier dispatch and settlement.** M7.
