// The salon's login is shared, so a technician picks their name once on their own phone.
// Bigger screens are the salon's tablet: those always open on everyone.
const KEY = "emily-desk-person";
const phone = () => window.matchMedia("(max-width: 767px)").matches;
export function readPerson(): string | null {
  try { return phone() ? localStorage.getItem(KEY) : null; } catch { return null; }
}
export function savePerson(id: string | null) {
  try { if (!phone()) return; if (id) localStorage.setItem(KEY, id); else localStorage.removeItem(KEY); } catch { /* private window */ }
}
