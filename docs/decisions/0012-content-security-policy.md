# ADR 0012 — A strict, nonce-based Content-Security-Policy

**Date:** 2026-12-03
**Status:** Accepted
**Follows:** ADR 0011, which left this out rather than ship a weak one

## Context

A Content-Security-Policy tells the browser which code may run on a page. Its
job here is to make a cross-site scripting bug survivable: if a product name,
a campaign field or anything else ever lets markup through to a page, the
script in it should not run, and should not be able to send a customer's
session or order details anywhere.

Next.js puts inline scripts on every page (the React payload and bootstrap),
so a policy has three ways to let those through:

1. **`'unsafe-inline'`.** Pages stay pre-built and fast, but an injected
   inline script runs too — the case the policy exists for.
2. **A nonce per request.** Only scripts carrying that request's random nonce
   run. Strict, but a pre-built page has no request to take a nonce from, so
   every page must render per request.
3. **Subresource Integrity hashes.** Strict and keeps pages pre-built, but it
   is marked experimental in Next.js 16.

## Decision

The owner chose option 2, the strict nonce-based policy.

- `src/proxy.ts` makes a fresh nonce for every page request and sends the
  policy. Next.js reads the nonce back from the request and stamps its own
  scripts with it.
- The root layout calls `connection()`, so every page renders per request.
  The API fetches keep their own revalidate windows, so this costs rendering
  time, not API calls.
- The policy is built in `src/lib/csp.ts`:
  - **Scripts:** this request's nonce plus `'strict-dynamic'`, so scripts our
    own code adds are trusted. That is how Razorpay's checkout script loads.
    `'wasm-unsafe-eval'` lets the 3D model decoders compile WebAssembly; it
    does not allow `eval` of JavaScript.
  - **Styles:** `'unsafe-inline'`. React renders `style="…"` attributes on the
    server, and a nonce cannot cover an attribute. CSS injection is a much
    smaller risk than script.
  - **Connections:** this site, the API, the media host and R2, Razorpay, and
    Google's Draco decoder (fetched only for Draco-compressed 3D models).
  - **Frames:** Razorpay's payment window only. Nothing may frame this site.
  - `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, and
    `upgrade-insecure-requests` in production.

## Consequences

- Every page is server-rendered on each visit. At launch traffic this is not
  noticeable. As traffic grows it means more server work than serving
  pre-built pages; if that starts to matter, option 3 is the way back to
  pre-built pages without loosening the policy, once it is stable.
- A new third-party script, frame or API host must be added to
  `src/lib/csp.ts`, or the browser will refuse it and log a
  "Content Security Policy" error in the console.
- Checked locally: the storefront, the 3D hero, sign-in and the dashboard
  report no violations; Razorpay's script loads the way Pay Now loads it; and
  an injected `onerror` handler is refused. Razorpay's payment window has not
  been opened under the policy, because that needs the owner's Razorpay keys.
  Check it in test mode before launch.
