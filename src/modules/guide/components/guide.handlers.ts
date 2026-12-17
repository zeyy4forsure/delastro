import { MessageFlags } from "discord.js";
import { defineModal, defineStringSelect } from "../../../core/types.js";
import {
  buildGuidePanelContainer,
  buildTopicDetailContainer,
  buildTopicEditorModal,
  getGuideGuildData,
  publishOrRefreshGuidePanel,
  saveGuideGuildData,
} from "../guide.service.js";
import {
  GUIDE_CUSTOM_IDS,
  GUIDE_ICON_CHOICES,
  type GuideTopic,
} from "../guide.store.js";

/**
 * 1. Dropdown publik di panel #server-guide -> tampilkan kartu panduan V2 ephemeral
 *    + reset tampilan dropdown agar user bisa langsung pilih topik yang sama lagi jika mau.
 */
export const guidePublicSelectHandler = defineStringSelect({
  customIdPrefix: GUIDE_CUSTOM_IDS.PUBLIC_SELECT,
  guildOnly: true,
  async execute(interaction, ctx) {
    if (!interaction.guild) return;

    const selectedId = interaction.values[0];
    const data = getGuideGuildData(interaction.guild.id);
    const topic = data.topics.find((t) => t.id === selectedId && t.enabled);

    if (!topic) {
      await interaction.reply({
        content: "⚠️ Topik panduan ini sudah tidak tersedia.",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const detailCard = buildTopicDetailContainer(
      interaction.guild,
      topic,
      ctx,
    );

    await interaction.reply({
      components: [detailCard],
      flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    });

    // Reset state pilihan dropdown pada pesan panel agar tetap bersih untuk klik berikutnya
    const freshPanel = buildGuidePanelContainer(interaction.guild, data, ctx);
    await interaction.message
      .edit({
        components: [freshPanel],
        flags: MessageFlags.IsComponentsV2,
        allowedMentions: { parse: [] },
      })
      .catch(() => null);
  },
});

/**
 * 2. Admin memilih topik di `/guide edit` -> langsung buka Modal terisi teks saat ini
 */
export const guideAdminEditSelectHandler = defineStringSelect({
  customIdPrefix: GUIDE_CUSTOM_IDS.ADMIN_EDIT_SELECT,
  guildOnly: true,
  async execute(interaction) {
    if (!interaction.guild) return;

    const topicId = interaction.values[0];
    const data = getGuideGuildData(interaction.guild.id);
    const existing = data.topics.find((t) => t.id === topicId);

    if (!existing) {
      await interaction.reply({
        content: "❌ Topik tidak ditemukan.",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const modal = buildTopicEditorModal({
      topicId: existing.id,
      emojiName: existing.emojiName,
      existing,
    });

    await interaction.showModal(modal);
  },
});

/**
 * 3. Admin memilih topik di `/guide toggle` -> nyalakan/sembunyikan topik & refresh panel
 */
export const guideAdminToggleSelectHandler = defineStringSelect({
  customIdPrefix: GUIDE_CUSTOM_IDS.ADMIN_TOGGLE_SELECT,
  guildOnly: true,
  async execute(interaction, ctx) {
    if (!interaction.guild) return;
    await interaction.deferUpdate();

    const topicId = interaction.values[0];
    const data = getGuideGuildData(interaction.guild.id);
    const target = data.topics.find((t) => t.id === topicId);

    if (!target) {
      await interaction.editReply({
        content: "❌ Topik tidak ditemukan.",
        components: [],
      });
      return;
    }

    const nextEnabled = !target.enabled;
    const nextTopics = data.topics.map((t) =>
      t.id === topicId ? { ...t, enabled: nextEnabled } : t,
    );

    await saveGuideGuildData(interaction.guild.id, {
      ...data,
      topics: nextTopics,
      updatedAt: new Date().toISOString(),
      updatedBy: interaction.user.id,
    });

    await publishOrRefreshGuidePanel({
      guild: interaction.guild,
      ctx,
    });

    await interaction.editReply({
      content: `${nextEnabled ? "✅" : "⏸️"} Topik **${target.title}** sekarang **${nextEnabled ? "Ditampilkan" : "Disembunyikan"}** di panel Server Guide!`,
      components: [],
    });
  },
});

/**
 * 4. Admin memilih topik di `/guide remove` -> hapus topik & refresh panel
 */
export const guideAdminRemoveSelectHandler = defineStringSelect({
  customIdPrefix: GUIDE_CUSTOM_IDS.ADMIN_REMOVE_SELECT,
  guildOnly: true,
  async execute(interaction, ctx) {
    if (!interaction.guild) return;
    await interaction.deferUpdate();

    const topicId = interaction.values[0];
    const data = getGuideGuildData(interaction.guild.id);
    const target = data.topics.find((t) => t.id === topicId);

    if (!target) {
      await interaction.editReply({
        content: "❌ Topik tidak ditemukan.",
        components: [],
      });
      return;
    }

    const nextTopics = data.topics.filter((t) => t.id !== topicId);
    await saveGuideGuildData(interaction.guild.id, {
      ...data,
      topics: nextTopics,
      updatedAt: new Date().toISOString(),
      updatedBy: interaction.user.id,
    });

    await publishOrRefreshGuidePanel({
      guild: interaction.guild,
      ctx,
    });

    await interaction.editReply({
      content: `🗑️ Topik **${target.title}** telah dihapus dari Server Guide.`,
      components: [],
    });
  },
});

/**
 * 5. Submit Modal Tambah / Edit Topik (`guide:modal_upsert:<topicId>:<emojiName>`)
 */
export const guideUpsertModalHandler = defineModal({
  customIdPrefix: GUIDE_CUSTOM_IDS.MODAL_UPSERT,
  guildOnly: true,
  async execute(interaction, ctx) {
    if (!interaction.guild) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const parts = interaction.customId.split(":");
    // parts: ["guide", "modal_upsert", topicId, emojiName]
    const topicId = parts[2] ?? `custom_${Date.now()}`;
    const emojiName = parts[3] ?? "guide_galaxy";

    const title = interaction.fields
      .getTextInputValue(GUIDE_CUSTOM_IDS.FIELD_TITLE)
      .trim();
    const summary = interaction.fields
      .getTextInputValue(GUIDE_CUSTOM_IDS.FIELD_SUMMARY)
      .trim();
    const content = interaction.fields
      .getTextInputValue(GUIDE_CUSTOM_IDS.FIELD_CONTENT)
      .trim();
    const buttonLabel =
      interaction.fields
        .getTextInputValue(GUIDE_CUSTOM_IDS.FIELD_BUTTON_LABEL)
        .trim() || undefined;
    const buttonUrlRaw = interaction.fields
      .getTextInputValue(GUIDE_CUSTOM_IDS.FIELD_BUTTON_URL)
      .trim();

    if (buttonUrlRaw) {
      try {
        const parsed = new URL(buttonUrlRaw);
        if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
          throw new Error("invalid");
        }
      } catch {
        await interaction.editReply({
          content:
            "❌ Link URL tombol tidak valid. Gunakan URL lengkap yang diawali `https://` (atau kosongkan).",
        });
        return;
      }
    }

    const data = getGuideGuildData(interaction.guild.id);
    const existingIdx = data.topics.findIndex((t) => t.id === topicId);

    if (existingIdx === -1 && data.topics.length >= 25) {
      await interaction.editReply({
        content:
          "❌ Maksimal 25 topik panduan dalam satu menu dropdown Discord.",
      });
      return;
    }

    const iconMeta =
      GUIDE_ICON_CHOICES.find((c) => c.emojiName === emojiName) ??
      GUIDE_ICON_CHOICES[0]!;

    const existing = existingIdx >= 0 ? data.topics[existingIdx] : undefined;
    const upserted: GuideTopic = {
      id: topicId,
      title,
      summary,
      content,
      emojiName: iconMeta.emojiName,
      fallbackEmoji: existing?.fallbackEmoji ?? iconMeta.fallback,
      linkedChannelId: existing?.linkedChannelId,
      buttonLabel,
      buttonUrl: buttonUrlRaw || undefined,
      enabled: existing?.enabled ?? true,
    };

    const nextTopics = [...data.topics];
    if (existingIdx >= 0) {
      nextTopics[existingIdx] = upserted;
    } else {
      nextTopics.push(upserted);
    }

    await saveGuideGuildData(interaction.guild.id, {
      ...data,
      topics: nextTopics,
      updatedAt: new Date().toISOString(),
      updatedBy: interaction.user.id,
    });

    const refreshed = await publishOrRefreshGuidePanel({
      guild: interaction.guild,
      ctx,
    });

    await interaction.editReply({
      content: [
        `✅ Topik panduan **${title}** berhasil ${existing ? "diperbarui" : "ditambahkan"}!`,
        refreshed
          ? `🔄 Panel live di <#${refreshed.channelId}> ikut diperbarui otomatis.`
          : "Gunakan `/guide panel` untuk menampilkan panel Server Guide ke channel pilihan.",
      ].join("\n"),
    });
  },
});
