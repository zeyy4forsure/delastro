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
  PermissionFlagsBits,
  RoleSelectMenuBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  type TextChannel,
  TextDisplayBuilder,
} from "discord.js";
import type { EmojiRegistry } from "../../core/emoji-sync.js";
import type { Logger } from "../../core/logger.js";
import { BRAND } from "../../shared/constants.js";
import {
  INFO_CLOCK_EMOJI_NAME,
  INFO_USER_EMOJI_NAME,
  STATUS_JOIN_EMOJI_NAME,
  STATUS_LEAVE_EMOJI_NAME,
} from "../welcome/welcome.service.js";
import {
  renderTicketChannelBanner,
  renderTicketPanelBanner,
} from "./ticket-banner.renderer.js";
import {
  getTicketCategory,
  TICKET_CATEGORIES,
  TICKET_CUSTOM_IDS,
  type TicketCategoryId,
  type TicketCategoryMeta,
} from "./ticket.constants.js";
import {
  getOrCreateGuildTicketData,
  type TicketGuildConfig,
  type TicketRecord,
  ticketStore,
} from "./ticket.store.js";
import { generateHtmlTranscript } from "./ticket.transcript.js";

const PANEL_BANNER_FILENAME = "delastro-ticket-panel.png";
const TICKET_BANNER_FILENAME = "ticket-channel-banner.png";
const PANEL_ACCENT_COLOR = 0xe5e7eb;

export async function initTicketStore(): Promise<void> {
  await ticketStore.load();
}

export function getTicketGuildConfig(
  guildId: string,
): TicketGuildConfig | undefined {
  return ticketStore.get(guildId)?.config;
}

export async function saveTicketGuildConfig(
  guildId: string,
  config: TicketGuildConfig,
): Promise<void> {
  const data = getOrCreateGuildTicketData(guildId);
  await ticketStore.set(guildId, {
    ...data,
    config,
  });
}

export function getActiveTicketByChannel(
  guildId: string,
  channelId: string,
): TicketRecord | undefined {
  return ticketStore.get(guildId)?.activeTickets[channelId];
}

export function getActiveTicketsCount(guildId: string): number {
  const data = ticketStore.get(guildId);
  return data ? Object.keys(data.activeTickets).length : 0;
}

export type TicketPermissionScope = "global" | TicketCategoryId;

export function getGlobalStaffRoleIds(config?: TicketGuildConfig): string[] {
  if (!config) return [];
  const raw =
    config.staffRoleIds && config.staffRoleIds.length > 0
      ? config.staffRoleIds
      : config.staffRoleId
        ? [config.staffRoleId]
        : [];
  return Array.from(new Set(raw.filter(Boolean)));
}

export function getEffectiveStaffRoleIds(
  config: TicketGuildConfig | undefined,
  categoryId?: TicketCategoryId,
): string[] {
  if (!config) return [];
  if (categoryId) {
    const custom = config.categoryRoleIds?.[categoryId];
    if (custom && custom.length > 0) {
      return Array.from(new Set(custom));
    }
  }
  return getGlobalStaffRoleIds(config);
}

export async function updateTicketPermissionRoles(options: {
  guildId: string;
  scope: TicketPermissionScope;
  roleIds: string[];
  updatedBy: string;
}): Promise<{ ok: true; config: TicketGuildConfig } | { ok: false; reason: string }> {
  const { guildId, scope, updatedBy } = options;
  const data = ticketStore.get(guildId);
  if (!data?.config) {
    return {
      ok: false,
      reason: "Sistem tiket belum di-setup. Jalankan `/ticket setup` terlebih dahulu.",
    };
  }

  const uniqueRoles = Array.from(new Set(options.roleIds.filter(Boolean))).slice(0, 10);

  if (scope === "global") {
    if (uniqueRoles.length === 0) {
      return {
        ok: false,
        reason: "Global Staff wajib memiliki minimal 1 role.",
      };
    }
    data.config.staffRoleIds = uniqueRoles;
    data.config.staffRoleId = uniqueRoles[0]!;
  } else {
    data.config.categoryRoleIds ??= {};
    if (uniqueRoles.length === 0) {
      delete data.config.categoryRoleIds[scope];
    } else {
      data.config.categoryRoleIds[scope] = uniqueRoles;
    }
  }

  data.config.updatedBy = updatedBy;
  data.config.updatedAt = new Date().toISOString();
  await ticketStore.set(guildId, data);

  return { ok: true, config: data.config };
}

