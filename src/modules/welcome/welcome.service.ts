import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  ContainerBuilder,
  EmbedBuilder,
  type Guild,
  type GuildMember,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags,
  type NewsChannel,
  type PartialGuildMember,
  PermissionFlagsBits,
  SeparatorBuilder,
  SeparatorSpacingSize,
  type TextChannel,
  TextDisplayBuilder,
} from "discord.js";
import type { EmojiRegistry } from "../../core/emoji-sync.js";
import type { Logger } from "../../core/logger.js";
import {
  formatMemberNumber,
  renderWelcomeBanner,
} from "./welcome-banner.renderer.js";
import {
  type WelcomeGuildConfig,
  type WelcomeQuickLinks,
  welcomeStore,
} from "./welcome.store.js";

export type WelcomeTargetChannel = TextChannel | NewsChannel;
export type WelcomeChannelSource =
  | "slash"
  | "welcome_fallback"
  | "env"
  | "system";

export interface ResolvedWelcomeChannel {
  channel: WelcomeTargetChannel;
  source: WelcomeChannelSource;
}

const WELCOME_ACCENT_COLOR = 0x8fa3ff;
const GOODBYE_ACCENT_COLOR = 0xe85d75;
const GENERAL_EMBED_COLOR = 0xe5e7eb;
const WELCOME_BANNER_FILENAME = "welcome-banner.gif";
const GOODBYE_BANNER_FILENAME = "goodbye-banner.gif";

export const RULES_EMOJI_NAME = "rules_galaxy";
export const ROLES_EMOJI_NAME = "roles_galaxy";
export const GUIDE_WELCOME_EMOJI_NAME = "guide_galaxy";
export const ROLEINFO_WELCOME_EMOJI_NAME = "info_user_galaxy";
export const STATUS_JOIN_EMOJI_NAME = "status_join";
export const STATUS_LEAVE_EMOJI_NAME = "status_leave";
export const INFO_USER_EMOJI_NAME = "info_user_galaxy";
export const INFO_MEMBERS_EMOJI_NAME = "info_members_galaxy";
export const INFO_CALENDAR_EMOJI_NAME = "info_calendar_galaxy";
export const INFO_CLOCK_EMOJI_NAME = "info_clock_galaxy";
export const GENERAL_WELCOME_EMOJI_1 = "general_welcome_1";

const GENERAL_WELCOME_LINES: ReadonlyArray<
  (member: GuildMember, e1: string) => string
> = [
  (m, e1) => `Glad you're here, ${m}! ${e1}`,
  (m, e1) => `Welcome aboard, ${m}! ${e1}`,
  (m, e1) => `So happy to have you here, ${m}! ${e1}`,
];

const WELCOME_QUOTES: ReadonlyArray<(member: GuildMember) => string> = [
  (m) =>
    `Waduh, ${m} mendarat dengan selamat di orbit! Awas ketagihan nongkrong di sini, bro.`,
  (m) =>
    `Satu bintang baru lagi muncul — selamat datang ${m}! Semoga betah bareng warga di sini.`,
  (m) =>
    `Halo ${m}, transmisi diterima! Santai aja, anggap kayak galaksi sendiri.`,
  (m) =>
    `${m} baru aja masuk lintasan! Yuk kenalan dan ramein obrolan bareng teman-teman.`,
];

const GOODBYE_QUOTES: ReadonlyArray<(username: string) => string> = [
  (u) =>
    `**${u}** telah meninggalkan orbit. Semoga perjalanan selanjutnya selalu lancar!`,
  (u) =>
    `Sampai jumpa lagi, **${u}**! Pintu galaksi ini selalu terbuka kalau mau mampir lagi.`,
  (u) =>
    `Transmisi berakhir untuk **${u}**. Terima kasih sudah sempat meramaikan obrolan di sini!`,
];

function pickWelcomeQuote(member: GuildMember): string {
  const index = Math.floor(Math.random() * WELCOME_QUOTES.length);
  return WELCOME_QUOTES[index]!(member);
}

function pickGoodbyeQuote(username: string): string {
  const index = Math.floor(Math.random() * GOODBYE_QUOTES.length);
  return GOODBYE_QUOTES[index]!(username);
}

