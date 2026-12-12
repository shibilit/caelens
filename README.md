# CAELENS

Premium men's fashion e-commerce platform — storefront, admin dashboard and a dynamic 3D homepage campaign system.

Built as a **modular monolith**: one Next.js application (storefront + admin), one NestJS API, one PostgreSQL database, managed in a pnpm workspace.

---

## Status

| Milestone | Scope                                                                       | State                      |
| --------- | --------------------------------------------------------------------------- | -------------------------- |
| **M1**    | Foundation — monorepo, Next.js, NestJS, PostgreSQL, Prisma, health endpoint | **Complete**               |
| **M2**    | Design system and authentication                                            | **Complete**               |
| **M3**    | Products and inventory                                                      | **Complete**               |
| **M4**    | Storefront and 3D foundation                                                | **Complete**               |
| **M5**    | Dynamic campaign system                                                     | **Complete**               |
| **M6**    | Checkout and orders                                                         | **Complete**               |
| **M7**    | Payment and supplier workflow                                               | **Complete**               |
| **M8**    | Production and launch                                                       | **Ready — see Going live** |

Nothing in this repository processes real payments or real orders yet.

---

## Requirements

| Tool       | Version                                                  |
| ---------- | -------------------------------------------------------- |
| Node.js    | **24 LTS recommended** (20.19+ / 22.12+ / 24+ supported) |
| pnpm       | 12.x — `npm install -g pnpm`                             |
| PostgreSQL | 16+ installed locally (18/19 used in development)        |
| Git        | any recent version                                       |

Docker is optional — only if you would rather not install PostgreSQL.

> **Note on Node 25.** This repository was built and verified on Node 25.8.0 and everything
> works, but Prisma and the NestJS CLI both print "unsupported engine" warnings: Node 25 is a
> _Current_ release, not LTS. Move to Node 24 LTS before production deployment.

---

## Quick start

```powershell
# 1. Install dependencies (also generates the Prisma client)
pnpm install

# 2. Create your local environment file
Copy-Item .env.example .env          # macOS / Linux: cp .env.example .env

# 3. Create the database, apply migrations and seed
#    Prompts for your PostgreSQL superuser password.
powershell -ExecutionPolicy Bypass -File infrastructure/scripts/setup-local-db.ps1

# 4. Run both applications
pnpm dev
```

| Service            | URL                                 |
| ------------------ | ----------------------------------- |
| Storefront         | http://localhost:3000               |
| API                | http://localhost:3001/api/v1        |
| API docs (Swagger) | http://localhost:3001/api/v1/docs   |
| Health check       | http://localhost:3001/api/v1/health |
| System status page | http://localhost:3000/status        |

`/status` shows the API and database live. If both read `ok`, the whole chain —
Next.js → NestJS → PostgreSQL — is working.

---

## The local database

Development runs against a PostgreSQL server installed on your own machine, not a
container: lower latency, data that survives a `docker system prune`, and the same
tooling (pgAdmin, psql) you will use in production.

### What the setup script does

[`infrastructure/scripts/setup-local-db.ps1`](infrastructure/scripts/setup-local-db.ps1)
finds your newest PostgreSQL installation under `C:\Program Files\PostgreSQL`, reads the
port out of its `postgresql.conf`, and runs
[`infrastructure/database/local-setup.sql`](infrastructure/database/local-setup.sql), which:

- creates the `caelens` login role, with `CREATEDB` so Prisma Migrate can build its
  shadow database;
- creates the `caelens` database owned by that role;
- installs `pgcrypto`, `citext` and `pg_trgm`;
- grants the role rights on the `public` schema (owned by `pg_database_owner` since
  PostgreSQL 15).

It then applies migrations and runs the seed. Running it again is harmless.

The superuser password is read from `$env:PGPASSWORD` when set, and prompted for
otherwise. It is never written to a file.

### Port

The server port is whatever your installation uses — **5434** on the development
machine, because 5432 and 5433 are held by WSL/Docker port forwarders. Check yours:

```powershell
Select-String "^\s*port" "C:\Program Files\PostgreSQL9\data\postgresql.conf"
```

Then set `POSTGRES_PORT` and `DATABASE_URL` in `.env` to match.

### Credentials

Two passwords are involved, and **neither is committed**:

| Password             | Where it lives                                                                    |
| -------------------- | --------------------------------------------------------------------------------- |
| PostgreSQL superuser | Nowhere. The script reads `$env:PGPASSWORD` if set, otherwise prompts.            |
| `caelens` role       | Generated by the script on first run and written to `.env`, which is git-ignored. |

`.env.example` ships `CHANGE_ME` as the password. On first run the script replaces it
with a random one, creates the role with it, and keeps `POSTGRES_PORT` and `DATABASE_URL`
in step with the port it detected. Re-running reuses whatever is already in `.env`.

Staging and production take `DATABASE_URL` from the hosting platform.

### Using Docker instead

```powershell
pnpm db:docker:up
```

The container publishes on **5433**; point `DATABASE_URL` at that port (there is a
commented line in `.env.example`), then run `pnpm db:migrate` and `pnpm db:seed`.
`pnpm db:docker:down` stops it.

---

## Authentication

Sessions are cookie-based. The browser never holds a token in JavaScript.

