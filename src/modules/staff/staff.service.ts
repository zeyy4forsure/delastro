import {
  AttachmentBuilder,
  ChannelType,
  ContainerBuilder,
  type Guild,
  type GuildMember,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags,
  type NewsChannel,
  SeparatorBuilder,
  SeparatorSpacingSize,
  type TextChannel,
  TextDisplayBuilder,
} from "discord.js";
import type { EmojiRegistry } from "../../core/emoji-sync.js";
import type { Logger } from "../../core/logger.js";
import { INFO_MEMBERS_EMOJI_NAME } from "../welcome/welcome.service.js";
import { renderStaffBanner } from "./staff-banner.renderer.js";
import {
  type StaffGuildData,
  type StaffRoleEntry,
  getOrCreateStaffGuildData,
  staffStore,
} from "./staff.store.js";

const STAFF_BANNER_FILENAME = "delastro-staff-directory.png";
const STAFF_ACCENT_COLOR = 0xa855f7;
const ROLE_DEBOUNCE_MS = 5_000;
const PRESENCE_DEBOUNCE_MS = 10_000;

const pendingRefreshes = new Map<string, NodeJS.Timeout>();

function isOnlineStatus(status?: string | null): boolean {
  return status === "online" || status === "idle" || status === "dnd";
}

function formatPresenceLine(
  member: GuildMember,
  lastSeenIso?: string,
): string {
  const status = member.presence?.status ?? "offline";

  if (status === "online") {
    return `🟢 <@${member.id}> — **Online**`;
  }
  if (status === "idle") {
    return `🌙 <@${member.id}> — **Idle**`;
  }
  if (status === "dnd") {
    return `⛔ <@${member.id}> — **DND**`;
  }

  if (lastSeenIso) {
    const unix = Math.floor(new Date(lastSeenIso).getTime() / 1000);
    if (Number.isFinite(unix) && unix > 0) {
      return `⚫ <@${member.id}> — Offline *(terakhir online <t:${unix}:R>)*`;
    }
  }

  return `⚫ <@${member.id}> — Offline *(belum tercatat)*`;
}

export async function recordStaffLastSeen(
  guildId: string,
  userId: string,
  isoTimestamp = new Date().toISOString(),
): Promise<void> {
  const data = getOrCreateStaffGuildData(guildId);
  const nextLastSeen = { ...(data.lastSeenAt ?? {}), [userId]: isoTimestamp };
  await staffStore.set(guildId, { ...data, lastSeenAt: nextLastSeen });
}

export async function initStaffStore(): Promise<void> {
  await staffStore.load();
}

export function getStaffGuildData(guildId: string): StaffGuildData {
  return getOrCreateStaffGuildData(guildId);
}

export async function saveStaffGuildData(
  guildId: string,
  data: StaffGuildData,
): Promise<void> {
  await staffStore.set(guildId, data);
}

export function clearPendingStaffRefreshes(): void {
  for (const timer of pendingRefreshes.values()) {
    clearTimeout(timer);
  }
  pendingRefreshes.clear();
}

async function resolveTargetChannel(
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

export async function buildStaffDirectoryContainer(
  guild: Guild,
  data: StaffGuildData,
  emojis?: EmojiRegistry,
): Promise<ContainerBuilder> {
  // Pastikan cache member terisi agar daftar staf selalu akurat
  if (guild.members.cache.size < guild.memberCount) {
    await guild.members.fetch().catch(() => null);
  }

  const membersEmoji = emojis?.format(INFO_MEMBERS_EMOJI_NAME, "👥") ?? "👥";
  const seenMemberIds = new Set<string>();
  const uniqueStaffIds = new Set<string>();
  const onlineStaffIds = new Set<string>();
  const sectionBlocks: string[] = [];
  const lastSeenMap: Record<string, string> = { ...(data.lastSeenAt ?? {}) };
  let lastSeenDirty = false;
  const nowIso = new Date().toISOString();

  for (const entry of data.roles) {
    const role =
      guild.roles.cache.get(entry.roleId) ??
      (await guild.roles.fetch(entry.roleId).catch(() => null));

    const icon = emojis?.format(entry.emojiName, entry.fallbackEmoji) ?? entry.fallbackEmoji;
    const headingTitle = entry.label
      ? `${entry.label} (<@&${entry.roleId}>)`
      : role
        ? `<@&${role.id}>`
        : `<@&${entry.roleId}>`;

    const roleMembers: GuildMember[] = [];
    for (const member of guild.members.cache.values()) {
      if (member.user.bot) continue;
      if (!member.roles.cache.has(entry.roleId)) continue;
      if (data.deduplicateMembers && seenMemberIds.has(member.id)) continue;

      roleMembers.push(member);
      uniqueStaffIds.add(member.id);
      if (isOnlineStatus(member.presence?.status)) {
        onlineStaffIds.add(member.id);
        lastSeenMap[member.id] = nowIso;
        lastSeenDirty = true;
      }
      if (data.deduplicateMembers) {
        seenMemberIds.add(member.id);
      }
    }

    roleMembers.sort((a, b) => {
      const aOnline = isOnlineStatus(a.presence?.status) ? 0 : 1;
      const bOnline = isOnlineStatus(b.presence?.status) ? 0 : 1;
      if (aOnline !== bOnline) return aOnline - bOnline;
      return a.displayName.localeCompare(b.displayName, "id", {
        sensitivity: "base",
      });
    });

    const memberLines =
      roleMembers.length > 0
        ? roleMembers
            .map((m) => formatPresenceLine(m, lastSeenMap[m.id]))
            .join("\n")
        : "*Belum ada staf di posisi ini.*";

    sectionBlocks.push(
      `### ${icon} ${headingTitle} • \`${roleMembers.length}\`\n${memberLines}`,
    );
  }

  if (lastSeenDirty) {
    await staffStore.set(guild.id, { ...data, lastSeenAt: lastSeenMap });
  }

  const nowUnix = Math.floor(Date.now() / 1000);
  const container = new ContainerBuilder()
    .setAccentColor(STAFF_ACCENT_COLOR)
    .addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(
        new MediaGalleryItemBuilder()
          .setURL(`attachment://${STAFF_BANNER_FILENAME}`)
          .setDescription(`Staff Directory ${guild.name}`),
      ),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `-# ✦ ${guild.name} • Official Staff Directory`,
          `> Berikut adalah daftar pengurus resmi yang bertugas di **${guild.name}**. Status online & jabatan diperbarui otomatis.`,
          `${membersEmoji} **Total Staf:** \`${uniqueStaffIds.size}\` • 🟢 **Online:** \`${onlineStaffIds.size}\` • **Divisi:** \`${data.roles.length}\``,
        ].join("\n"),
      ),
    );

  if (sectionBlocks.length === 0) {
    container
      .addSeparatorComponents(
        new SeparatorBuilder()
          .setDivider(true)
          .setSpacing(SeparatorSpacingSize.Small),
      )
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          "*Belum ada role staf yang ditambahkan. Gunakan `/staff role-add` untuk mulai menyusun direktori.*",
        ),
      );
  } else {
    // Kelompokkan maksimal 3 divisi per TextDisplay agar rapi & tetap jauh di bawah limit 40 komponen V2
    const chunkSize = 3;
    for (let i = 0; i < sectionBlocks.length; i += chunkSize) {
      const chunk = sectionBlocks.slice(i, i + chunkSize).join("\n\n");
      container
        .addSeparatorComponents(
          new SeparatorBuilder()
            .setDivider(true)
            .setSpacing(SeparatorSpacingSize.Small),
        )
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(chunk),
        );
    }
  }

  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(
      `-# ${guild.name} Staff Directory • Diperbarui <t:${nowUnix}:R>`,
    ),
  );

  return container;
}

