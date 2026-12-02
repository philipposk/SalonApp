# Emily Nail Bar website

Client-facing site with online booking, team profiles that staff edit themselves, and colour-theme cards.

- `/` home: services & prices, team, gallery, colour themes, hours
- `/book` 4-step booking (services → professional or "anyone" → date & time → details), add-to-calendar, cancel link
- `/team/<name>` profile pages with "Book with …"
- `/staff` passwordless sign-in for the team: edit profile, photo, gallery, hours, services; see bookings. Admins also manage team, services/prices and salon info.

Runs in **preview mode** (built-in content, bookings not saved) until `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` are set.
Database setup: run `supabase/migrations/20261202_site_booking.sql` then `20261202_site_seed.sql` on the "emily" Supabase project.

```bash
npm install && npm run dev
```
Deploy on Vercel with Root Directory = `site`.
