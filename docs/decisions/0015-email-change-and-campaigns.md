# ADR 0015 — Changing email, and sending campaigns

**Date:** 2026-12-12
**Status:** Accepted
**Follows:** ADR 0004 (authentication) and ADR 0014 (newsletter)

## Changing the sign-in email

The address is how someone signs in and recovers the account, so moving it is
moving the account.

- **Asking needs the password**, so a session left open cannot be used to take
  the account over.
- **Nothing changes until the new address follows a link** and presses the
  button on the page. A typo cannot lock the owner out or hand the account to a
  stranger.
- **The old address is warned** when the change is asked for and told when it
  happens. A password change or reset withdraws a pending request, so the
  warning has a remedy.
- The link is single use, lasts an hour and is stored only as a hash. Confirming
  signs out every session and retires outstanding reset links.
- Saying an address is taken reveals nothing that registration does not.

## Sending campaigns

- **Written as plain text.** The template escapes it, splits paragraphs and
  links web addresses. No HTML editor, so nothing to sanitise.
- **Staff write, an administrator sends.** Sending cannot be undone.
- **Sent from the API process, not a queue service.** The list is small and
  Redis is not part of the deployment. Every recipient is written to
  `newsletter_deliveries` before the first mail, then ticked off one at a time.
  A restart resumes the campaign; nobody already ticked is mailed again.
- **A campaign is sent once.** Claiming the draft is a conditional update, so two
  presses send it once. Sends carry an idempotency key, which covers a crash
  between the provider accepting a mail and us recording it.
- **Consent is read at send time**, not only when the list was fixed.
- **One-click unsubscribe** (RFC 8058) needs a public address for the API; set
  `API_PUBLIC_URL`. Without it the header points at the unsubscribe page.

## Limits

- This assumes one API instance. Running several would need a lock or a real
  queue before two of them resume the same campaign.
- About two mails a second, to stay inside the provider's limit. A list in the
  tens of thousands would want the provider's batch or broadcast sending.
- No bounce or complaint handling: a failed delivery means the provider refused
  the request, not that the mail bounced later.
- No scheduling, images or open tracking.
