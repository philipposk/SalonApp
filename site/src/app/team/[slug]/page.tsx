/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { notFound } from "next/navigation";
import { getServices, getStaff, getStaffBySlug } from "@/lib/data";
import { Avatar } from "@/components/Avatar";
import { HoursTable } from "@/components/HoursTable";
import { ArrowLeftIcon } from "@/components/Icons";

export const revalidate = 60;

export async function generateStaticParams() {
  return (await getStaff()).map((s) => ({ slug: s.slug }));
}

export async function generateMetadata({ params }: { params: { slug: string } }) {
  const p = await getStaffBySlug(params.slug);
  return { title: p ? `${p.name}, ${p.title}` : "Team" };
}

export default async function Profile({ params }: { params: { slug: string } }) {
  const [p, services] = await Promise.all([getStaffBySlug(params.slug), getServices()]);
  if (!p) notFound();
  const offers = p.service_ids?.length ? services.filter((s) => p.service_ids.includes(s.id)) : services;
  return (
    <div className="container-x pb-10 pt-8">
      <Link href="/#team" className="text-sm text-muted hover:text-ink inline-flex items-center gap-1.5"><ArrowLeftIcon size={15} />The team</Link>
      <div className="mt-8 grid gap-12 md:grid-cols-[320px_1fr]">
        <aside>
          <Avatar name={p.name} src={p.photo_url} size={160} />
          <h1 className="mt-6 font-display text-5xl">{p.name}</h1>
          <p className="mt-1 text-muted">{p.title}</p>
          <div className="mt-4 flex flex-wrap gap-1.5">{p.specialties.map((t) => <span key={t} className="chip">{t}</span>)}</div>
          <Link href={`/book?staff=${p.id}`} className="btn-primary mt-8 w-full !py-4">Book with {p.name}</Link>
          {p.instagram && <a href={p.instagram} target="_blank" rel="noreferrer" className="btn-ghost mt-3 w-full">Instagram</a>}
          <div className="mt-8 text-sm"><div className="mb-2 font-semibold">Works on</div><HoursTable hours={p.hours} /></div>
        </aside>
        <div>
          <p className="max-w-2xl font-display text-2xl leading-snug">{p.bio}</p>
          <h2 className="mt-12 eyebrow">Book a service with {p.name}</h2>
          <ul className="mt-4 grid gap-2 sm:grid-cols-2">
            {offers.map((s) => (
              <li key={s.id}>
                <Link href={`/book?service=${s.id}&staff=${p.id}`} className="card flex items-center justify-between p-4 transition hover:border-accent">
                  <span><span className="block font-medium">{s.name}</span><span className="text-xs text-muted">{s.duration} min</span></span>
                  <span className="font-display text-lg">€{s.price}</span>
                </Link>
              </li>
            ))}
          </ul>
          <h2 className="mt-12 eyebrow">Recent work</h2>
          {p.gallery.length ? (
            <div className="mt-4 columns-2 gap-3 sm:columns-3">
              {p.gallery.map((src, i) => <img key={i} src={src} alt={`Work by ${p.name}`} className="mb-3 w-full rounded-2xl" loading="lazy" />)}
            </div>
          ) : <p className="mt-4 text-muted">Photos coming soon.</p>}
        </div>
      </div>
    </div>
  );
}