export async function initWelcomeStore(): Promise<void> {
  await welcomeStore.load();
}

export function getWelcomeGuildConfig(
  guildId: string,
): WelcomeGuildConfig | undefined {
  return welcomeStore.get(guildId);
}

export function isGoodbyeEnabled(guildId: string): boolean {
  const saved = welcomeStore.get(guildId);
  return saved?.goodbyeEnabled !== false;
}

export async function setWelcomeChannelConfig(
  guildId: string,
  channelId: string,
  updatedBy: string,
): Promise<WelcomeGuildConfig> {
  const existing = welcomeStore.get(guildId);
  const record: WelcomeGuildConfig = {
    ...existing,
    channelId,
    updatedBy,
    updatedAt: new Date().toISOString(),
  };
  await welcomeStore.set(guildId, record);
  return record;
}

export async function setGeneralWelcomeChannelConfig(
  guildId: string,
  generalChannelId: string | undefined,
  updatedBy: string,
): Promise<WelcomeGuildConfig> {
  const existing = welcomeStore.get(guildId);
  const record: WelcomeGuildConfig = {
    ...existing,
    generalChannelId,
    updatedBy,
    updatedAt: new Date().toISOString(),
  };
  await welcomeStore.set(guildId, record);
  return record;
}

export async function setGoodbyeChannelConfig(
  guildId: string,
  goodbyeChannelId: string | undefined,
  updatedBy: string,
): Promise<WelcomeGuildConfig> {
  const existing = welcomeStore.get(guildId);
  const record: WelcomeGuildConfig = {
    ...existing,
    goodbyeChannelId,
    updatedBy,
    updatedAt: new Date().toISOString(),
  };
  await welcomeStore.set(guildId, record);
  return record;
}

export async function setGoodbyeEnabledConfig(
  guildId: string,
  enabled: boolean,
  updatedBy: string,
): Promise<WelcomeGuildConfig> {
  const existing = welcomeStore.get(guildId);
  const record: WelcomeGuildConfig = {
    ...existing,
    goodbyeEnabled: enabled,
    updatedBy,
    updatedAt: new Date().toISOString(),
  };
  await welcomeStore.set(guildId, record);
  return record;
}

export async function setWelcomeQuickLinksConfig(
  guildId: string,
  links: WelcomeQuickLinks | undefined,
  updatedBy: string,
): Promise<WelcomeGuildConfig> {
  const existing = welcomeStore.get(guildId);
  const record: WelcomeGuildConfig = {
    ...existing,
    links,
    updatedBy,
    updatedAt: new Date().toISOString(),
  };
  await welcomeStore.set(guildId, record);
  return record;
}

export async function resetWelcomeChannelConfig(
  guildId: string,
): Promise<boolean> {
  return welcomeStore.delete(guildId);
}

export function isSupportedWelcomeChannel(
  channel: unknown,
): channel is WelcomeTargetChannel {
  if (!channel || typeof channel !== "object" || !("type" in channel)) {
    return false;
  }
  const channelType = (channel as { type: ChannelType }).type;
  return (
    channelType === ChannelType.GuildText ||
    channelType === ChannelType.GuildAnnouncement
  );
}

export function hasWelcomeSendPermissions(
  channel: WelcomeTargetChannel,
): boolean {
  const botMember = channel.guild.members.me;
  if (!botMember) return true;

  const perms = channel.permissionsFor(botMember);
  return (
    perms.has(PermissionFlagsBits.ViewChannel) &&
    perms.has(PermissionFlagsBits.SendMessages) &&
    perms.has(PermissionFlagsBits.AttachFiles)
  );
}

export function hasPlainSendPermissions(
  channel: WelcomeTargetChannel,
): boolean {
  const botMember = channel.guild.members.me;
  if (!botMember) return true;

  const perms = channel.permissionsFor(botMember);
  return (
    perms.has(PermissionFlagsBits.ViewChannel) &&
    perms.has(PermissionFlagsBits.SendMessages) &&
    perms.has(PermissionFlagsBits.EmbedLinks)
  );
}

