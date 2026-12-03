"use client";
import { useLang } from "./Lang";
import { tryonDicts } from "@/lib/tryonText";
import { useRef, useState } from "react";
import { CameraIcon } from "./Icons";

/** Reads a photo into a canvas, scaled so the longest side is at most `max` px. */
export async function loadImage(file: File, max: number): Promise<HTMLCanvasElement> {
  if (!file.type.startsWith("image/")) throw new Error("Please choose a photo (JPG, PNG or HEIC).");
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode().catch(() => { throw new Error("This photo format isn't supported by your browser. Try a JPG or a screenshot of it."); });
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * k);
    c.height = Math.round(img.naturalHeight * k);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return c;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function PhotoPicker({ onFile, title, tip, compact }: { onFile: (f: File) => void; title: string; tip?: string; compact?: boolean }) {
  const lang = useLang();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const pick = (f?: File | null) => { if (f) onFile(f); if (input.current) input.current.value = ""; };
  const field = <input ref={input} type="file" accept="image/*" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />;
  if (compact) {
    return <>{field}<button onClick={() => input.current?.click()} className="btn-ghost !py-2">{title}</button></>;
  }
  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); pick(e.dataTransfer.files?.[0]); }}
      className={`grid aspect-[4/5] max-h-[560px] w-full place-items-center rounded-xl2 border-2 border-dashed p-8 text-center transition sm:aspect-[4/3] ${over ? "border-accent bg-soft" : "border-line bg-surface"}`}
    >
      {field}
      <div>
        <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-soft text-accent" aria-hidden><CameraIcon size={28} /></div>
        <div className="mt-4 font-display text-2xl">{title}</div>
        {tip && <p className="mx-auto mt-2 max-w-sm text-sm text-muted">{tip}</p>}
        <button onClick={() => input.current?.click()} className="btn-primary mt-6">{tryonDicts[lang].choosePhoto}</button>
      </div>
    </div>
  );
}
