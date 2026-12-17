import {
  AttachmentBuilder,
  ChannelType,
  type Guild,
  type GuildMember,
  MessageFlags,
  type NewsChannel,
  type TextChannel,
  type User,
} from "discord.js";
import type { EmojiRegistry } from "../../core/emoji-sync.js";
import type { Logger } from "../../core/logger.js";
import { renderPunishmentBanner } from "./moderation-banner.renderer.js";
import {
  type ModerationGuildConfig,
  type PunishmentAction,
  type PunishmentCase,
  type PunishmentSource,
  getOrCreateGuildModerationData,
  moderationStore,
} from "./moderation.store.js";
import {
  buildPublicPunishmentContainer,
  buildPunishmentDmContainer,
} from "./moderation.ui.js";

const MAX_STORED_CASES = 500;
const MAX_TIMEOUT_MS = 28 * 24 * 60 * 60 * 1000; // 28 hari (batas resmi Discord)
const MIN_TIMEOUT_MS = 5 * 1000;

export async function initModerationStore(): Promise<void> {
  await moderationStore.load();
}

export function getModerationConfig(guildId: string): ModerationGuildConfig {
  return getOrCreateGuildModerationData(guildId).config;
}

export async function saveModerationConfig(
  guildId: string,
  config: ModerationGuildConfig,
): Promise<void> {
  const data = getOrCreateGuildModerationData(guildId);
  await moderationStore.set(guildId, { ...data, config });
}

export interface RecordCaseInput {
  readonly guildId: string;
  readonly action: PunishmentAction;
  readonly targetId: string;
  readonly targetTag: string;
  readonly moderatorId: string;
  readonly moderatorTag: string;
  readonly reason: string;
  readonly durationMs?: number;
  readonly expiresAt?: string;
  readonly source: PunishmentSource;
}

export async function recordPunishmentCase(
  input: RecordCaseInput,
): Promise<PunishmentCase> {
  const data = getOrCreateGuildModerationData(input.guildId);
  const caseId = data.nextCaseId;

  const record: PunishmentCase = {
    caseId,
    action: input.action,
    targetId: input.targetId,
    targetTag: input.targetTag,
    moderatorId: input.moderatorId,
    moderatorTag: input.moderatorTag,
    reason: input.reason.trim() || "Tidak ada alasan yang diberikan.",
    durationMs: input.durationMs,
    expiresAt: input.expiresAt,
    source: input.source,
    createdAt: new Date().toISOString(),
    ...(input.action === "warn" ? { active: true } : {}),
  };

  const nextCases = [...data.cases, record];
  // Pertahankan semua warn aktif + maksimal MAX_STORED_CASES histori terbaru
  const trimmed =
    nextCases.length > MAX_STORED_CASES
      ? nextCases.filter(
          (item, idx) =>
            idx >= nextCases.length - MAX_STORED_CASES ||
            (item.action === "warn" && item.active !== false),
        )
      : nextCases;

  await moderationStore.set(input.guildId, {
    ...data,
    nextCaseId: caseId + 1,
    cases: trimmed,
  });

  return record;
}

export function getActiveWarnings(
  guildId: string,
  userId: string,
): PunishmentCase[] {
  const data = moderationStore.get(guildId);
  if (!data) return [];
  return data.cases.filter(
    (c) => c.targetId === userId && c.action === "warn" && c.active !== false,
  );
}

export function getUserCases(
  guildId: string,
  userId: string,
): PunishmentCase[] {
  const data = moderationStore.get(guildId);
  if (!data) return [];
  return data.cases.filter((c) => c.targetId === userId);
}

export function getGuildCaseStats(guildId: string): {
  total: number;
  activeWarns: number;
} {
  const data = moderationStore.get(guildId);
  if (!data) return { total: 0, activeWarns: 0 };
  const activeWarns = data.cases.filter(
    (c) => c.action === "warn" && c.active !== false,
  ).length;
  return { total: data.cases.length, activeWarns };
}

export async function revokeWarningCase(
  guildId: string,
  caseId: number,
  revokedBy: string,
): Promise<PunishmentCase | null> {
  const data = moderationStore.get(guildId);
  if (!data) return null;

  const idx = data.cases.findIndex(
    (c) => c.caseId === caseId && c.action === "warn" && c.active !== false,
  );
  if (idx === -1) return null;

  const existing = data.cases[idx]!;
  const updated: PunishmentCase = {
    ...existing,
    active: false,
    revokedBy,
    revokedAt: new Date().toISOString(),
  };

  const nextCases = [...data.cases];
  nextCases[idx] = updated;

  await moderationStore.set(guildId, { ...data, cases: nextCases });
  return updated;
}

/**
 * Parse durasi human-readable seperti: 30s, 10m, 2h, 1d, 1d12h, 1w.
 * Mengembalikan milidetik atau null jika tidak valid / di luar batas timeout Discord.
 */