export function buildGeneralWelcomeLine(
  member: GuildMember,
  emojis?: EmojiRegistry,
): string {
  const e1 = emojis?.format(GENERAL_WELCOME_EMOJI_1, "✦") ?? "✦";
  const index = Math.floor(Math.random() * GENERAL_WELCOME_LINES.length);
  return GENERAL_WELCOME_LINES[index]!(member, e1);
}

function formatEnglishList(parts: string[]): string {
  if (parts.length === 0) return "";
  if (parts.length === 1) return parts[0]!;
  if (parts.length === 2) return `${parts[0]} & ${parts[1]}`;
  return `${parts.slice(0, -1).join(", ")}, & ${parts[parts.length - 1]}`;
}

export function buildGeneralWelcomeEmbed(
  member: GuildMember,
  links?: WelcomeQuickLinks,
): EmbedBuilder {
  const { guild, user } = member;
  const formattedCount = formatMemberNumber(guild.memberCount);

  const lines = [
    `Hey ${member}! Glad to have you in **${guild.name}** (member **#${formattedCount}**).`,
    "Make yourself at home and enjoy hanging out with everyone here!",
  ];

  const guideParts: string[] = [];
  if (links?.rulesChannelId) {
    guideParts.push(`check <#${links.rulesChannelId}>`);
  }
  if (links?.rolesChannelId) {
    guideParts.push(`grab your roles in <#${links.rolesChannelId}>`);
  }
  if (links?.aboutChannelId) {
    guideParts.push(`say hi in <#${links.aboutChannelId}>`);
  }

  if (guideParts.length > 0) {
    const joined = formatEnglishList(guideParts);
    const capitalized = joined[0]!.toUpperCase() + joined.slice(1);
    lines.push("", `• ${capitalized}.`);
  }

  return new EmbedBuilder()
    .setColor(GENERAL_EMBED_COLOR)
    .setAuthor({
      name: `${guild.name} ✦ New Member`,
      iconURL: user.displayAvatarURL({ size: 128 }),
    })
    .setDescription(lines.join("\n"))
    .setFooter({
      text: "delastro ✦ every star has its own orbit",
    });
}

function buildChannelUrl(guildId: string, channelId: string): string {
  return `https://discord.com/channels/${guildId}/${channelId}`;
}

