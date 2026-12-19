import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  ContainerBuilder,
  type Guild,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags,
  ModalBuilder,
  type NewsChannel,
  SeparatorBuilder,
  SeparatorSpacingSize,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  type TextChannel,
  TextDisplayBuilder,
  TextInputBuilder,
  TextInputStyle,
} from "discord.js";
import type { BotContext } from "../../core/types.js";
import { boosterStore } from "../booster/booster.store.js";
import { donationsStore } from "../donations/donations.store.js";
import { roleStore } from "../roles/role.store.js";
import { renderRoleInfoBanner } from "./roleinfo-banner.renderer.js";
import {
  ROLEINFO_CUSTOM_IDS,
  ROLEINFO_EMOJI_NAME,
  type RoleInfoCategory,
  type RoleInfoGuildData,
  getOrCreateRoleInfoGuildData,
  roleInfoStore,
} from "./roleinfo.store.js";

const ROLEINFO_BANNER_FILENAME = "delastro-role-info.png";
const ROLEINFO_ACCENT_COLOR = 0xa855f7;

export async function initRoleInfoStore(): Promise<void> {
  await roleInfoStore.load();
}

export function getRoleInfoGuildData(guildId: string): RoleInfoGuildData {
  return getOrCreateRoleInfoGuildData(guildId);
}

export async function saveRoleInfoGuildData(
  guildId: string,
  data: RoleInfoGuildData,
): Promise<void> {
  await roleInfoStore.set(guildId, data);
}

async function resolvePanelChannel(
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

export function buildRoleInfoPanelContainer(
  guild: Guild,
  data: RoleInfoGuildData,
  ctx: BotContext,
): ContainerBuilder {
  const roleIcon = ctx.emojis.format(ROLEINFO_EMOJI_NAME, "🎭");
  const activeCategories = data.categories
    .filter((c) => c.enabled)
    .slice(0, 25);

  const intro =
    data.introText?.trim() ||
    `Kenali seluruh tingkatan, fungsi, dan cara mendapatkan role di **${guild.name}**! ✦\nPilih kategori role pada menu dropdown di bawah untuk melihat penjelasan lengkapnya secara rapi.`;

  const container = new ContainerBuilder()
    .setAccentColor(ROLEINFO_ACCENT_COLOR)
    .addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(
        new MediaGalleryItemBuilder()
          .setURL(`attachment://${ROLEINFO_BANNER_FILENAME}`)
          .setDescription(`Role Information — ${guild.name}`),
      ),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `-# ✦ ${guild.name} • Role Directory & Perks Hub`,
          `# ${roleIcon} Pusat Informasi Role Server`,
          intro,
        ].join("\n"),
      ),
    );

  if (activeCategories.length === 0) {
    container
      .addSeparatorComponents(
        new SeparatorBuilder()
          .setDivider(true)
          .setSpacing(SeparatorSpacingSize.Small),
      )
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          "*Belum ada kategori role aktif. Staf dapat menambahkannya lewat `/roleinfo add`.*",
        ),
      );
  } else {
    const select = new StringSelectMenuBuilder()
      .setCustomId(ROLEINFO_CUSTOM_IDS.PUBLIC_SELECT)
      .setPlaceholder("Pilih kategori role yang ingin kamu lihat...")
      .addOptions(
        activeCategories.map((c) =>
          new StringSelectMenuOptionBuilder()
            .setValue(c.id)
            .setLabel(c.title.slice(0, 100))
            .setDescription(c.summary.slice(0, 100))
            .setEmoji(ctx.emojis.forButton(c.emojiName, c.fallbackEmoji)),
        ),
      );

    container
      .addSeparatorComponents(
        new SeparatorBuilder()
          .setDivider(true)
          .setSpacing(SeparatorSpacingSize.Small),
      )
      .addActionRowComponents(
        new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(select),
      );
  }

  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(
      `-# ${guild.name} Role Info • Detail role akan muncul secara pribadi (hanya kamu yang melihat)`,
    ),
  );

  return container;
}