export function buildTicketPermissionsContainer(
  guildId: string,
  scope: TicketPermissionScope,
  emojis?: EmojiRegistry,
): ContainerBuilder {
  const config = getTicketGuildConfig(guildId);
  const globalRoles = getGlobalStaffRoleIds(config);
  const selectedCategory = scope === "global" ? undefined : getTicketCategory(scope);
  const currentScopeRoles =
    scope === "global"
      ? globalRoles
      : (config?.categoryRoleIds?.[scope] ?? []);

  const formatRoleList = (ids: string[]) =>
    ids.length > 0 ? ids.map((id) => `<@&${id}>`).join(", ") : "*Belum diatur*";

  const overviewLines = [
    `🌐 **Global Staff (Default):** ${formatRoleList(globalRoles)}`,
    "",
    ...TICKET_CATEGORIES.map((cat) => {
      const icon = emojis?.format(cat.emojiName, cat.fallbackEmoji) ?? cat.fallbackEmoji;
      const custom = config?.categoryRoleIds?.[cat.id];
      const status =
        custom && custom.length > 0
          ? `${formatRoleList(custom)} *(khusus)*`
          : "*Mengikuti Global Staff*";
      return `• ${icon} **${cat.label}:** ${status}`;
    }),
  ];

  const scopeMenu = new StringSelectMenuBuilder()
    .setCustomId(TICKET_CUSTOM_IDS.PERM_SCOPE_SELECT)
    .setPlaceholder("Pilih scope yang ingin diatur...")
    .addOptions(
      new StringSelectMenuOptionBuilder()
        .setLabel("Global Staff (Default semua kategori)")
        .setValue("global")
        .setEmoji("🌐")
        .setDefault(scope === "global"),
      ...TICKET_CATEGORIES.map((cat) => {
        const opt = new StringSelectMenuOptionBuilder()
          .setLabel(`Kategori: ${cat.label} (override khusus)`)
          .setValue(cat.id)
          .setDefault(scope === cat.id);
        const emojiObj = emojis?.forButton(cat.emojiName, cat.fallbackEmoji);
        opt.setEmoji(emojiObj ?? cat.fallbackEmoji);
        return opt;
      }),
    );

  const roleMenu = new RoleSelectMenuBuilder()
    .setCustomId(`${TICKET_CUSTOM_IDS.PERM_ROLE_SELECT}:${scope}`)
    .setPlaceholder(
      scope === "global"
        ? "Pilih 1–10 role Global Staff..."
        : `Pilih 1–10 role khusus untuk ${selectedCategory?.label ?? scope}...`,
    )
    .setMinValues(scope === "global" ? 1 : 0)
    .setMaxValues(10);

  if (currentScopeRoles.length > 0) {
    roleMenu.setDefaultRoles(currentScopeRoles.slice(0, 10));
  }

  const activeScopeTitle =
    scope === "global"
      ? "🌐 Global Staff (Default)"
      : `${emojis?.format(selectedCategory!.emojiName, selectedCategory!.fallbackEmoji) ?? selectedCategory!.fallbackEmoji} Override Khusus: **${selectedCategory!.label}**`;

  const container = new ContainerBuilder()
    .setAccentColor(selectedCategory?.accentColor ?? PANEL_ACCENT_COLOR)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          "## 🔐 Panel Permission Tiket — Delastro",
          "Atur role staf yang dapat melihat, membalas, mengklaim, dan menutup tiket. Kamu bisa menambahkan **hingga 10 role** sekaligus untuk Global Staff maupun khusus per-kategori.",
        ].join("\n"),
      ),
    )
    .addSeparatorComponents(
      new SeparatorBuilder()
        .setDivider(true)
        .setSpacing(SeparatorSpacingSize.Small),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(overviewLines.join("\n")),
    )
    .addSeparatorComponents(
      new SeparatorBuilder()
        .setDivider(true)
        .setSpacing(SeparatorSpacingSize.Small),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `Sedang mengatur: ${activeScopeTitle}`,
      ),
    )
    .addActionRowComponents(
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(scopeMenu),
    )
    .addActionRowComponents(
      new ActionRowBuilder<RoleSelectMenuBuilder>().addComponents(roleMenu),
    );

  if (scope !== "global") {
    const hasCustom = (config?.categoryRoleIds?.[scope]?.length ?? 0) > 0;
    container.addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(`${TICKET_CUSTOM_IDS.PERM_RESET_BUTTON}:${scope}`)
          .setLabel(`Reset ${selectedCategory?.label ?? scope} ke Global Staff`)
          .setEmoji("♻️")
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(!hasCustom),
      ),
    );
  }

  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(
      "-# Perubahan langsung tersimpan & berlaku otomatis untuk tiket baru dan aksi klaim/tutup.",
    ),
  );

  return container;
}

