"use client";
import { useId, useState } from "react";
import { useA } from "@/lib/i18n-admin";
import { normalizeStaffSocialUrl } from "@/lib/staffSocials";
import type { Staff } from "@/lib/types";

const fields = [
  ["instagram", "Instagram", "https://www.instagram.com/…"],
  ["facebook", "Facebook", "https://www.facebook.com/…"],
  ["tiktok", "TikTok", "https://www.tiktok.com/@…"],
  ["youtube", "YouTube", "https://www.youtube.com/@…"],
] as const;
type Platform = typeof fields[number][0];
type Draft = Record<Platform, string>;
type Links = Partial<Pick<Staff, "instagram" | "social_links">>;

const read = (links: Links): Draft => ({
  instagram: links.instagram ?? "",
  facebook: links.social_links?.facebook ?? "",
  tiktok: links.social_links?.tiktok ?? "",
  youtube: links.social_links?.youtube ?? "",
});

export function useStaffSocialEditor(initial: Links) {
  const [values, setValues] = useState(() => read(initial));
  const [saved, setSaved] = useState(() => read(initial));
  const [invalid, setInvalid] = useState<Platform | null>(null);
  const dirty = fields.some(([key]) => saved[key] !== values[key]);

  function update(key: Platform, value: string) {
    setValues((current) => ({ ...current, [key]: value }));
    if (invalid === key) setInvalid(null);
  }

  function build(): Links | undefined | false {
    if (!dirty) return undefined;
    const pending: Links = {};
    let members = initial.social_links ?? {};
    for (const [platform] of fields) {
      if (saved[platform] === values[platform]) continue;
      const raw = values[platform].trim();
      const url = raw ? normalizeStaffSocialUrl(platform, raw) : null;
      if (raw && !url) { setInvalid(platform); return false; }
      if (platform === "instagram") pending.instagram = url;
      else {
        members = { ...members };
        if (url) members[platform] = url;
        else delete members[platform];
        pending.social_links = members;
      }
    }
    return pending;
  }

  function accept(links: Links) {
    const next = read({ instagram: saved.instagram, social_links: { facebook: saved.facebook, tiktok: saved.tiktok, youtube: saved.youtube }, ...links });
    setSaved(next);
    setValues(next);
    setInvalid(null);
  }

  return { values, dirty, invalid, update, build, accept };
}

export function StaffSocialFields({ editor, disabled = false }: { editor: ReturnType<typeof useStaffSocialEditor>; disabled?: boolean }) {
  const a = useA();
  const feedbackId = useId();
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {fields.map(([id, name, placeholder]) => (
        <label className="grid min-w-0 gap-1.5 text-sm font-medium" key={id}>
          <span className="sr-only">{name}</span>
          <input type="text" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} disabled={disabled}
            aria-label={name} aria-invalid={editor.invalid === id || undefined} aria-describedby={editor.invalid === id ? feedbackId : undefined} placeholder={placeholder} className="input min-w-0"
            value={editor.values[id]} onChange={(event) => editor.update(id, event.target.value)} />
          {editor.invalid === id && <span id={feedbackId} role="alert" className="text-xs text-accent">{a("Enter a valid {0} profile link.", name)}</span>}
        </label>
      ))}
    </div>
  );
}