export function buildWelcomeContainer(
  member: GuildMember,
  links?: WelcomeQuickLinks,
  emojis?: EmojiRegistry,
): ContainerBuilder {
  const { guild, user } = member;
  const formattedCount = formatMemberNumber(guild.memberCount);
  const joinedUnix = Math.floor((member.joinedTimestamp ?? Date.now()) / 1000);
  const createdUnix = Math.floor(user.createdTimestamp / 1000);
  const nowUnix = Math.floor(Date.now() / 1000);
  const joinStatusEmoji = emojis?.format(STATUS_JOIN_EMOJI_NAME, "🟢") ?? "🟢";
  const userEmoji = emojis?.format(INFO_USER_EMOJI_NAME, "👤") ?? "👤";
  const membersEmoji = emojis?.format(INFO_MEMBERS_EMOJI_NAME, "👥") ?? "👥";
  const calendarEmoji = emojis?.format(INFO_CALENDAR_EMOJI_NAME, "📅") ?? "📅";
  const clockEmoji = emojis?.format(INFO_CLOCK_EMOJI_NAME, "🕒") ?? "🕒";

  const container = new ContainerBuilder()
    .setAccentColor(WELCOME_ACCENT_COLOR)
    .addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(
        new MediaGalleryItemBuilder()
          .setURL(`attachment://${WELCOME_BANNER_FILENAME}`)
          .setDescription(
            `Welcome banner untuk ${user.username} di ${guild.name}`,
          ),
      ),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `-# ${guild.name} • Member Join`,
          "# Selamat Datang!",
          `Halo ${member}, selamat bergabung di **${guild.name}**!`,
          `> ${pickWelcomeQuote(member)}`,
        ].join("\n"),
      ),
    )
    .addSeparatorComponents(
      new SeparatorBuilder()
        .setDivider(true)
        .setSpacing(SeparatorSpacingSize.Small),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `${joinStatusEmoji} **Status**  Member baru bergabung`,
          `${userEmoji} **Username**  ${member}`,
          `${membersEmoji} **Member ke**  **#${formattedCount}**`,
          `${calendarEmoji} **Bergabung**  <t:${joinedUnix}:D>`,
          `${clockEmoji} **Akun dibuat**  <t:${createdUnix}:R>`,
        ].join("\n"),
      ),
    );

  const linkLines: string[] = [];
  const buttons: ButtonBuilder[] = [];

  if (links?.rulesChannelId) {
    const rulesTextEmoji = emojis?.format(RULES_EMOJI_NAME, "🛡️") ?? "🛡️";
    const rulesButtonEmoji = emojis?.forButton(RULES_EMOJI_NAME, "🛡️") ?? "🛡️";
    linkLines.push(`${rulesTextEmoji} Baca aturan di <#${links.rulesChannelId}>`);
    buttons.push(
      new ButtonBuilder()
        .setLabel("Rules")
        .setEmoji(rulesButtonEmoji)
        .setStyle(ButtonStyle.Link)
        .setURL(buildChannelUrl(guild.id, links.rulesChannelId)),
    );
  }

  if (links?.aboutChannelId) {
    linkLines.push(`📘 Kenalan dulu di <#${links.aboutChannelId}>`);
    buttons.push(
      new ButtonBuilder()
        .setLabel("About Us")
        .setEmoji("📘")
        .setStyle(ButtonStyle.Link)
        .setURL(buildChannelUrl(guild.id, links.aboutChannelId)),
    );
  }

  if (links?.rolesChannelId) {
    const rolesTextEmoji = emojis?.format(ROLES_EMOJI_NAME, "💎") ?? "💎";
    const rolesButtonEmoji = emojis?.forButton(ROLES_EMOJI_NAME, "💎") ?? "💎";
    linkLines.push(`${rolesTextEmoji} Ambil role di <#${links.rolesChannelId}>`);
    buttons.push(
      new ButtonBuilder()
        .setLabel("Take Role")
        .setEmoji(rolesButtonEmoji)
        .setStyle(ButtonStyle.Link)
        .setURL(buildChannelUrl(guild.id, links.rolesChannelId)),
    );
  }

  if (links?.guideChannelId) {
    const guideTextEmoji =
      emojis?.format(GUIDE_WELCOME_EMOJI_NAME, "🧭") ?? "🧭";
    const guideButtonEmoji =
      emojis?.forButton(GUIDE_WELCOME_EMOJI_NAME, "🧭") ?? "🧭";
    linkLines.push(
      `${guideTextEmoji} Baca panduan di <#${links.guideChannelId}>`,
    );
    buttons.push(
      new ButtonBuilder()
        .setLabel("Server Guide")
        .setEmoji(guideButtonEmoji)
        .setStyle(ButtonStyle.Link)
        .setURL(buildChannelUrl(guild.id, links.guideChannelId)),
    );
  }

  if (links?.roleInfoChannelId) {
    const roleInfoTextEmoji =
      emojis?.format(ROLEINFO_WELCOME_EMOJI_NAME, "🎭") ?? "🎭";
    const roleInfoButtonEmoji =
      emojis?.forButton(ROLEINFO_WELCOME_EMOJI_NAME, "🎭") ?? "🎭";
    linkLines.push(
      `${roleInfoTextEmoji} Info lengkap role di <#${links.roleInfoChannelId}>`,
    );
    buttons.push(
      new ButtonBuilder()
        .setLabel("Role Info")
        .setEmoji(roleInfoButtonEmoji)
        .setStyle(ButtonStyle.Link)
        .setURL(buildChannelUrl(guild.id, links.roleInfoChannelId)),
    );
  }

  if (linkLines.length > 0) {
    container
      .addSeparatorComponents(
        new SeparatorBuilder()
          .setDivider(true)
          .setSpacing(SeparatorSpacingSize.Small),
      )
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          ["**Mulai dari sini**", "", ...linkLines].join("\n"),
        ),
      );

    if (buttons.length > 0) {
      container.addActionRowComponents(
        new ActionRowBuilder<ButtonBuilder>().addComponents(buttons),
      );
    }
  }

  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(`-# ${guild.name} • <t:${nowUnix}:f>`),
  );

  return container;
}

