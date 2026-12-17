import { GuildMember, MessageFlags } from "discord.js";
import { defineStringSelect } from "../../../core/types.js";
import { createErrorEmbed, createSuccessEmbed } from "../../../shared/embeds.js";
import {
  TICKET_CUSTOM_IDS,
  type TicketCategoryId,
} from "../ticket.constants.js";
import {
  buildTicketPanelContainer,
  openTicketForMember,
} from "../ticket.service.js";

export const ticketPanelSelectHandler = defineStringSelect({
  customIdPrefix: TICKET_CUSTOM_IDS.PANEL_SELECT,
  guildOnly: true,
  async execute(interaction, ctx) {
    if (!interaction.guild) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const categoryId = interaction.values[0] as TicketCategoryId | undefined;
    if (!categoryId) {
      await interaction.editReply({
        embeds: [
          createErrorEmbed("Kategori Tidak Valid", "Silakan pilih kategori tiket."),
        ],
      });
      return;
    }

    const member =
      interaction.member instanceof GuildMember
        ? interaction.member
        : await interaction.guild.members.fetch(interaction.user.id);

    const result = await openTicketForMember({
      guild: interaction.guild,
      member,
      categoryId,
      logger: ctx.logger,
      emojis: ctx.emojis,
    });

    // Reset dropdown selection cleanly so user can re-pick the same category later
    void interaction.message
      .edit({
        components: [buildTicketPanelContainer(ctx.emojis)],
        flags: MessageFlags.IsComponentsV2,
      })
      .catch(() => {});

    if (!result.ok) {
      await interaction.editReply({
        embeds: [createErrorEmbed("Tidak Dapat Membuka Tiket", result.reason)],
      });
      return;
    }

    await interaction.editReply({
      embeds: [
        createSuccessEmbed(
          `Tiket #${result.ticket.id} Dibuka ✨`,
          `Ruang tiket privatmu sudah siap di ${result.channel}.\nSilakan langsung jelaskan keperluanmu di sana.`,
        ),
      ],
    });
  },
});
