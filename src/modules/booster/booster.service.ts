import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  ContainerBuilder,
  DiscordAPIError,
  type Guild,
  GuildFeature,
  type GuildMember,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags,
  type NewsChannel,
  PermissionFlagsBits,
  type Role,
  SeparatorBuilder,
  SeparatorSpacingSize,
  type TextChannel,
  TextDisplayBuilder,
} from "discord.js";
import type { EmojiRegistry } from "../../core/emoji-sync.js";
import type { Logger } from "../../core/logger.js";
import {
  INFO_CLOCK_EMOJI_NAME,
  INFO_MEMBERS_EMOJI_NAME,
  INFO_USER_EMOJI_NAME,
} from "../welcome/welcome.service.js";
import {
  renderBoostAnnouncementBanner,
  renderBoosterBanner,
} from "./booster-banner.renderer.js";
import {
  BOOSTER_CUSTOM_IDS,
  BOOSTER_DELETE_EMOJI_NAME,
  BOOSTER_EMOJI_NAME,
  BOOSTER_ICON_EMOJI_NAME,
  BOOSTER_SHARE_EMOJI_NAME,
  BOOSTER_STATUS_EMOJI_NAME,
  DEFAULT_MAX_SHARE_FRIENDS,
} from "./booster.constants.js";
import {
  type BoosterGuildConfig,
  type BoosterRoleRecord,
  boosterStore,
  getOrCreateGuildBoosterData,
} from "./booster.store.js";

const BOOSTER_BANNER_FILENAME = "delastro-booster-panel.png";
const BOOST_ANNOUNCE_BANNER_FILENAME = "delastro-boost-announce.png";
const BOOSTER_ACCENT_COLOR = 0xf472b6;

const BOOST_QUOTES: ReadonlyArray<(member: GuildMember) => string> = [
  (m) =>
    `Energi Nitro baru dari ${m} baru saja menyalakan orbit! Makasih banyak sudah bikin galaksi ini makin bersinar ✨`,
  (m) =>
    `Boost diterima dari ${m}! Terima kasih sudah mendukung perkembangan komunitas kita — kamu keren banget ✦`,
  (m) =>
    `Satu lagi bintang pendorong di Delastro! Makasih ${m}, jangan lupa klaim custom role pribadimu di panel booster ya!`,
];

function pickBoostQuote(member: GuildMember): string {
  const idx = Math.floor(Math.random() * BOOST_QUOTES.length);
  return BOOST_QUOTES[idx]!(member);
}

export async function initBoosterStore(): Promise<void> {
  await boosterStore.load();
}

export function getBoosterGuildConfig(
  guildId: string,
): BoosterGuildConfig | undefined {
  return boosterStore.get(guildId)?.config;
}

export async function saveBoosterGuildConfig(
  guildId: string,
  config: BoosterGuildConfig,
): Promise<void> {
  const data = getOrCreateGuildBoosterData(guildId);
  await boosterStore.set(guildId, { ...data, config });
}

export function getMemberBoosterRecord(
  guildId: string,
  userId: string,
): BoosterRoleRecord | undefined {
  return boosterStore.get(guildId)?.roles[userId];
}

export function getAllBoosterRecords(guildId: string): BoosterRoleRecord[] {
  const data = boosterStore.get(guildId);
  return data ? Object.values(data.roles) : [];
}

export function isBoosterEligible(
  member: GuildMember,
  config?: BoosterGuildConfig,
): boolean {
  if (member.premiumSince !== null) return true;
  if (member.permissions.has(PermissionFlagsBits.Administrator)) return true;

  const extra = config?.extraAllowedRoleIds ?? [];
  return extra.some((roleId) => member.roles.cache.has(roleId));
}

export function normalizeHexColor(
  raw: string,
): { hex: string; num: number } | null {
  const cleaned = raw.trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) return null;
  const hex = `#${cleaned.toLowerCase()}`;
  return { hex, num: Number.parseInt(cleaned, 16) };
}

async function resolveExistingCustomRole(
  guild: Guild,
  record?: BoosterRoleRecord,
): Promise<Role | null> {
  if (!record) return null;
  return (
    guild.roles.cache.get(record.roleId) ??
    (await guild.roles.fetch(record.roleId).catch(() => null))
  );
}

