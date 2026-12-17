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
import { renderGuideBanner } from "./guide-banner.renderer.js";
import {
  GUIDE_CUSTOM_IDS,
  GUIDE_EMOJI_NAME,
  type GuideGuildData,
  type GuideTopic,
  getOrCreateGuideGuildData,
  guideStore,
} from "./guide.store.js";

const GUIDE_BANNER_FILENAME = "delastro-server-guide.png";
const GUIDE_ACCENT_COLOR = 0x38bdf8;

export async function initGuideStore(): Promise<void> {
  await guideStore.load();
}

export function getGuideGuildData(guildId: string): GuideGuildData {
  return getOrCreateGuideGuildData(guildId);
}

export async function saveGuideGuildData(
  guildId: string,
  data: GuideGuildData,
): Promise<void> {
  await guideStore.set(guildId, data);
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

export function buildGuidePanelContainer(
  guild: Guild,
  data: GuideGuildData,
  ctx: BotContext,
): ContainerBuilder {
  const guideIcon = ctx.emojis.format(GUIDE_EMOJI_NAME, "🧭");
  const activeTopics = data.topics.filter((t) => t.enabled).slice(0, 25);

  const intro =
    data.introText?.trim() ||
    `Selamat datang di pusat informasi & panduan resmi **${guild.name}**! ✦\nSilakan pilih topik di menu dropdown bawah untuk membaca panduan lengkap seputar fitur, verifikasi, role, voice, donasi, hingga pelaporan.`;

  const container = new ContainerBuilder()
    .setAccentColor(GUIDE_ACCENT_COLOR)
    .addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(
        new MediaGalleryItemBuilder()
          .setURL(`attachment://${GUIDE_BANNER_FILENAME}`)
          .setDescription(`Server Guide — ${guild.name}`),
      ),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `-# ✦ ${guild.name} • Information & User Guide Hub`,
          `# ${guideIcon} Pusat Informasi & Panduan Member`,
          intro,
        ].join("\n"),
      ),
    );

  if (activeTopics.length === 0) {
    container
      .addSeparatorComponents(
        new SeparatorBuilder()
          .setDivider(true)
          .setSpacing(SeparatorSpacingSize.Small),
      )
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          "*Belum ada topik panduan aktif. Staf dapat menambahkannya lewat `/guide add`.*",
        ),
      );
  }

  if (activeTopics.length > 0) {
    const select = new StringSelectMenuBuilder()
      .setCustomId(GUIDE_CUSTOM_IDS.PUBLIC_SELECT)
      .setPlaceholder("Pilih topik panduan yang ingin kamu baca...")
      .addOptions(
        activeTopics.map((t) =>
          new StringSelectMenuOptionBuilder()
            .setValue(t.id)
            .setLabel(t.title.slice(0, 100))
            .setDescription(t.summary.slice(0, 100))
            .setEmoji(ctx.emojis.forButton(t.emojiName, t.fallbackEmoji)),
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
      `-# ${guild.name} Server Guide • Panduan akan muncul secara pribadi (hanya kamu yang melihat)`,
    ),
  );

  return container;
}

