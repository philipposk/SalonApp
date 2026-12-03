export const STAFF_AVATAR_PRESETS = [
  "/staff-avatars/portrait-1.svg",
  "/staff-avatars/portrait-2.svg",
  "/staff-avatars/portrait-3.svg",
  "/staff-avatars/portrait-4.svg",
  "/staff-avatars/portrait-5.svg",
] as const;

export type StaffAvatarPreset = (typeof STAFF_AVATAR_PRESETS)[number];

export function isStaffAvatarPreset(src: string | null | undefined): src is StaffAvatarPreset {
  return STAFF_AVATAR_PRESETS.some((preset) => preset === src);
}