export function getBoosterMaxShareFriends(config?: BoosterGuildConfig): number {
  return config?.maxShareFriends ?? DEFAULT_MAX_SHARE_FRIENDS;
}

export function buildBoosterPanelContainer(
  guildName: string,
  emojis?: EmojiRegistry,
  maxShareFriends = DEFAULT_MAX_SHARE_FRIENDS,
): ContainerBuilder {
  const boostEmoji = emojis?.format(BOOSTER_EMOJI_NAME, "💎") ?? "💎";
  const boostBtnEmoji = emojis?.forButton(BOOSTER_EMOJI_NAME, "✨") ?? "✨";
  const iconBtnEmoji = emojis?.forButton(BOOSTER_ICON_EMOJI_NAME, "🖼️") ?? "🖼️";
  const shareBtnEmoji = emojis?.forButton(BOOSTER_SHARE_EMOJI_NAME, "👥") ?? "👥";
  const statusBtnEmoji = emojis?.forButton(BOOSTER_STATUS_EMOJI_NAME, "ℹ️") ?? "ℹ️";
  const deleteBtnEmoji = emojis?.forButton(BOOSTER_DELETE_EMOJI_NAME, "🗑️") ?? "🗑️";

  const iconEmojiInline = emojis?.format(BOOSTER_ICON_EMOJI_NAME, "🖼️") ?? "🖼️";
  const shareEmojiInline = emojis?.format(BOOSTER_SHARE_EMOJI_NAME, "👥") ?? "👥";
  const statusEmojiInline = emojis?.format(BOOSTER_STATUS_EMOJI_NAME, "ℹ️") ?? "ℹ️";
  const deleteEmojiInline = emojis?.format(BOOSTER_DELETE_EMOJI_NAME, "🗑️") ?? "🗑️";

  const buttonsRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(BOOSTER_CUSTOM_IDS.EDIT_BUTTON)
      .setLabel("Buat / Edit Role")
      .setEmoji(boostBtnEmoji)
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(BOOSTER_CUSTOM_IDS.ICON_BUTTON)
      .setLabel("Atur Icon")
      .setEmoji(iconBtnEmoji)
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(BOOSTER_CUSTOM_IDS.SHARE_BUTTON)
      .setLabel("Share ke Teman")
      .setEmoji(shareBtnEmoji)
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(BOOSTER_CUSTOM_IDS.STATUS_BUTTON)
      .setLabel("Cek Status")
      .setEmoji(statusBtnEmoji)
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(BOOSTER_CUSTOM_IDS.DELETE_BUTTON)
      .setLabel("Hapus Role")
      .setEmoji(deleteBtnEmoji)
      .setStyle(ButtonStyle.Danger),
  );

  const featureLines = [
    `${boostEmoji} **Buat / Edit Role** — Atur nama, warna utama (\`#f472b6\`), & **warna ke-2 / gradasi** *(opsional)*`,
    `${iconEmojiInline} **Atur Icon** — Pasang ikon gambar khusus *(jika server Boost Level 2+)*`,
    `${shareEmojiInline} **Share ke Teman** — Bagikan custom role-mu hingga **${maxShareFriends} teman** pilihan`,
    `${statusEmojiInline} **Cek Status** — Lihat detail warna, ikon, & daftar teman penerima role-mu`,
    `${deleteEmojiInline} **Hapus Role** — Hapus custom role pribadimu kapan saja`,
  ];

  return new ContainerBuilder()
    .setAccentColor(BOOSTER_ACCENT_COLOR)
    .addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(
        new MediaGalleryItemBuilder()
          .setURL(`attachment://${BOOSTER_BANNER_FILENAME}`)
          .setDescription("Delastro Server Booster — Custom Role Perks"),
      ),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `## ${boostEmoji} Delastro Booster Role Panel`,
          "Terima kasih telah mendukung **Delastro** dengan Server Boost! ✦",
          "Setiap **Server Booster aktif** berhak memiliki **1 custom role pribadi** yang bisa diatur & dibagikan langsung lewat tombol di bawah.",
        ].join("\n"),
      ),
    )
    .addSeparatorComponents(
      new SeparatorBuilder()
        .setDivider(true)
        .setSpacing(SeparatorSpacingSize.Small),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(featureLines.join("\n")),
    )
    .addSeparatorComponents(
      new SeparatorBuilder()
        .setDivider(true)
        .setSpacing(SeparatorSpacingSize.Small),
    )
    .addActionRowComponents(buttonsRow)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `-# ${guildName} Booster Perks • Custom role & share teman otomatis dibersihkan jika masa boost berakhir`,
      ),
    );
}

