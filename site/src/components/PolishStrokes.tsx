// Five swipes of nail polish, as on a salon's colour card. Each swipe is a bundle of bristle
// lines: they start together where the brush lands and thin out raggedly where it lifts.
const SHADES = ["#b3121f", "#f0c4c6", "#5a0f1e", "#b9a3e3", "#d8b35f"];
const BRISTLES = 13;
// a fixed "random" number in 0..1 for bristle k of swipe i, so server and browser draw the same picture
const rnd = (i: number, k: number, s = 0) => { const v = Math.sin(i * 127.1 + k * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };

export function PolishStrokes({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 -10 360 280" className={className} aria-hidden>
      <defs>
        <filter id="ps-rough" x="-10%" y="-30%" width="120%" height="160%">
          <feTurbulence type="fractalNoise" baseFrequency="0.012 0.09" numOctaves="2" seed="4" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="5" xChannelSelector="R" yChannelSelector="G" />
        </filter>
        <filter id="ps-soft" x="-10%" y="-200%" width="120%" height="500%"><feGaussianBlur stdDeviation="1.6" /></filter>
      </defs>
      <g transform="rotate(-9 180 125)">
        {SHADES.map((c, i) => {
          const y = 28 + i * 44, x0 = 38 + (i % 2) * 34 + rnd(i, 99) * 10, len = 196 + rnd(i, 98) * 34;
          return (
            <g key={c}>
              <g filter="url(#ps-rough)" stroke={c} strokeLinecap="round" fill="none">
                {Array.from({ length: BRISTLES }, (_, k) => {
                  const edge = Math.abs(k - (BRISTLES - 1) / 2) / ((BRISTLES - 1) / 2); // 0 middle, 1 rim
                  const yy = y + k * 2.7;
                  const start = x0 + edge * edge * 9 + rnd(i, k) * 3;
                  const end = x0 + len - edge * 26 - rnd(i, k, 1) * 46;
                  const gap = rnd(i, k, 2) > 0.55; // some bristles run dry and catch again
                  const g0 = end - 16 - rnd(i, k, 3) * 40;
                  return gap
                    ? <path key={k} d={`M${start} ${yy} H${g0} M${g0 + 9 + rnd(i, k, 4) * 10} ${yy} H${end + 14}`} strokeWidth="3.5" />
                    : <path key={k} d={`M${start} ${yy} H${end}`} strokeWidth="3.7" />;
                })}
              </g>
              {/* wet gloss along the upper edge, and a little shade underneath */}
              <path d={`M${x0 + 14} ${y + 7} H${x0 + len * 0.62}`} stroke="#fff" strokeOpacity=".42" strokeWidth="3" strokeLinecap="round" filter="url(#ps-soft)" />
              <path d={`M${x0 + 12} ${y + 29} H${x0 + len * 0.7}`} stroke="#000" strokeOpacity=".12" strokeWidth="4" strokeLinecap="round" filter="url(#ps-soft)" />
            </g>
          );
        })}
      </g>
    </svg>
  );
}
