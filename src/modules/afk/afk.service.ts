import { type GuildMember, PermissionFlagsBits } from "discord.js";
import type { Logger } from "../../core/logger.js";
import {
  type AfkEntry,
  afkStore,
  getOrCreateAfkGuildData,
} from "./afk.store.js";

const AFK_NICK_PREFIX = "[AFK] ";
const MAX_NICK_LEN = 32;

export async function initAfkStore(): Promise<void> {
  await afkStore.load();
}

export function getAfkEntry(
  guildId: string,
  userId: string,
): AfkEntry | undefined {
  return afkStore.get(guildId)?.users[userId];
}

export async function setMemberAfk(
  member: GuildMember,
  rawReason: string,
  logger?: Logger,
): Promise<AfkEntry> {
  const guildId = member.guild.id;
  const data = getOrCreateAfkGuildData(guildId);
  const existing = data.users[member.id];

  const reason = rawReason.trim().slice(0, 250) || "Sedang AFK";
  const prevNickname = existing?.originalNickname ?? member.nickname;
  let originalNickname = prevNickname;
  let nicknameChanged = existing?.nicknameChanged ?? false;

  const me =
    member.guild.members.me ??
    (await member.guild.members.fetchMe().catch(() => null));

  const currentName = member.displayName;
  if (!currentName.startsWith(AFK_NICK_PREFIX)) {
    if (member.id === member.guild.ownerId) {
      logger?.debug(
        `Skip ubah nickname AFK untuk ${member.user.tag}: pemilik server tidak bisa diubah nickname-nya oleh bot.`,
      );
    } else if (
      !me ||
      (!me.permissions.has(PermissionFlagsBits.Administrator) &&
        !me.permissions.has(PermissionFlagsBits.ManageNicknames))
    ) {
      logger?.warn(
        `Tidak bisa ubah nickname AFK untuk ${member.user.tag}: bot tidak memiliki izin Manage Nicknames.`,
      );
    } else if (
      me.roles.highest.comparePositionTo(member.roles.highest) <= 0
    ) {
      logger?.warn(
        `Tidak bisa ubah nickname AFK untuk ${member.user.tag}: role tertinggi bot (@${me.roles.highest.name}) tidak lebih tinggi dari role member (@${member.roles.highest.name}).`,
      );
    } else {
      const nextNick = `${AFK_NICK_PREFIX}${currentName}`.slice(
        0,
        MAX_NICK_LEN,
      );
      try {
        await member.setNickname(nextNick, "Delastro AFK System");
        originalNickname = prevNickname;
        nicknameChanged = true;
      } catch (error) {
        logger?.warn(
          `Gagal ubah nickname AFK untuk ${member.user.tag} ke "${nextNick}"`,
          error,
        );
      }
    }
  }

  const entry: AfkEntry = {
    userId: member.id,
    reason,
    setAt: new Date().toISOString(),
    originalNickname,
    nicknameChanged,
    mentions: 0,
  };

  await afkStore.set(guildId, {
    users: { ...data.users, [member.id]: entry },
  });

  return entry;
}

export async function clearMemberAfk(
  member: GuildMember,
  logger?: Logger,
): Promise<AfkEntry | null> {
  const guildId = member.guild.id;
  const data = afkStore.get(guildId);
  const existing = data?.users[member.id];
  if (!data || !existing) return null;

  const nextUsers = { ...data.users };
  delete nextUsers[member.id];
  await afkStore.set(guildId, { users: nextUsers });

  // Kembalikan nickname semula (atau bersihkan prefix [AFK] jika masih menempel)
  if (member.nickname?.startsWith(AFK_NICK_PREFIX)) {
    const fallbackRestored = member.nickname.slice(AFK_NICK_PREFIX.length).trim();
    const cleanedOriginal = existing.originalNickname
      ?.replace(/^\[AFK\]\s*/, "")
      .trim();

    const targetNick =
      cleanedOriginal && cleanedOriginal !== member.user.username
        ? cleanedOriginal
        : fallbackRestored &&
            fallbackRestored !== member.user.username &&
            fallbackRestored !== member.user.globalName
          ? fallbackRestored
          : null;

    try {
      await member.setNickname(targetNick, "Delastro AFK selesai");
    } catch (error) {
      logger?.warn(
        `Gagal mengembalikan nickname ${member.user.tag} setelah AFK`,
        error,
      );
    }
  }

  return existing;
}

export async function incrementAfkMention(
  guildId: string,
  userId: string,
): Promise<void> {
  const data = afkStore.get(guildId);
  const existing = data?.users[userId];
  if (!data || !existing) return;

  await afkStore.set(guildId, {
    users: {
      ...data.users,
      [userId]: { ...existing, mentions: existing.mentions + 1 },
    },
  });
}
