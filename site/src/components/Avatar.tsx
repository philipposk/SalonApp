/* eslint-disable @next/next/no-img-element */
import { smallPhoto } from "@/lib/smallPhoto";
type Props = {
  name: string;
  src?: string | null;
  size?: number;
  className?: string;
  /** Public-only placeholder; this is decorative artwork, never a photo of the person. */
  illustrated?: boolean;
  decorative?: boolean;
  seed?: string;
};

const portraits = [
  { bg: "#ead5d5", inset: "#f7e5df", skin: "#c99272", shade: "#a96856", hair: "#382529", line: "#64414a", shirt: "#754351" },
  { bg: "#ebd9ce", inset: "#faeae0", skin: "#e1af8f", shade: "#c0826a", hair: "#6d382f", line: "#995447", shirt: "#80515c" },
  { bg: "#e0d1e4", inset: "#f0e2e8", skin: "#b9795e", shade: "#9b5b4c", hair: "#2e2029", line: "#644054", shirt: "#6d4d74" },
  { bg: "#e7d5d9", inset: "#f7e6e2", skin: "#e9bc9e", shade: "#c98270", hair: "#50333a", line: "#81545c", shirt: "#873f54" },
  { bg: "#efdcd0", inset: "#faebdf", skin: "#9f624d", shade: "#814539", hair: "#35252b", line: "#68505b", shirt: "#765261" },
] as const;
const silhouettes = [
  ["M30 58c-4-31 13-45 33-45 24 0 34 17 34 43l-4 44-16-2-29 1-17-1Z", "M34 57c-2-28 11-43 30-42 17 0 30 14 29 31-15-1-26-10-30-18-6 10-16 17-28 20v16z", "M38 52c0 20 0 34-7 46m10-62c2-7 8-12 15-15"],
  ["M37 69c-7-15-7-33 0-46 8-12 30-16 43-6 16 11 19 29 15 48l-8 22-12-8-28 6z", "M33 53c0-25 13-38 32-38 13 0 23 7 28 18 2 6 3 12 2 18-12-5-25-10-29-20-4 10-14 17-29 23l-2 17z", "M39 37c5-12 12-15 24-16m16 2c8 5 11 10 12 18"],
  ["M33 84c-15-6-4-21-9-29-4-8 3-13 7-14-4-7 2-17 10-18 2-9 12-13 21-9 10-6 20-1 24 7 13 0 18 11 15 18 9 5 7 13 4 19 5 7 4 19-4 24-3 10-12 14-22 11l-25-6-14 6z", "M35 55c0-16 7-32 19-33 5-6 14-5 18 1 11-1 20 12 21 29-8-2-26-9-30-19-4 10-17 18-27 21v12z", "M42 35c1-5 4-7 8-8m31-2c5 3 8 8 9 12m-58 5c-3 4-4 7-1 10m67 9c4 4 4 8 0 12"],
  ["M36 58c-7-25 7-41 27-44 20-2 36 14 34 38l-8 27-17-11-18 4-15-8zM73 19c-6-9 2-17 12-16 9 1 14 8 11 16-2 7-10 9-17 6z", "M36 62c-6-26 7-43 27-44 17-2 30 12 30 28-14 1-24-9-28-15-6 12-16 16-27 18v19z", "M42 35c6-11 13-13 21-14m12-11c5-4 13-2 16 2m-13 14c9 4 12 9 13 15"],
  ["M31 68c-7-14-5-31 7-46 7-9 21-14 33-10 20 5 28 23 26 41l-3 31-16 9-14-10-20 8-15-8Z", "M34 53c-3-18 7-36 19-39 17-6 39 5 41 28-12-2-21-6-28-15-8 12-19 18-29 24l-1 16z", "M37 37c4-8 9-14 20-17m-23 42c0 9-1 17-4 23m49-66c8 4 12 11 13 18"]
] as const;

function Illustration({ size, className, seed }: { size: number; className: string; seed: string }) {
  const index = Array.from(seed).reduce((h, c) => (Math.imul(h, 31) + c.codePointAt(0)!) >>> 0, 0) % portraits.length;
  const p = portraits[index];
  const [back, front, details] = silhouettes[index];
  return (
    <svg aria-hidden="true" focusable="false" width={size} height={size} viewBox="0 0 128 128"
      className={`shrink-0 rounded-full ${className}`} style={{ width: size, height: size }} data-avatar-placeholder="illustration">
      <path fill={p.bg} d="M0 0h128v128H0z" />
      <circle cx="64" cy="58" r="44" fill={p.inset} />
      <circle cx="64" cy="64" r="59" stroke={p.shirt} strokeWidth=".65" opacity=".38" fill="none" />
      <path d="M20 33h8m-4-4v8m79 35h8m-4-4v8" stroke={p.shirt} strokeWidth="1" opacity=".58" strokeLinecap="round" />
      <path d={back} fill={p.hair} />
      <path d="M12 128c5-20 19-27 40-31l12 6 12-6c21 4 35 11 40 31Z" fill={p.shirt} />
      <path d="M53 85v12l-7 2c5 15 31 16 36 0l-7-2V84Z" fill={p.skin} />
      <path d="M52 87c5 8 17 12 23 6v-8z" fill={p.shade} opacity=".7" />
      <path d="M40 56c-5-2-6 10 1 15m47-15c5-2 6 10-1 15" stroke={p.skin} strokeWidth="6" fill="none" strokeLinecap="round" />
      <path d="M39 47c2-14 12-22 25-22s23 8 25 22l-1 21c-1 15-12 25-24 27-12-2-23-12-24-27Z" fill={p.skin} />
      <path d={front} fill={p.hair} />
      <path d={details} stroke={p.line} strokeWidth="1.25" fill="none" strokeLinecap="round" />
      <path d="M46 55c3-2 7-2 10-1m16 0c3-1 7-1 10 1m-36 6c3-1 6-1 9 0m18 0c3-1 6-1 9 0" fill="none" stroke={p.hair} strokeWidth="1.45" strokeLinecap="round" />
      <circle cx="51" cy="62" r="1.45" fill={p.hair} /><circle cx="77" cy="62" r="1.45" fill={p.hair} />
      <path d="M64 63l-2 10h4m-8 8c3 2 7 3 12 0" fill="none" stroke="#7f4148" opacity=".85" strokeWidth="1.45" strokeLinecap="round" />
      <circle cx="39" cy="72" r="2" fill="#e1ae76" /><circle cx="89" cy="72" r="2" fill="#e1ae76" />
      <path d="M46 100c6 15 31 16 36 0" stroke={p.inset} opacity=".52" strokeWidth="1.1" fill="none" />
    </svg>
  );
}

export function Avatar({ name, src, size = 64, className = "", illustrated, decorative, seed = name }: Props) {
  if (src?.trim()) return <img src={smallPhoto(src, 384)} alt={decorative ? "" : name} width={size} height={size} className={`shrink-0 rounded-full object-cover ${className}`} style={{ width: size, height: size }} />;
  if (illustrated) return <Illustration size={size} className={className} seed={seed} />;
  const initials = name.trim().split(/\s+/).map((p) => p[0]).join("").slice(0, 2).toUpperCase();
  return (
    <div className={`grid place-items-center rounded-full bg-soft font-display text-accent ${className}`} style={{ width: size, height: size, fontSize: size * 0.38 }} aria-label={decorative ? undefined : name} aria-hidden={decorative || undefined}>
      {initials}
    </div>
  );
}
