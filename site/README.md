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
- **Hair colour** is available at `/try-on?for=hair` (even when Simple Mode keeps the default try-on view nails-only). The same-origin MediaPipe model and WASM recolour only the detected hair in the browser; this needs no API key and does not upload the photo.
- **AI haircut and styling** appear first on `/try-on?for=hair`; `&mode=colour` opens the private on-device colour preview directly. Haircut sends a resized selfie to Vercel AI Gateway and Google only after explicit consent, and returns a generated before/after. Disabled unless `TRYON_HAIR_GATEWAY_ENABLED=1`, Vercel OIDC is available, and `TRYON_SECRET` matches `salon.site_tryon_config` in Supabase. No service API key, fallback model, or fallback outside Google/Vertex; each Gateway request requires ZDR and no prompt training. Confirm the plan supports both and set a project Gateway budget before allowing public use. Start on a protected preview with `TRYON_PER_VISITOR_DAY=1` and `TRYON_DAILY_CAP=1`, run one synthetic portrait, and verify actual provider/model, result quality and cost in Gateway Logs. Use production defaults 2/visitor and 8/site a day only after this check. Attempts, including model failures, count; hard app ceilings are 4/visitor and 20/site. To stop it, remove the feature flag and redeploy. The app does not save the photo.
- Daily counters live in `salon.site_tryon_usage` (migration `20261203_site_tryon.sql`); `select * from salon.site_tryon_daily` shows usage per day.