export function buildRoleInfoDetailContainer(
  guild: Guild,
  category: RoleInfoCategory,
  ctx: BotContext,
): ContainerBuilder {
  const catIcon = ctx.emojis.format(category.emojiName, category.fallbackEmoji);
  const catBtnEmoji = ctx.emojis.forButton(
    category.emojiName,
    category.fallbackEmoji,
  );

  const container = new ContainerBuilder()
    .setAccentColor(ROLEINFO_ACCENT_COLOR)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `-# ✦ ${guild.name} • Role Info`,
          `## ${catIcon} ${category.title}`,
          `-# ${category.summary}`,
        ].join("\n"),
      ),
    )
    .addSeparatorComponents(
      new SeparatorBuilder()
        .setDivider(true)
        .setSpacing(SeparatorSpacingSize.Small),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(category.content),
    );

  // Tombol CTA pintar (custom URL > linkedChannelId > auto cross-module link)
  const buttons: ButtonBuilder[] = [];

  if (category.buttonUrl) {
    buttons.push(
      new ButtonBuilder()
        .setLabel((category.buttonLabel || "Buka Tautan").slice(0, 80))
        .setEmoji(catBtnEmoji)
        .setStyle(ButtonStyle.Link)
        .setURL(category.buttonUrl),
    );
  } else if (category.id === "booster_donator") {
    const saweriaUrl = donationsStore.get(guild.id)?.config.saweriaUrl;
    if (saweriaUrl) {
      buttons.push(
        new ButtonBuilder()
          .setLabel("Donasi via Saweria")
          .setEmoji(catBtnEmoji)
          .setStyle(ButtonStyle.Link)
          .setURL(saweriaUrl),
      );
    }
  }

  const autoChannelId =
    category.linkedChannelId ??
    (category.id === "booster_donator"
      ? boosterStore.get(guild.id)?.config?.panelChannelId
      : category.id === "self_roles"
        ? roleStore.get(guild.id)?.panelChannelId
        : undefined);

  if (autoChannelId) {
    buttons.push(
      new ButtonBuilder()
        .setLabel(
          (category.linkedChannelId &&
          category.buttonLabel &&
          !category.buttonUrl
            ? category.buttonLabel
            : "Langsung ke Channel"
          ).slice(0, 80),
        )
        .setEmoji(catBtnEmoji)
        .setStyle(ButtonStyle.Link)
        .setURL(`https://discord.com/channels/${guild.id}/${autoChannelId}`),
    );
  }

  if (buttons.length > 0) {
    container
      .addSeparatorComponents(
        new SeparatorBuilder()
          .setDivider(true)
          .setSpacing(SeparatorSpacingSize.Small),
      )
      .addActionRowComponents(
        new ActionRowBuilder<ButtonBuilder>().addComponents(buttons),
      );
  }

  return container;
}

