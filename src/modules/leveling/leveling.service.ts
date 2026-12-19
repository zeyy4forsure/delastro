import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  ContainerBuilder,
  type Guild,
  type GuildMember,
  MessageFlags,
  type NewsChannel,
  SeparatorBuilder,
  SeparatorSpacingSize,
  type TextChannel,
  TextDisplayBuilder,
} from "discord.js";
import type { BotContext } from "../../core/types.js";
import {
  LEVELING_CUSTOM_IDS,
  type LeaderboardTab,
  type LevelRoleReward,
  type LevelTrack,
  type LevelingGuildData,
  type UserLevelRecord,
  createEmptyUserRecord,
  getOrCreateLevelingGuildData,
  levelingStore,
} from "./leveling.store.js";

const CHAT_XP_MIN = 15;
const CHAT_XP_MAX = 25;
const VOICE_XP_MIN = 12;
const VOICE_XP_MAX = 18;
const VOICE_TICK_INTERVAL_MS = 60_000;
const LEADERBOARD_PAGE_SIZE = 10;

const CHAT_ACCENT_COLOR = 0x38bdf8;
const VOICE_ACCENT_COLOR = 0xa855f7;
const COMBINED_ACCENT_COLOR = 0xf59e0b;

const chatCooldownMap = new Map<string, number>();
let voiceTicker: NodeJS.Timeout | null = null;

export interface LevelProgress {
  level: number;
  totalXp: number;
  currentLevelXp: number;
  nextLevelXp: number;
  progress: number;
}

export function xpRequiredForLevel(level: number): number {
  return 5 * level * level + 50 * level + 100;
}

export function computeLevelProgress(totalXp: number): LevelProgress {
  const safeXp = Math.max(0, Math.floor(totalXp));
  let level = 0;
  let remaining = safeXp;

  while (true) {
    const needed = xpRequiredForLevel(level);
    if (remaining < needed) {
      return {
        level,
        totalXp: safeXp,
        currentLevelXp: remaining,
        nextLevelXp: needed,
        progress: needed > 0 ? Math.min(1, remaining / needed) : 0,
      };
    }
    remaining -= needed;
    level++;
  }
}

export function formatVoiceDuration(totalMinutes: number): string {
  const mins = Math.max(0, Math.floor(totalMinutes));
  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  if (hours === 0) return `${rem}m`;
  if (rem === 0) return `${hours}j`;
  return `${hours}j ${rem}m`;
}

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export async function initLevelingStore(): Promise<void> {
  await levelingStore.load();
}

export function getLevelingGuildData(guildId: string): LevelingGuildData {
  return getOrCreateLevelingGuildData(guildId);
}

export async function saveLevelingGuildData(
  guildId: string,
  data: LevelingGuildData,
): Promise<void> {
  await levelingStore.set(guildId, data);
}

export function getUserLevelRecord(
  guildId: string,
  userId: string,
): UserLevelRecord {
  const data = getLevelingGuildData(guildId);
  return data.users[userId] ?? createEmptyUserRecord(userId);
}

export function getUserRank(
  guildId: string,
  userId: string,
  tab: LeaderboardTab,
): { rank: number; totalRanked: number } {
  const sorted = getSortedLeaderboard(guildId, tab);
  const idx = sorted.findIndex((u) => u.userId === userId);
  return {
    rank: idx >= 0 ? idx + 1 : sorted.length + 1,
    totalRanked: sorted.length,
  };
}

export function getSortedLeaderboard(
  guildId: string,
  tab: LeaderboardTab,
): UserLevelRecord[] {
  const data = getLevelingGuildData(guildId);
  const list = Object.values(data.users).filter((u) => {
    if (tab === "chat") return u.chatXp > 0;
    if (tab === "voice") return u.voiceXp > 0;
    return u.chatXp + u.voiceXp > 0;
  });

  list.sort((a, b) => {
    if (tab === "chat") return b.chatXp - a.chatXp;
    if (tab === "voice") return b.voiceXp - a.voiceXp;
    return b.chatXp + b.voiceXp - (a.chatXp + a.voiceXp);
  });

  return list;
}

