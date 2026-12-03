/** On-device 2D fit. Shape coordinates use 100 units between the temples. */
export type HairPoint = { x: number; y: number; z?: number };
export type HairPose = { x: number; y: number; width: number; angle: number };
export type HairFit = { x: number; y: number; scale: number };

export const DEFAULT_HAIR_FIT: HairFit = { x: 0, y: 0, scale: 100 };

export function manualHairPose(width: number, height: number): HairPose {
  return { x: width / 2, y: height * .32, width: Math.min(width * .36, height * .34), angle: 0 };
}

export function faceHairPose(
  points: readonly HairPoint[] | undefined,
  width: number,
  height: number,
  mirrored = false,
): HairPose | null {
  const temple = points?.[127], otherTemple = points?.[356], forehead = points?.[10];
  if (!temple || !otherTemple || !forehead || width <= 0 || height <= 0) return null;
  if (![temple, otherTemple, forehead].every(p => Number.isFinite(p.x) && Number.isFinite(p.y))) return null;
  const dx = (otherTemple.x - temple.x) * width, dy = (otherTemple.y - temple.y) * height;
  const span = Math.hypot(dx, dy);
  if (span < width * .07 || span > width * 1.15 || dx <= 0) return null;
  return {
    x: (mirrored ? 1 - forehead.x : forehead.x) * width,
    y: forehead.y * height,
    width: span,
    angle: Math.atan2(mirrored ? -dy : dy, dx),
  };
}

export function smoothHairPose(last: HairPose | null, next: HairPose): HairPose {
  if (!last || Math.hypot(next.x - last.x, next.y - last.y) > next.width * .55) return next;
  const ease = (a: number, b: number) => a + (b - a) * .46;
  return {
    x: ease(last.x, next.x),
    y: ease(last.y, next.y),
    width: ease(last.width, next.width),
    angle: ease(last.angle, next.angle),
  };
}

type Wig = {
  id: string;
  style: { en: string; el: string };
  /** Each original path includes skin clearance shaped into its inside contour. */
  shape: string;
  locks: readonly string[];
};

export const LIVE_HAIR_STYLES = [
  {
    id: "bob", style: { en: "French bob", el: "Γαλλικό καρέ" },
    shape: "M -11 -34 C -45 -37 -66 -14 -66 24 C -68 53 -81 79 -76 100 Q -63 113 -38 98 Q -32 85 -38 73 C -47 57 -50 31 -43 15 C -29 25 -15 10 -5 -1 C 4 17 20 24 45 14 C 54 33 55 60 41 80 Q 36 99 50 108 Q 75 110 79 96 C 70 78 71 52 69 22 C 67 -15 40 -41 7 -39 Q -2 -39 -11 -34 Z",
    locks: [
      "M -8 -29 C -60 -31 -57 37 -63 64 Q -75 91 -62 100",
      "M -13 -25 C -40 -18 -46 0 -52 26 Q -49 64 -60 94",
      "M -27 -18 Q -45 7 -56 29 Q -49 72 -54 88",
      "M 3 -32 C 47 -41 67 19 57 57 Q 56 85 63 102",
      "M 1 -28 C 28 -37 55 -4 54 31 Q 53 73 47 93",
      "M 5 -19 C 26 -20 36 -2 48 13 M -9 -18 C -23 -12 -30 11 -44 9",
      "M 13 -27 C 57 -23 56 33 63 69 Q 62 82 66 98",
    ],
  },
  {
    id: "pixie", style: { en: "Side-swept pixie", el: "Πλάγιο pixie" },
    shape: "M -57 60 Q -64 41 -59 15 C -59 -5 -46 -17 -31 -25 L -40 -27 Q -14 -43 15 -35 L 8 -40 Q 38 -40 57 -23 Q 68 -14 62 10 Q 64 32 54 58 L 51 41 L 45 50 C 43 33 49 17 38 6 C 33 12 27 16 15 18 L 23 8 Q 7 19 -17 22 L -3 13 C -18 18 -38 21 -49 16 Q -55 33 -50 49 Z",
    locks: [
      "M -56 12 Q -42 -26 13 -28 Q 40 -30 54 -11",
      "M -50 18 C -28 13 -12 -19 40 -25",
      "M -44 15 Q -14 7 9 -15 Q 26 -29 51 -17",
      "M -21 16 Q 0 11 22 -6 Q 37 -11 54 -8",
      "M 6 13 C 23 10 34 -3 45 4 Q 58 11 54 36",
      "M 51 -7 Q 65 -1 57 27 M -52 -3 Q -58 12 -56 39",
    ],
  },
  {
    id: "waves", style: { en: "Long waves", el: "Μακριά κυματιστά" },
    shape: "M 1 -36 C -35 -44 -55 -24 -62 3 C -72 22 -60 34 -69 51 C -83 68 -66 79 -76 104 C -88 131 -65 138 -84 167 C -63 170 -64 186 -75 194 Q -44 202 -35 172 C -25 155 -47 142 -39 122 C -30 101 -57 82 -49 56 C -57 28 -42 12 -37 8 Q -17 1 4 -14 Q 19 -1 43 9 Q 53 28 46 53 C 42 79 59 83 48 111 C 37 135 55 145 47 162 C 39 177 44 187 68 199 Q 60 184 82 175 C 94 156 68 142 84 124 C 96 99 71 88 77 63 C 86 43 65 34 71 15 C 68 -22 31 -45 1 -36 Z",
    locks: [
      "M -3 -28 C -55 -38 -57 6 -60 45 C -77 66 -62 77 -65 95 C -80 126 -58 137 -72 167",
      "M -8 -24 C -53 -21 -50 21 -57 45 C -58 62 -48 88 -51 109 C -64 133 -43 146 -49 170 Q -66 188 -56 190",
      "M 6 -27 C 41 -35 66 4 60 26 C 56 46 69 66 63 83 C 54 100 74 119 63 144 Q 55 158 70 176",
      "M 12 -22 C 44 -21 57 4 53 31 C 51 59 57 65 54 87 C 45 121 63 127 55 150 Q 50 182 62 186",
      "M -17 -20 Q -44 -15 -45 16 M 25 -17 Q 39 -11 49 -1",
      "M -68 120 Q -74 131 -63 147 Q -58 155 -67 175 M 72 114 Q 68 135 74 146 Q 82 156 71 162",
    ],
  },
  {
    id: "updo", style: { en: "Sleek high bun", el: "Ψηλός κότσος" },
    shape: "M -53 55 C -60 42 -63 20 -56 3 Q -56 -19 -30 -33 C -41 -45 -32 -66 -16 -67 C 1 -81 33 -70 35 -56 Q 48 -42 30 -28 C 48 -21 64 -5 61 24 Q 63 40 56 54 Q 48 39 48 24 Q 49 17 44 12 C 24 10 8 -3 0 -7 C -17 6 -32 10 -46 12 Q -53 31 -53 55 Z",
    locks: [
      "M -27 -38 C -36 -55 -8 -70 12 -63 Q 37 -58 35 -46",
      "M -19 -32 C -43 -50 -3 -70 15 -55 Q 29 -41 21 -31",
      "M -8 -34 C -21 -48 1 -58 17 -49 Q 28 -40 17 -27",
      "M -50 33 Q -56 5 -24 -23 Q -11 -29 -1 -26 C -4 -16 -30 0 -47 10",
      "M 49 15 Q 26 -18 4 -26 Q 59 -17 56 31",
      "M 8 -23 Q 18 2 44 8 M -4 -23 Q -23 -15 -34 3",
    ],
  },
] as const satisfies readonly Wig[];

