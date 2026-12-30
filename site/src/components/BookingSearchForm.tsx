"use client";
import { useState } from "react";
import { EMPTY_SEARCH, hasSearch, searchProblem, type BookingSearch } from "@/lib/bookingSearch";
import { useA } from "@/lib/i18n-admin";

const PROBLEM: Partial<Record<keyof BookingSearch, string>> = {
  date: "Check the date.",
  name: "Type at least 3 letters of the name.",
  phone: "Type the whole phone number or at least its last 4 digits.",
};

// Across the whole form on a phone.
const WIDE = "col-span-2 sm:col-span-1";

// staff: the technicians to choose from, by id; left out where the page already has name buttons.
// Admin > All bookings. Any one field is enough; filled fields must all match.
export function BookingSearchForm({ staff, busy, active, onSearch, onClear }: { staff?: Record<string, string>; busy: boolean; active: boolean; onSearch: (s: BookingSearch) => void; onClear: () => void }) {
  const a = useA();
  const [s, setS] = useState<BookingSearch>(EMPTY_SEARCH);
  const [problem, setProblem] = useState<keyof BookingSearch | null>(null);
  const set = (p: Partial<BookingSearch>) => { setS((x) => ({ ...x, ...p })); setProblem(null); };
  const invalid = (k: keyof BookingSearch) => problem === k ? { "aria-invalid": true, "aria-describedby": "booking-search-problem" } : {};
  return (
    <form role="search" aria-label={a("Search bookings")} noValidate className="card grid gap-3 p-4"
      onSubmit={(e) => { e.preventDefault(); if (busy || !hasSearch(s)) return; const p = searchProblem(s); setProblem(p); if (!p) onSearch(s); }}>
      <div className={`grid grid-cols-2 gap-3 ${staff ? "lg:grid-cols-4" : "sm:grid-cols-3"}`}>
        <label className={`grid min-w-0 gap-1 text-sm font-medium ${staff ? "" : WIDE}`}>{a("Date")}<input type="date" className="input min-w-0" value={s.date} onChange={(e) => set({ date: e.target.value })} {...invalid("date")} /></label>
        {staff && <label className="grid min-w-0 gap-1 text-sm font-medium">{a("Technician")}<select className="input min-w-0" value={s.staff} onChange={(e) => set({ staff: e.target.value })}>
          <option value="">{a("Everyone")}</option>
          {Object.entries(staff).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select></label>}
        <label className={`grid min-w-0 gap-1 text-sm font-medium ${WIDE}`}>{a("Full name")}<input type="text" autoComplete="off" maxLength={100} className="input min-w-0" value={s.name} onChange={(e) => set({ name: e.target.value })} {...invalid("name")} /></label>
        <label className={`grid min-w-0 gap-1 text-sm font-medium ${WIDE}`}>{a("Mobile")}<input type="tel" autoComplete="off" maxLength={30} className="input min-w-0" value={s.phone} onChange={(e) => set({ phone: e.target.value })} {...invalid("phone")} /></label>
      </div>
      {problem
        ? <p id="booking-search-problem" role="alert" className="text-sm text-accent">{a(PROBLEM[problem] ?? "")}</p>
        : <p className="text-sm text-muted">{a("Fill in one or more. Past bookings are searched too.")}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy || !hasSearch(s)} className="btn-primary min-h-11 disabled:opacity-40">{busy ? a("Searching…") : a("Search")}</button>
        {(active || hasSearch(s)) && <button type="button" onClick={() => { setS(EMPTY_SEARCH); setProblem(null); onClear(); }} className="btn-ghost min-h-11">{a("Clear search")}</button>}
      </div>
    </form>
  );
}