export async function publishOrRefreshStaffPanel(options: {
  guild: Guild;
  logger: Logger;
  emojis?: EmojiRegistry;
  targetChannel?: TextChannel | NewsChannel;
  forceNewMessage?: boolean;
  updatedBy?: string;
}): Promise<{ channelId: string; messageId: string; updatedInPlace: boolean } | null> {
  const { guild, logger, emojis, targetChannel, forceNewMessage, updatedBy } =
    options;
  const data = getOrCreateStaffGuildData(guild.id);
  const channel =
    targetChannel ?? (await resolveTargetChannel(guild, data.panelChannelId));

  if (!channel) return null;

  const container = await buildStaffDirectoryContainer(guild, data, emojis);

  // Coba edit pesan lama di tempat jika channel sama & tidak dipaksa kirim baru
  if (
    !forceNewMessage &&
    data.panelChannelId === channel.id &&
    data.panelMessageId
  ) {
    const existingMsg = await channel.messages
      .fetch(data.panelMessageId)
      .catch(() => null);

    if (existingMsg && existingMsg.author.id === guild.client.user?.id) {
      try {
        await existingMsg.edit({
          components: [container],
          flags: MessageFlags.IsComponentsV2,
          allowedMentions: { parse: [] },
        });
        return {
          channelId: channel.id,
          messageId: existingMsg.id,
          updatedInPlace: true,
        };
      } catch (error) {
        logger.warn(
          `Gagal mengedit panel Staff Directory lama di #${channel.name}, mengirim ulang.`,
          error,
        );
      }
    }
  }

  const bannerBuffer = await renderStaffBanner();
  const attachment = new AttachmentBuilder(bannerBuffer, {
    name: STAFF_BANNER_FILENAME,
  });

  const sent = await channel.send({
    components: [container],
    files: [attachment],
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: { parse: [] },
  });

  await saveStaffGuildData(guild.id, {
    ...data,
    panelChannelId: channel.id,
    panelMessageId: sent.id,
    updatedAt: new Date().toISOString(),
    updatedBy: updatedBy ?? data.updatedBy,
  });

  return {
    channelId: channel.id,
    messageId: sent.id,
    updatedInPlace: false,
  };
}

export function scheduleStaffDirectoryRefresh(
  guild: Guild,
  logger: Logger,
  emojis?: EmojiRegistry,
  reason: "role" | "presence" = "role",
): void {
  const data = staffStore.get(guild.id);
  if (!data || !data.autoSync || !data.panelChannelId || !data.panelMessageId) {
    return;
  }

  const existingTimer = pendingRefreshes.get(guild.id);
  if (existingTimer) {
    clearTimeout(existingTimer);
  }

  const delayMs = reason === "presence" ? PRESENCE_DEBOUNCE_MS : ROLE_DEBOUNCE_MS;

  const timer = setTimeout(() => {
    pendingRefreshes.delete(guild.id);
    void publishOrRefreshStaffPanel({
      guild,
      logger,
      emojis,
    }).catch((error: unknown) => {
      logger.error(
        `Gagal auto-refresh Staff Directory di server "${guild.name}"`,
        error,
      );
    });
  }, delayMs);

  pendingRefreshes.set(guild.id, timer);
}

export function upsertStaffRole(
  roles: StaffRoleEntry[],
  entry: StaffRoleEntry,
  position?: number,
): StaffRoleEntry[] {
  const filtered = roles.filter((r) => r.roleId !== entry.roleId);
  if (
    typeof position === "number" &&
    position >= 1 &&
    position <= filtered.length + 1
  ) {
    filtered.splice(position - 1, 0, entry);
    return filtered;
  }
  return [...filtered, entry];
}
