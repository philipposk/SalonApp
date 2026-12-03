import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const rubrics = {
  still: ["likeness", "framing", "cut", "hairline", "texture"],
  liveColor: ["tracking", "edges", "lighting", "stability"],
  liveCut: ["fit", "occlusion", "tracking", "stability"],
};
const critical = { still: ["likeness", "framing"], liveColor: ["tracking", "stability"], liveCut: ["occlusion", "stability"] };
const median = (n) => { const s = n.slice().sort((a, b) => a - b); const middle = s.length >> 1; return s.length % 2 ? s[middle] : (s[middle - 1] + s[middle]) / 2; };

const wilsonLower95 = (wins, total) => {
  const z = 1.959963984540054, rate = wins / total, z2 = z * z;
  return (rate + z2 / (2 * total) - z * Math.sqrt((rate * (1 - rate) + z2 / (4 * total)) / total)) / (1 + z2 / total);
};

function disqualifier(row, why) { throw new Error(`${row.caseId ?? "unnamed case"}: ${why}`); }

export function judge(items) {
  if (!Array.isArray(items) || !items.length) throw new Error("Provide completed paired observations, not an empty template.");
  const byTrack = new Map(), keys = new Set();
  for (const [i, row] of items.entries()) {
    if (!row || !Object.hasOwn(rubrics,row.track)) throw new Error(`Row ${i + 1}: invalid track`);
    for (const key of ["caseId", "subjectId", "scenario", "captureClass"]) {
      if (typeof row[key] !== "string" || !row[key].trim()) disqualifier(row, `missing ${key}`);
    }
    const key = `${row.track}:${row.caseId}`;
    if (keys.has(key)) disqualifier(row, "duplicate case");
    keys.add(key);
    if (!Array.isArray(row.reviews) || row.reviews.length < 2) disqualifier(row, "at least two blind reviews required");
    const reviewers = new Set();
    for (const review of row.reviews) {
      if (typeof review?.reviewer !== "string" || !review.reviewer.trim() || reviewers.has(review.reviewer)) disqualifier(row, "reviewers must be distinct");
      reviewers.add(review.reviewer);
      for (const side of ["reference", "candidate"]) {
        for (const metric of rubrics[row.track]) {
          const value = review[side]?.[metric];
          if (!Number.isInteger(value) || value < 0 || value > 4) disqualifier(row, `invalid ${side} score for ${metric}`);
        }
      }
    }
    const list = byTrack.get(row.track) || [];
    list.push(row);
    byTrack.set(row.track, list);
  }
  return Object.fromEntries([...byTrack].map(([track, rows]) => {
    let wins = 0, losses = 0, regressions = 0;
    const subjectVotes = new Map();
    for (const row of rows) {
      const differences = rubrics[track].map((metric) => median(row.reviews.map((rev) => rev.candidate[metric] - rev.reference[metric])));
      const total = differences.reduce((a, b) => a + b, 0);
      if (total >= 1) wins++;
      else if (total <= -1) losses++;
      subjectVotes.set(row.subjectId, (subjectVotes.get(row.subjectId) ?? 0) + (total >= 1 ? 1 : total <= -1 ? -1 : 0));
      if (critical[track].some((metric) => differences[rubrics[track].indexOf(metric)] <= -1)) regressions++;
    }
    const cases = rows.length;
    const subjects = new Set(rows.map((r) => r.subjectId)).size;
    const scenarios = new Set(rows.map((r) => r.scenario)).size;
    const captureClasses = new Set(rows.map((r) => r.captureClass)).size;
    const coverage = cases >= 12 && subjects >= 6 && scenarios >= 3 && captureClasses >= 2;
    const meetsGate = coverage && wins >= Math.ceil(cases * 2 / 3) && losses <= Math.floor(cases / 6) && regressions === 0;
    const subjectWins = [...subjectVotes.values()].filter((v) => v > 0).length;
    const lowerBound = wilsonLower95(subjectWins, subjects);
    const supportsSuperiority = meetsGate && subjects >= 24 && lowerBound > 0.5;
    return [track, {
      cases, subjects, scenarios, captureClasses, wins, ties: cases - wins - losses, losses,
      criticalRegressions: regressions, coverage, pilotPass: meetsGate, subjectWins,
      wilsonLower95: Number(lowerBound.toFixed(3)), supportsSuperiority,
      verdict: !coverage ? "insufficient paired coverage" : supportsSuperiority
        ? "candidate outperformed reference on this track"
        : meetsGate ? "pilot gate passed; superiority unproven" : "quality gate not met",
    }];
  }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) { console.error("Usage: node site/scripts/hair-bakeoff.mjs completed-pairs.json"); process.exit(2); }
  try {
    console.log(JSON.stringify(judge(JSON.parse(await readFile(process.argv[2],"utf8"))), null, 2));
  } catch (e) { console.error(e.message); process.exitCode = 2; }
}
