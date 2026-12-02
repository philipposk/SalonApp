# Emily Nail Bar website

Client-facing site with online booking, team profiles that staff edit themselves, and colour-theme cards.

- `/` home: services & prices, team, gallery, colour themes, hours
- `/book` 4-step booking (services → professional or "anyone" → date & time → details), add-to-calendar, cancel link
- `/team/<name>` profile pages with "Book with …"
- `/staff` passwordless sign-in for the team: edit profile, photo, gallery, hours, services; see bookings. Admins also manage team, services/prices and salon info.

Runs in **preview mode** (built-in content, bookings not saved) until `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` are set.
Database setup: run `supabase/migrations/20261202_site_booking.sql` then `20261202_site_seed.sql` in your Supabase project (everything goes into its own `salon` schema), add `salon` to the exposed schemas (Project settings > Data API), then give the owner admin access (they sign in at `/staff` with this email):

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
