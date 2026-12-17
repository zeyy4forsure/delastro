import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  ContainerBuilder,
  type Guild,
  type GuildMember,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags,
  type NewsChannel,
  PermissionFlagsBits,
  SectionBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  type TextChannel,
  TextDisplayBuilder,
  ThumbnailBuilder,
  type User,
} from "discord.js";
import type { BotContext } from "../../core/types.js";
import { GENERAL_WELCOME_EMOJI_1 } from "../welcome/welcome.service.js";
import { renderVerifiedBanner } from "./tagrole-banner.renderer.js";
import {
  type TagRoleGuildData,
  getOrCreateTagRoleData,
  tagRoleStore,
} from "./tagrole.store.js";

export const TAGROLE_CUSTOM_IDS = {
  CLAIM: "tagrole:claim",
  HOWTO: "tagrole:howto",
} as const;

const VERIFIED_BANNER_FILENAME = "delastro-verified-panel.png";
const VERIFIED_ACCENT_COLOR = 0x34d399;
const TAG_ACCENT_COLOR = 0x818cf8;
const ANNOUNCE_COOLDOWN_MS = 24 * 60 * 60 * 1000; // 24 jam per member

export async function initTagRoleStore(): Promise<void> {
  await tagRoleStore.load();
}

export function getTagRoleData(guildId: string): TagRoleGuildData {
  return getOrCreateTagRoleData(guildId);
}

export async function saveTagRoleData(
  guildId: string,
  data: TagRoleGuildData,
): Promise<void> {
  await tagRoleStore.set(guildId, data);
}

export function hasGuildServerTag(user: User, guildId: string): boolean {
  const pg = user.primaryGuild;
  if (!pg) return false;
  return pg.identityEnabled === true && pg.identityGuildId === guildId;
}

export function buildTagThankYouContainer(options: {
  readonly guild: Guild;
  readonly member: GuildMember;
  readonly roleId: string;
  readonly tagText?: string | null;
  readonly ctx: BotContext;
  readonly isPreview?: boolean;
}): ContainerBuilder {
  const { guild, member, roleId, tagText, ctx, isPreview } = options;
  const starEmoji = ctx.emojis.format(GENERAL_WELCOME_EMOJI_1, "✦");
  const tagLabel = tagText ? `\`${tagText}\`` : `**${guild.name}**`;
  const previewSuffix = isPreview ? " *(Preview)*" : "";
  const nowUnix = Math.floor(Date.now() / 1000);

  const section = new SectionBuilder()
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `-# ✦ ${guild.name} • Server Tag Supporter${previewSuffix}`,
          `### ${starEmoji} Terima Kasih Sudah Pakai Server Tag!`,
          `Makasih banyak <@${member.id}> sudah memasang Server Tag ${tagLabel} di profilmu!`,
        ].join("\n"),
      ),
      new TextDisplayBuilder().setContent(
        `Sebagai bentuk apresiasi, kamu otomatis mendapatkan role <@&${roleId}> ✨`,
      ),
    )
    .setThumbnailAccessory(
      new ThumbnailBuilder()
        .setURL(
          member.user.displayAvatarURL({ extension: "png", size: 256 }),
        )
        .setDescription(`Avatar ${member.user.username}`),
    );

  return new ContainerBuilder()
    .setAccentColor(TAG_ACCENT_COLOR)
    .addSectionComponents(section)
    .addSeparatorComponents(
      new SeparatorBuilder()
        .setDivider(true)
        .setSpacing(SeparatorSpacingSize.Small),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `-# Pasang Server Tag ${guild.name} di profilmu untuk otomatis mendapatkan role ini! • <t:${nowUnix}:R>`,
      ),
    );
}