| Piece            | Choice                                                                                        |
| ---------------- | --------------------------------------------------------------------------------------------- |
| Password hashing | Argon2id, OWASP 2024 parameters, shared between the API and the seed via `@caelens/shared`    |
| Access token     | JWT, 15 minutes, `caelens_access` httpOnly cookie, also returned in the body for API clients  |
| Refresh token    | JWT, 30 days, `caelens_refresh` httpOnly cookie scoped to `/api/v1/auth`                      |
| Rotation         | Every refresh issues a new token and revokes its predecessor                                  |
| Replay           | Presenting a spent refresh token revokes **every** session for that user                      |
| Roles            | `CUSTOMER`, `STAFF`, `ADMIN`, enforced by a global guard                                      |
| Reset tokens     | 256-bit, SHA-256 hashed at rest, single use, one hour, and they revoke all sessions when used |
| Password change  | Needs the current password; revokes every session, then signs this device back in             |

Authentication is **on by default**: a route is only reachable without a session
if it is explicitly marked `@Public()`. Forgetting a guard cannot expose an endpoint.

Two things the API deliberately will not tell you apart: a wrong password and an
address that was never registered. Both spend comparable CPU time and return the
same message, so neither response nor timing can enumerate accounts. Password
recovery answers identically whether or not the address exists.

### Routes

| Route                                                        | Who                      |
| ------------------------------------------------------------ | ------------------------ |
| `/login`, `/register`, `/forgot-password`, `/reset-password` | Anyone                   |
| `/account`, `/account/profile`                               | Any signed-in user       |
| `/admin/login`                                               | Anyone                   |
| `/admin`, `/admin/homepage`                                  | `STAFF` and `ADMIN` only |

`src/proxy.ts` redirects signed-out visitors early, but it is **not** the security
boundary — it only checks that a cookie exists, because a proxy cannot verify a
signature. Every protected page re-checks with the API, and the API enforces roles
on every request.

### The admin account

`pnpm db:seed` creates `admin@caelens.local`. Set `SEED_ADMIN_PASSWORD` to choose a
password, or leave it unset and the seed generates one and prints it once. An
existing administrator's password is never overwritten.

Lost it? `pnpm db:admin:password` sets a new one and revokes every existing
session. **Development only** — it refuses to run with `NODE_ENV=production`,
where the password-reset flow is the way, because that proves the person asking
can read the mailbox.

With `EMAIL_PROVIDER=log` (the development default) the reset link is written to
the API log rather than sent, so recovery can be exercised end to end.

### Your details

