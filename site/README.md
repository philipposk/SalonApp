# Emily Nail Bar website

Client-facing site with online booking, team profiles that staff edit themselves, and colour-theme cards.

- `/` home: services & prices, team, gallery, colour themes, hours
- `/book` 4-step booking (services → professional or "anyone" → date & time → details), add-to-calendar, cancel link
- `/team/<name>` profile pages with "Book with …"
- `/staff` passwordless sign-in for the team: edit profile, photo, gallery, hours, services; see bookings. Admins also manage team, services/prices and salon info.

Runs in **preview mode** (built-in content, bookings not saved) until `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` are set.
Database setup: run every file in `supabase/migrations/` in file-name order (booking, seed, shop, then the 20261203 ones) in your Supabase project (everything goes into its own `salon` schema), add `salon` to the exposed schemas (Project settings > Data API), then give the owner admin access (they sign in at `/staff` with this email):

```sql
update salon.site_staff set email = lower('owner@example.com') where id = 'emily';
-- or, for an admin who isn't shown on the website:
insert into salon.site_staff (id, slug, name, title, email, is_admin, listed)
values ('owner', 'owner', 'Owner', 'Owner', lower('owner@example.com'), true, false);
```

```bash
npm install && npm run dev
```
Deploy on Vercel with Root Directory = `site`.

## Virtual try-on (`/try-on`)

- **Nails** run fully in the browser (MediaPipe hand tracking, copied into `public/mediapipe` by `npm run dev/build`). Free, unlimited, photos never leave the phone.
- **Hair** uses Google's Gemini image model through `/api/try-on` (about $0.04 per preview, photos are not stored). It switches on when `GEMINI_API_KEYS` (comma-separated, tried in order; `OPENROUTER_API_KEY` is the last fallback) and `TRYON_SECRET` are set in Vercel (the secret's sha256 goes in `salon.site_tryon_config`, see the migration). Optional: `TRYON_PER_VISITOR_DAY` (default 5), `TRYON_DAILY_CAP` (default 40 for the whole site), `TRYON_MODEL`.
- Daily counters live in `salon.site_tryon_usage` (migration `20261203_site_tryon.sql`); `select * from salon.site_tryon_daily` shows usage per day.