export async function sendBoosterPanel(
  channel: TextChannel | NewsChannel,
  emojis?: EmojiRegistry,
): Promise<void> {
  const data = getOrCreateGuildBoosterData(channel.guild.id);
  const maxShare = getBoosterMaxShareFriends(data.config);
  const bannerBuffer = await renderBoosterBanner();
  const attachment = new AttachmentBuilder(bannerBuffer, {
    name: BOOSTER_BANNER_FILENAME,
  });
  const container = buildBoosterPanelContainer(
    channel.guild.name,
    emojis,
    maxShare,
  );

  await channel.send({
    components: [container],
    files: [attachment],
    flags: MessageFlags.IsComponentsV2,
  });

  // Remember panel channel so Boost Announcement can include a direct CTA link button
  data.config = {
    ...data.config,
    panelChannelId: channel.id,
    updatedBy: data.config?.updatedBy ?? channel.client.user.id,
    updatedAt: new Date().toISOString(),
  };
  await boosterStore.set(channel.guild.id, data);
}

export function buildBoostAnnouncementContainer(
  member: GuildMember,
  panelChannelId: string | undefined,
  emojis?: EmojiRegistry,
): ContainerBuilder {
  const { guild, user } = member;
  const boostEmoji = emojis?.format(BOOSTER_EMOJI_NAME, "💎") ?? "💎";
  const boostBtnEmoji = emojis?.forButton(BOOSTER_EMOJI_NAME, "✨") ?? "✨";
  const userEmoji = emojis?.format(INFO_USER_EMOJI_NAME, "👤") ?? "👤";
  const membersEmoji = emojis?.format(INFO_MEMBERS_EMOJI_NAME, "👥") ?? "👥";
  const clockEmoji = emojis?.format(INFO_CLOCK_EMOJI_NAME, "🕒") ?? "🕒";
  const boostCount = guild.premiumSubscriptionCount ?? 0;
  const boostTier = guild.premiumTier;
  const nowUnix = Math.floor(Date.now() / 1000);

  const container = new ContainerBuilder()
    .setAccentColor(BOOSTER_ACCENT_COLOR)
    .addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(
        new MediaGalleryItemBuilder()
          .setURL(`attachment://${BOOST_ANNOUNCE_BANNER_FILENAME}`)
          .setDescription(`Server Boost Announcement untuk ${user.username}`),
      ),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `-# ${guild.name} • Server Boost`,
          `# ${boostEmoji} Terima Kasih Atas Boost-nya!`,
          `Halo ${member}, terima kasih banyak telah nge-boost **${guild.name}**!`,
          `> ${pickBoostQuote(member)}`,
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
          `${boostEmoji} **Status**  Server Booster Aktif`,
          `${userEmoji} **Booster**  ${member}`,
          `${membersEmoji} **Total Boosts**  **${boostCount} Boosts** *(Level ${boostTier})*`,
          `${clockEmoji} **Waktu**  <t:${nowUnix}:R>`,
        ].join("\n"),
      ),
    );

  if (panelChannelId) {
    container
      .addSeparatorComponents(
        new SeparatorBuilder()
          .setDivider(true)
          .setSpacing(SeparatorSpacingSize.Small),
      )
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          `Kamu sekarang bisa membuat **custom role pribadi** (nama, 1–2 warna gradasi, & icon) di <#${panelChannelId}>!`,
        ),
      )
      .addActionRowComponents(
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder()
            .setLabel("Klaim Custom Role")
            .setEmoji(boostBtnEmoji)
            .setStyle(ButtonStyle.Link)
            .setURL(
              `https://discord.com/channels/${guild.id}/${panelChannelId}`,
            ),
        ),
      );
  }

  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(`-# ${guild.name} • <t:${nowUnix}:f>`),
  );

  return container;
}

