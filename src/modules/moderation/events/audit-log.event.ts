import { AuditLogEvent, Events, type User } from "discord.js";
import { defineEvent } from "../../../core/types.js";
import {
  getModerationConfig,
  recordPunishmentCase,
  sendPublicPunishmentAnnouncement,
} from "../moderation.service.js";
import type { PunishmentAction } from "../moderation.store.js";

async function resolveUser(
  client: import("discord.js").Client,
  maybeUser: unknown,
  fallbackId: string | null,
): Promise<User | null> {
  if (
    maybeUser &&
    typeof maybeUser === "object" &&
    "id" in maybeUser &&
    "displayAvatarURL" in maybeUser
  ) {
    return maybeUser as User;
  }
  if (!fallbackId) return null;
  return (
    client.users.cache.get(fallbackId) ??
    (await client.users.fetch(fallbackId).catch(() => null))
  );
}

/**
 * Mendeteksi hukuman manual yang dilakukan admin/moderator langsung lewat Discord UI
 * (Kick, Ban, Unban, Timeout, Untimeout) agar otomatis diumumkan ke channel publik
 * tanpa dobel log dengan slash command bot.
 */
export const moderationAuditLogEvent = defineEvent({
  name: Events.GuildAuditLogEntryCreate,
  async execute(ctx, entry, guild) {
    const config = getModerationConfig(guild.id);
    if (!config.trackAuditLog || !config.announceChannelId) return;

    // Abaikan aksi yang dilakukan oleh bot sendiri agar tidak dobel dengan /mod
    if (!entry.executorId || entry.executorId === ctx.client.user?.id) {
      return;
    }

    let action: PunishmentAction | null = null;
    let durationMs: number | undefined;
    let expiresAt: string | undefined;

    if (entry.action === AuditLogEvent.MemberKick) {
      action = "kick";
    } else if (entry.action === AuditLogEvent.MemberBanAdd) {
      action = "ban";
    } else if (entry.action === AuditLogEvent.MemberBanRemove) {
      action = "unban";
    } else if (entry.action === AuditLogEvent.MemberUpdate) {
      const timeoutChange = entry.changes.find(
        (c) => c.key === "communication_disabled_until",
      );
      if (!timeoutChange) return;

      const newVal =
        typeof timeoutChange.new === "string" ? timeoutChange.new : null;
      const oldVal =
        typeof timeoutChange.old === "string" ? timeoutChange.old : null;

      if (newVal) {
        const untilMs = new Date(newVal).getTime();
        const remaining = untilMs - Date.now();
        if (!Number.isFinite(untilMs) || remaining <= 0) return;

        action = "timeout";
        durationMs = remaining;
        expiresAt = newVal;
      } else if (oldVal) {
        action = "untimeout";
      }
    }

    if (!action || !entry.targetId) return;

    const [targetUser, executorUser] = await Promise.all([
      resolveUser(ctx.client, entry.target, entry.targetId),
      resolveUser(ctx.client, entry.executor, entry.executorId),
    ]);

    const record = await recordPunishmentCase({
      guildId: guild.id,
      action,
      targetId: entry.targetId,
      targetTag: targetUser?.tag ?? `User (${entry.targetId})`,
      moderatorId: entry.executorId,
      moderatorTag: executorUser?.tag ?? `Mod (${entry.executorId})`,
      reason: entry.reason ?? "Tidak ada alasan yang dicantumkan.",
      durationMs,
      expiresAt,
      source: "audit_log",
    });

    await sendPublicPunishmentAnnouncement({
      guild,
      record,
      targetAvatarUrl: targetUser?.displayAvatarURL({
        extension: "png",
        size: 256,
      }),
      logger: ctx.logger,
      emojis: ctx.emojis,
    });
  },
});