export function isTicketStaff(
  member: GuildMember,
  config?: TicketGuildConfig,
  categoryId?: TicketCategoryId,
): boolean {
  if (
    member.permissions.has(PermissionFlagsBits.Administrator) ||
    member.permissions.has(PermissionFlagsBits.ManageChannels) ||
    member.permissions.has(PermissionFlagsBits.ManageGuild)
  ) {
    return true;
  }

  const effectiveRoles = getEffectiveStaffRoleIds(config, categoryId);
  return effectiveRoles.some((roleId) => member.roles.cache.has(roleId));
}

/**
 * Finds an existing active ticket for a user and auto-cleans stale records
 * whose Discord channel was manually deleted.
 */
export async function findActiveTicketForUser(
  guild: Guild,
  userId: string,
): Promise<TicketRecord | null> {
  const data = ticketStore.get(guild.id);
  if (!data) return null;

  let dirty = false;
  let found: TicketRecord | null = null;

  for (const [channelId, record] of Object.entries(data.activeTickets)) {
    if (record.openerId !== userId) continue;

    const existingChannel =
      guild.channels.cache.get(channelId) ??
      (await guild.channels.fetch(channelId).catch(() => null));

    if (!existingChannel) {
      delete data.activeTickets[channelId];
      dirty = true;
      continue;
    }

    found = record;
    break;
  }

  if (dirty) {
    await ticketStore.set(guild.id, data);
  }

  return found;
}

export function buildTicketPanelContainer(
  emojis?: EmojiRegistry,
): ContainerBuilder {
  const categoryLines = TICKET_CATEGORIES.map((cat) => {
    const icon = emojis?.format(cat.emojiName, cat.fallbackEmoji) ?? cat.fallbackEmoji;
    return `• ${icon} **${cat.label}** — ${cat.panelDescription}`;
  }).join("\n");

  const selectMenu = new StringSelectMenuBuilder()
    .setCustomId(TICKET_CUSTOM_IDS.PANEL_SELECT)
    .setPlaceholder("Pilih kategori layanan tiket Delastro...")
    .addOptions(
      TICKET_CATEGORIES.map((cat) => {
        const option = new StringSelectMenuOptionBuilder()
          .setLabel(cat.label)
          .setValue(cat.id)
          .setDescription(cat.selectDescription);

        const emojiObj = emojis?.forButton(cat.emojiName, cat.fallbackEmoji);
        if (emojiObj) {
          option.setEmoji(emojiObj);
        } else {
          option.setEmoji(cat.fallbackEmoji);
        }
        return option;
      }),
    );

  return new ContainerBuilder()
    .setAccentColor(PANEL_ACCENT_COLOR)
    .addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(
        new MediaGalleryItemBuilder()
          .setURL(`attachment://${PANEL_BANNER_FILENAME}`)
          .setDescription("Delastro Support Orbit — Ticket Center"),
      ),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          "## Pusat Layanan & Tiket Privat Delastro",
          "",
          "Selamat datang di **Delastro Support Orbit**! ✦",
          "Setiap kendala, laporan pelanggaran, klaim donasi, maupun pengajuan kerja sama akan ditangani secara privat langsung bersama tim staf kami.",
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
        ["### Kategori Layanan Tiket", "", categoryLines].join("\n"),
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
          "**Pilih kategori yang sesuai melalui menu dropdown di bawah untuk membuka ruang tiket privatmu:**",
          "-# Delastro Ticket Desk • Maksimal 1 tiket aktif per member",
        ].join("\n"),
      ),
    )
    .addActionRowComponents(
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(selectMenu),
    );
}

export async function sendTicketPanel(
  channel: TextChannel | NewsChannel,
  emojis?: EmojiRegistry,
): Promise<void> {
  const bannerBuffer = await renderTicketPanelBanner();
  const attachment = new AttachmentBuilder(bannerBuffer, {
    name: PANEL_BANNER_FILENAME,
  });
  const container = buildTicketPanelContainer(emojis);

  await channel.send({
    components: [container],
    files: [attachment],
    flags: MessageFlags.IsComponentsV2,
  });
}

