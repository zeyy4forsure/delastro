import { JsonKeyValueStore } from "../../core/storage.js";

export type LevelTrack = "chat" | "voice";
export type LeaderboardTab = "chat" | "voice" | "combined";

export const LEVELING_CUSTOM_IDS = {
  LEADERBOARD_BTN: "leveling:lb",
} as const;

export interface UserLevelRecord {
  userId: string;
  chatXp: number;
  chatLevel: number;
  totalMessages: number;
  voiceXp: number;
  voiceLevel: number;
  voiceMinutes: number;
  updatedAt: string;
}

export interface LevelRoleReward {
  track: LevelTrack;
  level: number;
  roleId: string;
}

export interface LevelingConfig {
  enabled: boolean;
  /** @deprecated Fallback lama jika channel chat/voice belum dipisah */
  levelUpChannelId?: string;
  chatLevelUpChannelId?: string;
  voiceLevelUpChannelId?: string;
  boosterMultiplier: number;
  stackRoles: boolean;
  chatCooldownSec: number;
  ignoredChannelIds: string[];
}

export interface LevelingGuildData {
  config: LevelingConfig;
  rewards: LevelRoleReward[];
  users: Record<string, UserLevelRecord>;
}

export function createDefaultLevelingConfig(): LevelingConfig {
  return {
    enabled: true,
    boosterMultiplier: 2,
    stackRoles: true,
    chatCooldownSec: 60,
    ignoredChannelIds: [],
  };
}

export function createEmptyUserRecord(userId: string): UserLevelRecord {
  return {
    userId,
    chatXp: 0,
    chatLevel: 0,
    totalMessages: 0,
    voiceXp: 0,
    voiceLevel: 0,
    voiceMinutes: 0,
    updatedAt: new Date().toISOString(),
  };
}

export const levelingStore = new JsonKeyValueStore<LevelingGuildData>(
  "leveling",
);

export function getOrCreateLevelingGuildData(
  guildId: string,
): LevelingGuildData {
  const existing = levelingStore.get(guildId);
  if (existing) {
    return {
      config: {
        ...createDefaultLevelingConfig(),
        ...existing.config,
        ignoredChannelIds: existing.config?.ignoredChannelIds ?? [],
      },
      rewards: existing.rewards ?? [],
      users: existing.users ?? {},
    };
  }

  return {
    config: createDefaultLevelingConfig(),
    rewards: [],
    users: {},
  };
}