`/account/profile` edits the first and last name and an optional mobile number
(`PATCH /api/v1/auth/me`; stored as ten digits, like an address's).

Changing the email (`POST /api/v1/auth/change-email`) needs the password, and
changes nothing by itself. A link goes to the new address and a warning to the
old one; pressing the button on the linked page (`/confirm-email`) moves the
account, signs out every device and retires any reset link. The link lasts an
hour and only the newest one works. Changing or resetting the password
withdraws it. See ADR 0015.

Changing the password (`POST /api/v1/auth/change-password`) needs the current
one. It revokes every refresh session and any outstanding reset link, issues a
fresh session for the device that made the change, and emails the owner that it
happened, with a link to reset it if it was not them. Another device's access
token, which is not checked against the session table, lapses within its
15 minutes. The audit log records `auth.password_changed`, and for profile edits
which fields changed — never their values.

### If `localhost` resolves to IPv6 first

Browsing the storefront at `127.0.0.1:3000` while the API answers on `localhost`
breaks sign-in twice over: the origin is not in `CORS_ORIGINS`, and session
cookies set for one host are not sent to the other. `.env.example` therefore
allows both origins. If you browse at `127.0.0.1`, point `NEXT_PUBLIC_API_URL`
at `127.0.0.1` too, so the cookie and the page share a host.

---

## The hero images

Both images the hero is built from are managed at **`/admin/homepage`**: upload as
many as you like, then switch between them whenever you want. The storefront reads
`GET /api/v1/homepage/hero` and falls back to the bundled artwork for anything that
is not set, or whenever the API cannot be reached.

|              | What it is                       | Settings                                       |
| ------------ | -------------------------------- | ---------------------------------------------- |
| **Garment**  | The piece floating at the centre | Size, vertical nudge, draw rings, soften edges |
| **Backdrop** | The photograph behind it         | Focal point, scrim strength                    |

**Draw the halo and orbit rings** is the setting that matters most for a garment.
Artwork that already contains the gold rings — like the bundled sand overshirt —
should have it switched off, or the page draws a second set on top. A bare cutout
wants it on.

**Soften the edges** is for a garment photographed on a solid backdrop rather than
cut out: it feathers the rectangle away instead of letting it sit on the scene as a
visible block. A transparent PNG or WebP needs neither.

### How it is kept honest

- Exactly one asset of each kind is live, enforced by a partial unique index on
  `(kind) WHERE is_active` rather than by application discipline.
- Uploads are validated by their **magic bytes**, not the declared content type, so
  a renamed script cannot be stored as an image.
- Filenames are generated, never taken from the upload.
- A live asset cannot be deleted; activate another one first.
- `UPLOADS_PUBLIC_BASE_URL` is `/uploads`, and the web app rewrites that path to the
  API. Next 16 refuses to optimise images fetched from local IP addresses, and the
  alternative — `dangerouslyAllowLocalIP` — trades an SSRF protection for a dev
  convenience. In production, point the variable at the R2 public URL.
- Changes appear on the homepage within 60 seconds; the page is otherwise static.

---

## The catalogue

A product is what a customer thinks of — "Structured Overshirt". What they buy is a
**variant**: one size in one colour, with its own SKU and its own stock.

|        |                                                                                                                                                                                                  |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Money  | **Paise**, an integer, everywhere. A price is an exact quantity of money and binary floating point cannot hold one. Converted to rupees only at the edge, by `formatPaise` in `@caelens/shared`. |
| Colour | A lookup table, so "Olive" means one colour everywhere and the colour filter can be trusted.                                                                                                     |
| Size   | Free text: tops use S/M/L, trousers use 30/32/34. Sorted numerically or by the usual run of sizes, never alphabetically.                                                                         |
| Stock  | A running total on the variant **plus** an append-only movement for every change, written in the same transaction.                                                                               |

### Why stock is adjusted, not set

The dashboard asks for a signed amount and a reason — "received 12", "2 damaged" —
never a new total. A fact can be audited; a total discards how it got there, and
silently overwrites whatever another admin did in the meantime. The adjustment reads
the current level inside the transaction, so two people adjusting at once cannot lose
one of the changes, and removing more than exists is refused by name and count.

### What the database refuses

Hand-written CHECK constraints, because these are the invariants that would otherwise
only hold while every write path remembers them:

- prices are never negative;
- a compare-at price is genuinely higher than the price;
- stock never drops below zero;
- a hex code is a hex code;
- a published product has a publication date.

And in the application: a product cannot be published without an active variant, a
category or colour cannot be deleted while something uses it, a product is archived
rather than deleted, and a variant with stock history is deactivated rather than
deleted — order history in M6 will point at both.

### Dashboard

| Page                   | What it does                                           |
| ---------------------- | ------------------------------------------------------ |
| `/admin`               | Overview: sales, orders, what is waiting, best sellers |
| `/admin/products`      | Search by name, slug or SKU; filter by status          |
| `/admin/products/[id]` | Details, publish/archive, sizes and stock, photography |
| `/admin/inventory`     | Everything at or below its low-stock threshold         |
| `/admin/catalogue`     | Categories and colours                                 |

The overview counts a **sale** as an order that was not cancelled and is cash on
delivery or paid — an online order nobody paid for sold nothing. "Today" and
"this month" are in India time. Best sellers rank units over the last 30 days
there, and over 90 days on the storefront's Best Sellers row, which stays
hidden until something has sold.

### Storefront

`/shop` and `/collections/[slug]` filter by category, colour and size, with sort and
paging; `/products/[slug]` carries the gallery, size and colour selection, a size
guide for the kind of garment, quantity, Add to Bag and Buy now, and related pieces. Filters live in the URL so a filtered grid can be shared and bookmarked, and
paging is plain links so it works before JavaScript loads.

The homepage runs, in order: the campaign hero, categories, New Arrivals, Best
Sellers, the first four collections (in the dashboard's category order), the
offer banner, the brand story and the newsletter sign-up. A row with nothing
to show is left out rather than drawn empty.

### Newsletter

The homepage's last section asks for an email address and mails a link; the
address is on the list only once its owner follows it (double opt-in), and
only confirmed addresses may be mailed. Opening the emailed link shows a page
with one button, and the button does the work, so a mail scanner that fetches
the link confirms nobody. Every subscriber has their own unsubscribe link,
one click and no account. The form answers the same whoever is on the list, and
mails an address at most once in ten minutes. See ADR 0014.

`/admin/subscribers` shows who has signed up, confirmed and left, searches by
address, erases a subscriber for good, and exports the confirmed ones as CSV —
each with that person's unsubscribe link, for anyone who sends from another tool.

`/admin/campaigns` writes and sends them: plain text, blank lines between
paragraphs, web addresses turned into links. Staff can write drafts and email
themselves a test; only an administrator can send. Sending runs after the
request, records every recipient, skips anyone who has unsubscribed by their
turn, and carries on after a restart. Failures can be retried. Set
`API_PUBLIC_URL` to the API's public `https://` address to give mail programs a
one-click unsubscribe button. See ADR 0015.

Stock reaches the storefront as a boolean. How many are left is the business's
information, not the shopper's — but an out-of-stock size is shown struck through
rather than hidden, so a customer can see the piece exists in their size.

Without photography, cards and product pages draw the garment as a silhouette in the
product's own colourway. An uploaded image takes over immediately.

### Seed

`pnpm db:seed` creates 4 categories, 6 colours, 7 products and 110 variants, with
stock that looks like a real shelf. It is idempotent and never overwrites a real stock
count. Set `SEED_DEMO_CATALOGUE=false` to seed only the administrator. Production runs
`prisma migrate deploy` and never seeds.

---

## The 3D hero

The hero garment runs in a real Three.js scene on capable desktops, and falls
back to the static poster everywhere else. The scene lives in
`apps/web/src/three/`, split the way the PRD lays out: `canvas`, `camera`,
`lighting`, `rings`, `garments`, `scenes`, `performance`.

### Why 3D at all

A ring drawn in CSS is always _in front of_ or _behind_ the garment, never
both. In the scene the orbit ring is real geometry centred on the garment, so
its far half is hidden behind the sleeve and its near half passes in front.
That, the camera parallax and the lighting are what the 3D buys; it is not
3D for its own sake.

### What falls back, and when

The static poster renders on the server, in the first paint, and permanently
on any device that answers yes to one of these:

- no WebGL2 context (checked by creating one, not by sniffing the API);
- `prefers-reduced-motion: reduce`;
- a viewport under 1024px, under 4GB of reported memory, or fewer than 4 cores;
- `Save-Data`, or a 2G connection.

The poster stays mounted underneath the canvas rather than being swapped out,
so the slot never collapses and the page never shifts. Three.js is ~976KB and
is dynamically imported: it is **not** in the homepage HTML, and never
downloads on a device that will fall back.

Rendering stops when the hero scrolls out of view, textures and cloned model
graphs are disposed, and the device pixel ratio is clamped to 2.

### Garment settings

|                |                                                                                                                                                                                         |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Image**      | A transparent cutout. Rendered unlit — re-lighting an already-lit photograph is what makes composites look fake.                                                                        |
| **3D model**   | Optional `.glb`. When present it replaces the image; the image stays as the poster. Validated by its header, and normalised to the slot on load so one exporter's scale is a non-event. |
| **Draw rings** | Off when the artwork already contains them. The bundled overshirt does, which is why the scene draws none for it.                                                                       |

A **ringless cutout unlocks the orbiting rings** — that is the one asset
change that most improves the hero today.

---

## Homepage campaigns

A campaign is a complete hero: a garment, a backdrop, the words beside it,
where the button goes and which product it features. The dashboard at
`/admin/homepage` writes them; the storefront renders whichever one the
selection engine chose.

### How the homepage picks itself

Four rules, applied in order. The first that answers wins:

1. **Override** — an admin has pinned a campaign. Always wins, and always has
   an expiry; a pin with no end is how "just for today" becomes the homepage
   for a year.
2. **Schedule** — a campaign has an open window right now. Highest priority
   wins when two overlap.
3. **Rotation** — round robin, random or weighted, skipping whatever has been
   shown in the last _n_ periods.
4. **Fallback** — whichever hero garment and backdrop are marked live.

### A period holds its choice

Rotation does not re-roll per request. A period key — `2026-12-02` for daily,
`2026-W49` for weekly, `2026-12-02T14` for hourly, computed in the configured
time zone — is written to `homepage_rotation_history` with a **unique**
constraint. The first request of a period picks and records; every later
request reads that row back. Two servers racing for the same period both try
to insert, one gets a `P2002`, and the loser adopts the winner's choice. So
the homepage is stable across reloads, across instances, and across a deploy.

### What the storefront fetches

`GET /api/v1/homepage/campaigns/rail` returns the published campaigns with the
live one first — the numbered rail in the hero. `GET /api/v1/homepage/active-campaign`
returns just the chosen one. Both are flattened for rendering: the garment,
backdrop and theme are resolved, not ids. A campaign that has not chosen its
own backdrop inherits whichever one is live.

The storefront caches the rail for 60 seconds under the `homepage-campaign`
tag; publishing from the dashboard drops that tag immediately, so "View store"
shows the change at once.

### Changing the garment without blanking the scene

The camera, lights and golden rings mount once and never unmount. Only the
garment changes, through a transition controller that mounts the new one
hidden, waits for its texture to decode, and only then moves the old one back
and fades it out (`three/transitions/garment-transition-controller.tsx`). Two
planes exist for about a second; the outgoing one is unmounted and its texture
disposed as soon as the exit finishes, because Three.js textures are not
garbage collected.

A garment whose artwork is not a transparent cutout can be softened at the
edges — a radial alpha mask, matching the CSS one the poster uses, so the
photograph dissolves into the backdrop instead of ending at a rectangle. A
masked plane stops writing depth, so the rings pass in front of it rather than
through holes punched in them.

### Why the history table is worth reading

`/admin/homepage` lists one line per period with the campaign and the rule
that chose it. Once pins, windows and rotation are all in play, "why is _that_
on the homepage?" is otherwise guesswork.

---

## Checkout and orders

### The browser never names a price

The bag lives in `localStorage` and holds a snapshot of each line. That snapshot
is for display. `POST /checkout/quote` and `POST /orders` accept a variant id
and a quantity and nothing else — every name, size, colour and price is read
from the catalogue inside the request.

A bag can send `displayedUnitPricePaise`. It is compared and never used in
arithmetic, so the shopper can be told "the price has gone up since you added
it" rather than finding out at the bank.

Where the server's answer differs from what the shopper had, the difference is
shown. Placing an order with a stale bag is refused with a `409` listing
exactly what changed, and the checkout re-prices itself.

### Stock is held, not moved

Buying does not decrement stock. An `InventoryReservation` sets it aside, and
what anyone may buy is `stockQuantity` minus live holds. Stock leaves at
dispatch, when the holds become `InventoryMovement` rows in the same
transaction as the status change — so a cancelled order needs no compensating
correction, it simply releases.

Three things stop overselling: a `SELECT … FOR UPDATE` on the variant rows
during placement (which is what actually serialises two shoppers racing for the
last piece), a database trigger that refuses a hold exceeding stock (which
catches an application bug), and a unique index per order and variant (which
stops a retry double-reserving).

An unpaid prepaid hold lapses after 30 minutes, and lapsed holds are released
inside the next placement transaction for those variants — not by a scheduled
sweep that has to be running.

### Five states, kept apart

| State            | Where                   | M6  |
| ---------------- | ----------------------- | --- |
| Order status     | `orders.status`         | ✅  |
| Customer payment | `orders.payment_status` | ✅  |
| Shipment         | `shipments`             | M7  |
| Supplier payable | `supplier_payables`     | M7  |
| Return / refund  | `returns`               | M7  |

A cash-on-delivery order is `CONFIRMED` and unpaid from the moment it is placed.
A prepaid order is `PENDING` and unpaid until a verified gateway event in M7.
The dashboard can record cash collected on a COD order; it **cannot** mark a
prepaid order paid, because a button that overrides the gateway is a button for
marking unpaid orders paid.

`RETURNED` is unreachable by a plain status change — a return has to restock and
refund, which is M7's job.

### Order numbers

`CL-2612-00001` — the month, so a number read over the phone places the order in
time, and a serial from a Postgres sequence, so two orders placed in the same
millisecond cannot share one.

### Guests

Checking out never creates an account. A guest order carries a SHA-256 hash of a
random tracking token, never the token, and that token is both how they reopen
the order and how they cancel it. The second route is `/track-order`: the order
number and the email it was sent to, rate-limited to five attempts a minute,
with one message for a wrong number and a wrong email alike.

### Delivery zones

`/admin/shipping` holds what delivery costs by PIN code, how long it takes and
whether cash on delivery is offered. A PIN code matches the zone with the
longest matching prefix, so a city zone beats a state one; one zone is the
catch-all and cannot be deleted. **The seeded rates are placeholders** — confirm
them against the courier agreement before taking real orders.

### Coupons

A customer types a code in the bag or at checkout; the server says what it is
worth, against catalogue prices, and the browser only shows that answer. A
coupon is a percentage (1–90%, optionally capped) or a fixed amount, with an
optional minimum bag, start and end, total limit and per-customer limit (one
by default, matched by email or account, so signing out does not get a second
use). As the order is placed the coupon row is locked and every limit checked
again, so two customers racing for the last use cannot both get it. A
cancelled order gives its use back, and so does an online payment abandoned
for more than 30 minutes. The order keeps the code it was placed with.

`/admin/coupons` creates, edits and switches them off. A coupon any order has
used cannot be renamed or deleted — removing it switches it off. See ADR 0013.

**Homepage offer.** Ticking _Show on the homepage_ on a coupon puts it in the
homepage banner — description, code, minimum and end date — with a button that
puts the code in the shopper's bag. One coupon at a time: choosing one takes the
banner from any other in the same transaction, and a partial unique index
refuses two. The banner shows only while that coupon is live (switched on,
started, not ended, not used up) and is hidden otherwise. It reads
`GET /api/v1/coupons/featured`, cached for 60 seconds like the catalogue; the
bag checks the code afresh, so a stale banner never gives a wrong price.

### Routes

| Route                                   | Who                                     |
| --------------------------------------- | --------------------------------------- |
| `/checkout`                             | anyone, signed in or not                |
| `/orders/[orderNumber]`                 | the customer, or a guest with `?token=` |
| `/track-order`                          | anyone, with a number and an email      |
| `/account/orders`, `/account/addresses` | the signed-in customer                  |
| `/admin/orders`, `/admin/orders/[id]`   | staff and administrators                |
| `/admin/shipping`                       | staff and administrators                |
| `/admin/coupons`                        | staff and administrators                |
| `/admin/subscribers`                    | staff and administrators                |
| `/admin/campaigns`                      | staff; sending is for administrators    |
| `/confirm-email`                        | anyone, with the token from an email    |
| `/newsletter/confirm`, `…/unsubscribe`  | anyone, with the token from an email    |

---

## The bag

Add to bag works from any product page. The bag lives in this browser
(`localStorage`), opens a drawer when something is added, and has a full page
at `/cart`. Buy now puts the chosen quantity in the bag — setting it, not
adding to it, if that size is already there — and goes straight to checkout.

Each line holds a snapshot of what was shown — name, size, colour, price — so
the bag still reads correctly if a product is renamed or repriced while the
shopper is away. **The snapshot is for display only.** M6's checkout
revalidates every price and stock level against the database before an order
exists, because a price held in a browser is a price the customer can edit.

---

## Payment

**Not yet connected to Razorpay.** Set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`
and `RAZORPAY_WEBHOOK_SECRET` to turn it on; until then prepaid checkout says
so and offers cash on delivery. Everything below is built and tested locally,
but has never spoken to the real gateway.

### An order is paid because the gateway said so

Nothing else sets `paymentStatus` to PAID. Two things carry that news — the
signed Checkout callback and a signed webhook — and both land in one function
which **re-reads the payment from Razorpay's API** rather than believing the
figures in either message. So a replayed callback says nothing new, a forged
amount is ignored, and events arriving out of order cannot walk a payment
backwards.

Two different secrets, and the config refuses them being equal:

| Signature         | Over                   | With                      |
| ----------------- | ---------------------- | ------------------------- |
| Webhook           | the raw request bytes  | `RAZORPAY_WEBHOOK_SECRET` |
| Checkout callback | `order_id\|payment_id` | `RAZORPAY_KEY_SECRET`     |

The callback does **not** accept `razorpay_order_id` — a caller who supplies
both the order id and the signature supplies a matched pair of their own
making. The order id is read from our own `payments` table.

### Webhooks

Written to `webhook_events` keyed on Razorpay's `x-razorpay-event-id` before
anything acts on them, so at-least-once delivery increments a counter instead
of refunding twice. An unverified body is rejected with a 401 and **not**
stored. The endpoint is at `POST /api/v1/webhooks/razorpay`.

### Refunds

The row is written before the gateway is called, so a timeout leaves a pending
refund somebody can chase. Its id derives the `X-Refund-Idempotency` key, so a
retry joins the original instead of paying out twice. Refunded totals are
summed from rows, never accumulated.

---

## Suppliers and fulfilment

CAELENS dropships through one supplier and is paid by the customer before
paying the supplier. The states that follow from that are kept apart on
purpose.

### The chain

`/admin/orders/[id]` carries the supplier panel: request a dispatch, record
the supplier confirming and packing it, hand it to the courier, then follow it
to the door.

Two moments cost something, and the panel says so before you click:

- **Handing it to the courier** commits the stock. Reservations become
  inventory movements, the catalogue count drops, and the order can no longer
  be cancelled.
- **Delivery** makes the supplier's payable eligible.

### A supplier is owed on delivery — not on payment

`/admin/payables` is the ledger. A payable is created PENDING at dispatch and
becomes ELIGIBLE when the parcel is confirmed delivered. **The customer's
payment is never consulted.** Settling anything not eligible is refused, by
name and with the reason.

The settlement amount is summed from the payables it covers, not supplied —
a transfer whose total disagrees with what it covers is a reconciliation
nobody can close. Hold a payable with a reason (the database insists on one),
deduct for damage, or pass a courier charge back.

A dispatch raised before cost prices are recorded would produce a ₹0 payable,
which looks like a closed account. It is held with a reason instead, and the
dashboard warns before the dispatch goes out.

### Returns

`/admin/returns`. Agree, receive, inspect, then refund — in that order,
enforced by the state machine. Nothing is refunded before somebody has seen
what arrived, and approval cannot be withdrawn once given.

Only an item marked **good** goes back into stock, once; the database refuses
the row otherwise. A damaged return puts the supplier's payable on hold
automatically, and deciding the deduction stays a person's job.

Return to origin cancels the payable — the goods went back to the supplier —
and flags that a prepaid customer is owed a refund. It does not issue one:
that would be trusting a courier feed with the till.

---

## Going live

Everything the code can do for a launch is done. What remains needs your
accounts, your decisions, or your signature — none of it can be done from the
repository, and none of it should be skipped.

### What production refuses to start without

The API checks its configuration at boot and **refuses to start** in
production with any of these, naming the line to fix:

| Setting                                         | Why it is refused                                                                |
| ----------------------------------------------- | -------------------------------------------------------------------------------- |
| `STORAGE_DRIVER` not `r2`                       | Render wipes the local disk on every deploy; uploaded images would vanish        |
| `EMAIL_PROVIDER` not `resend`                   | The log transport would write password-reset links into the logs                 |
| A localhost origin in `CORS_ORIGINS`            | Leftover development settings                                                    |
| `SITE_URL` not `https://`                       | Email links point at it                                                          |
| No `COOKIE_DOMAIN`                              | The storefront on `caelens.com` could not read sessions set by `api.caelens.com` |
| Razorpay keys without `RAZORPAY_WEBHOOK_SECRET` | Customers who close the tab after paying would never be marked paid              |

Verified by booting a production build both ways: development settings are
refused with every problem listed at once, and a complete configuration starts
and passes its health check.

### Checklist

The site and API run on Render's free plan and the database on Neon's, so
nothing here has a monthly cost. Free services sleep after 15 minutes without
visitors and take about a minute to wake, and Render does not recommend them
for a live business: **before taking real orders, change both `plan: free`
lines in `render.yaml` to `plan: starter`** and set `NEXT_PUBLIC_APP_ENV` to
`production`.

**1. Accounts**

- [ ] **Cloudflare** — DNS for `caelens.com` (domain stays at Hostinger; point
      its nameservers at Cloudflare), plus an R2 bucket for images. R2 may ask
      for a card.
- [ ] **Neon** — PostgreSQL 17 in Singapore. Copy the connection string with
      **connection pooling off**.
- [ ] **Resend** — email. Verify `caelens.com` as a sending domain (it gives
      you the DNS records).
- [ ] **Render** — New → Blueprint → this repository. It reads `render.yaml`,
      creates both services and prompts for every `sync: false` value.
- [ ] **Razorpay** — optional. Start in test mode, or leave the keys empty for a
      cash-on-delivery-only launch.

**2. DNS** (in Cloudflare; delete the parking records first)

- [ ] `caelens.com` → CNAME to the `caelens-web` `onrender.com` address, **DNS
      only** (grey cloud)
- [ ] `www` → the same, DNS only
- [ ] `api` → CNAME to the `caelens-api` `onrender.com` address, DNS only. If you
      proxy it through Cloudflare instead, set `TRUST_PROXY_HOPS=2`, or rate
      limits will key on Cloudflare's address rather than the customer's.
- [ ] `media.caelens.com` → the R2 bucket (bucket → Settings → Custom Domains)
- [ ] Resend's records for email

Render and Cloudflare issue SSL once DNS resolves.

**3. The administrator** — a free service has no shell, so run the seed from
your own computer against the Neon database. Choose a password here: without
one, a `SEED_ADMIN_PASSWORD` in your local `.env` would be used.

```powershell
$env:DATABASE_URL = '<the Neon connection string>'
$env:SEED_ADMIN_EMAIL = '<your email>'
$env:SEED_ADMIN_PASSWORD = '<a long password of your own>'
$env:SEED_DEMO_CATALOGUE = 'false'
pnpm db:seed
Remove-Item Env:DATABASE_URL, Env:SEED_ADMIN_EMAIL, Env:SEED_ADMIN_PASSWORD, Env:SEED_DEMO_CATALOGUE
```

Then add your delivery zones, categories and colours in the dashboard.

**Deploy hooks** — so that later changes go live once CI passes, copy each
service's deploy hook from Render into GitHub (**Settings → Secrets and
variables → Actions**); see "Deploy secrets" below. For nightly backups add
`PRODUCTION_DATABASE_URL`, `BACKUP_PASSPHRASE` (long, random, **also stored
offline** — a backup you cannot decrypt is not a backup) and the four
`BACKUP_R2_*` values for a second, **private** bucket.

**4. Razorpay**

- [ ] Dashboard → Webhooks → `https://api.caelens.com/api/v1/webhooks/razorpay`
      with a secret different from the API key secret
- [ ] Subscribe to `payment.authorized`, `payment.captured`, `payment.failed`
      and the refund events. Check the refund event names in the Dashboard's
      list — they could not be confirmed from the documentation.

**5. Business details** — fill in `apps/web/src/content/business.ts`. The
policy pages show a visible **Draft** notice until you do. Have the shipping,
return, privacy and terms pages read by someone qualified: they were written
from what the code does, not by a lawyer.

**6. Real-order test** — before announcing anything:

- [ ] Place a cash-on-delivery order to your own address; receive the email
- [ ] Place a prepaid order in Razorpay **test mode**; confirm it turns paid
      even if you close the tab straight after paying (that is the webhook)
- [ ] Cancel an order; check the stock came back
- [ ] Dispatch one through the dashboard; receive the dispatch email
- [ ] Mark it delivered; check the supplier payable turns eligible
- [ ] Request a return from the account; take it through to refunded
- [ ] Run the **Backup** workflow by hand; check the dump lands in the private
      bucket and the restore check passed
- [ ] Switch Razorpay to live keys, and place one real order for a small amount

### Monitoring

- **Logs** are one JSON object per line in production; Render keeps and
  searches them.
- **Every response carries `x-request-id`**, and every error body includes it.
  When a customer reports a problem, that id finds the exact log line.
- **5xx alerts** go to `ALERT_WEBHOOK_URL` (a Slack or Discord incoming
  webhook) — one message per broken route per minute, naming the route and the
  request id, never the request's contents.
- **Health**: `/api/v1/health` checks the database; Render will not switch to a
  version that fails it.

### Backups

`.github/workflows/backup.yml` runs nightly at 02:00 IST. It dumps
production, **restores the dump into a throwaway database and compares row
counts table by table**, then encrypts it and stores it in the private
bucket. A dump that fails to restore is never kept. The same script,
`infrastructure/scripts/backup-and-verify.sh`, runs by hand against any two
databases; it was verified against the development database before being
committed.

To restore for real: download the newest `.gpg` from the private bucket,
`gpg --decrypt` it with the passphrase, and `pg_restore --no-owner` it into the
new database.

### Known gaps

- **Razorpay's payment window has not been opened under the
  Content-Security-Policy** (ADR 0012). Its script loads; opening the window
  needs test-mode keys. Check it in test mode before launch.
- **Razorpay has never been contacted.** Everything around it is tested; the
  gateway itself needs test-mode keys.
- **The size guide's measurements are placeholders** — standard Indian
  menswear figures in `apps/web/src/features/catalogue/size-guide.ts`. Replace
  them with the supplier's spec sheet before launch.
- **Product photography** — the catalogue still renders drawn silhouettes where
  there are no uploaded photographs.

---

## Branching and CI/CD

| Branch    | Role                                            | Deploys to |
| --------- | ----------------------------------------------- | ---------- |
| `main`    | Production-ready. Release merges only.          | production |
| `develop` | Integration branch. Day-to-day work lands here. | staging    |

Day-to-day: branch from `develop`, open a pull request back into `develop`, and
merge `develop` into `main` when a milestone is ready to release.

### Workflows

| Workflow           | Trigger                                  | What it does                                                                       |
| ------------------ | ---------------------------------------- | ---------------------------------------------------------------------------------- |
| `ci.yml`           | push / PR on `main` and `develop`        | Postgres service, migrate, build, typecheck, lint, unit + e2e tests                |
| `cd.yml`           | after CI succeeds on `main` or `develop` | Fires the deploy hook for production (`main`) or staging (`develop`)               |
| `sync-develop.yml` | push to `main`                           | Fast-forwards `develop` to `main`, or opens a sync pull request if it has diverged |
| `backup.yml`       | nightly 02:00 IST, or by hand            | Dumps production, proves the dump restores, encrypts it, stores it privately       |

CD never runs on a commit whose CI failed.

### Deploy secrets

CD steps **skip** (they do not fail) while their secret is missing, so the
pipeline is already wired and begins deploying the moment you add these in
**Settings → Secrets and variables → Actions**:

| Secret                              | Used for              |
| ----------------------------------- | --------------------- |
| `RENDER_WEB_DEPLOY_HOOK_PRODUCTION` | Storefront, `main`    |
| `RENDER_WEB_DEPLOY_HOOK_STAGING`    | Storefront, `develop` |
| `RENDER_DEPLOY_HOOK_PRODUCTION`     | API, `main`           |
| `RENDER_DEPLOY_HOOK_STAGING`        | API, `develop`        |

### Visual Studio

Both branches track `origin`, so **Git Changes** shows Fetch / Pull / Push once
you open the folder. Switch branches from the branch picker in the status bar.

---

## Replacing the placeholder content

The homepage is built to the reference design, but some assets are stand-ins.
Each one is isolated so swapping it does not touch the layout:

| Placeholder                       | Where                                          | Replaced by                                             |
| --------------------------------- | ---------------------------------------------- | ------------------------------------------------------- |
| Bundled hero garment / backdrop   | `apps/web/public/images/hero/`                 | Whatever the dashboard has live; these are the fallback |
| Colourway swatches                | `apps/web/src/data/storefront-placeholders.ts` | Variant selection, when it moves into the hero          |
| Product tiles (drawn silhouettes) | `components/home/garment-silhouette.tsx`       | Product photography on R2                               |
| Collection-film thumbnail         | `components/home/hero.tsx`                     | Lookbook poster frame                                   |
| Business details on policy pages  | `apps/web/src/content/business.ts`             | Your legal name, address, grievance officer — see below |

The hero's copy, artwork, button and featured product are live campaign data.
The bundled images under `public/images/hero/` are reached only when the API
cannot be read or no campaign and no hero asset exists.

---

## Repository layout

```
caelens/
├── apps/
│   ├── web/                 Next.js 16 — storefront (and admin, from M2)
│   │   └── src/
│   │       ├── app/         App Router routes
│   │       ├── components/  UI components
│   │       └── lib/         API client, env access, utilities
│   └── api/                 NestJS 12 — REST API
│       └── src/
│           ├── config/      Environment validation and typed config
│           ├── common/      Filters, guards, interceptors, pipes
│           ├── prisma/      Database connection lifecycle
│           └── health/      Liveness and readiness probes
├── packages/
│   ├── database/            Prisma schema, migrations, generated client, seed
│   ├── shared/              Types, constants and Zod schemas shared by both apps
│   └── config/              Shared TypeScript configurations
├── infrastructure/
│   └── database/init/       SQL run once when the Postgres volume is created
├── docs/                    Architecture decisions and reference documentation
└── docker-compose.yml       Local PostgreSQL
```

---

## Scripts

Run from the repository root.

| Command                         | Purpose                                                         |
| ------------------------------- | --------------------------------------------------------------- |
| `pnpm dev`                      | Run storefront and API together                                 |
| `pnpm dev:web` / `pnpm dev:api` | Run one application                                             |
| `pnpm build`                    | Build packages, then applications                               |
| `pnpm typecheck`                | TypeScript check across every workspace                         |
| `pnpm lint`                     | ESLint across every workspace                                   |
| `pnpm test`                     | Unit tests                                                      |
| `pnpm format`                   | Prettier write                                                  |
| `pnpm db:setup:local`           | Create the role, database and extensions, then migrate and seed |
| `pnpm db:migrate`               | Create and apply a migration                                    |
| `pnpm db:migrate:deploy`        | Apply pending migrations without creating one                   |
| `pnpm db:generate`              | Regenerate the Prisma client                                    |
| `pnpm db:studio`                | Open Prisma Studio                                              |
| `pnpm db:seed`                  | Run the seed script                                             |
| `pnpm db:admin:password`        | Reset the dashboard password (development only)                 |
| `pnpm db:reset`                 | Drop, recreate and re-migrate (destroys local data)             |
| `pnpm db:docker:up` / `:down`   | Optional containerised PostgreSQL on 5433                       |

---

## Technology

**Frontend** — Next.js 16 (App Router, Turbopack), React 19, TypeScript 5.9, Tailwind CSS 4,
Three.js / React Three Fiber / drei for the hero scene, zustand for the bag.

**Backend** — NestJS 12, Prisma 7, PostgreSQL 19, Swagger, Helmet, class-validator,
rate limiting via `@nestjs/throttler`.

**Prisma 7 note.** Prisma 7 has no Rust query engine. The connection URL is _not_ in
`schema.prisma`: migrations read it from `packages/database/prisma.config.ts`, and the runtime
client receives it through the `@prisma/adapter-pg` driver adapter
(`createPrismaAdapter` in `packages/database/src/client.ts`).

---

## Environment variables

Copy `.env.example` to `.env`. A single file at the repository root serves both applications
during development; production platforms inject their own values.

The API validates its environment at boot with Zod (`apps/api/src/config/env.validation.ts`)
and refuses to start when something required is missing — a misconfigured service should fail
loudly at startup, not quietly during a customer's checkout.

**Never commit a filled-in `.env`.** `.gitignore` already excludes it.

---

## Conventions

- Business logic lives in services, not in React components or controllers.
- All API input is validated server-side with DTOs; client-supplied prices are never trusted.
- Timestamps are stored in UTC; campaign and reporting logic evaluates in `Asia/Kolkata`.
- Database columns use `snake_case`; Prisma models use `camelCase` via `@map`.
- The 3D hero is never required for cart, checkout or payment to work.
