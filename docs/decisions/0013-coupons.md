# ADR 0013 — Coupons

**Date:** 2026-12-04
**Status:** Accepted
**Follows:** ADR 0009 (orders and stock), which left a discount column waiting

## Context

The PRD lists coupon codes for launch: a code typed in the bag, a discount on
the order, and a dashboard section to run them. Order totals already took a
discount, but nothing could set one.

A coupon has the same risks as a price. Any figure the browser sends can be
edited. A limited coupon is a shared counter, so two checkouts can race for
its last use. And a "one per customer" rule is only as good as how the
customer is identified.

## Decision

**The server decides what a code is worth, every time.** The browser sends
only the code, as typed. The quote and the order work out the discount from
catalogue prices on the server. A `discountPaise` in the request body is
refused, as any unknown field already is. The rules (`coupon-rules.ts`) are
pure functions with their own tests, like the order totals.

**Limits are checked twice, and the second check holds a lock.** The quote
checks the dates, total limit and minimum bag so the customer sees the
discount early. Placing the order checks them again inside the order's
transaction, after `SELECT … FOR UPDATE` on the coupon row. Racing checkouts
therefore queue on that row, and each sees the redemptions committed before
it. The tests fire five simultaneous orders at a single-use coupon: exactly
one is accepted.

**A use counts only while the order could still be paid.** A redemption
counts when its order is not cancelled, and it is cash on delivery, paid, or
an online payment still inside the 30-minute hold. Cancelling an order, or
abandoning a payment, gives the use back without anyone tidying up.

**"Per customer" means per email or account.** Uses are matched by the order's
contact email _or_ the signed-in user. Checking out as a guest with the same
email does not earn a second use. A different email does: the store has no
stronger identity for a guest, and the PRD does not ask for one.

**Orders keep their code.** The order stores the code it was placed with, and
a redemption row links the two. A coupon any order has used, cancelled ones
included, can't be renamed or deleted; removing it switches it off. The
database enforces the shape too: upper-case codes, a percentage of 1–90 with
no fixed amount, a fixed amount with no percentage, and a discount exactly
when a code is set.

**Customers learn no more than they could by trying.** An unknown code and a
switched-off one get the same message. A code that falls short says what is
missing ("add ₹500 more").

## Consequences

- The bag page asks the server for a quote whenever its lines or code change.
  This is the only network call it makes.
- A code the latest quote refused stays in the bag, with its reason shown, in
  case the bag grows to qualify. It is not sent with the order, so a refused
  code can't block checkout.
- The quote can't apply the per-customer limit before an email is known.
  A customer who has used a code sees the discount in the bag. Placing the
  order is then refused with "You've already used …".
- Not built: automatic promotions without a code, codes for one customer
  only, and stacking more than one code. Each needs its own design.