export function parseTimeoutDuration(raw: string): number | null {
  const normalized = raw.trim().toLowerCase().replace(/\s+/g, "");
  if (!normalized) return null;

  const regex = /(\d+)(s|sec|detik|m|min|menit|h|hr|jam|d|hari|w|minggu)/g;
  let totalMs = 0;
  let matchedLength = 0;

  for (const match of normalized.matchAll(regex)) {
    const amount = Number.parseInt(match[1] ?? "0", 10);
    const unit = match[2] ?? "";
    matchedLength += match[0].length;

    if (!Number.isFinite(amount) || amount <= 0) return null;

    if (unit === "s" || unit === "sec" || unit === "detik") {
      totalMs += amount * 1_000;
    } else if (unit === "m" || unit === "min" || unit === "menit") {
      totalMs += amount * 60_000;
    } else if (unit === "h" || unit === "hr" || unit === "jam") {
      totalMs += amount * 3_600_000;
    } else if (unit === "d" || unit === "hari") {
      totalMs += amount * 86_400_000;
    } else if (unit === "w" || unit === "minggu") {
      totalMs += amount * 7 * 86_400_000;
    }
  }

  if (matchedLength !== normalized.length) return null;
  if (totalMs < MIN_TIMEOUT_MS || totalMs > MAX_TIMEOUT_MS) return null;

  return totalMs;
}

export function validateModerationTarget(
  guild: Guild,
  moderator: GuildMember,
  target: GuildMember,
  actionLabel: string,
): string | null {
  if (target.id === moderator.id) {
    return `Kamu tidak bisa melakukan **${actionLabel}** ke dirimu sendiri.`;
  }

  if (target.id === guild.client.user?.id) {
    return `Aku tidak bisa melakukan **${actionLabel}** ke diriku sendiri.`;
  }

  if (target.id === guild.ownerId) {
    return `Tidak bisa melakukan **${actionLabel}** ke pemilik server.`;
  }

  if (
    moderator.id !== guild.ownerId &&
    moderator.roles.highest.comparePositionTo(target.roles.highest) <= 0
  ) {
    return `Role-mu harus lebih tinggi dari **${target.user.tag}** untuk melakukan **${actionLabel}**.`;
  }

  const botMember = guild.members.me;
  if (
    botMember &&
    botMember.roles.highest.comparePositionTo(target.roles.highest) <= 0
  ) {
    return `Role bot terlalu rendah untuk melakukan **${actionLabel}** ke **${target.user.tag}**. Naikkan posisi role bot di Server Settings.`;
  }

  return null;
}

export async function resolveAnnounceChannel(
  guild: Guild,
  channelId?: string,
): Promise<TextChannel | NewsChannel | null> {
  if (!channelId) return null;
  const channel =
    guild.channels.cache.get(channelId) ??
    (await guild.channels.fetch(channelId).catch(() => null));

  if (
    !channel ||
    (channel.type !== ChannelType.GuildText &&
      channel.type !== ChannelType.GuildAnnouncement)
  ) {
    return null;
  }

  return channel;
}

export async function sendPublicPunishmentAnnouncement(params: {
  guild: Guild;
  record: PunishmentCase;
  targetAvatarUrl?: string;
  activeWarningsCount?: number;
  logger: Logger;
  emojis?: EmojiRegistry;
  isPreview?: boolean;
  overrideChannel?: TextChannel | NewsChannel;
}): Promise<boolean> {
  const {
    guild,
    record,
    targetAvatarUrl,
    activeWarningsCount,
    logger,
    emojis,
    isPreview,
    overrideChannel,
  } = params;

  const config = getModerationConfig(guild.id);
  const channel =
    overrideChannel ??
    (await resolveAnnounceChannel(guild, config.announceChannelId));

  if (!channel) return false;

  const files: AttachmentBuilder[] = [];
  let bannerAttachmentName: string | undefined;

  if (record.action === "ban" || record.action === "kick") {
    try {
      const bannerBuf = await renderPunishmentBanner({
        action: record.action,
        username: record.targetTag,
        avatarUrl: targetAvatarUrl,
        caseId: record.caseId,
      });
      bannerAttachmentName = `delastro-${record.action}-case-${record.caseId}.png`;
      files.push(
        new AttachmentBuilder(bannerBuf, { name: bannerAttachmentName }),
      );
    } catch (error) {
      logger.warn(
        `Gagal merender banner ${record.action} untuk Case #${record.caseId}, fallback ke kartu V2 standar.`,
        error,
      );
    }
  }

  const container = buildPublicPunishmentContainer({
    guildName: guild.name,
    record,
    targetAvatarUrl,
    bannerAttachmentName,
    activeWarningsCount,
    isPreview,
    emojis,
  });

  try {
    await channel.send({
      components: [container],
      files,
      flags: MessageFlags.IsComponentsV2,
      allowedMentions: { parse: [] },
    });
    return true;
  } catch (error) {
    logger.error(
      `Gagal mengirim pengumuman punishment #${record.caseId} ke #${channel.name}`,
      error,
    );
    return false;
  }
}

export async function sendPunishmentDm(
  user: User,
  guild: Guild,
  record: PunishmentCase,
  activeWarningsCount?: number,
  emojis?: EmojiRegistry,
): Promise<boolean> {
  const config = getModerationConfig(guild.id);
  if (!config.dmOnPunish || user.bot) return false;

  const container = buildPunishmentDmContainer(
    guild.name,
    record,
    activeWarningsCount,
    emojis,
  );

  try {
    await user.send({
      components: [container],
      flags: MessageFlags.IsComponentsV2,
    });
    return true;
  } catch {
    return false;
  }
}
