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
  SeparatorBuilder,
  SeparatorSpacingSize,
  type TextChannel,
  TextDisplayBuilder,
} from "discord.js";
import type { BotContext } from "../../core/types.js";
import { GENERAL_WELCOME_EMOJI_1 } from "../welcome/welcome.service.js";
import { renderDonationBanner } from "./donation-banner.renderer.js";
import {
  type DonationGuildConfig,
  type DonationGuildData,
  type DonationRecord,
  type DonationTier,
  donationsStore,
  getOrCreateDonationGuildData,
} from "./donations.store.js";

const DONATION_ACCENT_COLOR = 0xa855f7;
const MAX_HISTORY = 300;
const MAX_PROCESSED_IDS = 500;

export async function initDonationsStore(): Promise<void> {
  await donationsStore.load();
}

export function getDonationGuildData(guildId: string): DonationGuildData {
  return getOrCreateDonationGuildData(guildId);
}

export async function saveDonationGuildConfig(
  guildId: string,
  config: DonationGuildConfig,
): Promise<void> {
  const data = getOrCreateDonationGuildData(guildId);
  await donationsStore.set(guildId, { ...data, config });
}

export function formatRupiah(amount: number): string {
  const rounded = Math.max(0, Math.round(amount));
  return `Rp ${rounded.toLocaleString("id-ID")}`;
}

export function resolveMatchingTier(
  tiers: DonationTier[],
  amount: number,
): DonationTier | undefined {
  const sorted = [...tiers].sort((a, b) => b.minAmount - a.minAmount);
  return sorted.find((t) => amount >= t.minAmount);
}

/**
 * Mencocokkan nama donatur Saweria (misal "mitsuko_yuki", "@mitsuko_yuki", atau ID Discord)
 * ke member Discord di server agar bisa menampilkan avatar & mention otomatis.
 */
export async function findMemberForDonation(
  guild: Guild,
  rawName: string,
  messageText?: string,
): Promise<GuildMember | null> {
  if (guild.members.cache.size < guild.memberCount) {
    await guild.members.fetch().catch(() => null);
  }

  // 1. Cek apakah ada ID Discord (17–20 digit) di nama atau pesan
  const idMatch =
    /(?:<@!?)?(\d{17,20})>?/.exec(rawName) ??
    /(?:<@!?)?(\d{17,20})>?/.exec(messageText ?? "");
  if (idMatch?.[1]) {
    const byId =
      guild.members.cache.get(idMatch[1]) ??
      (await guild.members.fetch(idMatch[1]).catch(() => null));
    if (byId && !byId.user.bot) return byId;
  }

  // 2. Cek kecocokan username / globalName / displayName (case-insensitive)
  const cleaned = rawName.trim().replace(/^@/, "").toLowerCase();
  if (!cleaned) return null;

  for (const member of guild.members.cache.values()) {
    if (member.user.bot) continue;
    if (member.user.username.toLowerCase() === cleaned) return member;
  }

  for (const member of guild.members.cache.values()) {
    if (member.user.bot) continue;
    if (
      member.displayName.toLowerCase() === cleaned ||
      member.user.globalName?.toLowerCase() === cleaned
    ) {
      return member;
    }
  }

  return null;
}

