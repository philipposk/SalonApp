/* eslint-disable @next/next/no-img-element */
export function Avatar({ name, src, size = 64, className = "" }: { name: string; src?: string | null; size?: number; className?: string }) {
  if (src) return <img src={src} alt={name} width={size} height={size} className={`rounded-full object-cover ${className}`} style={{ width: size, height: size }} />;
  const initials = name.split(" ").map((p) => p[0]).join("").slice(0, 2).toUpperCase();
  return (
    <div className={`grid place-items-center rounded-full bg-soft font-display text-accent ${className}`} style={{ width: size, height: size, fontSize: size * 0.38 }} aria-label={name}>
      {initials}
    </div>
  );
}