export async function sendBoostAnnouncement(options: {
  member: GuildMember;
  logger: Logger;
  emojis?: EmojiRegistry;
  overrideChannel?: TextChannel | NewsChannel;
}): Promise<TextChannel | NewsChannel | null> {
  const { member, logger, emojis, overrideChannel } = options;
  const config = getBoosterGuildConfig(member.guild.id);
  const targetChannelId = overrideChannel?.id ?? config?.announceChannelId;

  if (!targetChannelId) {
    return null;
  }

  const channel =
    overrideChannel ??
    member.guild.channels.cache.get(targetChannelId) ??
    (await member.guild.channels.fetch(targetChannelId).catch(() => null));

  if (
    !channel ||
    (channel.type !== ChannelType.GuildText &&
      channel.type !== ChannelType.GuildAnnouncement)
  ) {
    logger.warn(
      `Channel boost announcement (${targetChannelId}) tidak ditemukan atau bukan text/announcement channel.`,
    );
    return null;
  }

  const bannerBuffer = await renderBoostAnnouncementBanner({
    username: member.user.username,
    avatarUrl: member.user.displayAvatarURL({ extension: "png", size: 256 }),
    boostCount: member.guild.premiumSubscriptionCount ?? 0,
    boostTier: member.guild.premiumTier,
  });

  const attachment = new AttachmentBuilder(bannerBuffer, {
    name: BOOST_ANNOUNCE_BANNER_FILENAME,
  });

  const container = buildBoostAnnouncementContainer(
    member,
    config?.panelChannelId,
    emojis,
  );

  await channel.send({
    components: [container],
    files: [attachment],
    flags: MessageFlags.IsComponentsV2,
  });

  return channel;
}

export async function upsertBoosterRole(options: {
  guild: Guild;
  member: GuildMember;
  name: string;
  colorInput: string;
  secondaryColorInput?: string;
  logger: Logger;
}): Promise<
  | {
      ok: true;
      role: Role;
      created: boolean;
      colorHex: string;
      secondaryColorHex?: string;
      gradientFallback?: boolean;
    }
  | { ok: false; reason: string }