async function resolveAnnounceChannel(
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

export interface ProcessDonationInput {
  readonly guild: Guild;
  readonly ctx: BotContext;
  readonly donationId: string;
  readonly donorName: string;
  readonly amount: number;
  readonly message: string;
  readonly source: "saweria" | "manual";
  readonly explicitMember?: GuildMember | null;
  readonly isPreview?: boolean;
  readonly createdAt?: string;
}

export async function processDonation(
  input: ProcessDonationInput,
): Promise<{
  announced: boolean;
  duplicate?: boolean;
  matchedMember?: GuildMember | null;
  tier?: DonationTier;
}> {
  const { guild, ctx, donationId, amount, source, isPreview } = input;
  const data = getOrCreateDonationGuildData(guild.id);
  const config = data.config;

  if (!isPreview && data.processedIds.includes(donationId)) {
    return { announced: false, duplicate: true };
  }

  const matchedMember =
    input.explicitMember !== undefined
      ? input.explicitMember
      : await findMemberForDonation(guild, input.donorName, input.message);

  const tier = resolveMatchingTier(config.tiers, amount);

  // Berikan role tier otomatis jika member cocok & role valid (bukan preview)
  if (!isPreview && matchedMember && tier) {
    const role =
      guild.roles.cache.get(tier.roleId) ??
      (await guild.roles.fetch(tier.roleId).catch(() => null));
    const me = guild.members.me;
    if (
      role &&
      me &&
      (me.permissions.has(PermissionFlagsBits.Administrator) ||
        me.permissions.has(PermissionFlagsBits.ManageRoles)) &&
      me.roles.highest.comparePositionTo(role) > 0 &&
      !matchedMember.roles.cache.has(role.id)
    ) {
      await matchedMember.roles
        .add(role.id, `Saweria Donation Tier: ${tier.label}`)
        .catch((err: unknown) => {
          ctx.logger.warn(
            `Gagal memberikan role donasi ${role.name} ke ${matchedMember.user.tag}`,
            err,
          );
        });
    }
  }

  const createdAt = input.createdAt ?? new Date().toISOString();
  const createdUnix = Math.floor(new Date(createdAt).getTime() / 1000);
  const cleanMessage = input.message.trim();
  const amountFormatted = formatRupiah(amount);

  // Simpan ke riwayat + agregat leaderboard (kecuali mode preview)
  if (!isPreview) {
    const donorKey = matchedMember
      ? `user:${matchedMember.id}`
      : `name:${input.donorName.trim().toLowerCase() || "anonymous"}`;

    const displayName = matchedMember
      ? matchedMember.displayName
      : input.donorName.trim() || "Donatur Anonim";

    const existingAgg = data.donors[donorKey];
    const nextAgg = {
      key: donorKey,
      userId: matchedMember?.id ?? existingAgg?.userId,
      displayName,
      totalAmount: (existingAgg?.totalAmount ?? 0) + amount,
      donationCount: (existingAgg?.donationCount ?? 0) + 1,
      lastDonationAt: createdAt,
    };

    const record: DonationRecord = {
      id: donationId,
      donorKey,
      userId: matchedMember?.id,
      donorName: displayName,
      amount,
      message: cleanMessage,
      source,
      tierLabel: tier?.label,
      createdAt,
    };

    const nextProcessed = [...data.processedIds, donationId].slice(
      -MAX_PROCESSED_IDS,
    );
    const nextHistory = [...data.history, record].slice(-MAX_HISTORY);

    await donationsStore.set(guild.id, {
      ...data,
      processedIds: nextProcessed,
      donors: { ...data.donors, [donorKey]: nextAgg },
      history: nextHistory,
    });
  }

  const channel = await resolveAnnounceChannel(
    guild,
    config.announceChannelId,
  );
  if (!channel) {
    return { announced: false, matchedMember, tier };
  }

  // Render cosmic sender profile banner
  const bannerName = matchedMember
    ? `@${matchedMember.user.username}`
    : input.donorName.trim() || "Supporter";
  const bannerBuf = await renderDonationBanner({
    donorDisplayName: bannerName,
    amountFormatted,
    avatarUrl: matchedMember?.user.displayAvatarURL({
      extension: "png",
      size: 256,
    }),
    badgeLabel:
      source === "saweria" ? "SAWERIA DONATION" : "COMMUNITY DONATION",
  });
  const bannerFilename = `delastro-donation-${donationId.replace(/[^a-zA-Z0-9_-]/g, "")}.png`;
  const attachment = new AttachmentBuilder(bannerBuf, { name: bannerFilename });

  const crownEmoji = ctx.emojis.format("staff_owner_galaxy", "👑");
  const donateEmoji = ctx.emojis.format("ticket_donasi_galaxy", "💜");
  const donateBtnEmoji = ctx.emojis.forButton("ticket_donasi_galaxy", "💝");
  const starEmoji = ctx.emojis.format(GENERAL_WELCOME_EMOJI_1, "✨");

  const donorHeading = matchedMember
    ? `<@${matchedMember.id}> (\`@${matchedMember.user.username}\`)`
    : `**${input.donorName.trim() || "Donatur Anonim"}**`;

  const previewTag = isPreview ? " *(Preview)*" : "";

  const detailLines: string[] = [];
  if (tier) {
    detailLines.push(
      `✦ **Role & Tier:** <@&${tier.roleId}> • **${tier.label}**`,
    );
  }
  if (cleanMessage) {
    detailLines.push(
      `✦ **Pesan:** *"${cleanMessage.replace(/\r?\n/g, " ")}"*`,
    );
  }
  detailLines.push(
    `✦ **Waktu:** <t:${createdUnix}:R> (<t:${createdUnix}:t>)`,
  );

  const container = new ContainerBuilder()
    .setAccentColor(DONATION_ACCENT_COLOR)
    .addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(
        new MediaGalleryItemBuilder()
          .setURL(`attachment://${bannerFilename}`)
          .setDescription(`Starlight Donation Banner — ${bannerName}`),
      ),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `-# ${crownEmoji} ${guild.name.toUpperCase()} • STARLIGHT DONATION${previewTag}`,
          `## ${donateEmoji} ${amountFormatted} — ${donorHeading}`,
          `> ${starEmoji} *Terima kasih banyak sudah donate & mendukung perkembangan **${guild.name}**! Semoga rezekinya dilancarkan selalu!*`,
        ].join("\n"),
      ),
    )
    .addSeparatorComponents(
      new SeparatorBuilder()
        .setDivider(true)
        .setSpacing(SeparatorSpacingSize.Small),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(detailLines.join("\n")),
    );

  // Footer CTA + tombol Saweria (jika dikonfigurasi)
  const footerParts: string[] = [];
  if (config.pingRoleId) footerParts.push(`<@&${config.pingRoleId}>`);
  if (config.infoChannelId) {
    footerParts.push(`Cek benefit & cara donasi di <#${config.infoChannelId}>`);
  }

  if (footerParts.length > 0 || config.saweriaUrl) {
    container.addSeparatorComponents(
      new SeparatorBuilder()
        .setDivider(true)
        .setSpacing(SeparatorSpacingSize.Small),
    );
  }

  if (footerParts.length > 0) {
    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(footerParts.join(" • ")),
    );
  }

  if (config.saweriaUrl) {
    container.addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setLabel("Donasi via Saweria")
          .setEmoji(donateBtnEmoji)
          .setStyle(ButtonStyle.Link)
          .setURL(config.saweriaUrl),
      ),
    );
  }

  const allowedUsers = matchedMember ? [matchedMember.id] : [];
  const allowedRoles =
    !isPreview && config.pingRoleId ? [config.pingRoleId] : [];

  try {
    const sent = await channel.send({
      components: [container],
      files: [attachment],
      flags: MessageFlags.IsComponentsV2,
      allowedMentions: {
        users: allowedUsers,
        roles: allowedRoles,
      },
    });

    // Buat thread ucapan terima kasih otomatis di bawah pengumuman (khusus TextChannel)
    if (
      config.autoThread &&
      !isPreview &&
      channel.type === ChannelType.GuildText
    ) {
      const shortName = (
        matchedMember?.displayName ??
        input.donorName.trim() ??
        "Supporter"
      ).slice(0, 60);
      await sent
        .startThread({
          name: `💬 Makasih untuk ${shortName}!`,
          autoArchiveDuration: 1440,
          reason: "Thread apresiasi donatur Delastro",
        })
        .catch(() => null);
    }

    return { announced: true, matchedMember, tier };
  } catch (error) {
    ctx.logger.error(
      `Gagal mengirim pengumuman donasi ke #${channel.name}`,
      error,
    );
    return { announced: false, matchedMember, tier };
  }
}
