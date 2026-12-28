# Customer booking access and calendars

## Change
Online customer bookings can be managed in the same browser without a login, verification SMS or visible booking code. Optional emailed links still work. Staff/shared tablets must not remember customer access. A bilingual FAQ explains where to find appointments and how to contact the salon if access is lost. Confirmation and saved appointments offer a downloadable ICS or Google Calendar event; no calendar is changed without the customer's action, and imported events are not automatically synchronized. All appointment instants use Europe/Athens, never the booker's local time.

## Release and rollback
This feature is on by default. To disable before a rebuild, set `NEXT_PUBLIC_DEVICE_BOOKINGS=0`. Before deployment, apply only `supabase/migrations/20261228120000_site_customer_visit.sql`: an additive, read-only projection requiring the exact booking ID and 128-bit management credential. No table permissions, data backfill, customer contact or notification activation. Existing email-link management continues with the feature disabled. Revert the code commit or restore the previous deployment if needed; the additive function can remain dormant. Never use public phone lookup or persist receipt secrets in web storage.

## Verification
The release was exercised with TypeScript, repository unit tests and the local mobile flow against synthetic data. To replay from the repository root, install `site` dependencies with `npm ci`; make Python Playwright, Chromium, ical.js and @electric-sql/pglite available in the test environment. Set `NODE_PATH` and optionally `CHROMIUM_BIN`, then run `python3 tools/access-tests/run.py`. The tests use loopback fixtures, real Next.js routes, a Copenhagen browser timezone, and a real iCalendar parser. Do not point them at production. Physical iPhone/Apple Calendar confirmation remains a device check; no real client appointment should be made for verification.

## Not in this release
The separately held combined admin/CRM/automatic-assignment changes, workstation enforcement and WhatsApp/media additions are not enabled by this release. They require their own compatible integration and staged checks; do not activate them from this migration.
