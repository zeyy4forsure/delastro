import { JsonKeyValueStore } from "../../core/storage.js";

export type PunishmentAction =
  | "warn"
  | "unwarn"
  | "timeout"
  | "untimeout"
  | "kick"
  | "ban"
  | "unban";

export type PunishmentSource = "command" | "audit_log";

export interface PunishmentCase {
  caseId: number;
  action: PunishmentAction;
  targetId: string;
  targetTag: string;
  moderatorId: string;
  moderatorTag: string;
  reason: string;
  durationMs?: number;
  expiresAt?: string;
  source: PunishmentSource;
  createdAt: string;
  /** Khusus untuk action "warn": false jika sudah dicabut via /mod unwarn */
  active?: boolean;
  revokedBy?: string;
  revokedAt?: string;
}

export interface ModerationGuildConfig {
  announceChannelId?: string;
  dmOnPunish: boolean;
  trackAuditLog: boolean;
  updatedAt: string;
  updatedBy: string;
}

export interface ModerationGuildData {
  config: ModerationGuildConfig;
  nextCaseId: number;
  cases: PunishmentCase[];
}

export const moderationStore = new JsonKeyValueStore<ModerationGuildData>(
  "moderation",
);

export function createDefaultModerationConfig(
  updatedBy = "system",
): ModerationGuildConfig {
  return {
    dmOnPunish: true,
    trackAuditLog: true,
    updatedAt: new Date().toISOString(),
    updatedBy,
  };
}

export function getOrCreateGuildModerationData(
  guildId: string,
): ModerationGuildData {
  const existing = moderationStore.get(guildId);
  if (existing) {
    return existing;
  }

  return {
    config: createDefaultModerationConfig(),
    nextCaseId: 1,
    cases: [],
  };
}
