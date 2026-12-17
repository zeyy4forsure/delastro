import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  GuildMember,
  MessageFlags,
} from "discord.js";
import { defineButton } from "../../../core/types.js";
import {
  createErrorEmbed,
  createInfoEmbed,
  createSuccessEmbed,
} from "../../../shared/embeds.js";
import { TICKET_CUSTOM_IDS } from "../ticket.constants.js";
import {
  claimTicket,
  closeTicket,
  getActiveTicketByChannel,
  getTicketGuildConfig,
  isTicketStaff,
} from "../ticket.service.js";

export const ticketClaimButton = defineButton({
  customIdPrefix: TICKET_CUSTOM_IDS.CLAIM_BUTTON,
  guildOnly: true,
  async execute(interaction, ctx) {
    if (
      !interaction.guild ||
      !interaction.channel ||
      interaction.channel.type !== ChannelType.GuildText
    ) {
      return;
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const staffMember =
      interaction.member instanceof GuildMember
        ? interaction.member
        : await interaction.guild.members.fetch(interaction.user.id);

    const result = await claimTicket({
      guild: interaction.guild,
      channel: interaction.channel,
      staffMember,
      logger: ctx.logger,
      emojis: ctx.emojis,
    });

    if (!result.ok) {
      await interaction.editReply({
        embeds: [createErrorEmbed("Gagal Klaim Tiket", result.reason)],
      });
      return;
    }

    await interaction.editReply({
      embeds: [
        createSuccessEmbed(
          `Tiket #${result.ticket.id} Berhasil Diklaim`,
          "Kamu sekarang tercatat sebagai staf penanggung jawab tiket ini.",
        ),
      ],
    });
  },
});

export const ticketCloseButton = defineButton({
  customIdPrefix: TICKET_CUSTOM_IDS.CLOSE_BUTTON,
  guildOnly: true,
  async execute(interaction) {
    if (
      !interaction.guild ||
      !interaction.channel ||
      interaction.channel.type !== ChannelType.GuildText
    ) {
      return;
    }

    const ticket = getActiveTicketByChannel(
      interaction.guild.id,
      interaction.channel.id,
    );
    if (!ticket) {
      await interaction.reply({
        embeds: [
          createErrorEmbed(
            "Bukan Tiket Aktif",
            "Channel ini tidak terdaftar sebagai tiket aktif.",
          ),
        ],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const member =
      interaction.member instanceof GuildMember
        ? interaction.member
        : await interaction.guild.members.fetch(interaction.user.id);
    const config = getTicketGuildConfig(interaction.guild.id);

    if (member.id !== ticket.openerId && !isTicketStaff(member, config)) {
      await interaction.reply({
        embeds: [
          createErrorEmbed(
            "Akses Ditolak",
            "Hanya pembuat tiket atau staf yang dapat menutup tiket ini.",
          ),
        ],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const confirmRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(
          `${TICKET_CUSTOM_IDS.CLOSE_CONFIRM_BUTTON}:${interaction.channel.id}`,
        )
        .setLabel("Ya, Tutup Tiket")
        .setEmoji("🔒")
        .setStyle(ButtonStyle.Danger),
      new ButtonBuilder()
        .setCustomId(
          `${TICKET_CUSTOM_IDS.CLOSE_CANCEL_BUTTON}:${interaction.channel.id}`,
        )
        .setLabel("Batal")
        .setStyle(ButtonStyle.Secondary),
    );

    await interaction.reply({
      embeds: [
        createInfoEmbed(
          `Konfirmasi Penutupan Ticket #${ticket.id}`,
          "Apakah kamu yakin ingin menutup tiket ini? Transcript akan disimpan ke channel log (jika diatur) dan channel ini akan dihapus.",
        ),
      ],
      components: [confirmRow],
      flags: MessageFlags.Ephemeral,
    });
  },
});

export const ticketCloseConfirmButton = defineButton({
  customIdPrefix: TICKET_CUSTOM_IDS.CLOSE_CONFIRM_BUTTON,
  guildOnly: true,
  async execute(interaction, ctx) {
    if (
      !interaction.guild ||
      !interaction.channel ||
      interaction.channel.type !== ChannelType.GuildText
    ) {
      return;
    }

    await interaction.deferUpdate();

    const closedBy =
      interaction.member instanceof GuildMember
        ? interaction.member
        : await interaction.guild.members.fetch(interaction.user.id);

    const result = await closeTicket({
      guild: interaction.guild,
      channel: interaction.channel,
      closedBy,
      logger: ctx.logger,
      emojis: ctx.emojis,
    });

    if (!result.ok) {
      await interaction
        .editReply({
          embeds: [createErrorEmbed("Gagal Menutup Tiket", result.reason)],
          components: [],
        })
        .catch(() => {});
      return;
    }

    await interaction
      .editReply({
        embeds: [
          createSuccessEmbed(
            "Menutup Tiket...",
            "Transcript sedang disimpan dan channel akan dihapus dalam 3 detik.",
          ),
        ],
        components: [],
      })
      .catch(() => {});
  },
});

export const ticketCloseCancelButton = defineButton({
  customIdPrefix: TICKET_CUSTOM_IDS.CLOSE_CANCEL_BUTTON,
  guildOnly: true,
  async execute(interaction) {
    await interaction.update({
      embeds: [
        createInfoEmbed(
          "Penutupan Dibatalkan",
          "Tiket tetap terbuka dan bisa dilanjutkan kembali.",
        ),
      ],
      components: [],
    });
  },
});
