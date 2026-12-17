import {
  ActionRowBuilder,
  ChannelType,
  MessageFlags,
  ModalBuilder,
  PermissionFlagsBits,
  SlashCommandBuilder,
  TextInputBuilder,
  TextInputStyle,
} from "discord.js";
import { defineCommand } from "../../../core/types.js";
import {
  createErrorEmbed,
  createInfoEmbed,
  createSuccessEmbed,
} from "../../../shared/embeds.js";
import {
  getRecruitmentData,
  RECRUIT_CUSTOM_IDS,
  refreshLiveRecruitmentPanel,
  removeDivision,
  saveRecruitmentSetup,
  sendRecruitmentPanel,
  toggleDivisionOpen,
  upsertDivision,
} from "../recruitment.service.js";

export const recruitCommand = defineCommand({
  data: new SlashCommandBuilder()
    .setName("recruit")
    .setDescription("Kelola Open Recruitment & divisi staf Delastro.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub
        .setName("setup")
        .setDescription(
          "Atur channel review lamaran, role peninjau, & status buka/tutup recruitment.",
        )
        .addChannelOption((opt) =>
          opt
            .setName("review-channel")
            .setDescription("Channel khusus staf tempat formulir lamaran masuk")
            .addChannelTypes(ChannelType.GuildText),
        )
        .addRoleOption((opt) =>
          opt
            .setName("reviewer-role")
            .setDescription("Role staf yang di-ping & boleh review lamaran"),
        )
        .addBooleanOption((opt) =>
          opt
            .setName("open")
            .setDescription("Buka (true) atau tutup (false) recruitment global"),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("set-intro")
        .setDescription(
          "Ubah teks deskripsi & syarat umum yang tampil di panel recruitment.",
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("division-add")
        .setDescription("Tambahkan atau perbarui divisi yang dibuka.")
        .addStringOption((opt) =>
          opt
            .setName("name")
            .setDescription("Nama divisi (misal: Moderator, Event, Partner)")
            .setRequired(true),
        )
        .addStringOption((opt) =>
          opt
            .setName("description")
            .setDescription("Deskripsi singkat tugas divisi (maks 100 karakter)")
            .setRequired(true),
        )
        .addIntegerOption((opt) =>
          opt
            .setName("slots")
            .setDescription("Jumlah slot/kuota divisi (opsional)")
            .setMinValue(1)
            .setMaxValue(99),
        )
        .addRoleOption((opt) =>
          opt
            .setName("role")
            .setDescription(
              "Role Discord yang otomatis diberikan saat pelamar diterima (opsional)",
            ),
        )
        .addStringOption((opt) =>
          opt
            .setName("emoji")
            .setDescription("Emoji Unicode atau custom <:nama:id> (opsional)"),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("division-toggle")
        .setDescription("Buka atau tutup pendaftaran untuk divisi tertentu.")
        .addStringOption((opt) =>
          opt
            .setName("division")
            .setDescription("Nama atau ID divisi")
            .setRequired(true),
        )
        .addBooleanOption((opt) =>
          opt
            .setName("open")
            .setDescription("True untuk buka, false untuk tutup")
            .setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("division-remove")
        .setDescription("Hapus divisi dari panel recruitment.")
        .addStringOption((opt) =>
          opt
            .setName("division")
            .setDescription("Nama atau ID divisi yang ingin dihapus")
            .setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("list")
        .setDescription("Lihat konfigurasi recruitment & semua divisi."),
    )
    .addSubcommand((sub) =>
      sub
        .setName("panel")
        .setDescription("Kirim Panel Open Recruitment (Card V2) ke channel.")
        .addChannelOption((opt) =>
          opt
            .setName("channel")
            .setDescription("Channel tujuan panel (default: channel ini)")
            .addChannelTypes(
              ChannelType.GuildText,
              ChannelType.GuildAnnouncement,
            ),
        ),
    ),
  guildOnly: true,
  async execute(interaction, ctx) {
    if (!interaction.guild) return;

    const sub = interaction.options.getSubcommand();

    if (sub === "set-intro") {
      const data = getRecruitmentData(interaction.guild.id);
      const modal = new ModalBuilder()
        .setCustomId(RECRUIT_CUSTOM_IDS.INTRO_MODAL)
        .setTitle("Edit Intro & Syarat Open Recruitment");

      const input = new TextInputBuilder()
        .setCustomId(RECRUIT_CUSTOM_IDS.FIELD_INTRO_TEXT)
        .setLabel("Deskripsi & Syarat Umum (mendukung Markdown)")
        .setPlaceholder(
          "Tulis info recruitment, syarat minimal umur, keaktifan, dll...",
        )
        .setStyle(TextInputStyle.Paragraph)
        .setMaxLength(1500)
        .setRequired(true);

      if (data.introText) {
        input.setValue(data.introText);
      }

      modal.addComponents(
        new ActionRowBuilder<TextInputBuilder>().addComponents(input),
      );
      await interaction.showModal(modal);
      return;
    }

    if (sub === "setup") {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const reviewChannel = interaction.options.getChannel("review-channel");
      const reviewerRole = interaction.options.getRole("reviewer-role");
      const isOpen = interaction.options.getBoolean("open");

      const updated = await saveRecruitmentSetup({
        guildId: interaction.guild.id,
        reviewChannelId: reviewChannel?.id,
        reviewerRoleId: reviewerRole?.id,
        isOpen: isOpen ?? undefined,
        updatedBy: interaction.user.id,
      });

      const refreshed = await refreshLiveRecruitmentPanel(
        interaction.guild,
        ctx.emojis,
        ctx.logger,
      );

      await interaction.editReply({
        embeds: [
          createSuccessEmbed(
            "Setup Open Recruitment Disimpan ✨",
            [
              `• **Status Global:** ${updated.isOpen ? "🟢 Dibuka" : "🔴 Ditutup"}`,
              `• **Channel Review:** ${updated.reviewChannelId ? `<#${updated.reviewChannelId}>` : "Belum diatur"}`,
              `• **Role Peninjau:** ${updated.reviewerRoleId ? `<@&${updated.reviewerRoleId}>` : "Admin Server"}`,
              "",
              "Tambah divisi dengan `/recruit division-add`, lalu kirim panel dengan `/recruit panel`!",
              refreshed ? "\n♻️ Panel live otomatis diperbarui!" : "",
            ].join("\n"),
          ),
        ],
      });
      return;
    }

    if (sub === "division-add") {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const name = interaction.options.getString("name", true);
      const description = interaction.options.getString("description", true);
      const slots = interaction.options.getInteger("slots") ?? undefined;
      const role = interaction.options.getRole("role");
      const emoji = interaction.options.getString("emoji") ?? undefined;

      const res = await upsertDivision({
        guildId: interaction.guild.id,
        name,
        description,
        slots,
        emoji,
        rewardRoleId: role?.id,
        updatedBy: interaction.user.id,
      });

      if (!res.ok) {
        await interaction.editReply({
          embeds: [createErrorEmbed("Gagal Menambah Divisi", res.reason)],
        });
        return;
      }

      const refreshed = await refreshLiveRecruitmentPanel(
        interaction.guild,
        ctx.emojis,
        ctx.logger,
      );

      await interaction.editReply({
        embeds: [
          createSuccessEmbed(
            res.created ? "Divisi Ditambahkan ✨" : "Divisi Diperbarui ✨",
            [
              `• **Divisi:** ${res.division.emoji ? `${res.division.emoji} ` : ""}**${res.division.name}** (\`${res.division.id}\`)`,
              `• **Deskripsi:** ${res.division.description}`,
              `• **Kuota:** ${res.division.slots ? `${res.division.slots} slot` : "Terbuka"}`,
              `• **Auto-Role saat Diterima:** ${res.division.rewardRoleId ? `<@&${res.division.rewardRoleId}>` : "Tidak ada"}`,
              refreshed
                ? "\n♻️ Panel Open Recruitment otomatis diperbarui!"
                : "\nJalankan `/recruit panel` untuk menampilkan panel.",
            ].join("\n"),
          ),
        ],
      });
      return;
    }

    if (sub === "division-toggle") {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const query = interaction.options.getString("division", true);
      const open = interaction.options.getBoolean("open", true);

      const updated = await toggleDivisionOpen(
        interaction.guild.id,
        query,
        open,
        interaction.user.id,
      );

      if (!updated) {
        await interaction.editReply({
          embeds: [
            createErrorEmbed(
              "Divisi Tidak Ditemukan",
              `Tidak ada divisi bernama \`${query}\`. Cek daftar divisi lewat \`/recruit list\`.`,
            ),
          ],
        });
        return;
      }

      const refreshed = await refreshLiveRecruitmentPanel(
        interaction.guild,
        ctx.emojis,
        ctx.logger,
      );

      await interaction.editReply({
        embeds: [
          createSuccessEmbed(
            "Status Divisi Diperbarui",
            `Divisi **${updated.name}** sekarang **${updated.open ? "🟢 Dibuka" : "🔴 Ditutup"}**.${refreshed ? "\n♻️ Panel live otomatis diperbarui!" : ""}`,
          ),
        ],
      });
      return;
    }

    if (sub === "division-remove") {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const query = interaction.options.getString("division", true);
      const removed = await removeDivision(
        interaction.guild.id,
        query,
        interaction.user.id,
      );

      if (!removed) {
        await interaction.editReply({
          embeds: [
            createErrorEmbed(
              "Divisi Tidak Ditemukan",
              `Tidak ada divisi bernama \`${query}\`. Cek daftar divisi lewat \`/recruit list\`.`,
            ),
          ],
        });
        return;
      }

      const refreshed = await refreshLiveRecruitmentPanel(
        interaction.guild,
        ctx.emojis,
        ctx.logger,
      );

      await interaction.editReply({
        embeds: [
          createSuccessEmbed(
            "Divisi Dihapus",
            `Divisi **${removed.name}** telah dihapus dari Open Recruitment.${refreshed ? "\n♻️ Panel live otomatis diperbarui!" : ""}`,
          ),
        ],
      });
      return;
    }

    if (sub === "list") {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const data = getRecruitmentData(interaction.guild.id);
      const divLines =
        data.divisions.length > 0
          ? data.divisions.map(
              (d) =>
                `${d.open ? "🟢" : "🔴"} **${d.name}** (\`${d.id}\`)${d.slots ? ` • ${d.slots} slot` : ""}${d.rewardRoleId ? ` • <@&${d.rewardRoleId}>` : ""}\n  ↳ ${d.description}`,
            )
          : ["*Belum ada divisi yang ditambahkan.*"];

      await interaction.editReply({
        embeds: [
          createInfoEmbed(
            "Daftar Divisi — Delastro Open Recruitment",
            [
              `• **Status Global:** ${data.isOpen ? "🟢 Dibuka" : "🔴 Ditutup"}`,
              `• **Channel Review:** ${data.reviewChannelId ? `<#${data.reviewChannelId}>` : "Belum diatur"}`,
              `• **Role Peninjau:** ${data.reviewerRoleId ? `<@&${data.reviewerRoleId}>` : "Admin Server"}`,
              "",
              ...divLines,
            ].join("\n"),
          ),
        ],
      });
      return;
    }

    if (sub === "panel") {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const data = getRecruitmentData(interaction.guild.id);
      if (!data.reviewChannelId) {
        await interaction.editReply({
          embeds: [
            createErrorEmbed(
              "Belum Di-Setup",
              "Jalankan `/recruit setup review-channel:#channel` terlebih dahulu agar formulir lamaran punya channel tujuan.",
            ),
          ],
        });
        return;
      }

      const selected = interaction.options.getChannel("channel");
      const targetId = selected?.id ?? interaction.channelId;
      const target =
        interaction.guild.channels.cache.get(targetId) ??
        (await interaction.guild.channels.fetch(targetId).catch(() => null));

      if (
        !target ||
        (target.type !== ChannelType.GuildText &&
          target.type !== ChannelType.GuildAnnouncement)
      ) {
        await interaction.editReply({
          embeds: [
            createErrorEmbed(
              "Channel Tidak Valid",
              "Panel recruitment hanya dapat dikirim ke channel bertipe **Text** atau **Announcement**.",
            ),
          ],
        });
        return;
      }

      await sendRecruitmentPanel(target, ctx.emojis);

      await interaction.editReply({
        embeds: [
          createSuccessEmbed(
            "Panel Open Recruitment Terkirim ✨",
            `Panel Open Recruitment (Card V2) berhasil dikirim ke ${target}.\nSetiap perubahan divisi, intro, atau status buka/tutup akan otomatis me-refresh panel ini!`,
          ),
        ],
      });
    }
  },
});