async function resolveTextChannel(
  guild: Guild,
  channelId?: string,
): Promise<TextChannel | NewsChannel | null> {
  if (!channelId) return null;
  const ch =
    guild.channels.cache.get(channelId) ??
    (await guild.channels.fetch(channelId).catch(() => null));
  if (
    !ch ||
    (ch.type !== ChannelType.GuildText &&
      ch.type !== ChannelType.GuildAnnouncement)
  ) {
    return null;
  }
  return ch;
}

export async function syncMemberLevelRoles(options: {
  member: GuildMember;
  track: LevelTrack;
  newLevel: number;
  rewards: LevelRoleReward[];
  stackRoles: boolean;
  ctx: BotContext;
}): Promise<string[]> {
  const { member, track, newLevel, rewards, stackRoles, ctx } = options;
  const trackRewards = rewards
    .filter((r) => r.track === track)
    .sort((a, b) => a.level - b.level);

  if (trackRewards.length === 0) return [];

  const eligible = trackRewards.filter((r) => r.level <= newLevel);
  if (eligible.length === 0) return [];

  const toAdd = stackRoles ? eligible : [eligible[eligible.length - 1]!];
  const grantedRoleIds: string[] = [];

  for (const reward of toAdd) {
    if (member.roles.cache.has(reward.roleId)) continue;
    const added = await member.roles
      .add(reward.roleId, `Delastro Leveling (${track} Lv.${newLevel})`)
      .then(() => true)
      .catch((err) => {
        ctx.logger.warn(
          `Gagal memberikan level role ${reward.roleId} ke ${member.user.tag}`,
          err,
        );
        return false;
      });
    if (added) grantedRoleIds.push(reward.roleId);
  }

  if (!stackRoles) {
    const keepId = eligible[eligible.length - 1]!.roleId;
    for (const reward of eligible) {
      if (reward.roleId === keepId) continue;
      if (member.roles.cache.has(reward.roleId)) {
        await member.roles
          .remove(reward.roleId, `Replace level role (${track} Lv.${newLevel})`)
          .catch(() => null);
      }
    }
  }

  return grantedRoleIds;
}

async function sendLevelUpNotification(options: {
  guild: Guild;
  member: GuildMember;
  track: LevelTrack;
  newLevel: number;
  isBooster: boolean;
  grantedRoleIds: string[];
  channelId?: string;
  ctx: BotContext;
}): Promise<void> {
  const {
    guild,
    member,
    track,
    newLevel,
    isBooster,
    grantedRoleIds,
    channelId,
    ctx,
  } = options;

  const channel = await resolveTextChannel(guild, channelId);
  if (!channel) return;

  const isChat = track === "chat";
  const trackIcon = isChat
    ? ctx.emojis.format("info_user_galaxy", "💬")
    : ctx.emojis.format("role_active_galaxy", "🎙️");
  const boosterIcon = ctx.emojis.format("booster_galaxy", "💎");
  const trackLabel = isChat ? "Chat Level" : "Voice Level";
  const accent = isChat ? CHAT_ACCENT_COLOR : VOICE_ACCENT_COLOR;

  const lines = [
    `-# ✦ ${guild.name} • ${trackLabel} Up!`,
    `## ${trackIcon} Selamat, ${member}!`,
    `Kamu resmi naik ke **${trackLabel} ${newLevel}**! 🎉`,
  ];

  if (isBooster) {
    lines.push(`-# ${boosterIcon} Server Booster aktif — **2x XP Boost**!`);
  }

  if (grantedRoleIds.length > 0) {
    lines.push(
      "",
      `🎁 **Role Baru Terbuka:** ${grantedRoleIds.map((id) => `<@&${id}>`).join(", ")}`,
    );
  }

  const card = new ContainerBuilder()
    .setAccentColor(accent)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(lines.join("\n")),
    );

  await channel
    .send({
      components: [card],
      flags: MessageFlags.IsComponentsV2,
      allowedMentions: { users: [member.id], roles: [] },
    })
    .catch((err) => {
      ctx.logger.warn(
        `Gagal mengirim notifikasi level-up di #${channel.name}`,
        err,
      );
    });
}