export type LiveHairStyleId = typeof LIVE_HAIR_STYLES[number]["id"];
const paths = new Map<string, { outline: Path2D; locks: Path2D[] }>();

export function drawLiveHair(
  ctx: CanvasRenderingContext2D,
  id: LiveHairStyleId,
  pose: HairPose,
  fit: HairFit = DEFAULT_HAIR_FIT,
) {
  const wig = LIVE_HAIR_STYLES.find(wig => wig.id === id);
  if (!wig) return;
  let geometry = paths.get(wig.id);
  if (!geometry) {
    geometry = { outline: new Path2D(wig.shape), locks: wig.locks.map(path => new Path2D(path)) };
    paths.set(wig.id, geometry);
  }
  ctx.save();
  ctx.translate(pose.x + pose.width * fit.x / 100, pose.y + pose.width * fit.y / 100);
  ctx.rotate(pose.angle);
  const scale = pose.width * fit.scale / 10000;
  ctx.scale(scale, scale);
  const base = ctx.createLinearGradient(-68, 0, 76, 24);
  base.addColorStop(0, "#291a1b");
  base.addColorStop(.21, "#50302c");
  base.addColorStop(.53, "#3b2220");
  base.addColorStop(.76, "#624239");
  base.addColorStop(1, "#281918");
  ctx.fillStyle = base;
  ctx.shadowColor = "#1a0e10bb";
  ctx.shadowBlur = 2 * scale;
  ctx.fill(geometry.outline);
  ctx.shadowColor = "transparent";
  ctx.clip(geometry.outline);
  ctx.lineCap = "round";
  const gloss = ctx.createLinearGradient(0, -57, 0, 150);
  gloss.addColorStop(0, "#d08d62a0");
  gloss.addColorStop(.25, "#c98f734f");
  gloss.addColorStop(.67, "#bd856040");
  gloss.addColorStop(1, "#8d5c4935");
  geometry.locks.forEach((lock, i) => {
    ctx.save();
    ctx.strokeStyle = "#180c0e80";
    ctx.lineWidth = 2;
    ctx.stroke(lock);
    for (let strand = -2; strand <= 2; strand++) {
      ctx.setLineDash(strand % 2 === 0 ? [] : [13 + (i % 3) * 2, 1 + (i % 4)]);
      ctx.translate(strand < -1 ? -2.6 : 1.3, .2);
      ctx.strokeStyle = gloss;
      ctx.globalAlpha = strand === 0 ? .8 : .4;
      ctx.lineWidth = strand === 0 ? .9 : .48;
      ctx.stroke(lock);
    }
    ctx.restore();
  });
  ctx.restore();
}
