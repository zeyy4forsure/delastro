import { AttachmentBuilder, MessageFlags } from "discord.js";
import { defineModal, defineStringSelect } from "../../../core/types.js";
import { renderStaffBanner } from "../../staff/staff-banner.renderer.js";
import {
  buildStaffDirectoryContainer,
  getStaffGuildData,
} from "../../staff/staff.service.js";
import {
  buildRoleInfoDetailContainer,
  buildRoleInfoEditorModal,
  buildRoleInfoPanelContainer,
  getRoleInfoGuildData,
  publishOrRefreshRoleInfoPanel,
  saveRoleInfoGuildData,
} from "../roleinfo.service.js";
import {
  ROLEINFO_CUSTOM_IDS,
  ROLEINFO_ICON_CHOICES,
  type RoleInfoCategory,
} from "../roleinfo.store.js";

/**
 * 1. Dropdown publik di panel Role Info -> tampilkan kartu detail V2 ephemeral
 *    + reset pilihan dropdown agar user bisa langsung klik kategori yang sama lagi.
 *    Khusus kategori `staff_management`, langsung ikut menampilkan kartu Live Staff Directory.
 */
export const roleInfoPublicSelectHandler = defineStringSelect({
  customIdPrefix: ROLEINFO_CUSTOM_IDS.PUBLIC_SELECT,
  guildOnly: true,
  async execute(interaction, ctx) {
    if (!interaction.guild) return;

    const selectedId = interaction.values[0];
    const data = getRoleInfoGuildData(interaction.guild.id);
    const category = data.categories.find(
      (c) => c.id === selectedId && c.enabled,
    );

    if (!category) {
      await interaction.reply({
        content: "⚠️ Kategori role info ini sudah tidak tersedia.",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const detailCard = buildRoleInfoDetailContainer(
      interaction.guild,
      category,
      ctx,
    );

    if (category.id === "staff_management") {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      await interaction.editReply({
        components: [detailCard],
        flags: MessageFlags.IsComponentsV2,
        allowedMentions: { parse: [] },
      });

      const staffData = getStaffGuildData(interaction.guild.id);
      const [staffDirectoryCard, staffBannerBuf] = await Promise.all([
        buildStaffDirectoryContainer(interaction.guild, staffData, ctx.emojis),
        renderStaffBanner(),
      ]);

      const staffBannerAttachment = new AttachmentBuilder(staffBannerBuf, {
        name: "delastro-staff-directory.png",
      });

      await interaction.followUp({
        components: [staffDirectoryCard],
        files: [staffBannerAttachment],
        flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
        allowedMentions: { parse: [] },
      });
    } else {
      await interaction.reply({
        components: [detailCard],
        flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
        allowedMentions: { parse: [] },
      });
    }

    // Reset state dropdown pada panel publik
    const freshPanel = buildRoleInfoPanelContainer(
      interaction.guild,
      data,
      ctx,
    );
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
 * 2. Admin memilih kategori di `/roleinfo edit` -> buka Modal editor
 */
export const roleInfoAdminEditSelectHandler = defineStringSelect({
  customIdPrefix: ROLEINFO_CUSTOM_IDS.ADMIN_EDIT_SELECT,
  guildOnly: true,
  async execute(interaction) {
    if (!interaction.guild) return;

    const categoryId = interaction.values[0];
    const data = getRoleInfoGuildData(interaction.guild.id);
    const existing = data.categories.find((c) => c.id === categoryId);

    if (!existing) {
      await interaction.reply({
        content: "❌ Kategori tidak ditemukan.",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const modal = buildRoleInfoEditorModal({
      categoryId: existing.id,
      emojiName: existing.emojiName,
      existing,
    });

    await interaction.showModal(modal);
  },
});

/**
 * 3. Admin memilih kategori di `/roleinfo toggle` -> tampilkan / sembunyikan & refresh panel
 */
export const roleInfoAdminToggleSelectHandler = defineStringSelect({
  customIdPrefix: ROLEINFO_CUSTOM_IDS.ADMIN_TOGGLE_SELECT,
  guildOnly: true,
  async execute(interaction, ctx) {
    if (!interaction.guild) return;
    await interaction.deferUpdate();

    const categoryId = interaction.values[0];
    const data = getRoleInfoGuildData(interaction.guild.id);
    const target = data.categories.find((c) => c.id === categoryId);

    if (!target) {
      await interaction.editReply({
        content: "❌ Kategori tidak ditemukan.",
        components: [],
      });
      return;
    }

    const nextEnabled = !target.enabled;
    const nextCategories = data.categories.map((c) =>
      c.id === categoryId ? { ...c, enabled: nextEnabled } : c,
    );

    await saveRoleInfoGuildData(interaction.guild.id, {
      ...data,
      categories: nextCategories,
      updatedAt: new Date().toISOString(),
      updatedBy: interaction.user.id,
    });

    await publishOrRefreshRoleInfoPanel({
      guild: interaction.guild,
      ctx,
    });

    await interaction.editReply({
      content: `${nextEnabled ? "✅" : "⏸️"} Kategori **${target.title}** sekarang **${nextEnabled ? "Ditampilkan" : "Disembunyikan"}** di panel Role Info!`,
      components: [],
    });
  },
});

/**
 * 4. Admin memilih kategori di `/roleinfo remove` -> hapus kategori & refresh panel
 */
export const roleInfoAdminRemoveSelectHandler = defineStringSelect({
  customIdPrefix: ROLEINFO_CUSTOM_IDS.ADMIN_REMOVE_SELECT,
  guildOnly: true,
  async execute(interaction, ctx) {
    if (!interaction.guild) return;
    await interaction.deferUpdate();

    const categoryId = interaction.values[0];
    const data = getRoleInfoGuildData(interaction.guild.id);
    const target = data.categories.find((c) => c.id === categoryId);

    if (!target) {
      await interaction.editReply({
        content: "❌ Kategori tidak ditemukan.",
        components: [],
      });
      return;
    }

    const nextCategories = data.categories.filter((c) => c.id !== categoryId);
    await saveRoleInfoGuildData(interaction.guild.id, {
      ...data,
      categories: nextCategories,
      updatedAt: new Date().toISOString(),
      updatedBy: interaction.user.id,
    });

    await publishOrRefreshRoleInfoPanel({
      guild: interaction.guild,
      ctx,
    });

    await interaction.editReply({
      content: `🗑️ Kategori **${target.title}** telah dihapus dari Role Info.`,
      components: [],
    });
  },
});

/**
 * 5. Submit Modal Tambah / Edit Kategori (`roleinfo:modal_upsert:<categoryId>:<emojiName>`)
 */
export const roleInfoUpsertModalHandler = defineModal({
  customIdPrefix: ROLEINFO_CUSTOM_IDS.MODAL_UPSERT,
  guildOnly: true,
  async execute(interaction, ctx) {
    if (!interaction.guild) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const parts = interaction.customId.split(":");
    const categoryId = parts[2] ?? `custom_${Date.now()}`;
    const emojiName = parts[3] ?? "roles_galaxy";

    const title = interaction.fields
      .getTextInputValue(ROLEINFO_CUSTOM_IDS.FIELD_TITLE)
      .trim();
    const summary = interaction.fields
      .getTextInputValue(ROLEINFO_CUSTOM_IDS.FIELD_SUMMARY)
      .trim();
    const content = interaction.fields
      .getTextInputValue(ROLEINFO_CUSTOM_IDS.FIELD_CONTENT)
      .trim();
    const buttonLabel =
      interaction.fields
        .getTextInputValue(ROLEINFO_CUSTOM_IDS.FIELD_BUTTON_LABEL)
        .trim() || undefined;
    const buttonUrlRaw = interaction.fields
      .getTextInputValue(ROLEINFO_CUSTOM_IDS.FIELD_BUTTON_URL)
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

    const data = getRoleInfoGuildData(interaction.guild.id);
    const existingIdx = data.categories.findIndex((c) => c.id === categoryId);

    if (existingIdx === -1 && data.categories.length >= 25) {
      await interaction.editReply({
        content: "❌ Maksimal 25 kategori dalam satu menu dropdown Discord.",
      });
      return;
    }

    const iconMeta =
      ROLEINFO_ICON_CHOICES.find((c) => c.emojiName === emojiName) ??
      ROLEINFO_ICON_CHOICES[0]!;

    const existing = existingIdx >= 0 ? data.categories[existingIdx] : undefined;
    const upserted: RoleInfoCategory = {
      id: categoryId,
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

    const nextCategories = [...data.categories];
    if (existingIdx >= 0) {
      nextCategories[existingIdx] = upserted;
    } else {
      nextCategories.push(upserted);
    }

    await saveRoleInfoGuildData(interaction.guild.id, {
      ...data,
      categories: nextCategories,
      updatedAt: new Date().toISOString(),
      updatedBy: interaction.user.id,
    });

    const refreshed = await publishOrRefreshRoleInfoPanel({
      guild: interaction.guild,
      ctx,
    });

    await interaction.editReply({
      content: [
        `✅ Kategori Role Info **${title}** berhasil ${existing ? "diperbarui" : "ditambahkan"}!`,
        refreshed
          ? `🔄 Panel live di <#${refreshed.channelId}> ikut diperbarui otomatis.`
          : "Gunakan `/roleinfo panel` untuk menampilkan panel Role Info ke channel pilihan.",
      ].join("\n"),
    });
  },
});