export function buildRoleInfoEditorModal(options: {
  readonly categoryId: string;
  readonly emojiName: string;
  readonly existing?: RoleInfoCategory;
}): ModalBuilder {
  const { categoryId, emojiName, existing } = options;

  const titleInput = new TextInputBuilder()
    .setCustomId(ROLEINFO_CUSTOM_IDS.FIELD_TITLE)
    .setLabel("Nama Kategori Role (tampil di dropdown)")
    .setStyle(TextInputStyle.Short)
    .setMaxLength(100)
    .setRequired(true)
    .setPlaceholder("Contoh: Fun & Community Roles");

  if (existing?.title) titleInput.setValue(existing.title);

  const summaryInput = new TextInputBuilder()
    .setCustomId(ROLEINFO_CUSTOM_IDS.FIELD_SUMMARY)
    .setLabel("Ringkasan Singkat (maks 100 karakter)")
    .setStyle(TextInputStyle.Short)
    .setMaxLength(100)
    .setRequired(true)
    .setPlaceholder("Contoh: Role fun, gelar unik, & badge seru komunitas");

  if (existing?.summary) summaryInput.setValue(existing.summary);

  const contentInput = new TextInputBuilder()
    .setCustomId(ROLEINFO_CUSTOM_IDS.FIELD_CONTENT)
    .setLabel("Isi Lengkap Info Role (support Markdown & <@&ID>)")
    .setStyle(TextInputStyle.Paragraph)
    .setMaxLength(3500)
    .setRequired(true)
    .setPlaceholder("Tulis daftar role, benefit, dan cara mendapatkannya...");

  if (existing?.content) contentInput.setValue(existing.content);

  const btnLabelInput = new TextInputBuilder()
    .setCustomId(ROLEINFO_CUSTOM_IDS.FIELD_BUTTON_LABEL)
    .setLabel("Label Tombol Pintas (opsional)")
    .setStyle(TextInputStyle.Short)
    .setMaxLength(80)
    .setRequired(false)
    .setPlaceholder("Contoh: Buka Role Hub / Donasi via Saweria");

  if (existing?.buttonLabel) btnLabelInput.setValue(existing.buttonLabel);

  const btnUrlInput = new TextInputBuilder()
    .setCustomId(ROLEINFO_CUSTOM_IDS.FIELD_BUTTON_URL)
    .setLabel("Link URL Tombol (opsional, https://...)")
    .setStyle(TextInputStyle.Short)
    .setMaxLength(300)
    .setRequired(false)
    .setPlaceholder("Kosongkan jika tidak memakai tombol link eksternal");

  if (existing?.buttonUrl) btnUrlInput.setValue(existing.buttonUrl);

  return new ModalBuilder()
    .setCustomId(
      `${ROLEINFO_CUSTOM_IDS.MODAL_UPSERT}:${categoryId}:${emojiName}`,
    )
    .setTitle(existing ? "Edit Kategori Role Info" : "Tambah Kategori Role Info")
    .addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(titleInput),
      new ActionRowBuilder<TextInputBuilder>().addComponents(summaryInput),
      new ActionRowBuilder<TextInputBuilder>().addComponents(contentInput),
      new ActionRowBuilder<TextInputBuilder>().addComponents(btnLabelInput),
      new ActionRowBuilder<TextInputBuilder>().addComponents(btnUrlInput),
    );
}

export async function publishOrRefreshRoleInfoPanel(options: {
  guild: Guild;
  ctx: BotContext;
  targetChannel?: TextChannel | NewsChannel;
  forceNewMessage?: boolean;
  updatedBy?: string;
}): Promise<{
  channelId: string;
  messageId: string;
  updatedInPlace: boolean;
} | null> {
  const { guild, ctx, targetChannel, forceNewMessage, updatedBy } = options;
  const data = getOrCreateRoleInfoGuildData(guild.id);
  const channel =
    targetChannel ?? (await resolvePanelChannel(guild, data.panelChannelId));

  if (!channel) return null;

  const container = buildRoleInfoPanelContainer(guild, data, ctx);

  if (
    !forceNewMessage &&
    data.panelChannelId === channel.id &&
    data.panelMessageId
  ) {
    const existingMsg = await channel.messages
      .fetch(data.panelMessageId)
      .catch(() => null);

    if (existingMsg && existingMsg.author.id === ctx.client.user?.id) {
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
        ctx.logger.warn(
          `Gagal mengedit panel Role Info lama di #${channel.name}, mengirim ulang.`,
          error,
        );
      }
    }
  }

  const bannerBuf = await renderRoleInfoBanner();
  const attachment = new AttachmentBuilder(bannerBuf, {
    name: ROLEINFO_BANNER_FILENAME,
  });

  const sent = await channel.send({
    components: [container],
    files: [attachment],
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: { parse: [] },
  });

  await saveRoleInfoGuildData(guild.id, {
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