export function buildTicketControlContainer(
  ticket: TicketRecord,
  category: TicketCategoryMeta,
  staffRoleIds: string[],
  emojis?: EmojiRegistry,
): ContainerBuilder {
  const catEmoji =
    emojis?.format(category.emojiName, category.fallbackEmoji) ??
    category.fallbackEmoji;
  const userEmoji = emojis?.format(INFO_USER_EMOJI_NAME, "👤") ?? "👤";
  const clockEmoji = emojis?.format(INFO_CLOCK_EMOJI_NAME, "🕒") ?? "🕒";
  const openEmoji = emojis?.format(STATUS_JOIN_EMOJI_NAME, "🟢") ?? "🟢";
  const openedUnix = Math.floor(new Date(ticket.openedAt).getTime() / 1000);
  const staffMentions = staffRoleIds.map((id) => `<@&${id}>`).join(" ");

  const statusText = ticket.claimedById
    ? `Ditangani oleh <@${ticket.claimedById}>`
    : "Menunggu staf mengklaim tiket";

  const claimButton = new ButtonBuilder()
    .setCustomId(`${TICKET_CUSTOM_IDS.CLAIM_BUTTON}:${ticket.channelId}`)
    .setLabel(ticket.claimedById ? "Tiket Sudah Diklaim" : "Klaim Tiket")
    .setEmoji(ticket.claimedById ? "✅" : "✋")
    .setStyle(ticket.claimedById ? ButtonStyle.Success : ButtonStyle.Primary)
    .setDisabled(Boolean(ticket.claimedById));

  const closeButton = new ButtonBuilder()
    .setCustomId(`${TICKET_CUSTOM_IDS.CLOSE_BUTTON}:${ticket.channelId}`)
    .setLabel("Tutup Tiket")
    .setEmoji("🔒")
    .setStyle(ButtonStyle.Danger);

  return new ContainerBuilder()
    .setAccentColor(category.accentColor)
    .addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(
        new MediaGalleryItemBuilder()
          .setURL(`attachment://${TICKET_BANNER_FILENAME}`)
          .setDescription(
            `Banner Ticket #${ticket.id} (${category.label}) — Delastro`,
          ),
      ),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `-# Delastro Ticket #${ticket.id} • <@${ticket.openerId}>${staffMentions ? ` & ${staffMentions}` : ""}`,
          `## ${catEmoji} Layanan ${category.label}`,
          category.welcomeHint,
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
          `${openEmoji} **Status**  ${statusText}`,
          `${userEmoji} **Pembuat**  <@${ticket.openerId}>`,
          `${catEmoji} **Kategori**  ${category.label}`,
          `${clockEmoji} **Dibuka**  <t:${openedUnix}:R>`,
        ].join("\n"),
      ),
    )
    .addSeparatorComponents(
      new SeparatorBuilder()
        .setDivider(true)
        .setSpacing(SeparatorSpacingSize.Small),
    )
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        claimButton,
        closeButton,
      ),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        "-# Gunakan tombol Klaim (khusus staf) atau Tutup Tiket setelah urusan selesai.",
      ),
    );
}

function sanitizeChannelSlug(username: string): string {
  const cleaned = username
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 14);
  return cleaned || "member";
}

export interface OpenTicketResult {
  ok: true;
  channel: TextChannel;
  ticket: TicketRecord;
}

export interface OpenTicketFailure {
  ok: false;
  reason: string;
}

