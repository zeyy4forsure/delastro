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
  buildTopicEditorModal,
  getGuideGuildData,
  publishOrRefreshGuidePanel,
  saveGuideGuildData,
} from "../guide.service.js";
import {
  GUIDE_CUSTOM_IDS,
  GUIDE_EMOJI_NAME,
  GUIDE_ICON_CHOICES,
  createDefaultGuideTopics,
} from "../guide.store.js";

export const guideCommand = defineCommand({
  guildOnly: true,
  data: new SlashCommandBuilder()
    .setName("guide")
    .setDescription(
      "Kelola Delastro Server Guide (Pusat Informasi & Panduan Member V2)",
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub
        .setName("panel")
        .setDescription(
          "Kirim panel Pusat Informasi & Server Guide V2 + banner ke channel pilihan",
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
        .setDescription("Tambah topik panduan baru lewat form (Modal)")
        .addStringOption((opt) =>
          opt
            .setName("icon")
            .setDescription("Pilih icon Delastro Galaxy untuk topik baru ini")
            .setRequired(false)
            .addChoices(
              ...GUIDE_ICON_CHOICES.map((c) => ({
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
          "Pilih topik yang ingin diedit isinya lewat form (Modal)",
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("link-channel")
        .setDescription(
          "Pasang tombol pintas channel pada topik panduan tertentu (misal #ticket, #role-hub)",
        )
        .addStringOption((opt) =>
          opt
            .setName("id-topik")
            .setDescription(
              "ID topik (lihat di /guide list, contoh: verified, roles, report_ticket)",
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
        .setDescription("Tampilkan atau sembunyikan topik panduan tertentu"),
    )
    .addSubcommand((sub) =>
      sub
        .setName("remove")
        .setDescription("Hapus topik dari daftar Server Guide"),
    )
    .addSubcommand((sub) =>
      sub
        .setName("list")
        .setDescription("Lihat semua topik Server Guide beserta ID & statusnya"),
    )
    .addSubcommand((sub) =>
      sub
        .setName("reset-defaults")
        .setDescription(
          "Kembalikan seluruh daftar topik ke 11 panduan bawaan Delastro",
        ),
    ),

  async execute(interaction, ctx) {
    if (!interaction.guild) return;

    const guild = interaction.guild;
    const sub = interaction.options.getSubcommand();
    const data = getGuideGuildData(guild.id);

    // ── /guide add (harus showModal langsung sebelum deferReply) ──────────
    if (sub === "add") {
      if (data.topics.length >= 25) {
        await interaction.reply({
          content: "❌ Maksimal 25 topik panduan dalam 1 dropdown Discord.",
          flags: MessageFlags.Ephemeral,
        });
        return;
      }

      const emojiName =
        interaction.options.getString("icon") ?? GUIDE_EMOJI_NAME;
      const newId = `topic_${Date.now().toString(36)}`;
      const modal = buildTopicEditorModal({ topicId: newId, emojiName });

      await interaction.showModal(modal);
      return;
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    // ── /guide panel ──────────────────────────────────────────────────────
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

      const res = await publishOrRefreshGuidePanel({
        guild,
        ctx,
        targetChannel: chosen as TextChannel | NewsChannel,
        forceNewMessage: true,
        updatedBy: interaction.user.id,
      });

      await interaction.editReply({
        content: res
          ? `✅ Panel **Delastro Server Guide V2** beserta banner & \`${data.topics.filter((t) => t.enabled).length}\` topik panduan berhasil dikirim ke <#${res.channelId}>!`
          : `❌ Gagal mengirim panel ke <#${chosen.id}>.`,
      });
      return;
    }

    // ── /guide edit | toggle | remove (dropdown pemilih topik) ───────────
    if (sub === "edit" || sub === "toggle" || sub === "remove") {
      if (data.topics.length === 0) {
        await interaction.editReply({
          content:
            "Belum ada topik panduan. Gunakan `/guide add` atau `/guide reset-defaults`.",
        });
        return;
      }

      const customId =
        sub === "edit"
          ? GUIDE_CUSTOM_IDS.ADMIN_EDIT_SELECT
          : sub === "toggle"
            ? GUIDE_CUSTOM_IDS.ADMIN_TOGGLE_SELECT
            : GUIDE_CUSTOM_IDS.ADMIN_REMOVE_SELECT;

      const placeholder =
        sub === "edit"
          ? "Pilih topik yang ingin diedit..."
          : sub === "toggle"
            ? "Pilih topik yang ingin ditampilkan / disembunyikan..."
            : "Pilih topik yang ingin dihapus...";

      const select = new StringSelectMenuBuilder()
        .setCustomId(customId)
        .setPlaceholder(placeholder)
        .addOptions(
          data.topics.slice(0, 25).map((t) =>
            new StringSelectMenuOptionBuilder()
              .setValue(t.id)
              .setLabel(t.title.slice(0, 100))
              .setDescription(
                `[${t.enabled ? "Aktif" : "Disembunyikan"}] ${t.summary}`.slice(
                  0,
                  100,
                ),
              )
              .setEmoji(ctx.emojis.forButton(t.emojiName, t.fallbackEmoji)),
          ),
        );

      await interaction.editReply({
        content:
          sub === "edit"
            ? "📝 Pilih topik panduan di bawah untuk membuka form editor:"
            : sub === "toggle"
              ? "👁️ Pilih topik untuk mengubah status tampil / sembunyi:"
              : "🗑️ Pilih topik yang ingin dihapus dari Server Guide:",
        components: [
          new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(select),
        ],
      });
      return;
    }

    // ── /guide link-channel ───────────────────────────────────────────────
    if (sub === "link-channel") {
      const topicId = interaction.options.getString("id-topik", true).trim();
      const targetChannel = interaction.options.getChannel("channel");

      const idx = data.topics.findIndex((t) => t.id === topicId);
      if (idx === -1) {
        await interaction.editReply({
          content: `❌ Topik dengan ID \`${topicId}\` tidak ditemukan. Cek ID di \`/guide list\`.`,
        });
        return;
      }

      const nextTopics = [...data.topics];
      nextTopics[idx] = {
        ...nextTopics[idx]!,
        linkedChannelId: targetChannel?.id,
      };

      await saveGuideGuildData(guild.id, {
        ...data,
        topics: nextTopics,
        updatedAt: new Date().toISOString(),
        updatedBy: interaction.user.id,
      });

      await interaction.editReply({
        content: targetChannel
          ? `✅ Tombol pintas topik **${nextTopics[idx]!.title}** sekarang mengarah ke <#${targetChannel.id}>!`
          : `🗑️ Tombol pintas channel pada topik **${nextTopics[idx]!.title}** telah dihapus.`,
      });
      return;
    }

    // ── /guide list ───────────────────────────────────────────────────────
    if (sub === "list") {
      const guideIcon = ctx.emojis.format(GUIDE_EMOJI_NAME, "🧭");
      const lines =
        data.topics.length > 0
          ? data.topics.map((t, idx) => {
              const icon = ctx.emojis.format(t.emojiName, t.fallbackEmoji);
              const state = t.enabled ? "✅" : "⏸️";
              const ch = t.linkedChannelId ? ` → <#${t.linkedChannelId}>` : "";
              return `\`${String(idx + 1).padStart(2, "0")}\` ${state} ${icon} **${t.title}** (\`${t.id}\`)${ch}`;
            })
          : ["*Belum ada topik panduan.*"];

      const card = new ContainerBuilder()
        .setAccentColor(BRAND.COLORS.PRIMARY)
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            [
              `-# ${guild.name} • Server Guide Config`,
              `### ${guideIcon} Daftar Topik Server Guide (${data.topics.length}/25)`,
              ...lines,
              "",
              `• **Panel Live:** ${data.panelChannelId ? `<#${data.panelChannelId}>` : "*Belum dikirim (`/guide panel`)*"}`,
            ].join("\n"),
          ),
        );

      await interaction.editReply({
        components: [card],
        flags: MessageFlags.IsComponentsV2,
      });
      return;
    }

    // ── /guide reset-defaults ─────────────────────────────────────────────
    if (sub === "reset-defaults") {
      const defaults = createDefaultGuideTopics();
      await saveGuideGuildData(guild.id, {
        ...data,
        topics: defaults,
        updatedAt: new Date().toISOString(),
        updatedBy: interaction.user.id,
      });

      await publishOrRefreshGuidePanel({ guild, ctx });

      await interaction.editReply({
        content: `✅ Daftar topik Server Guide telah dikembalikan ke **${defaults.length} panduan bawaan Delastro**!`,
      });
    }
  },
});
