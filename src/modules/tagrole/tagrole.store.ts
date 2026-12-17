import { JsonKeyValueStore } from "../../core/storage.js";

export interface TagRoleGuildData {
  enabled: boolean;
  roleId?: string;
  announceChannelId?: string;
  autoRemove: boolean;
  /** Cooldown ucapan terima kasih per userId (ISO timestamp) agar tidak bisa di-spam toggle */
  lastAnnouncedAt: Record<string, string>;
  updatedAt: string;
  updatedBy: string;
}

export const tagRoleStore = new JsonKeyValueStore<TagRoleGuildData>("tagrole");

export function getOrCreateTagRoleData(guildId: string): TagRoleGuildData {
  const existing = tagRoleStore.get(guildId);
  if (existing) return existing;

  return {
    enabled: true,
    autoRemove: true,
    lastAnnouncedAt: {},
    updatedAt: new Date().toISOString(),
    updatedBy: "system",
  };
}