export async function openTicketForMember(options: {
  guild: Guild;
  member: GuildMember;
  categoryId: TicketCategoryId;
  logger: Logger;
  emojis?: EmojiRegistry;
}): Promise<OpenTicketResult | OpenTicketFailure> {
  const { guild, member, categoryId, logger, emojis } = options;

  const data = getOrCreateGuildTicketData(guild.id);
  const config = data.config;

  if (!config) {
    return {
      ok: false,
      reason:
        "Sistem tiket belum dikonfigurasi di server ini. Admin perlu menjalankan `/ticket setup` terlebih dahulu.",
    };
  }

  const category = getTicketCategory(categoryId);
  if (!category) {
    return { ok: false, reason: "Kategori tiket tidak valid." };
  }

  // Limit: max 1 active ticket per member
  const existing = await findActiveTicketForUser(guild, member.id);
  if (existing) {
    return {
      ok: false,
      reason: `Kamu masih memiliki tiket aktif di <#${existing.channelId}>. Tutup tiket tersebut dulu sebelum membuka tiket baru (maksimal 1 tiket aktif per member).`,
    };
  }

  const nextNumber = data.counter + 1;
  const formattedId = String(nextNumber).padStart(3, "0");
  const slug = sanitizeChannelSlug(member.user.username);
  const channelName = `${category.channelPrefix}-${formattedId}-${slug}`;

  const botId = guild.members.me?.id ?? guild.client.user.id;
  const effectiveStaffRoles = getEffectiveStaffRoleIds(config, category.id);

  const createdChannel = await guild.channels.create({
    name: channelName,
    type: ChannelType.GuildText,
    parent: config.categoryChannelId,
    topic: `Delastro Ticket #${formattedId} | Kategori: ${category.label} | Pembuat: ${member.user.username} (${member.id})`,
    permissionOverwrites: [
      {
        id: guild.roles.everyone.id,
        deny: [PermissionFlagsBits.ViewChannel],
      },
      {
        id: member.id,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.AttachFiles,
          PermissionFlagsBits.EmbedLinks,
        ],
      },
      ...effectiveStaffRoles.map((roleId) => ({
        id: roleId,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.AttachFiles,
          PermissionFlagsBits.EmbedLinks,
          PermissionFlagsBits.ManageMessages,
        ],
      })),
      {
        id: botId,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.AttachFiles,
          PermissionFlagsBits.EmbedLinks,
          PermissionFlagsBits.ManageChannels,
          PermissionFlagsBits.ManageMessages,
        ],
      },
    ],
  });

  const ticket: TicketRecord = {
    id: formattedId,
    number: nextNumber,
    guildId: guild.id,
    channelId: createdChannel.id,
    categoryId: category.id,
    openerId: member.id,
    openerUsername: member.user.username,
    openedAt: new Date().toISOString(),
  };

  const bannerBuffer = await renderTicketChannelBanner({
    ticketNumber: nextNumber,
    category,
    username: member.user.username,
    avatarUrl: member.user.displayAvatarURL({ extension: "png", size: 256 }),
  });

  const attachment = new AttachmentBuilder(bannerBuffer, {
    name: TICKET_BANNER_FILENAME,
  });

  const container = buildTicketControlContainer(
    ticket,
    category,
    effectiveStaffRoles,
    emojis,
  );

  const controlMsg = await createdChannel.send({
    components: [container],
    files: [attachment],
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: {
      users: [member.id],
      roles: effectiveStaffRoles,
    },
  });

  ticket.controlMessageId = controlMsg.id;

  const freshData = getOrCreateGuildTicketData(guild.id);
  freshData.counter = nextNumber;
  freshData.activeTickets[createdChannel.id] = ticket;
  await ticketStore.set(guild.id, freshData);

  logger.info(
    `Ticket #${ticket.id} (${category.label}) dibuka oleh ${member.user.username} di #${createdChannel.name}`,
  );

  return { ok: true, channel: createdChannel, ticket };
}

export async function claimTicket(options: {
  guild: Guild;
  channel: TextChannel;
  staffMember: GuildMember;
  logger: Logger;
  emojis?: EmojiRegistry;
}): Promise<{ ok: true; ticket: TicketRecord } | { ok: false; reason: string }> {
  const { guild, channel, staffMember, logger, emojis } = options;
  const data = ticketStore.get(guild.id);
  const ticket = data?.activeTickets[channel.id];
  const config = data?.config;

  if (!data || !ticket || !config) {
    return {
      ok: false,
      reason: "Channel ini tidak terdaftar sebagai tiket aktif.",
    };
  }

  if (!isTicketStaff(staffMember, config, ticket.categoryId)) {
    return {
      ok: false,
      reason: "Hanya staf yang berwenang yang dapat mengklaim tiket ini.",
    };
  }

  if (ticket.claimedById) {
    return {
      ok: false,
      reason: `Tiket ini sudah diklaim oleh <@${ticket.claimedById}>.`,
    };
  }

  ticket.claimedById = staffMember.id;
  ticket.claimedAt = new Date().toISOString();
  await ticketStore.set(guild.id, data);

  const category = getTicketCategory(ticket.categoryId);
  if (category && ticket.controlMessageId) {
    const controlMsg = await channel.messages
      .fetch(ticket.controlMessageId)
      .catch(() => null);
    if (controlMsg) {
      const updatedContainer = buildTicketControlContainer(
        ticket,
        category,
        getEffectiveStaffRoleIds(config, category.id),
        emojis,
      );
      await controlMsg
        .edit({
          components: [updatedContainer],
          flags: MessageFlags.IsComponentsV2,
        })
        .catch((err) => {
          logger.warn("Gagal memperbarui kartu kontrol tiket setelah klaim", err);
        });
    }
  }

  const joinEmoji = emojis?.format(STATUS_JOIN_EMOJI_NAME, "🟢") ?? "🟢";
  await channel.send({
    content: `${joinEmoji} Tiket **#${ticket.id}** sekarang ditangani oleh ${staffMember}.`,
  });

  logger.info(
    `Ticket #${ticket.id} (#${channel.name}) diklaim oleh ${staffMember.user.username}`,
  );

  return { ok: true, ticket };
}

