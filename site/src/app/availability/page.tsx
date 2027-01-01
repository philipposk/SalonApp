import Link from "next/link";
import { answer, slotHref, timeRanges } from "@/lib/availability";
import { loadAvailability } from "@/lib/availabilityServer";
import { fromIsoDay } from "@/lib/bookingWindow";
import { onlyAddOns } from "@/lib/checks";
import { getSettings } from "@/lib/data";
import { locale } from "@/lib/i18n";
import { availabilityDicts } from "@/lib/i18n-availability";
import { getLang } from "@/lib/lang";
import { SITE_URL } from "@/lib/site";
import { fmtDay, fmtTime, type Slot } from "@/lib/slots";
import type { Service } from "@/lib/types";

// Free times rendered on the server, so AI assistants and search engines can read them
// (/book works them out in the browser). Every time links to /book with the choice filled in.

export async function generateMetadata() {
  const t = availabilityDicts[(await getLang())];
  return { title: t.metaTitle, description: t.metaDesc((await getSettings()).name), alternates: { canonical: "/availability" } };
}

type Params = Record<string, string | string[] | undefined>;

export default async function AvailabilityPage(props: { searchParams: Promise<Params> }) {
  const searchParams = await props.searchParams;
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(searchParams)) { const one = Array.isArray(v) ? v[0] : v; if (one) params.set(k, one); }
  const { settings, services, staff, query: q, days } = await loadAvailability(params);
  const lang = (await getLang());const t = availabilityDicts[lang];const loc = locale(lang);

  // Both languages, so a question in either finds the service.
  const name = (s: Service) => (s.name_en && s.name_en !== s.name ? (lang === "el" ? `${s.name} (${s.name_en})` : `${s.name_en} (${s.name})`) : s.name);
  const chosen = services.filter((s) => q.serviceIds.includes(s.id));
  const person = staff.find((s) => s.id === q.staffId);
  const bad = q.unknown.length > 0 || q.badStaff || q.badDate || q.badTime;
  const free = days?.filter((d) => d.slots.length) ?? [];
  const asked = !bad && days && q.date ? { date: q.date, day: days.find((d) => d.date === q.date), ...answer(days, q.date, q.time) } : null;
  const here = (service: string, date?: string) => `/availability?service=${service}${person ? `&staff=${person.id}` : ""}${date ? `&date=${date}` : ""}`;
  const mine = q.serviceIds.join(",");
  const dayName = (iso: string) => fmtDay(fromIsoDay(iso), loc);
  const tel = settings.phone && <a href={`tel:${settings.phone.replace(/[^0-9+]/g, "")}`} className="btn-ghost mt-4 inline-flex min-h-11 items-center">{t.call(settings.phone)}</a>;

  const Times = ({ slots, withDay }: { slots: Slot[]; withDay?: boolean }) => (
    <ul className="mt-3 flex flex-wrap gap-2">
      {slots.map((s) => (
        <li key={+s.start}>
          <a rel="nofollow" href={slotHref(s, q.serviceIds, q.staffId)} className="inline-flex min-h-11 items-center rounded-xl border border-line bg-surface px-4 text-sm tabular-nums hover:border-accent">
            {withDay ? `${fmtDay(s.start, loc)}, ` : ""}{fmtTime(s.start)}
          </a>
        </li>
      ))}
    </ul>
  );

  return (
    <section className="container-x max-w-3xl py-12">
      <h1 className="font-serif text-4xl sm:text-5xl">{t.title}</h1>
      {!chosen.length && !bad && <p className="mt-4 text-muted">{t.sub}</p>}
      {bad && <p role="status" className="mt-4">{t.unknown}</p>}

      {!bad && chosen.length > 0 && (
        <>
          <p className="mt-4 text-lg">{t.chosen(chosen.map(name).join(" + "), chosen.reduce((a, s) => a + s.price, 0))}</p>
          {person && <p className="mt-1 text-muted">{t.withWho(person.name)}</p>}

          {onlyAddOns(chosen) ? <div className="card mt-8 p-6"><p>{t.needsMain}</p><Link prefetch={false} href={`/book?service=${mine}`} className="btn-primary mt-4 inline-flex">{t.bookPage}</Link></div>
            : !days ? <div className="card mt-8 p-6"><p>{t.error}</p>{tel}</div> : (
            <>
              {asked && (
                <div className="card mt-8 p-6">
                  {q.time && <p className="text-lg font-medium">{(asked.slot ? t.yes : t.no)(`${dayName(asked.date)}, ${q.time}`)}</p>}
                  {asked.slot && <a rel="nofollow" href={slotHref(asked.slot, q.serviceIds, q.staffId)} className="btn-primary mt-4 inline-flex">{t.bookThis}</a>}
                  {!q.time && <h2 className="text-lg font-medium">{dayName(asked.date)}</h2>}
                  {(!q.time || asked.status !== "free") && <p className="mt-2 text-muted">{t.day[asked.status]}</p>}
                  {!q.time && asked.day && <Times slots={asked.day.slots} />}
                  {asked.sameDay.length + asked.otherDays.length > 0 && (
                    <><h2 className="mt-6 text-sm font-medium">{t.closest}</h2><Times slots={[...asked.sameDay, ...asked.otherDays]} withDay /></>
                  )}
                </div>
              )}

              {!free.length ? (
                <div className="card mt-8 p-6">
                  <p className="font-medium">{t.full}</p>
                  <p className="mt-1 text-muted">{t.fullSub}</p>
                  {tel}
                </div>
              ) : (
                <div className="mt-10">
                  <h2 className="title text-xl">{t.all}</h2>
                  <ul className="mt-4 divide-y divide-line">
                    {free.map((d) => (
                      <li key={d.date}>
                        <Link prefetch={false} rel="nofollow" href={here(mine, d.date)} className="flex min-h-11 flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-3 hover:text-accent">
                          <span className="font-medium"><time dateTime={d.date}>{dayName(d.date)}</time></span>
                          <span className="text-sm tabular-nums text-muted">{t.starts}: {timeRanges(d.slots, settings.slot_step_minutes)}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-4 text-sm text-muted">{t.note}</p>
                </div>
              )}
            </>
          )}
          <h2 className="title mt-12 text-xl">{t.other}</h2>
        </>
      )}

      <ul className="mt-6 divide-y divide-line">
        {services.filter((s) => bad || !q.serviceIds.includes(s.id)).map((s) => (
          <li key={s.id}>
            <Link prefetch={false} href={here(s.id)} className="flex min-h-11 items-baseline justify-between gap-6 py-3 hover:text-accent">
              <span>{name(s)}</span>
              <span className="shrink-0 text-sm font-semibold text-accent">€{s.price}</span>
            </Link>
          </li>
        ))}
      </ul>
      {/* Assistants that only read this page need the whole recipe here: they rarely open /llms.txt. */}
      <div className="mt-10 space-y-2 text-xs text-muted">
        {free.length > 0 && <><p>{t.aiHow} <code className="break-all">{SITE_URL}{slotHref(asked?.slot ?? free[0].slots[0], q.serviceIds, q.staffId, "ai")}#name={t.aiName}&amp;phone=6900000000</code></p><p>{t.aiBrowser}</p></>}
        <p><a href="/llms.txt" className="underline underline-offset-4">{t.forAi}</a></p>
      </div>
    </section>
  );
}