> {
  const { guild, member, logger } = options;
  const data = getOrCreateGuildBoosterData(guild.id);

  if (!isBoosterEligible(member, data.config)) {
    return {
      ok: false,
      reason:
        "Fitur ini khusus untuk **Server Booster aktif** di server ini. Boost server dulu untuk membuka akses custom role!",
    };
  }

  const botMember = guild.members.me;
  if (!botMember?.permissions.has(PermissionFlagsBits.ManageRoles)) {
    return {
      ok: false,
      reason: "Bot tidak memiliki izin **Manage Roles** di server ini.",
    };
  }

  const cleanName = options.name.trim().slice(0, 64);
  if (cleanName.length < 2) {
    return {
      ok: false,
      reason: "Nama role minimal 2 karakter.",
    };
  }

  const parsedPrimary = normalizeHexColor(options.colorInput || "#f472b6");
  if (!parsedPrimary) {
    return {
      ok: false,
      reason:
        "Kode **Warna Utama** tidak valid. Gunakan format 6 digit hex seperti `#f472b6` atau `#8fa3ff`.",
    };
  }

  const rawSecondary = options.secondaryColorInput?.trim() ?? "";
  let parsedSecondary: { hex: string; num: number } | null = null;
  if (rawSecondary) {
    parsedSecondary = normalizeHexColor(rawSecondary);
    if (!parsedSecondary) {
      return {
        ok: false,
        reason:
          "Kode **Warna Kedua (Gradasi)** tidak valid. Gunakan format 6 digit hex seperti `#c084fc`, atau kosongkan untuk 1 warna solid.",
      };
    }
  }

  const existingRecord = data.roles[member.id];
  const existingRole = await resolveExistingCustomRole(guild, existingRecord);
  const nowIso = new Date().toISOString();
  let gradientFallback = false;

  if (existingRole) {
    if (existingRole.position >= botMember.roles.highest.position) {
      return {
        ok: false,
        reason:
          "Posisi custom role kamu saat ini berada di atas role tertinggi bot. Minta admin menurunkan posisi role tersebut.",
      };
    }

    try {
      await existingRole.edit({
        name: cleanName,
        colors: {
          primaryColor: parsedPrimary.num,
          secondaryColor: parsedSecondary ? parsedSecondary.num : null,
        },
        reason: `Booster custom role edit oleh ${member.user.username}`,
      });
    } catch (err) {
      if (parsedSecondary && err instanceof DiscordAPIError) {
        gradientFallback = true;
        parsedSecondary = null;
        await existingRole.edit({
          name: cleanName,
          colors: { primaryColor: parsedPrimary.num, secondaryColor: null },
          reason: `Booster custom role edit (solid fallback) oleh ${member.user.username}`,
        });
      } else {
        throw err;
      }
    }

    if (!member.roles.cache.has(existingRole.id)) {
      await member.roles.add(existingRole.id, "Re-assign booster custom role");
    }

    data.roles[member.id] = {
      userId: member.id,
      roleId: existingRole.id,
      roleName: cleanName,
      colorHex: parsedPrimary.hex,
      secondaryColorHex: parsedSecondary?.hex,
      createdAt: existingRecord?.createdAt ?? nowIso,
      updatedAt: nowIso,
    };
    await boosterStore.set(guild.id, data);

    logger.info(
      `Booster role ${existingRole.name} diperbarui oleh ${member.user.username}`,
    );

    return {
      ok: true,
      role: existingRole,
      created: false,
      colorHex: parsedPrimary.hex,
      secondaryColorHex: parsedSecondary?.hex,
      gradientFallback,
    };
  }

  let targetPosition: number | undefined;
  const anchorId = data.config?.anchorRoleId;
  if (anchorId) {
    const anchor = guild.roles.cache.get(anchorId);
    if (anchor && anchor.position < botMember.roles.highest.position) {
      targetPosition = Math.max(1, anchor.position);
    }
  }

  let newRole: Role;
  try {
    newRole = await guild.roles.create({
      name: cleanName,
      colors: parsedSecondary
        ? {
            primaryColor: parsedPrimary.num,
            secondaryColor: parsedSecondary.num,
          }
        : { primaryColor: parsedPrimary.num },
      mentionable: false,
      ...(targetPosition ? { position: targetPosition } : {}),
      reason: `Booster custom role untuk ${member.user.username}`,
    });
  } catch (err) {
    if (parsedSecondary && err instanceof DiscordAPIError) {
      gradientFallback = true;
      parsedSecondary = null;
      newRole = await guild.roles.create({
        name: cleanName,
        colors: { primaryColor: parsedPrimary.num },
        mentionable: false,
        ...(targetPosition ? { position: targetPosition } : {}),
        reason: `Booster custom role (solid fallback) untuk ${member.user.username}`,
      });
    } else {
      throw err;
    }
  }

  await member.roles.add(newRole.id, "Assign booster custom role");

  data.roles[member.id] = {
    userId: member.id,
    roleId: newRole.id,
    roleName: cleanName,
    colorHex: parsedPrimary.hex,
    secondaryColorHex: parsedSecondary?.hex,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  await boosterStore.set(guild.id, data);

  logger.info(
    `Booster custom role "${newRole.name}" (${newRole.id}) dibuat untuk ${member.user.username}`,
  );

  return {
    ok: true,
    role: newRole,
    created: true,
    colorHex: parsedPrimary.hex,
    secondaryColorHex: parsedSecondary?.hex,
    gradientFallback,
  };
}

export async function updateBoosterRoleIcon(options: {
  guild: Guild;
  member: GuildMember;
  iconUrl: string;
}): Promise<{ ok: true; role: Role; cleared: boolean } | { ok: false; reason: string }> {
  const { guild, member } = options;
  const data = getOrCreateGuildBoosterData(guild.id);

  if (!isBoosterEligible(member, data.config)) {
    return {
      ok: false,
      reason: "Fitur ini khusus untuk **Server Booster aktif**.",
    };
  }

  if (!guild.features.includes(GuildFeature.RoleIcons)) {
    return {
      ok: false,
      reason:
        "Server ini belum membuka fitur **Role Icons** (memerlukan **Server Boost Level 2**).",
    };
  }

  const record = data.roles[member.id];
  const role = await resolveExistingCustomRole(guild, record);
  if (!role) {
    return {
      ok: false,
      reason:
        "Kamu belum membuat custom role. Klik tombol **Buat / Edit Role** terlebih dahulu!",
    };
  }

  const trimmed = options.iconUrl.trim();
  if (!trimmed) {
    await role.setIcon(null, `Hapus booster role icon oleh ${member.user.username}`);
    return { ok: true, role, cleared: true };
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      throw new Error("invalid");
    }
  } catch {
    return {
      ok: false,
      reason:
        "URL gambar tidak valid. Masukkan link gambar langsung (PNG/JPG/WebP) yang diawali `https://`.",
    };
  }

  await role.setIcon(trimmed, `Update booster role icon oleh ${member.user.username}`);
  return { ok: true, role, cleared: false };
}

