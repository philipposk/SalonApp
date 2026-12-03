"use client";
import { useA } from "@/lib/i18n-admin";

export function BookingNoteIcon({ size = 15 }: { size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="shrink-0"><path d="M5 3.5h14v12l-5 5H5zM14 20.5v-5h5M8 8h8M8 12h6"/></svg>;
}

// A short scan-friendly preview; line breaks and long words stay readable when opened.
export function BookingNote({ text }: { text: string }) {
  const a = useA();
  return (
    <details className="group mt-2 max-w-full rounded-lg border border-line bg-soft/55 px-3 py-2 text-sm text-ink">
      <summary className="flex cursor-pointer list-none items-center gap-2 font-medium [&::-webkit-details-marker]:hidden">
        <BookingNoteIcon />
        <span className="shrink-0">{a("Note from the client")}</span>
        <span className="min-w-0 flex-1 truncate font-normal text-muted group-open:invisible" aria-hidden="true">{text}</span>
        <span aria-hidden="true" className="ml-auto shrink-0 transition-transform group-open:rotate-180">⌄</span>
      </summary>
      <p className="mt-2 whitespace-pre-wrap [overflow-wrap:anywhere]">{text}</p>
    </details>
  );
}