async function resolveAnnounceChannel(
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

export async function sendTagThankYouAnnouncement(options: {
  guild: Guild;
  member: GuildMember;
  roleId: string;
  tagText?: string | null;
  ctx: BotContext;
  isPreview?: boolean;
  overrideChannel?: TextChannel | NewsChannel;
}): Promise<boolean> {
  const { guild, member, roleId, tagText, ctx, isPreview, overrideChannel } =
    options;
  const data = getTagRoleData(guild.id);
  const channel =
    overrideChannel ??
    (await resolveAnnounceChannel(guild, data.announceChannelId));
  if (!channel) return false;

  const container = buildTagThankYouContainer({
    guild,
    member,
    roleId,
    tagText,
    ctx,
    isPreview,
  });

  try {
    await channel.send({
      components: [container],
      flags: MessageFlags.IsComponentsV2,
      allowedMentions: { users: [member.id] },
    });
    return true;
  } catch (error) {
    ctx.logger.error(
      `Gagal mengirim ucapan Server Tag ke #${channel.name}`,
      error,
    );
    return false;
  }
}

export async function evaluateMemberServerTag(
  member: GuildMember,
  ctx: BotContext,
  options: { announce: boolean },
): Promise<"added" | "removed" | "unchanged"> {
  if (member.user.bot) return "unchanged";

  const guild = member.guild;
  const data = tagRoleStore.get(guild.id);
  if (!data || !data.enabled || !data.roleId) return "unchanged";

  const role =
    guild.roles.cache.get(data.roleId) ??
    (await guild.roles.fetch(data.roleId).catch(() => null));
  if (!role) return "unchanged";

  const me = guild.members.me;
  if (
    !me ||
    (!me.permissions.has(PermissionFlagsBits.Administrator) &&
      !me.permissions.has(PermissionFlagsBits.ManageRoles)) ||
    me.roles.highest.comparePositionTo(role) <= 0
  ) {
    return "unchanged";
  }

  const wearingTag = hasGuildServerTag(member.user, guild.id);
  const hasRole = member.roles.cache.has(role.id);

  if (wearingTag && !hasRole) {
    const added = await member.roles
      .add(role.id, `Memakai Server Tag ${guild.name}`)
      .then(() => true)
      .catch((error: unknown) => {
        ctx.logger.warn(
          `Gagal memberikan role Server Tag ke ${member.user.tag}`,
          error,
        );
        return false;
      });

    if (!added) return "unchanged";

    if (options.announce && data.announceChannelId) {
      const lastIso = data.lastAnnouncedAt[member.id];
      const lastMs = lastIso ? new Date(lastIso).getTime() : 0;
      const onCooldown =
        Number.isFinite(lastMs) && Date.now() - lastMs < ANNOUNCE_COOLDOWN_MS;

      if (!onCooldown) {
        const sent = await sendTagThankYouAnnouncement({
          guild,
          member,
          roleId: role.id,
          tagText: member.user.primaryGuild?.tag,
          ctx,
        });
        if (sent) {
          const latest = getTagRoleData(guild.id);
          await saveTagRoleData(guild.id, {
            ...latest,
            lastAnnouncedAt: {
              ...latest.lastAnnouncedAt,
              [member.id]: new Date().toISOString(),
            },
          });
        }
      }
    }

    return "added";
  }

  if (!wearingTag && hasRole && data.autoRemove) {
    const removed = await member.roles
      .remove(role.id, `Melepas Server Tag ${guild.name}`)
      .then(() => true)
      .catch((error: unknown) => {
        ctx.logger.warn(
          `Gagal mencopot role Server Tag dari ${member.user.tag}`,
          error,
        );
        return false;
      });

    return removed ? "removed" : "unchanged";
  }

  return "unchanged";
}

export async function syncAllGuildServerTags(
  guild: Guild,
  ctx: BotContext,
): Promise<{ added: number; removed: number; totalWithTag: number }> {
  await guild.members.fetch().catch(() => null);

  let added = 0;
  let removed = 0;
  let totalWithTag = 0;

  for (const member of guild.members.cache.values()) {
    if (member.user.bot) continue;
    if (hasGuildServerTag(member.user, guild.id)) {
      totalWithTag++;
    }
    const res = await evaluateMemberServerTag(member, ctx, { announce: false });
    if (res === "added") added++;
    else if (res === "removed") removed++;
  }

  return { added, removed, totalWithTag };
}

export function buildVerifiedPanelContainer(options: {
  readonly guild: Guild;
  readonly roleId: string;
  readonly ctx: BotContext;
}): ContainerBuilder {
  const { guild, roleId, ctx } = options;
  const clearEmoji = ctx.emojis.format("mod_clear_galaxy", "✅");
  const starEmoji = ctx.emojis.format(GENERAL_WELCOME_EMOJI_1, "✦");
  const claimBtnEmoji = ctx.emojis.forButton("mod_clear_galaxy", "✅");
  const helpBtnEmoji = ctx.emojis.forButton("ticket_ask_galaxy", "❓");

  return new ContainerBuilder()
    .setAccentColor(VERIFIED_ACCENT_COLOR)
    .addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(
        new MediaGalleryItemBuilder()
          .setURL(`attachment://${VERIFIED_BANNER_FILENAME}`)
          .setDescription(`Verified Member Dashboard — ${guild.name}`),
      ),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `-# ✦ ${guild.name} • Server Tag Verification`,
          `# ${clearEmoji} Dashboard Verifikasi Member`,
          `Dapatkan role <@&${roleId}> secara otomatis cukup dengan memasang **Server Tag** resmi **${guild.name}** di profil Discord-mu!`,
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
          `### ${starEmoji} How to Get Verified?`,
          `\`01\` **Buka Menu Server** — Klik nama **${guild.name}** di pojok kiri atas *(Desktop)* atau tap nama server *(HP)*.`,
          "`02` **Pilih Server Tag** — Masuk ke menu **Server Tag** (atau *Edit Server Profile* → bagian *Server Tag*).",
          `\`03\` **Aktifkan Tag Resmi** — Pilih dan pasang tag resmi **${guild.name}** di profilmu lalu simpan.`,
          `\`04\` **Otomatis Verified!** — Role <@&${roleId}> akan langsung aktif otomatis, atau klik tombol **Cek & Klaim Verified** di bawah untuk klaim instan!`,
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
          `✦ Role <@&${roleId}> tetap aktif selama kamu memakai Server Tag **${guild.name}**.`,
          "✦ Jika kamu melepas atau mengganti ke Server Tag lain, role akan otomatis dicabut.",
        ].join("\n"),
      ),
    )
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(TAGROLE_CUSTOM_IDS.CLAIM)
          .setLabel("Cek & Klaim Verified")
          .setEmoji(claimBtnEmoji)
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId(TAGROLE_CUSTOM_IDS.HOWTO)
          .setLabel("Panduan PC & HP")
          .setEmoji(helpBtnEmoji)
          .setStyle(ButtonStyle.Secondary),
      ),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `-# ${guild.name} Verification • Otomatis terhubung dengan Discord Server Tag`,
      ),
    );
}

export async function sendVerifiedPanel(options: {
  guild: Guild;
  channel: TextChannel | NewsChannel;
  roleId: string;
  ctx: BotContext;
}): Promise<string> {
  const { guild, channel, roleId, ctx } = options;
  const banner = await renderVerifiedBanner();
  const attachment = new AttachmentBuilder(banner, {
    name: VERIFIED_BANNER_FILENAME,
  });
  const container = buildVerifiedPanelContainer({ guild, roleId, ctx });

  const sent = await channel.send({
    components: [container],
    files: [attachment],
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: { parse: [] },
  });

  return sent.id;
}
