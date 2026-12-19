import {
  ActionRowBuilder,
  ChannelType,
  ContainerBuilder,
  MessageFlags,
  type NewsChannel,
  PermissionFlagsBits,
  SlashCommandBuilder,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  type TextChannel,
  TextDisplayBuilder,
} from "discord.js";
import { defineCommand } from "../../../core/types.js";
import { BRAND } from "../../../shared/constants.js";
import {
  buildRoleInfoEditorModal,
  getRoleInfoGuildData,
  publishOrRefreshRoleInfoPanel,
  saveRoleInfoGuildData,
} from "../roleinfo.service.js";
import {
  ROLEINFO_CUSTOM_IDS,
  ROLEINFO_EMOJI_NAME,
  ROLEINFO_ICON_CHOICES,
  createDefaultRoleInfoCategories,
} from "../roleinfo.store.js";

export const roleInfoCommand = defineCommand({
  guildOnly: true,
  data: new SlashCommandBuilder()
    .setName("roleinfo")
    .setDescription(
      "Kelola Delastro Role Info Panel (Pusat Informasi Role V2 dengan dropdown)",
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub
        .setName("panel")
        .setDescription(
          "Kirim panel Pusat Informasi Role V2 + banner ke channel pilihan",
        )
        .addChannelOption((opt) =>
          opt
            .setName("channel")
            .setDescription("Channel tujuan (kosongkan untuk channel saat ini)")
            .addChannelTypes(
              ChannelType.GuildText,
              ChannelType.GuildAnnouncement,
            )
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("add")
        .setDescription("Tambah kategori role info baru lewat form (Modal)")
        .addStringOption((opt) =>
          opt
            .setName("icon")
            .setDescription("Pilih icon Delastro Galaxy untuk kategori ini")
            .setRequired(false)
            .addChoices(
              ...ROLEINFO_ICON_CHOICES.map((c) => ({
                name: c.name,
                value: c.emojiName,
              })),
            ),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("edit")
        .setDescription(
          "Pilih kategori role info yang ingin diedit isinya lewat form (Modal)",
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("link-channel")
        .setDescription(
          "Pasang tombol pintas channel pada kategori role info tertentu",
        )
        .addStringOption((opt) =>
          opt
            .setName("id-kategori")
            .setDescription(
              "ID kategori (lihat di /roleinfo list, contoh: self_roles, booster_donator)",
            )
            .setRequired(true),
        )
        .addChannelOption((opt) =>
          opt
            .setName("channel")
            .setDescription(
              "Channel tujuan tombol pintas (kosongkan jika ingin menghapus link channel)",
            )
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("toggle")
        .setDescription("Tampilkan atau sembunyikan kategori role info tertentu"),
    )
    .addSubcommand((sub) =>
      sub
        .setName("remove")
        .setDescription("Hapus kategori dari daftar Role Info"),
    )
    .addSubcommand((sub) =>
      sub
        .setName("list")
        .setDescription("Lihat semua kategori Role Info beserta ID & statusnya"),
    )
    .addSubcommand((sub) =>
      sub
        .setName("reset-defaults")
        .setDescription(
          "Kembalikan seluruh daftar kategori ke 6 kategori Role Info bawaan Delastro",
        ),
    ),

  async execute(interaction, ctx) {
    if (!interaction.guild) return;

    const guild = interaction.guild;
    const sub = interaction.options.getSubcommand();
    const data = getRoleInfoGuildData(guild.id);

    // ── /roleinfo add (showModal langsung sebelum deferReply) ─────────────
    if (sub === "add") {
      if (data.categories.length >= 25) {
        await interaction.reply({
          content: "❌ Maksimal 25 kategori dalam 1 dropdown Discord.",
          flags: MessageFlags.Ephemeral,
        });
        return;
      }

      const emojiName =
        interaction.options.getString("icon") ?? ROLEINFO_EMOJI_NAME;
      const newId = `rolecat_${Date.now().toString(36)}`;
      const modal = buildRoleInfoEditorModal({ categoryId: newId, emojiName });

      await interaction.showModal(modal);
      return;
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    // ── /roleinfo panel ───────────────────────────────────────────────────
    if (sub === "panel") {
      const chosen =
        interaction.options.getChannel("channel") ?? interaction.channel;

      if (
        !chosen ||
        (chosen.type !== ChannelType.GuildText &&
          chosen.type !== ChannelType.GuildAnnouncement)
      ) {
        await interaction.editReply({
          content:
            "❌ Pilih channel teks biasa atau channel pengumuman (Announcement).",
        });
        return;
      }

      const res = await publishOrRefreshRoleInfoPanel({
        guild,
        ctx,
        targetChannel: chosen as TextChannel | NewsChannel,
        forceNewMessage: true,
        updatedBy: interaction.user.id,
      });

      await interaction.editReply({
        content: res
          ? `✅ Panel **Delastro Role Info V2** beserta banner & \`${data.categories.filter((c) => c.enabled).length}\` kategori role berhasil dikirim ke <#${res.channelId}>!`
          : `❌ Gagal mengirim panel ke <#${chosen.id}>.`,
      });
      return;
    }

    // ── /roleinfo edit | toggle | remove ──────────────────────────────────
    if (sub === "edit" || sub === "toggle" || sub === "remove") {
      if (data.categories.length === 0) {
        await interaction.editReply({
          content:
            "Belum ada kategori Role Info. Gunakan `/roleinfo add` atau `/roleinfo reset-defaults`.",
        });
        return;
      }

      const customId =
        sub === "edit"
          ? ROLEINFO_CUSTOM_IDS.ADMIN_EDIT_SELECT
          : sub === "toggle"
            ? ROLEINFO_CUSTOM_IDS.ADMIN_TOGGLE_SELECT
            : ROLEINFO_CUSTOM_IDS.ADMIN_REMOVE_SELECT;

      const placeholder =
        sub === "edit"
          ? "Pilih kategori role yang ingin diedit..."
          : sub === "toggle"
            ? "Pilih kategori yang ingin ditampilkan / disembunyikan..."
            : "Pilih kategori yang ingin dihapus...";

      const select = new StringSelectMenuBuilder()
        .setCustomId(customId)
        .setPlaceholder(placeholder)
        .addOptions(
          data.categories.slice(0, 25).map((c) =>
            new StringSelectMenuOptionBuilder()
              .setValue(c.id)
              .setLabel(c.title.slice(0, 100))
              .setDescription(
                `[${c.enabled ? "Aktif" : "Disembunyikan"}] ${c.summary}`.slice(
                  0,
                  100,
                ),
              )
              .setEmoji(ctx.emojis.forButton(c.emojiName, c.fallbackEmoji)),
          ),
        );

      await interaction.editReply({
        content:
          sub === "edit"
            ? "📝 Pilih kategori Role Info di bawah untuk membuka form editor:"
            : sub === "toggle"
              ? "👁️ Pilih kategori untuk mengubah status tampil / sembunyi:"
              : "🗑️ Pilih kategori yang ingin dihapus dari Role Info:",
        components: [
          new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(select),
        ],
      });
      return;
    }

    // ── /roleinfo link-channel ────────────────────────────────────────────
    if (sub === "link-channel") {
      const catId = interaction.options.getString("id-kategori", true).trim();
      const targetChannel = interaction.options.getChannel("channel");

      const idx = data.categories.findIndex((c) => c.id === catId);
      if (idx === -1) {
        await interaction.editReply({
          content: `❌ Kategori dengan ID \`${catId}\` tidak ditemukan. Cek ID di \`/roleinfo list\`.`,
        });
        return;
      }

      const nextCategories = [...data.categories];
      nextCategories[idx] = {
        ...nextCategories[idx]!,
        linkedChannelId: targetChannel?.id,
      };

      await saveRoleInfoGuildData(guild.id, {
        ...data,
        categories: nextCategories,
        updatedAt: new Date().toISOString(),
        updatedBy: interaction.user.id,
      });

      await interaction.editReply({
        content: targetChannel
          ? `✅ Tombol pintas kategori **${nextCategories[idx]!.title}** sekarang mengarah ke <#${targetChannel.id}>!`
          : `🗑️ Tombol pintas channel pada kategori **${nextCategories[idx]!.title}** telah dihapus.`,
      });
      return;
    }

    // ── /roleinfo list ────────────────────────────────────────────────────
    if (sub === "list") {
      const roleIcon = ctx.emojis.format(ROLEINFO_EMOJI_NAME, "🎭");
      const lines =
        data.categories.length > 0
          ? data.categories.map((c, idx) => {
              const icon = ctx.emojis.format(c.emojiName, c.fallbackEmoji);
              const state = c.enabled ? "✅" : "⏸️";
              const ch = c.linkedChannelId ? ` → <#${c.linkedChannelId}>` : "";
              return `\`${String(idx + 1).padStart(2, "0")}\` ${state} ${icon} **${c.title}** (\`${c.id}\`)${ch}`;
            })
          : ["*Belum ada kategori Role Info.*"];

      const card = new ContainerBuilder()
        .setAccentColor(BRAND.COLORS.PRIMARY)
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            [
              `-# ${guild.name} • Role Info Config`,
              `### ${roleIcon} Daftar Kategori Role Info (${data.categories.length}/25)`,
              ...lines,
              "",
              `• **Panel Live:** ${data.panelChannelId ? `<#${data.panelChannelId}>` : "*Belum dikirim (`/roleinfo panel`)*"}`,
            ].join("\n"),
          ),
        );

      await interaction.editReply({
        components: [card],
        flags: MessageFlags.IsComponentsV2,
      });
      return;
    }

    // ── /roleinfo reset-defaults ──────────────────────────────────────────
    if (sub === "reset-defaults") {
      const defaults = createDefaultRoleInfoCategories();
      await saveRoleInfoGuildData(guild.id, {
        ...data,
        categories: defaults,
        updatedAt: new Date().toISOString(),
        updatedBy: interaction.user.id,
      });

      await publishOrRefreshRoleInfoPanel({ guild, ctx });

      await interaction.editReply({
        content: `✅ Daftar kategori Role Info telah dikembalikan ke **${defaults.length} kategori bawaan Delastro**!`,
      });
    }
  },
});
