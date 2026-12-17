import {
  ContainerBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  SectionBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextDisplayBuilder,
  ThumbnailBuilder,
} from "discord.js";
import type { EmojiRegistry } from "../../core/emoji-sync.js";
import {
  INFO_CLOCK_EMOJI_NAME,
  INFO_USER_EMOJI_NAME,
} from "../welcome/welcome.service.js";
import type { PunishmentAction, PunishmentCase } from "./moderation.store.js";

export const MOD_SHIELD_EMOJI_NAME = "mod_shield_galaxy";
export const MOD_WARN_EMOJI_NAME = "mod_warn_galaxy";
export const MOD_TIMEOUT_EMOJI_NAME = "mod_timeout_galaxy";
export const MOD_KICK_EMOJI_NAME = "mod_kick_galaxy";
export const MOD_BAN_EMOJI_NAME = "mod_ban_galaxy";
export const MOD_CLEAR_EMOJI_NAME = "mod_clear_galaxy";

export interface ActionVisualMeta {
  readonly emojiName: string;
  readonly badge: string;
  readonly title: string;
  readonly dmTitle: string;
  readonly color: number;
  readonly pastTense: string;
}

export const ACTION_VISUALS: Record<PunishmentAction, ActionVisualMeta> = {
  warn: {
    emojiName: MOD_WARN_EMOJI_NAME,
    badge: "⚠️",
    title: "Peringatan Member (Warn)",
    dmTitle: "Kamu Menerima Peringatan",
    color: 0xfbbf24,
    pastTense: "diberi peringatan",
  },
  unwarn: {
    emojiName: MOD_CLEAR_EMOJI_NAME,
    badge: "✅",
    title: "Peringatan Dicabut",
    dmTitle: "Peringatan Kamu Dicabut",
    color: 0x34d399,
    pastTense: "dicabut peringatannya",
  },
  timeout: {
    emojiName: MOD_TIMEOUT_EMOJI_NAME,
    badge: "⏳",
    title: "Member Di-Timeout",
    dmTitle: "Kamu Sedang Dalam Masa Timeout",
    color: 0xf97316,
    pastTense: "di-timeout",
  },
  untimeout: {
    emojiName: MOD_CLEAR_EMOJI_NAME,
    badge: "🔊",
    title: "Timeout Dicabut",
    dmTitle: "Masa Timeout Kamu Dicabut",
    color: 0x34d399,
    pastTense: "dicabut timeout-nya",
  },
  kick: {
    emojiName: MOD_KICK_EMOJI_NAME,
    badge: "👢",
    title: "Member Dikeluarkan (Kick)",
    dmTitle: "Kamu Dikeluarkan dari Server",
    color: 0xf43f5e,
    pastTense: "dikeluarkan dari server",
  },
  ban: {
    emojiName: MOD_BAN_EMOJI_NAME,
    badge: "🔨",
    title: "Member Di-Banned",
    dmTitle: "Kamu Di-Banned dari Server",
    color: 0xdc2626,
    pastTense: "di-banned permanen dari server",
  },
  unban: {
    emojiName: MOD_CLEAR_EMOJI_NAME,
    badge: "🕊️",
    title: "Ban Dicabut (Unban)",
    dmTitle: "Ban Kamu Telah Dicabut",
    color: 0x38bdf8,
    pastTense: "dicabut ban-nya",
  },
};

export function formatActionEmoji(
  action: PunishmentAction,
  emojis?: EmojiRegistry,
): string {
  const meta = ACTION_VISUALS[action];
  return emojis?.format(meta.emojiName, meta.badge) ?? meta.badge;
}

export function formatDurationId(ms: number): string {
  const totalSeconds = Math.max(1, Math.round(ms / 1000));
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor((totalSeconds % 86_400) / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);
  const seconds = totalSeconds % 60;

  const parts: string[] = [];
  if (days > 0) parts.push(`${days} hari`);
  if (hours > 0) parts.push(`${hours} jam`);
  if (minutes > 0) parts.push(`${minutes} menit`);
  if (seconds > 0 && parts.length === 0) parts.push(`${seconds} detik`);

  return parts.join(" ");
}

export interface PunishmentCardOptions {
  readonly guildName: string;
  readonly record: PunishmentCase;
  readonly targetAvatarUrl?: string;
  readonly bannerAttachmentName?: string;
  readonly activeWarningsCount?: number;
  readonly isPreview?: boolean;
  readonly emojis?: EmojiRegistry;
}

