import type { WeekHours } from "@/lib/types";
const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const order = [1, 2, 3, 4, 5, 6, 0];
export function HoursTable({ hours }: { hours: WeekHours }) {
  return (
    <ul className="space-y-1 text-muted">
      {order.map((d) => (
        <li key={d} className="flex justify-between gap-6">
          <span>{days[d]}</span>
          <span className="tabular-nums">{hours[d] ? `${hours[d]!.open} – ${hours[d]!.close}` : "Closed"}</span>
        </li>
      ))}
    </ul>
  );
}
