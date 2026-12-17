import {
  ActionRowBuilder,
  GuildMember,
  MessageFlags,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
} from "discord.js";
import {
  defineButton,
  defineModal,
  defineStringSelect,
} from "../../../core/types.js";
import {
  createErrorEmbed,
  createSuccessEmbed,
} from "../../../shared/embeds.js";
import {
  buildRecruitmentPanelContainer,
  findDivision,
  getRecruitmentData,
  RECRUIT_CUSTOM_IDS,
  refreshLiveRecruitmentPanel,
  reviewApplication,
  saveRecruitmentSetup,
  submitApplication,
} from "../recruitment.service.js";

export const recruitDivisionSelect = defineStringSelect({
  customIdPrefix: RECRUIT_CUSTOM_IDS.DIVISION_SELECT,
  guildOnly: true,
  async execute(interaction, ctx) {
    if (!interaction.guild) return;

    const divisionId = interaction.values[0];
    if (!divisionId) return;

    const data = getRecruitmentData(interaction.guild.id);
    const division = findDivision(interaction.guild.id, divisionId);

    if (!data.isOpen || !division || !division.open) {
      await interaction.reply({
        embeds: [
          createErrorEmbed(
            "Divisi Tidak Tersedia",
            "Maaf, recruitment atau divisi ini sedang ditutup.",
          ),
        ],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const modal = new ModalBuilder()
      .setCustomId(`${RECRUIT_CUSTOM_IDS.APPLY_MODAL}:${division.id}`)
      .setTitle(`Form Lamaran — ${division.name}`.slice(0, 45));

    modal.addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId(RECRUIT_CUSTOM_IDS.FIELD_NICK_AGE)
          .setLabel("Nama Panggilan & Umur")
          .setPlaceholder("Contoh: Luna, 19 tahun")
          .setStyle(TextInputStyle.Short)
          .setMaxLength(100)
          .setRequired(true),
      ),
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId(RECRUIT_CUSTOM_IDS.FIELD_ACTIVE)
          .setLabel("Jam Aktif / Ketersediaan Waktu")
          .setPlaceholder("Contoh: Sore - malam (17.00 - 23.00 WIB)")
          .setStyle(TextInputStyle.Short)
          .setMaxLength(150)
          .setRequired(true),
      ),
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId(RECRUIT_CUSTOM_IDS.FIELD_EXPERIENCE)
          .setLabel(`Pengalaman terkait ${division.name}`)
          .setPlaceholder(
            "Ceritakan pengalamanmu (atau tulis belum ada jika baru pertama kali)",
          )
          .setStyle(TextInputStyle.Paragraph)
          .setMaxLength(800)
          .setRequired(true),
      ),
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId(RECRUIT_CUSTOM_IDS.FIELD_MOTIVATION)
          .setLabel("Alasan Bergabung & Kontribusi untuk Delastro")
          .setPlaceholder("Apa yang ingin kamu bawa untuk komunitas Delastro?")
          .setStyle(TextInputStyle.Paragraph)
          .setMaxLength(800)
          .setRequired(true),
      ),
    );

    await interaction.showModal(modal);

    // Reset dropdown selection cleanly in background
    void interaction.message
      .edit({
        components: [
          buildRecruitmentPanelContainer(
            interaction.guild.name,
            interaction.guild.id,
            ctx.emojis,
          ),
        ],
        flags: MessageFlags.IsComponentsV2,
      })
      .catch(() => {});
  },
});