export function buildPublicPunishmentContainer(
  options: PunishmentCardOptions,
): ContainerBuilder {
  const {
    guildName,
    record,
    targetAvatarUrl,
    bannerAttachmentName,
    activeWarningsCount,
    isPreview,
    emojis,
  } = options;
  const meta = ACTION_VISUALS[record.action];
  const actionIcon = formatActionEmoji(record.action, emojis);
  const shieldIcon = emojis?.format(MOD_SHIELD_EMOJI_NAME, "🛡️") ?? "🛡️";
  const userIcon = emojis?.format(INFO_USER_EMOJI_NAME, "👤") ?? "👤";
  const clockIcon = emojis?.format(INFO_CLOCK_EMOJI_NAME, "🕒") ?? "🕒";
  const warnIcon = emojis?.format(MOD_WARN_EMOJI_NAME, "⚠️") ?? "⚠️";

  const createdUnix = Math.floor(new Date(record.createdAt).getTime() / 1000);
  const sourceBadge =
    record.source === "audit_log" ? " • *(via Discord UI)*" : "";
  const previewLabel = isPreview ? " *(Preview)*" : "";

  const headerLines = [
    `-# ${guildName} • Moderation Notice${previewLabel}`,
    `### ${actionIcon} ${meta.title}`,
    `**Case:** \`#${record.caseId}\` • **Waktu:** <t:${createdUnix}:f>`,
  ];

  const detailLines = [
    `${userIcon} **Member:** <@${record.targetId}> (\`${record.targetTag}\`)`,
    `${shieldIcon} **Moderator:** <@${record.moderatorId}>${sourceBadge}`,
  ];

  if (record.durationMs && record.durationMs > 0) {
    const expiresPart = record.expiresAt
      ? ` (berakhir <t:${Math.floor(new Date(record.expiresAt).getTime() / 1000)}:R>)`
      : "";
    detailLines.push(
      `${clockIcon} **Durasi:** ${formatDurationId(record.durationMs)}${expiresPart}`,
    );
  }

  if (
    record.action === "warn" &&
    typeof activeWarningsCount === "number" &&
    activeWarningsCount > 0
  ) {
    detailLines.push(`${warnIcon} **Total Warn Aktif:** \`${activeWarningsCount}\``);
  }

  const reasonBlock = [
    "**Alasan:**",
    `> ${record.reason.replace(/\r?\n/g, "\n> ")}`,
  ].join("\n");

  const container = new ContainerBuilder().setAccentColor(meta.color);

  if (bannerAttachmentName) {
    container
      .addMediaGalleryComponents(
        new MediaGalleryBuilder().addItems(
          new MediaGalleryItemBuilder()
            .setURL(`attachment://${bannerAttachmentName}`)
            .setDescription(
              `${meta.title} — ${record.targetTag} (Case #${record.caseId})`,
            ),
        ),
      )
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(headerLines.join("\n")),
        new TextDisplayBuilder().setContent(detailLines.join("\n")),
      );
  } else if (targetAvatarUrl) {
    const section = new SectionBuilder()
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(headerLines.join("\n")),
        new TextDisplayBuilder().setContent(detailLines.join("\n")),
      )
      .setThumbnailAccessory(
        new ThumbnailBuilder()
          .setURL(targetAvatarUrl)
          .setDescription(`Avatar ${record.targetTag}`),
      );
    container.addSectionComponents(section);
  } else {
    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(headerLines.join("\n")),
      new TextDisplayBuilder().setContent(detailLines.join("\n")),
    );
  }

  container
    .addSeparatorComponents(
      new SeparatorBuilder()
        .setDivider(true)
        .setSpacing(SeparatorSpacingSize.Small),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(reasonBlock),
      new TextDisplayBuilder().setContent(
        `-# Delastro Moderation • ID Target: \`${record.targetId}\``,
      ),
    );

  return container;
}

export function buildPunishmentDmContainer(
  guildName: string,
  record: PunishmentCase,
  activeWarningsCount?: number,
  emojis?: EmojiRegistry,
): ContainerBuilder {
  const meta = ACTION_VISUALS[record.action];
  const actionIcon = formatActionEmoji(record.action, emojis);
  const createdUnix = Math.floor(new Date(record.createdAt).getTime() / 1000);

  const lines = [
    `-# Pemberitahuan Moderasi • ${guildName}`,
    `### ${actionIcon} ${meta.dmTitle}`,
    `Halo, akunmu baru saja **${meta.pastTense}** di server **${guildName}**.`,
  ];

  const details = [`**Case:** \`#${record.caseId}\` • <t:${createdUnix}:f>`];

  if (record.durationMs && record.durationMs > 0) {
    details.push(`**Durasi:** ${formatDurationId(record.durationMs)}`);
  }

  if (
    record.action === "warn" &&
    typeof activeWarningsCount === "number" &&
    activeWarningsCount > 0
  ) {
    details.push(`**Total Warn Aktif:** \`${activeWarningsCount}\``);
  }

  details.push(`**Alasan:**\n> ${record.reason.replace(/\r?\n/g, "\n> ")}`);

  return new ContainerBuilder()
    .setAccentColor(meta.color)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(lines.join("\n")),
    )
    .addSeparatorComponents(
      new SeparatorBuilder()
        .setDivider(true)
        .setSpacing(SeparatorSpacingSize.Small),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(details.join("\n")),
      new TextDisplayBuilder().setContent(
        "-# Mohon selalu patuhi aturan komunitas. Jika merasa ada kekeliruan, silakan hubungi staf.",
      ),
    );
}
