import {
  GuildMember,
  MessageFlags,
  PermissionFlagsBits,
} from "discord.js";
import {
  defineButton,
  defineRoleSelect,
  defineStringSelect,
} from "../../../core/types.js";
import { createErrorEmbed } from "../../../shared/embeds.js";
import {
  TICKET_CUSTOM_IDS,
  type TicketCategoryId,
} from "../ticket.constants.js";
import {
  buildTicketPermissionsContainer,
  type TicketPermissionScope,
  updateTicketPermissionRoles,
} from "../ticket.service.js";

async function ensureAdmin(
  interaction: {
    guild: { members: { fetch(id: string): Promise<GuildMember> } } | null;
    member: unknown;
    user: { id: string };
  },
): Promise<boolean> {
  if (!interaction.guild) return false;
  const member =
    interaction.member instanceof GuildMember
      ? interaction.member
      : await interaction.guild.members.fetch(interaction.user.id);
  return (
    member.permissions.has(PermissionFlagsBits.ManageGuild) ||
    member.permissions.has(PermissionFlagsBits.Administrator)
  );
}

export const ticketPermScopeSelect = defineStringSelect({
  customIdPrefix: TICKET_CUSTOM_IDS.PERM_SCOPE_SELECT,
  guildOnly: true,
  async execute(interaction, ctx) {
    if (!interaction.guild) return;
    if (!(await ensureAdmin(interaction))) {
      await interaction.reply({
        embeds: [
          createErrorEmbed(
            "Akses Ditolak",
            "Hanya admin (**Manage Server**) yang dapat mengubah permission tiket.",
          ),
        ],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const scope = (interaction.values[0] || "global") as TicketPermissionScope;
    const container = buildTicketPermissionsContainer(
      interaction.guild.id,
      scope,
      ctx.emojis,
    );

    await interaction.update({
      components: [container],
      flags: MessageFlags.IsComponentsV2,
    });
  },
});

export const ticketPermRoleSelect = defineRoleSelect({
  customIdPrefix: TICKET_CUSTOM_IDS.PERM_ROLE_SELECT,
  guildOnly: true,
  async execute(interaction, ctx) {
    if (!interaction.guild) return;
    if (!(await ensureAdmin(interaction))) {
      await interaction.reply({
        embeds: [
          createErrorEmbed(
            "Akses Ditolak",
            "Hanya admin (**Manage Server**) yang dapat mengubah permission tiket.",
          ),
        ],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const scope = (interaction.customId.split(":")[1] ||
      "global") as TicketPermissionScope;
    const selectedRoleIds = interaction.values.filter(
      (id) => id !== interaction.guild!.roles.everyone.id,
    );

    const res = await updateTicketPermissionRoles({
      guildId: interaction.guild.id,
      scope,
      roleIds: selectedRoleIds,
      updatedBy: interaction.user.id,
    });

    if (!res.ok) {
      await interaction.reply({
        embeds: [createErrorEmbed("Gagal Menyimpan Permission", res.reason)],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    ctx.logger.info(
      `Ticket permissions [${scope}] server "${interaction.guild.name}" diperbarui (${selectedRoleIds.length} role) oleh ${interaction.user.username}`,
    );

    const container = buildTicketPermissionsContainer(
      interaction.guild.id,
      scope,
      ctx.emojis,
    );

    await interaction.update({
      components: [container],
      flags: MessageFlags.IsComponentsV2,
    });
  },
});

export const ticketPermResetButton = defineButton({
  customIdPrefix: TICKET_CUSTOM_IDS.PERM_RESET_BUTTON,
  guildOnly: true,
  async execute(interaction, ctx) {
    if (!interaction.guild) return;
    if (!(await ensureAdmin(interaction))) {
      await interaction.reply({
        embeds: [
          createErrorEmbed(
            "Akses Ditolak",
            "Hanya admin (**Manage Server**) yang dapat mengubah permission tiket.",
          ),
        ],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const categoryId = interaction.customId.split(":")[1] as
      | TicketCategoryId
      | undefined;
    if (!categoryId) return;

    await updateTicketPermissionRoles({
      guildId: interaction.guild.id,
      scope: categoryId,
      roleIds: [],
      updatedBy: interaction.user.id,
    });

    const container = buildTicketPermissionsContainer(
      interaction.guild.id,
      categoryId,
      ctx.emojis,
    );

    await interaction.update({
      components: [container],
      flags: MessageFlags.IsComponentsV2,
    });
  },
});