export async function awardXp(options: {
  guild: Guild;
  member: GuildMember;
  track: LevelTrack;
  baseXp: number;
  incrementMessage?: boolean;
  incrementVoiceMinutes?: number;
  skipMultiplier?: boolean;
  ctx: BotContext;
}): Promise<{
  record: UserLevelRecord;
  leveledUp: boolean;
  oldLevel: number;
  newLevel: number;
  grantedRoleIds: string[];
}> {
  const {
    guild,
    member,
    track,
    baseXp,
    incrementMessage,
    incrementVoiceMinutes,
    skipMultiplier,
    ctx,
  } = options;

  const data = getLevelingGuildData(guild.id);
  const isBooster = Boolean(member.premiumSince);
  const multiplier =
    !skipMultiplier && isBooster ? data.config.boosterMultiplier : 1;
  const gainedXp = Math.round(baseXp * multiplier);

  const prev = data.users[member.id] ?? createEmptyUserRecord(member.id);
  const oldLevel = track === "chat" ? prev.chatLevel : prev.voiceLevel;

  const nextChatXp =
    track === "chat" ? Math.max(0, prev.chatXp + gainedXp) : prev.chatXp;
  const nextVoiceXp =
    track === "voice" ? Math.max(0, prev.voiceXp + gainedXp) : prev.voiceXp;

  const nextChatLevel = computeLevelProgress(nextChatXp).level;
  const nextVoiceLevel = computeLevelProgress(nextVoiceXp).level;

  const updated: UserLevelRecord = {
    ...prev,
    chatXp: nextChatXp,
    chatLevel: nextChatLevel,
    totalMessages: prev.totalMessages + (incrementMessage ? 1 : 0),
    voiceXp: nextVoiceXp,
    voiceLevel: nextVoiceLevel,
    voiceMinutes: prev.voiceMinutes + (incrementVoiceMinutes ?? 0),
    updatedAt: new Date().toISOString(),
  };

  data.users[member.id] = updated;
  await saveLevelingGuildData(guild.id, data);

  const newLevel = track === "chat" ? nextChatLevel : nextVoiceLevel;
  const leveledUp = newLevel > oldLevel;

  let grantedRoleIds: string[] = [];
  if (leveledUp) {
    grantedRoleIds = await syncMemberLevelRoles({
      member,
      track,
      newLevel,
      rewards: data.rewards,
      stackRoles: data.config.stackRoles,
      ctx,
    });

    const targetChannelId =
      track === "chat"
        ? (data.config.chatLevelUpChannelId ?? data.config.levelUpChannelId)
        : (data.config.voiceLevelUpChannelId ?? data.config.levelUpChannelId);

    await sendLevelUpNotification({
      guild,
      member,
      track,
      newLevel,
      isBooster,
      grantedRoleIds,
      channelId: targetChannelId,
      ctx,
    });
  }

  return {
    record: updated,
    leveledUp,
    oldLevel,
    newLevel,
    grantedRoleIds,
  };
}

export async function handleChatXpMessage(options: {
  guild: Guild;
  member: GuildMember;
  channelId: string;
  ctx: BotContext;
}): Promise<void> {
  const { guild, member, channelId, ctx } = options;
  const data = getLevelingGuildData(guild.id);
  if (!data.config.enabled) return;
  if (data.config.ignoredChannelIds.includes(channelId)) return;

  const cooldownKey = `${guild.id}:${member.id}`;
  const now = Date.now();
  const lastAt = chatCooldownMap.get(cooldownKey) ?? 0;
  if (now - lastAt < data.config.chatCooldownSec * 1000) return;

  chatCooldownMap.set(cooldownKey, now);

  await awardXp({
    guild,
    member,
    track: "chat",
    baseXp: randomInt(CHAT_XP_MIN, CHAT_XP_MAX),
    incrementMessage: true,
    ctx,
  });
}

