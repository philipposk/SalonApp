// Compares speech-to-text models on made-up voice messages for the salon (no real person's voice, nothing real
// read or booked). Speech is generated through OpenRouter, then squeezed like a WhatsApp voice message, half of
// them with noise. Needs OPENROUTER_API_KEY and ffmpeg (or FFMPEG=/path). Costs a few cents.
//   OPENROUTER_API_KEY=... npx tsx scripts/wa-voice-eval.mjs [model,model:nokeys,...]
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const key = process.env.OPENROUTER_API_KEY, API = "https://openrouter.ai/api/v1", FF = process.env.FFMPEG || "ffmpeg";
if (!key) { console.error("OPENROUTER_API_KEY is missing"); process.exit(2); }
const { hear, oggSeconds } = await import("../src/lib/wa/hear.ts");
const MODELS = (process.argv[2] || "elevenlabs/scribe-v3,elevenlabs/scribe-v3:nokeys,openai/whisper-large-v3:nokeys,microsoft/mai-transcribe-2.5,google/chirp-3:nokeys,cohere/transcribe-2:nokeys,deepgram/nova-3").split(",");
// what is said, and what must survive (accents and capitals don't count)
const SAY = [
  ["Καλησπέρα, θέλω ραντεβού για ημιμόνιμο τη Δευτέρα στις έντεκα.", /ημιμονιμο/, /δευτερα/, /11|εντεκα/],
  ["Γεια σας, μπορώ να έρθω την Τρίτη στις πέντε και μισή για πεντικιούρ;", /τριτη/, /5:30|17:30|5 ?και μιση|πεντε και μιση|πεντεμισι/, /πεντικιουρ/],
  ["Πόσο κάνει το ημιμόνιμο και πόσο η αφαίρεση;", /ποσο/, /ημιμονιμο/, /αφαιρεση/],
  ["Θέλω να ακυρώσω το ραντεβού μου την Παρασκευή.", /ακυρωσω/, /παρασκευη/],
  ["Το όνομά μου είναι Μαρία Παπαδοπούλου.", /μαρια/, /παπαδοπουλου/],
  ["Με λένε Ελένη Καραγιάννη και θέλω την Εύα.", /ελενη/, /καραγιαννη/, /ευα/],
  ["Να το πάμε την Τετάρτη στις επτά το απόγευμα;", /τεταρτη/, /7|επτα|εφτα|19/],
  ["Έχετε τίποτα το Σάββατο το πρωί, κατά τις δέκα;", /σαββατο/, /πρωι/, /10|δεκα/],
  ["Δεν θέλω να ακυρώσω, θέλω απλώς να αλλάξω την ώρα.", /δεν θελω να ακυρωσω/, /αλλαξω/],
  ["Βάλε μου ενισχυμένο ημιμόνιμο και βγάλε τα παλιά τεχνητά.", /ενισχυμενο/, /ημιμονιμο/, /τεχνητα/],
  ["Ναι.", /ναι/],
  ["Όχι, ευχαριστώ.", /οχι/],
  ["Πόσα ραντεβού έχουμε αύριο και ποια είναι με τη Νίκη;", /ραντεβου/, /αυριο/, /νικη/],
  ["Hi, can I book a gel manicure on Monday at ten thirty?", /gel/, /monday/, /10:30|10 ?30|ten[- ]thirty/],
  ["Could you move my appointment to Thursday at four please?", /move/, /thursday/, /4|four/],
];
const plain = (s) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wa-voice-")), VOICES = ["Kore", "Puck", "Zephyr", "Charon"]; // small, left for the system to clean
const ff = (args) => { const r = spawnSync(FF, ["-hide_banner", "-loglevel", "error", "-y", ...args]); if (r.status !== 0) throw new Error(`ffmpeg: ${r.stderr || r.error}`); };
const clips = [];
for (const [i, [text, ...must]] of SAY.entries()) {
  const r = await fetch(`${API}/audio/speech`, { method: "POST", headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify({ model: "google/gemini-3.8-flash-tts", input: text, voice: VOICES[i % 4], response_format: "pcm" }) });
  if (!r.ok) { console.error("no recording", r.status, (await r.text()).slice(0, 300)); process.exit(2); }
  const raw = path.join(dir, `${i}.pcm`), ogg = path.join(dir, `${i}.ogg`), noisy = i % 2 === 1;
  fs.writeFileSync(raw, Buffer.from(await r.arrayBuffer()));
  const noise = noisy ? ["-f", "lavfi", "-i", "anoisesrc=color=pink:amplitude=0.03:r=24000", "-filter_complex", "[0][1]amix=inputs=2:duration=first:normalize=0"] : [];
  ff(["-f", "s16le", "-ar", "24000", "-ac", "1", "-i", raw, ...noise, "-ar", "16000", "-ac", "1", "-c:a", "libopus", "-b:a", "16k", ogg]);
  clips.push({ text, must, noisy, audio: fs.readFileSync(ogg) });
}
const silence = path.join(dir, "s.ogg");
ff(["-f", "lavfi", "-i", "anoisesrc=color=pink:amplitude=0.02:r=16000:d=4", "-c:a", "libopus", "-b:a", "16k", silence]);
console.log(`${clips.length} recordings, ${clips.map((c) => oggSeconds(c.audio)?.toFixed(1)).join(" ")} s\n`);
const log = console.log; let cost = 0;
console.log = (...a) => { if (a[0] === "[wa] hear") cost += JSON.parse(a[1]).cost ?? 0; else log(...a); };
for (const m of MODELS) {
  const [model, keys] = m.split(":"); process.env.WA_VOICE_MODEL = model; process.env.WA_VOICE_KEYTERMS = keys === "nokeys" ? "off" : ""; cost = 0;
  let ok = 0; const ms = [], lines = [];
  for (const c of clips) {
    const t = Date.now(), h = await hear(c.audio, "audio/ogg; codecs=opus"); ms.push(Date.now() - t);
    const got = h.text ?? `ERROR ${h.error}`, miss = c.must.filter((r) => !r.test(plain(got)));
    if (!miss.length) ok++;
    lines.push(`  ${miss.length ? "FAIL" : "ok  "}${c.noisy ? " noisy" : "      "} ${c.text}\n               ${got}`);
  }
  const s = await hear(fs.readFileSync(silence), "audio/ogg"), secs = clips.reduce((n, c) => n + (oggSeconds(c.audio) ?? 0), 4);
  ms.sort((a, b) => a - b);
  log(`== ${m}: ${ok} of ${clips.length}, median ${ms[ms.length >> 1]} ms, slowest ${ms.at(-1)} ms, $${cost.toFixed(5)} for ${secs.toFixed(0)} s ($${((cost / secs) * 30).toFixed(5)} per 30 s)\n${lines.join("\n")}\n  silence: ${JSON.stringify(s)}\n`);
}
