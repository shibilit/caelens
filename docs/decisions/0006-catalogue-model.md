# ADR 0006 — The catalogue model

**Date:** 2026-12-01
**Status:** Accepted
**Milestone:** M3

## Context

CAELENS sells garments in sizes and colourways. The catalogue has to carry prices,
stock and imagery, be filterable by a shopper, and be editable by one person
running a small business — without becoming the kind of schema that makes every
later feature a migration.

## Decision

### Product and variant

A `Product` is the thing a customer has an opinion about. A `ProductVariant` is what
goes in the basket: one size in one colour, with its own SKU, optional price override
and its own stock. Unique on SKU _and_ on (product, size, colour) — the same
combination twice is a data error, not a merchandising choice.

### Money in paise

Every amount is an integer of minor units. A price is an exact quantity of money and
binary floating point cannot represent one; a cart that is a paisa out becomes a
support ticket and, eventually, a reconciliation problem. The conversion to a display
string happens once, at the edge, in `@caelens/shared`.

### Colour is a table, size is a string

Colour gets a lookup table because the storefront filters on it and renders swatches:
"Olive" has to be one colour with one hex code everywhere, and a free-text field would
accumulate "olive", "Olive" and "Olive Green" within a month.

Size stays free text because the alternative is an enum that is wrong for half the
catalogue — tops run S/M/L, trousers run 30/32/34, and shoes would be different again.
Sorting handles both: numeric when every value is a number, otherwise the usual run of
sizes, never alphabetical, because alphabetical puts L before M and 10 before 9.

### Stock is a total and a ledger

`stockQuantity` on the variant is the number every read needs. `InventoryMovement` is
an append-only record of how it got there, written in the same transaction. Either
alone is worse: a total cannot be explained, and a ledger alone makes the common read
a sum over history.

Adjustments are signed amounts with a reason, never a new total. "Received 12" can be
audited; "the number is now 47" cannot, and it silently overwrites a concurrent
change. The new level is computed inside the transaction from the row as read, so two
admins adjusting at once cannot lose one of the changes.

### CHECK constraints in the database

Prisma cannot express them, so they are hand-written SQL. Non-negative prices,
non-negative stock, a compare-at price that is actually higher, a hex code that parses,
and a published product that has a publication date. These are exactly the invariants
that hold only while every write path remembers them, and stock accuracy and pricing
are where a forgotten check becomes a refund.

### Archive, never delete

A product is archived; a variant with stock history is deactivated. From M6 an order
line will reference what was bought, and losing that reference to tidy a list is a bad
trade. A category or colour still in use cannot be deleted at all — the API says why
and suggests hiding it instead.

### Publishing has a precondition

A product cannot be published without an active variant. Without that check it would
appear in the grid and then refuse to go in a basket, which reads as a broken shop
rather than an unfinished product.

## Consequences

- Filtering by colour or size queries variants (`variants: { some: ... }`), which is
  what "show me the olive ones" actually means.
- A product's card price is the lowest price a customer can really pay for it, because
  variants may override.
- The storefront is told whether a size is in stock, never how many. Inventory levels
  are the business's information.
- Multi-category products are not supported: a product has one category, which is also
  its collection. Curated cross-category collections, if they are wanted, are a new
  table rather than a change to this one.
- Images are per product with an optional colour, so a gallery can follow a colour
  choice later without a migration.
