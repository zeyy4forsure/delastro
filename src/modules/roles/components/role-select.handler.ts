import { GuildMember, MessageFlags } from "discord.js";
import { defineStringSelect } from "../../../core/types.js";
import {
  createErrorEmbed,
  createSuccessEmbed,
} from "../../../shared/embeds.js";
import { ROLE_CUSTOM_IDS, type RoleGroupId } from "../role.constants.js";
import {
  applyRoleSelection,
  buildRoleHubContainer,
} from "../role.service.js";

export const roleHubSelectHandler = defineStringSelect({
  customIdPrefix: ROLE_CUSTOM_IDS.SELECT_PREFIX,
  guildOnly: true,
  async execute(interaction, ctx) {
    if (!interaction.guild) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const groupId = interaction.customId.split(":")[1] as
      | RoleGroupId
      | undefined;
    if (!groupId) {
      await interaction.editReply({
        embeds: [
          createErrorEmbed("Menu Tidak Valid", "Grup role tidak dikenali."),
        ],
      });
      return;
    }

    const member =
      interaction.member instanceof GuildMember
        ? interaction.member
        : await interaction.guild.members.fetch(interaction.user.id);

    const outcome = await applyRoleSelection({
      guild: interaction.guild,
      member,
      groupId,
      selectedRoleIds: interaction.values,
    });

    // Reset dropdown selection cleanly so user can re-toggle any role anytime
    void interaction.message
      .edit({
        components: [
          buildRoleHubContainer(
            interaction.guild.name,
            interaction.guild.id,
            ctx.emojis,
          ),
        ],
        flags: MessageFlags.IsComponentsV2,
      })
      .catch(() => {});

    if (!outcome.ok) {
      await interaction.editReply({
        embeds: [createErrorEmbed("Gagal Memperbarui Role", outcome.reason)],
      });
      return;
    }

    const lines: string[] = [];
    if (outcome.added.length > 0) {
      lines.push(
        `**+ Ditambahkan:** ${outcome.added.map((id) => `<@&${id}>`).join(", ")}`,
      );
    }
    if (outcome.removed.length > 0) {
      lines.push(
        `**- Dilepas:** ${outcome.removed.map((id) => `<@&${id}>`).join(", ")}`,
      );
    }
    if (outcome.skippedUnmanageable.length > 0) {
      lines.push(
        `⚠️ **Tidak dapat diatur (posisi role bot di bawah role ini):** ${outcome.skippedUnmanageable.map((id) => `<@&${id}>`).join(", ")}`,
      );
    }

    lines.push(
      "",
      `**Role aktifmu di ${outcome.groupLabel}:** ${
        outcome.currentInGroup.length > 0
          ? outcome.currentInGroup.map((id) => `<@&${id}>`).join(", ")
          : "*Tidak ada*"
      }`,
    );

    await interaction.editReply({
      embeds: [
        createSuccessEmbed(
          `Role Diperbarui — ${outcome.groupLabel} ✨`,
          lines.join("\n"),
        ),
      ],
    });
  },
});
