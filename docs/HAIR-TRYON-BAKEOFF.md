# Emily Nail Bar | hairstyle quality benchmark

**Do not claim parity or superiority from unmatched examples.** Keep raw images, videos, and key material out of Git. Use only synthetic or specifically authorized portraits; do not send a customer selfie to a benchmark vendor. Keep the experimental 2D wig disabled and never present it as a moving haircut.

## Separate what is being compared

| Track | Reference | What we can say today |
| --- | --- | --- |
| Still-photo haircut | Perfect Corp [hair transfer API](https://docs.perfectcorp.com/reference/ai_hairstyle/section/overview/integration-guide) or [public photo demo](https://www.perfectcorp.com/business/showcase/virtual-hairstyles) | We have two internal matched portraits for FLUX and GPT Image and no matched Perfect results. This is the first track to test. |
| Moving hair colour | Perfect Corp [360° colour demo](https://www.perfectcorp.com/business/products/live-hair-color) | Compare tracking and blended colour on the same captured video. A still recolour or a colour-picker animation is not evidence of live tracking. |
| Moving haircut / shape | A verified live geometry mode with the same class of camera and haircut | The documented hair-transfer API returns a still image. Do not compare it as video or assume consumer app/enterprise capabilities. |

Perfect Corp's trademark and public case study define the comparison, not code or assets to copy.

## What we already observed, not a head-to-head result

Two controlled test inputs used identical instructions across FLUX and GPT Image:

- Long hair to chin-length French bob with wispy bangs: both removed the old shoulder-length hair; GPT Image followed the fringe better.
- Tied-back hair to loose long waves: FLUX produced plausible waves, but enlarged the face in the frame and smoothed it. GPT Image preserved the original framing and pose more closely.

OpenRouter reported **$0.009** per FLUX 3 Image Klein output (12.2s, 14.7s) and **$0.05216** per GPT Image 2.6 Sunburst output (23.7s, 27.1s) in this small sample. A direct Sunburst edit took 24.7s and cost approximately $0.05216 at the reported token usage. Single calls can vary. Both tested OpenRouter routes rejected the requests when explicit no-retention routing was required; do not enable any external processor on actual customer photos without matching its consent and retention terms.

## Pair capture and blind scoring

1. Use at least six synthetic adults across hair textures, lengths and skin tones. Plan at least twelve pairs spanning three haircut targets, and records from two capture conditions (frontal/three-quarter, plus low light if both systems accept it). Include a long-to-pixie test and difficult boundaries: visible ears, neckline, glasses, curls, flyaways.
2. Feed every model the identical input and equivalent target cut (not a different preset assumed to match). Use the same target style reference when both systems support one. Log capture failures as failures rather than silently dropping one provider's hard cases. Keep inputs private.
3. Save the first output, time to usable preview, reported cost, release/model identifier, and any safety refusal. Preserve original framing and aspect ratio in the blind sheet; scale both results equally. Randomize which is A and B, hide model labels and speed/cost while reviewers score. Map A/B back to reference/candidate only afterwards.
4. Use **at least two independent reviewers** for the pilot and preferably three, including one stylist, for the held-out comparison. Score each metric 0–4: 0 unusable, 1 obvious errors, 2 adequate but defects are visible, 3 convincing, 4 convincing on close inspection. Still critical metrics are likeness and framing; e.g., a clean replacement that alters identity or zooms in cannot count as quality parity. For hairline inspect edges at forehead, ears and neck; look for leftover original hair, pasted-on boundaries and newly invented strands on clothes.
5. For moving trials use the same permissioned test clip or equivalent capture script, on an actual iPhone/Android plus desktop where possible. Record frontal → turn left → right → down/up, edge loss, recovery, flicker, frame time and dropped frames. Clearly distinguish simulated input from a physical camera test.
6. Score each track independently: twelve matched cases, six subjects, three scenarios and two capture classes. A track passes with at least two-thirds paired wins, no more than one-sixth losses, **zero critical regressions**. This is a pilot gate, not evidence that the candidate is better. For a narrow superiority conclusion, use at least 24 independent held-out subjects and require a 95% Wilson lower bound above 50% on per-subject wins; ties and failures do not count as wins. Do not tune on the held-out set. Never use unmatched vendor marketing examples to fill in missing results.

Example row (illustrative, not evidence):

```json
{
  "caseId": "S01",
  "subjectId": "synthetic-01",
  "track": "still",
  "scenario": "bob",
  "captureClass": "frontal",
  "reviews": [
    {"reviewer":"blind-1","reference":{"likeness":3,"framing":4,"cut":3,"hairline":3,"texture":3},"candidate":{"likeness":3,"framing":4,"cut":4,"hairline":3,"texture":3}},
    {"reviewer":"blind-2","reference":{"likeness":3,"framing":4,"cut":3,"hairline":3,"texture":3},"candidate":{"likeness":3,"framing":4,"cut":4,"hairline":3,"texture":3}}
  ]
}
```

Save completed rows as a JSON array, then run:

```sh
node site/scripts/hair-bakeoff.mjs /path/to/complete-paired-reviews.json
node --test site/scripts/test-hair-bakeoff.mjs
```

## Next product experiments

1. Lock framing and face preservation in the prompt; reconstruct only areas exposed by the cut. Ship clear preset distinctions (e.g. sleek bob vs bob with wispy fringe), not marketing claims.
2. Use aligned before/after previews; make retouch, zoom, missing cut details, and old-hair remnants easier to spot. Compare hidden ratings before promoting the faster model.
3. Only explore a live geometry path when it can remove original hair, handle ears/shoulder occlusion and stay stable during head turns. Hosted still generation is not a camera-frame loop. Live colour is a separate, nearer-term track.
