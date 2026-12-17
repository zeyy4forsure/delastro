import { JsonKeyValueStore } from "../../core/storage.js";

export interface AfkEntry {
  userId: string;
  reason: string;
  setAt: string;
  /** Disimpan jika bot berhasil menambahkan prefix [AFK] agar bisa dikembalikan */
  originalNickname?: string | null;
  nicknameChanged?: boolean;
  mentions: number;
}

export interface AfkGuildData {
  users: Record<string, AfkEntry>;
}

export const afkStore = new JsonKeyValueStore<AfkGuildData>("afk");

export function getOrCreateAfkGuildData(guildId: string): AfkGuildData {
  return afkStore.get(guildId) ?? { users: {} };
}
