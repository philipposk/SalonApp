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

### Paid photo haircut providers (dark launch)

These are server-only, off by default, and independent of the Vercel Gateway budget. They do not replace the live on-device colour preview. **Don't enable them for public photos until Emily Nail Bar has approved the listed processors, processing region/transfer safeguards and retention terms, and the site's privacy policy has been updated accordingly.** Use synthetic inputs on an access-protected, isolated preview before customer use. Vendor and retention disclosure appears beside the opt-in; a stale page cannot send photos under changed provider settings.

1. Apply `supabase/migrations/20261203162000_site_tryon_paid_quota.sql` after the original try-on migration. Check that availability returns disabled without both matching quota RPCs. The paid quota increments atomically per provider and globally before dispatch; a fallback must reserve a second attempt. Nothing is refunded automatically. Counters are UTC calendar-month attempt limits, not verified dollar guarantees. Start both providers at one daily visitor/site attempt and four aggregate monthly attempts or fewer. Set `TRYON_PAID_MONTHLY_ATTEMPTS`, `TRYON_OPENAI_MONTHLY_ATTEMPTS`, and `TRYON_OPENROUTER_MONTHLY_ATTEMPTS` explicitly (hard code and SQL ceiling 16 total); leave room for billing enforcement delays and monitor invoices. Use dedicated, non-shared, least-privilege keys with stricter enforced provider-level spend controls. Do not count Vercel credits toward direct OpenAI or OpenRouter billing.
2. Direct: `TRYON_HAIR_PROVIDER=openai`, `TRYON_HAIR_OPENAI_ENABLED=1`, `TRYON_HAIR_OPENAI_API_KEY` as a server secret, and `TRYON_HAIR_OPENAI_RETENTION=zdr` only for an OpenAI project actually approved/configured for [ZDR](https://developers.openai.com/api/docs/guides/your-data). Otherwise explicitly opt into `standard` if approved (up to 30 days for standard abuse logs, subject to exceptions). This requests one medium 1024x1024 Sunburst edit per successful reservation. See [OpenAI project limits](https://help.openai.com/en/articles/9186755-managing-projects-in-the-api-platform).
3. OpenRouter (experimental): `TRYON_HAIR_PROVIDER=openrouter`, `TRYON_HAIR_OPENROUTER_ENABLED=1`, `TRYON_HAIR_OPENROUTER_API_KEY` as a server secret, `TRYON_HAIR_OPENROUTER_RETENTION=zdr`. Configure the OpenRouter account to deny data collection and require ZDR-only (request fields do not substitute for checking account protection). This uses one 1K square FLUX.3 Image Klein edit pinned to Black Forest Labs; verify the endpoint's region, terms and availability. If there is no eligible route, leave it off; no automatic relaxation. The separately configured `standard` path is not a workaround for a privacy denial: use only with explicit approval of the provider's retention and region, matching privacy disclosures, and data collection still denied. `TRYON_HAIR_OPENAI_FALLBACK_ENABLED=1` is optional and requires complete OpenAI setup and consent covering both. It only permits fallback when no first provider dispatched the edit (monthly provider quota already exhausted or the documented broker-only no-endpoint error). Never retry a timeout, refusal, malformed result, or uncertain charged outcome. Leave this flag off if not needed.
4. Only after controls are in place, set `TRYON_HAIR_PAID_CONFIG_VERIFIED=1` for the environment and exercise GET, stale consent, opt-in and counters with a protected synthetic-photo test. Keep their flags off for public production until explicitly approved. To stop paid generation, disable that flag and redeploy; the app never logs or persists either the uploaded photo or the output.

For the first direct OpenAI canary, leave Gateway and router fallback off, and set `TRYON_HAIR_PROVIDER=openai`, `TRYON_HAIR_OPENAI_ENABLED=1` and `TRYON_HAIR_PAID_CONFIG_VERIFIED=1` only after the provider's project limits and retention are verified. Put the dedicated key in the server-only `TRYON_HAIR_OPENAI_API_KEY` secret and explicitly select the verified `TRYON_HAIR_OPENAI_RETENTION` policy. Set `TRYON_PER_VISITOR_DAY=1`, `TRYON_DAILY_CAP=1`, `TRYON_PAID_MONTHLY_ATTEMPTS=1`, and `TRYON_OPENAI_MONTHLY_ATTEMPTS=1`. A GET health check and a stale-consent request must leave the single reserved edit untouched; one approved synthetic edit consumes the monthly allowance. Review the invoice/usage first, then raise both monthly counters only to the approved public allowance. Redeploy after production env changes.

To canary against the same production database without enabling uploads for visitors, configure a sensitive random `TRYON_HAIR_CANARY_TOKEN` of at least 32 characters on Vercel. Only requests with the matching `x-emily-hair-canary` header can reach quotas or providers. An ordinary browser must see disabled availability until `TRYON_HAIR_PUBLIC_ENABLED=1`. Do not copy the header into a browser or into Git. Set public availability and redeploy only after the private canary, confirmed consent/retention, and approved public caps; then rotate or remove the canary token.