export async function closeTicket(options: {
  guild: Guild;
  channel: TextChannel;
  closedBy: GuildMember;
  logger: Logger;
  emojis?: EmojiRegistry;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  const { guild, channel, closedBy, logger, emojis } = options;
  const data = ticketStore.get(guild.id);
  const ticket = data?.activeTickets[channel.id];
  const config = data?.config;

  if (!data || !ticket) {
    return {
      ok: false,
      reason: "Channel ini tidak terdaftar sebagai tiket aktif.",
    };
  }

  const canClose =
    closedBy.id === ticket.openerId ||
    isTicketStaff(closedBy, config, ticket.categoryId);

  if (!canClose) {
    return {
      ok: false,
      reason: "Hanya pembuat tiket atau staf yang dapat menutup tiket ini.",
    };
  }

  const category =
    getTicketCategory(ticket.categoryId) ?? TICKET_CATEGORIES[0]!;

  // Remove from active store immediately so user isn't stuck on limit if delete delays
  delete data.activeTickets[channel.id];
  await ticketStore.set(guild.id, data);

  // Send transcript & summary to configured log channel
  if (config?.logChannelId) {
    const logChannel =
      guild.channels.cache.get(config.logChannelId) ??
      (await guild.channels.fetch(config.logChannelId).catch(() => null));

    if (logChannel && logChannel.type === ChannelType.GuildText) {
      try {
        const transcript = await generateHtmlTranscript({
          channel,
          ticket,
          category,
          closedByTag: `${closedBy.user.username} (${closedBy.id})`,
        });

        const leaveEmoji =
          emojis?.format(STATUS_LEAVE_EMOJI_NAME, "🔴") ?? "🔴";
        const catEmoji =
          emojis?.format(category.emojiName, category.fallbackEmoji) ??
          category.fallbackEmoji;
        const openedUnix = Math.floor(
          new Date(ticket.openedAt).getTime() / 1000,
        );
        const closedUnix = Math.floor(Date.now() / 1000);

        const logEmbed = new EmbedBuilder()
          .setColor(BRAND.COLORS.PRIMARY)
          .setTitle(`Transcript Ticket #${ticket.id} — ${category.label}`)
          .setDescription(
            [
              `${leaveEmoji} **Status:** Ditutup`,
              `${catEmoji} **Kategori:** ${category.label}`,
              `**Pembuat:** <@${ticket.openerId}> (\`${ticket.openerUsername}\`)`,
              `**Diklaim oleh:** ${ticket.claimedById ? `<@${ticket.claimedById}>` : "Belum diklaim"}`,
              `**Ditutup oleh:** ${closedBy}`,
              `**Dibuka:** <t:${openedUnix}:f> • **Ditutup:** <t:${closedUnix}:f>`,
              `**Total Pesan:** ${transcript.messageCount}`,
            ].join("\n"),
          )
          .setFooter({ text: `Delastro Ticket Logs • #${channel.name}` })
          .setTimestamp();

        const file = new AttachmentBuilder(transcript.buffer, {
          name: transcript.filename,
        });

        await logChannel.send({
          embeds: [logEmbed],
          files: [file],
        });
      } catch (error) {
        logger.error(
          `Gagal mengirim transcript ticket #${ticket.id} ke log channel`,
          error,
        );
      }
    }
  }

  logger.info(
    `Ticket #${ticket.id} (#${channel.name}) ditutup oleh ${closedBy.user.username}`,
  );

  await channel
    .send({
      content: `🔒 Tiket **#${ticket.id}** ditutup oleh ${closedBy}. Channel ini akan dihapus dalam 3 detik...`,
    })
    .catch(() => {});

  setTimeout(() => {
    void channel.delete(`Ticket #${ticket.id} ditutup oleh ${closedBy.user.username}`).catch((err) => {
      logger.warn(`Gagal menghapus channel tiket #${channel.name}`, err);
    });
  }, 3_000);

  return { ok: true };
}