export async function deleteBoosterRole(options: {
  guild: Guild;
  userId: string;
  reason: string;
  logger: Logger;
}): Promise<{ ok: true; roleName: string } | { ok: false; reason: string }> {
  const { guild, userId, reason, logger } = options;
  const data = boosterStore.get(guild.id);
  const record = data?.roles[userId];

  if (!data || !record) {
    return {
      ok: false,
      reason: "Tidak ada custom role booster yang terdaftar untuk user ini.",
    };
  }

  const role = await resolveExistingCustomRole(guild, record);
  if (role) {
    await role.delete(reason).catch((err) => {
      logger.warn(`Gagal menghapus role booster ${role.id}`, err);
    });
  }

  const roleName = record.roleName;
  delete data.roles[userId];
  await boosterStore.set(guild.id, data);

  logger.info(`Custom role booster "${roleName}" (${userId}) dihapus: ${reason}`);
  return { ok: true, roleName };
}

export async function syncBoosterSharedFriends(options: {
  guild: Guild;
  member: GuildMember;
  selectedUserIds: string[];
  logger: Logger;
}): Promise<
  | {
      ok: true;
      role: Role;
      sharedWith: string[];
      added: string[];
      removed: string[];
      skippedBots: number;
    }
  | { ok: false; reason: string }
> {
  const { guild, member, selectedUserIds, logger } = options;
  const data = boosterStore.get(guild.id);
  const config = data?.config;

  if (!isBoosterEligible(member, config)) {
    return {
      ok: false,
      reason:
        "Fitur **Share Custom Role** khusus untuk **Server Booster aktif**.",
    };
  }

  const maxShare = getBoosterMaxShareFriends(config);
  if (maxShare <= 0) {
    return {
      ok: false,
      reason: "Fitur share custom role ke teman sedang dinonaktifkan oleh staf.",
    };
  }

  const record = data?.roles[member.id];
  if (!data || !record) {
    return {
      ok: false,
      reason:
        "Kamu belum memiliki custom role. Klik **Buat / Edit Role** terlebih dahulu!",
    };
  }

  const role = await resolveExistingCustomRole(guild, record);
  if (!role) {
    return {
      ok: false,
      reason:
        "Role booster-mu tidak ditemukan di server (mungkin sudah dihapus). Buat ulang lewat **Buat / Edit Role**.",
    };
  }

  const previous = new Set(record.sharedWith ?? []);
  const desired: string[] = [];
  let skippedBots = 0;

  for (const uid of selectedUserIds) {
    if (uid === member.id) continue;
    if (desired.length >= maxShare) break;

    const target =
      guild.members.cache.get(uid) ??
      (await guild.members.fetch(uid).catch(() => null));
    if (!target) continue;
    if (target.user.bot) {
      skippedBots++;
      continue;
    }
    desired.push(target.id);
  }

  const desiredSet = new Set(desired);
  const added: string[] = [];
  const removed: string[] = [];

  for (const uid of desiredSet) {
    const target =
      guild.members.cache.get(uid) ??
      (await guild.members.fetch(uid).catch(() => null));
    if (!target) continue;
    if (!target.roles.cache.has(role.id)) {
      const ok = await target.roles
        .add(role.id, `Share booster custom role oleh ${member.user.username}`)
        .then(() => true)
        .catch((err: unknown) => {
          logger.warn(`Gagal share booster role ke ${uid}`, err);
          return false;
        });
      if (ok) added.push(uid);
    }
  }

  for (const uid of previous) {
    if (desiredSet.has(uid)) continue;
    const target =
      guild.members.cache.get(uid) ??
      (await guild.members.fetch(uid).catch(() => null));
    if (target && target.roles.cache.has(role.id)) {
      const ok = await target.roles
        .remove(role.id, `Cabut share booster custom role oleh ${member.user.username}`)
        .then(() => true)
        .catch((err: unknown) => {
          logger.warn(`Gagal mencabut share booster role dari ${uid}`, err);
          return false;
        });
      if (ok) removed.push(uid);
    }
  }

  record.sharedWith = desired;
  record.updatedAt = new Date().toISOString();
  await boosterStore.set(guild.id, data);

  return { ok: true, role, sharedWith: desired, added, removed, skippedBots };
}
