import { JsonKeyValueStore } from "../../core/storage.js";

export interface StaffRoleEntry {
  roleId: string;
  label?: string;
  emojiName: string;
  fallbackEmoji: string;
}

export interface StaffGuildData {
  panelChannelId?: string;
  panelMessageId?: string;
  autoSync: boolean;
  /** Jika true, member yang punya >1 role staf hanya tampil di jabatan tertingginya */
  deduplicateMembers: boolean;
  roles: StaffRoleEntry[];
  /** Peta userId -> ISO timestamp terakhir kali staf terlihat online/idle/dnd */
  lastSeenAt?: Record<string, string>;
  updatedAt: string;
  updatedBy: string;
}

export const staffStore = new JsonKeyValueStore<StaffGuildData>("staff");

export const STAFF_ICON_PRESETS: ReadonlyArray<{
  readonly name: string;
  readonly emojiName: string;
  readonly fallback: string;
}> = [
  { name: "🪐 Founder (Saturnus Emas)", emojiName: "staff_founder_galaxy", fallback: "🪐" },
  { name: "👑 Owner (Mahkota Emas)", emojiName: "staff_owner_galaxy", fallback: "👑" },
  { name: "💎 Co-Owner (Mahkota Violet)", emojiName: "staff_coowner_galaxy", fallback: "💎" },
  { name: "⚙️ Administrator (Gir Biru)", emojiName: "staff_admin_galaxy", fallback: "⚙️" },
  { name: "💻 Developer (Kode </>)", emojiName: "staff_dev_galaxy", fallback: "💻" },
  { name: "🛡️ Moderator (Perisai)", emojiName: "mod_shield_galaxy", fallback: "🛡️" },
  { name: "📢 Community / Promoter (Megafon)", emojiName: "staff_community_galaxy", fallback: "📢" },
  { name: "🎨 Creative / Design (Kuas)", emojiName: "staff_creative_galaxy", fallback: "🎨" },
];

export function getOrCreateStaffGuildData(guildId: string): StaffGuildData {
  const existing = staffStore.get(guildId);
  if (existing) return existing;

  return {
    autoSync: true,
    deduplicateMembers: true,
    roles: [],
    lastSeenAt: {},
    updatedAt: new Date().toISOString(),
    updatedBy: "system",
  };
}
