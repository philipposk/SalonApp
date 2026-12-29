// The WhatsApp message texts that Meta must approve before the salon can write first.
//   WHATSAPP_TOKEN=… WHATSAPP_WABA_ID=… node scripts/wa-templates.mjs          shows what exists and its state
//   WHATSAPP_TOKEN=… WHATSAPP_WABA_ID=… node scripts/wa-templates.mjs submit   sends the missing ones for approval
// The token needs whatsapp_business_management. Nothing existing is changed or deleted, and no message is sent.
import { pathToFileURL } from "node:url";

const SITE = "https://emilynailbar.gr", KEY = "0".repeat(64);
const booking = (name, el, en) => [["el", el, "Αλλαγή ή ακύρωση", ["Τρίτη 5 Ιανουαρίου, 10:00", "Ημιμόνιμο μανικιούρ, 25€", "Στέλλα"]], ["en", en, "Change or cancel", ["Tuesday 5 January, 10:00", "Gel manicure, 25€", "Stella"]]]
  .map(([language, text, button, example]) => ({
    name, language, category: "UTILITY",
    components: [
      { type: "BODY", text, example: { body_text: [example] } },
      { type: "BUTTONS", buttons: [{ type: "URL", text: button, url: `${SITE}/m/{{1}}`, example: [`${SITE}/m/${KEY}`] }] },
    ],
  }));
export const TEMPLATES = [
  ...booking("booking_confirmed",
    "Το ραντεβού σου στο Emily Nail Bar επιβεβαιώθηκε.\n\n*{{1}}*\n{{2}}\nΜε: {{3}}\n\nΓια αλλαγή ή ακύρωση, πάτησε το κουμπί.",
    "Your appointment at Emily Nail Bar is confirmed.\n\n*{{1}}*\n{{2}}\nWith: {{3}}\n\nTo change or cancel it, tap the button."),
  ...booking("booking_moved",
    "Το ραντεβού σου στο Emily Nail Bar άλλαξε. Τα νέα στοιχεία:\n\n*{{1}}*\n{{2}}\nΜε: {{3}}\n\nΓια αλλαγή ή ακύρωση, πάτησε το κουμπί.",
    "Your appointment at Emily Nail Bar has changed. The new details:\n\n*{{1}}*\n{{2}}\nWith: {{3}}\n\nTo change or cancel it, tap the button."),
  ...booking("booking_reminder",
    "Υπενθύμιση για το ραντεβού σου στο Emily Nail Bar.\n\n*{{1}}*\n{{2}}\nΜε: {{3}}\n\nΓια αλλαγή ή ακύρωση, πάτησε το κουμπί.",
    "A reminder of your appointment at Emily Nail Bar.\n\n*{{1}}*\n{{2}}\nWith: {{3}}\n\nTo change or cancel it, tap the button."),
  ...[["el", "Το ραντεβού σου στο Emily Nail Bar ακυρώθηκε.\n\n*{{1}}*\n{{2}}\n\nΓια νέο ραντεβού, πάτησε το κουμπί.", "Νέο ραντεβού", ["Τρίτη 5 Ιανουαρίου, 10:00", "Ημιμόνιμο μανικιούρ, 25€"]],
    ["en", "Your appointment at Emily Nail Bar was cancelled.\n\n*{{1}}*\n{{2}}\n\nTo book a new one, tap the button.", "Book again", ["Tuesday 5 January, 10:00", "Gel manicure, 25€"]]]
    .map(([language, text, button, example]) => ({
      name: "booking_cancelled", language, category: "UTILITY",
      components: [{ type: "BODY", text, example: { body_text: [example] } }, { type: "BUTTONS", buttons: [{ type: "URL", text: button, url: `${SITE}/book` }] }],
    })),
  // The team's morning, evening and weekly briefs
  { name: "salon_report", language: "el", category: "UTILITY", components: [
    { type: "BODY", text: "Αναφορά σαλονιού: {{1}}\n\nΡαντεβού: {{2}}\nΓια έλεγχο: {{3}}\n\nΗ πλήρης αναφορά είναι στη διαχείριση του Emily Nail Bar. Πάτησε «Λεπτομέρειες» για να τη δεις εδώ.",
      example: { body_text: [["πρωί, Δευτέρα 4 Ιανουαρίου", "23, από 09:00 έως 20:00, αξία 602€", "2 ραντεβού εκτός ωραρίου, 12 νέες πελάτισσες για τηλέφωνο"]] } },
    { type: "BUTTONS", buttons: [{ type: "QUICK_REPLY", text: "Λεπτομέρειες" }] },
  ] },
];

async function main() {
  const { WHATSAPP_TOKEN: token, WHATSAPP_WABA_ID: waba, WHATSAPP_GRAPH_VERSION: v = "v23.0" } = process.env;
  if (!token || !waba) throw new Error("Set WHATSAPP_TOKEN and WHATSAPP_WABA_ID");
  const call = async (path, init = {}) => {
    const r = await fetch(`https://graph.facebook.com/${v}/${waba}/${path}`, { ...init, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" } });
    const j = await r.json();
    if (!r.ok) throw new Error(`${j.error?.code} ${j.error?.error_user_msg ?? j.error?.message}`);
    return j;
  };
  const { data } = await call("message_templates?fields=name,language,status,category,rejected_reason&limit=200");
  const have = new Map(data.map((t) => [`${t.name}/${t.language}`, t]));
  for (const t of TEMPLATES) {
    const k = `${t.name}/${t.language}`, h = have.get(k);
    if (h) console.log(k, h.status, h.category, h.rejected_reason && h.rejected_reason !== "NONE" ? h.rejected_reason : "");
    else if (process.argv[2] !== "submit") console.log(k, "missing");
    else await call("message_templates", { method: "POST", body: JSON.stringify(t) }).then((r) => console.log(k, "submitted:", r.status, r.category), (e) => { console.log(k, "NOT submitted:", e.message); process.exitCode = 1; });
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