export function buildTopicDetailContainer(
  guild: Guild,
  topic: GuideTopic,
  ctx: BotContext,
): ContainerBuilder {
  const topicIcon = ctx.emojis.format(topic.emojiName, topic.fallbackEmoji);
  const topicBtnEmoji = ctx.emojis.forButton(
    topic.emojiName,
    topic.fallbackEmoji,
  );

  const container = new ContainerBuilder()
    .setAccentColor(GUIDE_ACCENT_COLOR)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `-# ✦ ${guild.name} • Server Guide`,
          `## ${topicIcon} ${topic.title}`,
          `-# ${topic.summary}`,
        ].join("\n"),
      ),
    )
    .addSeparatorComponents(
      new SeparatorBuilder()
        .setDivider(true)
        .setSpacing(SeparatorSpacingSize.Small),
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(topic.content),
    );

  // Tentukan tombol CTA pintar (custom URL > linkedChannelId > auto cross-module link)
  const buttons: ButtonBuilder[] = [];

  if (topic.buttonUrl) {
    buttons.push(
      new ButtonBuilder()
        .setLabel((topic.buttonLabel || "Buka Tautan").slice(0, 80))
        .setEmoji(topicBtnEmoji)
        .setStyle(ButtonStyle.Link)
        .setURL(topic.buttonUrl),
    );
  } else if (topic.id === "donate") {
    const saweriaUrl = donationsStore.get(guild.id)?.config.saweriaUrl;
    if (saweriaUrl) {
      buttons.push(
        new ButtonBuilder()
          .setLabel("Donasi via Saweria")
          .setEmoji(topicBtnEmoji)
          .setStyle(ButtonStyle.Link)
          .setURL(saweriaUrl),
      );
    }
  }

  const autoChannelId =
    topic.linkedChannelId ??
    (topic.id === "booster"
      ? boosterStore.get(guild.id)?.config?.panelChannelId
      : undefined);

  if (autoChannelId) {
    buttons.push(
      new ButtonBuilder()
        .setLabel(
          (topic.linkedChannelId && topic.buttonLabel && !topic.buttonUrl
            ? topic.buttonLabel
            : "Langsung ke Channel"
          ).slice(0, 80),
        )
        .setEmoji(topicBtnEmoji)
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

export function buildTopicEditorModal(options: {
  readonly topicId: string;
  readonly emojiName: string;
  readonly existing?: GuideTopic;
}): ModalBuilder {
  const { topicId, emojiName, existing } = options;

  const titleInput = new TextInputBuilder()
    .setCustomId(GUIDE_CUSTOM_IDS.FIELD_TITLE)
    .setLabel("Judul Panduan (tampil di dropdown)")
    .setStyle(TextInputStyle.Short)
    .setMaxLength(100)
    .setRequired(true)
    .setPlaceholder("Contoh: Cara Pakai Bot Music");

  if (existing?.title) titleInput.setValue(existing.title);

  const summaryInput = new TextInputBuilder()
    .setCustomId(GUIDE_CUSTOM_IDS.FIELD_SUMMARY)
    .setLabel("Ringkasan Singkat (maks 100 karakter)")
    .setStyle(TextInputStyle.Short)
    .setMaxLength(100)
    .setRequired(true)
    .setPlaceholder("Contoh: Panduan memutar lagu & antrean musik di voice");

  if (existing?.summary) summaryInput.setValue(existing.summary);

  const contentInput = new TextInputBuilder()
    .setCustomId(GUIDE_CUSTOM_IDS.FIELD_CONTENT)
    .setLabel("Isi Lengkap Panduan (support Markdown)")
    .setStyle(TextInputStyle.Paragraph)
    .setMaxLength(3500)
    .setRequired(true)
    .setPlaceholder("Tulis langkah-langkah panduan di sini...");

  if (existing?.content) contentInput.setValue(existing.content);

  const btnLabelInput = new TextInputBuilder()
    .setCustomId(GUIDE_CUSTOM_IDS.FIELD_BUTTON_LABEL)
    .setLabel("Label Tombol Pintas (opsional)")
    .setStyle(TextInputStyle.Short)
    .setMaxLength(80)
    .setRequired(false)
    .setPlaceholder("Contoh: Donasi via Saweria / Buka Channel");

  if (existing?.buttonLabel) btnLabelInput.setValue(existing.buttonLabel);

  const btnUrlInput = new TextInputBuilder()
    .setCustomId(GUIDE_CUSTOM_IDS.FIELD_BUTTON_URL)
    .setLabel("Link URL Tombol (opsional, https://...)")
    .setStyle(TextInputStyle.Short)
    .setMaxLength(300)
    .setRequired(false)
    .setPlaceholder("Kosongkan jika tidak memakai tombol link eksternal");

  if (existing?.buttonUrl) btnUrlInput.setValue(existing.buttonUrl);

  return new ModalBuilder()
    .setCustomId(`${GUIDE_CUSTOM_IDS.MODAL_UPSERT}:${topicId}:${emojiName}`)
    .setTitle(existing ? "Edit Topik Server Guide" : "Tambah Topik Server Guide")
    .addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(titleInput),
      new ActionRowBuilder<TextInputBuilder>().addComponents(summaryInput),
      new ActionRowBuilder<TextInputBuilder>().addComponents(contentInput),
      new ActionRowBuilder<TextInputBuilder>().addComponents(btnLabelInput),
      new ActionRowBuilder<TextInputBuilder>().addComponents(btnUrlInput),
    );
}

export async function publishOrRefreshGuidePanel(options: {
  guild: Guild;
  ctx: BotContext;
  targetChannel?: TextChannel | NewsChannel;
  forceNewMessage?: boolean;
  updatedBy?: string;
}): Promise<{ channelId: string; messageId: string; updatedInPlace: boolean } | null> {
  const { guild, ctx, targetChannel, forceNewMessage, updatedBy } = options;
  const data = getOrCreateGuideGuildData(guild.id);
  const channel =
    targetChannel ?? (await resolvePanelChannel(guild, data.panelChannelId));

  if (!channel) return null;

  const container = buildGuidePanelContainer(guild, data, ctx);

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
          `Gagal mengedit panel Server Guide lama di #${channel.name}, mengirim ulang.`,
          error,
        );
      }
    }
  }

  const bannerBuf = await renderGuideBanner();
  const attachment = new AttachmentBuilder(bannerBuf, {
    name: GUIDE_BANNER_FILENAME,
  });

  const sent = await channel.send({
    components: [container],
    files: [attachment],
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: { parse: [] },
  });

  await saveGuideGuildData(guild.id, {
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