async function processVoiceXpTick(ctx: BotContext): Promise<void> {
  for (const guild of ctx.client.guilds.cache.values()) {
    const data = getLevelingGuildData(guild.id);
    if (!data.config.enabled) continue;

    // Kelompokkan voice state per channel aktif
    const channelMembers = new Map<string, GuildMember[]>();

    for (const vs of guild.voiceStates.cache.values()) {
      const chId = vs.channelId;
      if (!chId) continue;
      if (guild.afkChannelId && chId === guild.afkChannelId) continue;
      if (data.config.ignoredChannelIds.includes(chId)) continue;

      const member = vs.member;
      if (!member || member.user.bot) continue;

      const list = channelMembers.get(chId) ?? [];
      list.push(member);
      channelMembers.set(chId, list);
    }

    for (const members of channelMembers.values()) {
      // Anti-AFK: minimal 2 member non-bot di dalam voice room
      if (members.length < 2) continue;

      for (const member of members) {
        const vs = member.voice;
        // Skip jika sedang deafened (tidak mendengarkan)
        if (vs.selfDeaf || vs.serverDeaf) continue;

        await awardXp({
          guild,
          member,
          track: "voice",
          baseXp: randomInt(VOICE_XP_MIN, VOICE_XP_MAX),
          incrementVoiceMinutes: 1,
          ctx,
        }).catch((err) => {
          ctx.logger.warn(
            `Gagal memproses Voice XP untuk ${member.user.tag}`,
            err,
          );
        });
      }
    }
  }
}

export function startVoiceXpTicker(ctx: BotContext): void {
  if (voiceTicker) return;
  voiceTicker = setInterval(() => {
    void processVoiceXpTick(ctx).catch((err) => {
      ctx.logger.error("Error saat menjalankan Voice XP ticker:", err);
    });
  }, VOICE_TICK_INTERVAL_MS);
}

export function stopVoiceXpTicker(): void {
  if (!voiceTicker) return;
  clearInterval(voiceTicker);
  voiceTicker = null;
}