export function buildGoodbyeContainer(
  member: GuildMember | PartialGuildMember,
  emojis?: EmojiRegistry,
): ContainerBuilder {
  const { guild, user } = member;
  const formattedCount = formatMemberNumber(guild.memberCount);
  const joinedUnix = member.joinedTimestamp
    ? Math.floor(member.joinedTimestamp / 1000)
    : null;
  const nowUnix = Math.floor(Date.now() / 1000);
  const leaveStatusEmoji =
    emojis?.format(STATUS_LEAVE_EMOJI_NAME, "🔴") ?? "🔴";
  const userEmoji = emojis?.format(INFO_USER_EMOJI_NAME, "👤") ?? "👤";
  const membersEmoji = emojis?.format(INFO_MEMBERS_EMOJI_NAME, "👥") ?? "👥";
  const calendarEmoji = emojis?.format(INFO_CALENDAR_EMOJI_NAME, "📅") ?? "📅";
  const clockEmoji = emojis?.format(INFO_CLOCK_EMOJI_NAME, "🕒") ?? "🕒";

  const infoLines = [
    `${leaveStatusEmoji} **Status**  Member keluar dari server`,
    `${userEmoji} **Username**  <@${member.id}> (\`${user.username}\`)`,
    `${membersEmoji} **Sisa Member**  **#${formattedCount}**`,
  ];

  if (joinedUnix) {
    infoLines.push(
      `${calendarEmoji} **Bergabung**  <t:${joinedUnix}:D> (<t:${joinedUnix}:R>)`,
    );
  }
  infoLines.push(`${clockEmoji} **Keluar**  <t:${nowUnix}:R>`);

  return new ContainerBuilder()
    .setAccentColor(GOODBYE_ACCENT_COLOR)
    .addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(
        new MediaGalleryItemBuilder()
          .setURL(`attachment://${GOODBYE_BANNER_FILENAME}`)
          .setDescription(
            `Goodbye banner untuk ${user.username} dari ${guild.name}`,
          ),
      ),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `-# ${guild.name} • Member Leave`,
          "# Sampai Jumpa!",
          `Selamat tinggal <@${member.id}>, terima kasih sudah pernah menjadi bagian dari **${guild.name}**.`,
          `> ${pickGoodbyeQuote(user.username)}`,
        ].join("\n"),
      ),
    )
    .addSeparatorComponents(
      new SeparatorBuilder()
        .setDivider(true)
        .setSpacing(SeparatorSpacingSize.Small),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(infoLines.join("\n")),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`-# ${guild.name} • <t:${nowUnix}:f>`),
    );
}

async function fetchSupportedChannel(
  guild: Guild,
  channelId: string,
): Promise<WelcomeTargetChannel | null> {
  const cached = guild.channels.cache.get(channelId);
  if (isSupportedWelcomeChannel(cached)) {
    return cached;
  }

  const channel = await guild.channels.fetch(channelId).catch(() => null);
  return isSupportedWelcomeChannel(channel) ? channel : null;
}

export async function resolveWelcomeChannel(
  guild: Guild,
  logger: Logger,
  defaultChannelId?: string,
): Promise<ResolvedWelcomeChannel | null> {
  const saved = welcomeStore.get(guild.id);
  if (saved?.channelId) {
    const channel = await fetchSupportedChannel(guild, saved.channelId);
    if (channel) {
      return { channel, source: "slash" };
    }
    logger.warn(
      `Channel welcome tersimpan (${saved.channelId}) di server "${guild.name}" tidak ditemukan lagi.`,
    );
  }

  if (defaultChannelId) {
    const channel = await fetchSupportedChannel(guild, defaultChannelId);
    if (channel) {
      return { channel, source: "env" };
    }
    logger.warn(
      `WELCOME_CHANNEL_ID (${defaultChannelId}) tidak ditemukan atau bukan text channel di server "${guild.name}".`,
    );
  }

  const systemChannel = guild.systemChannel;
  if (isSupportedWelcomeChannel(systemChannel)) {
    return { channel: systemChannel, source: "system" };
  }

  return null;
}

