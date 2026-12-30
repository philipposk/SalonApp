# Emily Nail Bar

Website, booking system and staff tools for Emily Nail Bar in Athens, live at [emilynailbar.gr](https://emilynailbar.gr).

## What is in this repository

| Folder | What it is |
| --- | --- |
| `site/` | The Next.js 14 website: public pages, online booking, try-on, team pages, and the mobile-first staff desk and admin at `/admin`. Deployed on Vercel from `main`. |
| `supabase/` | SQL migrations and tests for the `salon` schema (bookings, staff, services, settings, RPCs and row-level security). |
| `desktop/` | A small Electron wrapper that opens the site as a desktop app. |
| `mobile/` | The iPhone and Android app (Capacitor), its store pictures and texts. |
| `docs/` | Notes on the gallery, hair try-on and the release checklist. |

The older SwiftUI iOS app is not part of this repository.

## Working on the site

```bash
cd site
npm ci
npm run dev        # http://localhost:3000
npm run typecheck
npm test           # fast unit tests in site/scripts/test-*.cjs|mjs
```

Copy `site/.env.example` to `site/.env.local` and fill in the Supabase URL and anon key. Without them the site runs on built-in demo content; demo bookings only work in development, and a production build without a database refuses bookings instead of faking them.

Pull requests run typecheck and tests in GitHub Actions (`.github/workflows/site-ci.yml`), and changes to `supabase/` run the database tests (`database-ci.yml`).

## Database

- **Tests:** `cd tools/release-checks && npm ci && sh run-tests.sh` (not as root) builds the database from `supabase/migrations` on an empty Postgres and runs `supabase/tests`.
- **Changes made outside the repo:** run `tools/release-checks/fingerprint.sql` on the live database and on a rebuilt one (`EMILY_FINGERPRINT=file sh run-tests.sh`), and compare.
- **Undo a mistake**: `salon_private.site_history` keeps what bookings, team, services and settings said before each change, for 30 days, and who changed it. `select salon_private.site_history_undo(<id>)` puts one change back.
- **Is the site up:** every 5 minutes the database asks the live site for free times (`salon_private.site_watch`) and emails the person in `site_service_to` after three bad answers in a row. `site-watch.yml` does the same from GitHub, but its timer is unreliable.

## License

MIT, see `LICENSE`.