export const recruitApplyModal = defineModal({
  customIdPrefix: RECRUIT_CUSTOM_IDS.APPLY_MODAL,
  guildOnly: true,
  async execute(interaction, ctx) {
    if (!interaction.guild) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const divisionId = interaction.customId.split(":")[1] ?? "";
    const member =
      interaction.member instanceof GuildMember
        ? interaction.member
        : await interaction.guild.members.fetch(interaction.user.id);

    const result = await submitApplication({
      guild: interaction.guild,
      member,
      divisionId,
      nicknameAge: interaction.fields.getTextInputValue(
        RECRUIT_CUSTOM_IDS.FIELD_NICK_AGE,
      ),
      activeHours: interaction.fields.getTextInputValue(
        RECRUIT_CUSTOM_IDS.FIELD_ACTIVE,
      ),
      experience: interaction.fields.getTextInputValue(
        RECRUIT_CUSTOM_IDS.FIELD_EXPERIENCE,
      ),
      motivation: interaction.fields.getTextInputValue(
        RECRUIT_CUSTOM_IDS.FIELD_MOTIVATION,
      ),
      logger: ctx.logger,
      emojis: ctx.emojis,
    });

    if (!result.ok) {
      await interaction.editReply({
        embeds: [createErrorEmbed("Gagal Mengirim Lamaran", result.reason)],
      });
      return;
    }

    await interaction.editReply({
      embeds: [
        createSuccessEmbed(
          `Lamaran #${result.app.id} Terkirim ✨`,
          `Terima kasih! Formulir pendaftaranmu untuk divisi **${result.app.divisionName}** sudah masuk ke tim peninjau.\nHasil seleksi akan kami kabari lewat DM jika sudah diproses.`,
        ),
      ],
    });
  },
});

export const recruitIntroModal = defineModal({
  customIdPrefix: RECRUIT_CUSTOM_IDS.INTRO_MODAL,
  guildOnly: true,
  async execute(interaction, ctx) {
    if (!interaction.guild) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const introText = interaction.fields.getTextInputValue(
      RECRUIT_CUSTOM_IDS.FIELD_INTRO_TEXT,
    );

    await saveRecruitmentSetup({
      guildId: interaction.guild.id,
      introText,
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
          "Deskripsi Panel Diperbarui ✨",
          `Teks intro & syarat umum Open Recruitment berhasil disimpan.${refreshed ? "\n♻️ Panel live otomatis diperbarui!" : ""}`,
        ),
      ],
    });
  },
});

export const recruitApproveButton = defineButton({
  customIdPrefix: RECRUIT_CUSTOM_IDS.APPROVE_BUTTON,
  guildOnly: true,
  async execute(interaction, ctx) {
    if (!interaction.guild) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const appId = interaction.customId.split(":")[1] ?? "";
    const reviewer =
      interaction.member instanceof GuildMember
        ? interaction.member
        : await interaction.guild.members.fetch(interaction.user.id);

    const res = await reviewApplication({
      guild: interaction.guild,
      reviewer,
      appId,
      decision: "approved",
      logger: ctx.logger,
      emojis: ctx.emojis,
    });

    if (!res.ok) {
      await interaction.editReply({
        embeds: [createErrorEmbed("Gagal Menerima Lamaran", res.reason)],
      });
      return;
    }

    await interaction.editReply({
      embeds: [
        createSuccessEmbed(
          `Lamaran #${res.app.id} Diterima ✅`,
          [
            `Pelamar <@${res.app.applicantId}> diterima di divisi **${res.app.divisionName}**.`,
            `• **Auto-Role:** ${res.roleGranted ? "Berhasil dipasang" : "Tidak diatur / dilewati"}`,
            `• **Notifikasi DM:** ${res.dmSent ? "Terkirim" : "DM pelamar tertutup"}`,
          ].join("\n"),
        ),
      ],
    });
  },
});

export const recruitRejectButton = defineButton({
  customIdPrefix: RECRUIT_CUSTOM_IDS.REJECT_BUTTON,
  guildOnly: true,
  async execute(interaction, ctx) {
    if (!interaction.guild) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const appId = interaction.customId.split(":")[1] ?? "";
    const reviewer =
      interaction.member instanceof GuildMember
        ? interaction.member
        : await interaction.guild.members.fetch(interaction.user.id);

    const res = await reviewApplication({
      guild: interaction.guild,
      reviewer,
      appId,
      decision: "rejected",
      logger: ctx.logger,
      emojis: ctx.emojis,
    });

    if (!res.ok) {
      await interaction.editReply({
        embeds: [createErrorEmbed("Gagal Menolak Lamaran", res.reason)],
      });
      return;
    }

    await interaction.editReply({
      embeds: [
        createSuccessEmbed(
          `Lamaran #${res.app.id} Ditolak`,
          `Lamaran <@${res.app.applicantId}> untuk **${res.app.divisionName}** ditandai ditolak.\n• **Notifikasi DM:** ${res.dmSent ? "Terkirim" : "DM pelamar tertutup"}`,
        ),
      ],
    });
  },
});