export async function resolveGoodbyeChannel(
  guild: Guild,
  logger: Logger,
  defaultChannelId?: string,
): Promise<ResolvedWelcomeChannel | null> {
  const saved = welcomeStore.get(guild.id);
  if (saved?.goodbyeChannelId) {
    const channel = await fetchSupportedChannel(guild, saved.goodbyeChannelId);
    if (channel) {
      return { channel, source: "slash" };
    }
    logger.warn(
      `Channel goodbye tersimpan (${saved.goodbyeChannelId}) di server "${guild.name}" tidak ditemukan lagi.`,
    );
  }

  const welcomeFallback = await resolveWelcomeChannel(
    guild,
    logger,
    defaultChannelId,
  );
  if (welcomeFallback) {
    return {
      channel: welcomeFallback.channel,
      source:
        welcomeFallback.source === "slash"
          ? "welcome_fallback"
          : welcomeFallback.source,
    };
  }

  return null;
}

export async function sendWelcomeMessage(
  member: GuildMember,
  logger: Logger,
  defaultChannelId?: string,
  emojis?: EmojiRegistry,
): Promise<ResolvedWelcomeChannel | null> {
  const resolved = await resolveWelcomeChannel(
    member.guild,
    logger,
    defaultChannelId,
  );

  if (!resolved) {
    logger.warn(
      `Tidak ada channel welcome untuk server "${member.guild.name}". Gunakan /welcome set-channel untuk mengatur channel.`,
    );
    return null;
  }

  const savedConfig = welcomeStore.get(member.guild.id);

  const bannerBuffer = await renderWelcomeBanner({
    serverName: member.guild.name,
    username: member.user.username,
    avatarUrl: member.user.displayAvatarURL({ extension: "png", size: 256 }),
    memberCount: member.guild.memberCount,
    mode: "welcome",
  });

  const attachment = new AttachmentBuilder(bannerBuffer, {
    name: WELCOME_BANNER_FILENAME,
  });

  const container = buildWelcomeContainer(member, savedConfig?.links, emojis);

  await resolved.channel.send({
    components: [container],
    files: [attachment],
    flags: MessageFlags.IsComponentsV2,
  });

  return resolved;
}

export async function sendGeneralWelcomeMessage(
  member: GuildMember,
  logger: Logger,
  emojis?: EmojiRegistry,
): Promise<WelcomeTargetChannel | null> {
  const generalChannelId = welcomeStore.get(member.guild.id)?.generalChannelId;
  if (!generalChannelId) {
    return null;
  }

  const channel = await fetchSupportedChannel(member.guild, generalChannelId);
  if (!channel) {
    logger.warn(
      `Channel general welcome tersimpan (${generalChannelId}) di server "${member.guild.name}" tidak ditemukan lagi.`,
    );
    return null;
  }

  const savedConfig = welcomeStore.get(member.guild.id);
  const line = buildGeneralWelcomeLine(member, emojis);
  const embed = buildGeneralWelcomeEmbed(member, savedConfig?.links);

  await channel.send({
    content: line,
    embeds: [embed],
  });
  return channel;
}

export async function sendGoodbyeMessage(
  member: GuildMember | PartialGuildMember,
  logger: Logger,
  defaultChannelId?: string,
  emojis?: EmojiRegistry,
): Promise<ResolvedWelcomeChannel | null> {
  const resolved = await resolveGoodbyeChannel(
    member.guild,
    logger,
    defaultChannelId,
  );

  if (!resolved) {
    logger.warn(
      `Tidak ada channel goodbye untuk server "${member.guild.name}". Gunakan /goodbye set-channel atau /welcome set-channel.`,
    );
    return null;
  }

  const bannerBuffer = await renderWelcomeBanner({
    serverName: member.guild.name,
    username: member.user.username,
    avatarUrl: member.user.displayAvatarURL({ extension: "png", size: 256 }),
    memberCount: member.guild.memberCount,
    mode: "goodbye",
  });

  const attachment = new AttachmentBuilder(bannerBuffer, {
    name: GOODBYE_BANNER_FILENAME,
  });

  const container = buildGoodbyeContainer(member, emojis);

  await resolved.channel.send({
    components: [container],
    files: [attachment],
    flags: MessageFlags.IsComponentsV2,
  });

  return resolved;
}
