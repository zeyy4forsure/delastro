import { JsonKeyValueStore } from "../../core/storage.js";

export type LogCategory =
  | "messages"
  | "voice"
  | "members"
  | "server"
  | "automod";

export interface StaffLogConfig {
  targetChannelId?: string;
  /** Peta kategori -> Thread ID di dalam Forum Channel */
  forumThreadIds: Partial<Record<LogCategory, string>>;
  categories: Record<LogCategory, boolean>;
}

export interface AutoModConfig {
  enabled: boolean;
  antiInvite: boolean;
  antiSpam: boolean;
  antiMentionSpam: boolean;
  antiPhishing: boolean;
  antiCaps: boolean;
  bypassRoleIds: string[];
  bypassChannelIds: string[];
}

export interface StaffLogGuildData {
  log: StaffLogConfig;
  automod: AutoModConfig;
  updatedAt: string;
  updatedBy: string;
}

export const LOG_CATEGORY_META: Record<
  LogCategory,
  {
    readonly label: string;
    readonly threadName: string;
    readonly description: string;
    readonly color: number;
    readonly emoji: string;
  }
> = {
  messages: {
    label: "Message Logs",
    threadName: "💬 Message Logs",
    description: "Catatan pesan yang dihapus dan diedit oleh member.",
    color: 0x38bdf8,
    emoji: "💬",
  },
  voice: {
    label: "Voice Logs",
    threadName: "🎙️ Voice Logs",
    description: "Aktivitas join, keluar, pindah room, serta mute/deafen voice.",
    color: 0xa855f7,
    emoji: "🎙️",
  },
  members: {
    label: "Member & Role Logs",
    threadName: "👥 Member & Role Logs",
    description: "Perubahan role dan nickname member server.",
    color: 0x34d399,
    emoji: "👥",
  },
  server: {
    label: "Server & Channel Logs",
    threadName: "⚙️ Server & Channel Logs",
    description: "Pembuatan dan penghapusan channel serta role server.",
    color: 0x818cf8,
    emoji: "⚙️",
  },
  automod: {
    label: "Auto-Mod Logs",
    threadName: "🛡️ Auto-Mod Logs",
    description: "Pelanggaran yang otomatis dicegat oleh Delastro Auto-Mod.",
    color: 0xf43f5e,
    emoji: "🛡️",
  },
};

export const staffLogStore = new JsonKeyValueStore<StaffLogGuildData>(
  "stafflog",
);

export function getOrCreateStaffLogData(guildId: string): StaffLogGuildData {
  const existing = staffLogStore.get(guildId);
  if (existing) {
    return existing;
  }

  return {
    log: {
      forumThreadIds: {},
      categories: {
        messages: true,
        voice: true,
        members: true,
        server: true,
        automod: true,
      },
    },
    automod: {
      enabled: true,
      antiInvite: true,
      antiSpam: true,
      antiMentionSpam: true,
      antiPhishing: true,
      antiCaps: false,
      bypassRoleIds: [],
      bypassChannelIds: [],
    },
    updatedAt: new Date().toISOString(),
    updatedBy: "system",
  };
}