export function buildLeaderboardContainer(options: {
  guild: Guild;
  tab: LeaderboardTab;
  page: number;
  requesterId: string;
  ctx: BotContext;
}): ContainerBuilder {
  const { guild, tab, requesterId, ctx } = options;
  const sorted = getSortedLeaderboard(guild.id, tab);
  const totalPages = Math.max(
    1,
    Math.ceil(sorted.length / LEADERBOARD_PAGE_SIZE),
  );
  const safePage = Math.max(1, Math.min(options.page, totalPages));
  const startIdx = (safePage - 1) * LEADERBOARD_PAGE_SIZE;
  const slice = sorted.slice(startIdx, startIdx + LEADERBOARD_PAGE_SIZE);

  const tabMeta: Record<
    LeaderboardTab,
    { title: string; accent: number; icon: string }
  > = {
    chat: {
      title: "Leaderboard Chat Level",
      accent: CHAT_ACCENT_COLOR,
      icon: ctx.emojis.format("info_user_galaxy", "💬"),
    },
    voice: {
      title: "Leaderboard Voice Level",
      accent: VOICE_ACCENT_COLOR,
      icon: ctx.emojis.format("role_active_galaxy", "🎙️"),
    },
    combined: {
      title: "Leaderboard Gabungan (Chat + Voice)",
      accent: COMBINED_ACCENT_COLOR,
      icon: ctx.emojis.format("booster_galaxy", "⭐"),
    },
  };

  const meta = tabMeta[tab];
  const medals = ["🥇", "🥈", "🥉"];

  const rows =
    slice.length > 0
      ? slice.map((u, idx) => {
          const rank = startIdx + idx + 1;
          const prefix =
            rank <= 3
              ? medals[rank - 1]!
              : `\`#${String(rank).padStart(2, "0")}\``;
          if (tab === "chat") {
            return `${prefix} <@${u.userId}> — **Lv.${u.chatLevel}** • \`${u.chatXp.toLocaleString("id-ID")} XP\` *(${u.totalMessages.toLocaleString("id-ID")} chat)*`;
          }
          if (tab === "voice") {
            return `${prefix} <@${u.userId}> — **Lv.${u.voiceLevel}** • \`${u.voiceXp.toLocaleString("id-ID")} XP\` *(${formatVoiceDuration(u.voiceMinutes)})*`;
          }
          const totalXp = u.chatXp + u.voiceXp;
          return `${prefix} <@${u.userId}> — **Chat Lv.${u.chatLevel}** • **Voice Lv.${u.voiceLevel}** • \`${totalXp.toLocaleString("id-ID")} XP\``;
        })
      : ["*Belum ada data XP pada kategori ini. Mulai ngobrol atau masuk voice channel!*"] ;

  const myRank = getUserRank(guild.id, requesterId, tab);
  const myRec = getUserLevelRecord(guild.id, requesterId);
  const mySummary =
    tab === "chat"
      ? `Posisimu: **#${myRank.rank}** (Chat Lv.${myRec.chatLevel} • ${myRec.chatXp.toLocaleString("id-ID")} XP)`
      : tab === "voice"
        ? `Posisimu: **#${myRank.rank}** (Voice Lv.${myRec.voiceLevel} • ${myRec.voiceXp.toLocaleString("id-ID")} XP • ${formatVoiceDuration(myRec.voiceMinutes)})`
        : `Posisimu: **#${myRank.rank}** (Total ${(myRec.chatXp + myRec.voiceXp).toLocaleString("id-ID")} XP)`;

  const tabRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`${LEVELING_CUSTOM_IDS.LEADERBOARD_BTN}:chat:1`)
      .setLabel("Top Chat")
      .setEmoji(ctx.emojis.forButton("info_user_galaxy", "💬"))
      .setStyle(tab === "chat" ? ButtonStyle.Primary : ButtonStyle.Secondary)
      .setDisabled(tab === "chat"),
    new ButtonBuilder()
      .setCustomId(`${LEVELING_CUSTOM_IDS.LEADERBOARD_BTN}:voice:1`)
      .setLabel("Top Voice")
      .setEmoji(ctx.emojis.forButton("role_active_galaxy", "🎙️"))
      .setStyle(tab === "voice" ? ButtonStyle.Primary : ButtonStyle.Secondary)
      .setDisabled(tab === "voice"),
    new ButtonBuilder()
      .setCustomId(`${LEVELING_CUSTOM_IDS.LEADERBOARD_BTN}:combined:1`)
      .setLabel("Gabungan")
      .setEmoji(ctx.emojis.forButton("booster_galaxy", "⭐"))
      .setStyle(
        tab === "combined" ? ButtonStyle.Primary : ButtonStyle.Secondary,
      )
      .setDisabled(tab === "combined"),
    new ButtonBuilder()
      .setCustomId(
        `${LEVELING_CUSTOM_IDS.LEADERBOARD_BTN}:${tab}:${Math.max(1, safePage - 1)}`,
      )
      .setLabel("◀")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(safePage <= 1),
    new ButtonBuilder()
      .setCustomId(
        `${LEVELING_CUSTOM_IDS.LEADERBOARD_BTN}:${tab}:${Math.min(totalPages, safePage + 1)}`,
      )
      .setLabel("▶")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(safePage >= totalPages),
  );

  return new ContainerBuilder()
    .setAccentColor(meta.accent)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `-# ✦ ${guild.name} • Delastro Leveling`,
          `## ${meta.icon} ${meta.title}`,
        ].join("\n"),
      ),
    )
    .addSeparatorComponents(
      new SeparatorBuilder()
        .setDivider(true)
        .setSpacing(SeparatorSpacingSize.Small),
    )
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(rows.join("\n")))
    .addSeparatorComponents(
      new SeparatorBuilder()
        .setDivider(true)
        .setSpacing(SeparatorSpacingSize.Small),
    )
    .addActionRowComponents(tabRow)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `-# Halaman ${safePage}/${totalPages} • ${mySummary}`,
      ),
    );
}
