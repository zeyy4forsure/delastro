import { MessageFlags, SlashCommandBuilder } from "discord.js";
import { defineCommand } from "../../../core/types.js";
import { buildLeaderboardContainer } from "../leveling.service.js";
import type { LeaderboardTab } from "../leveling.store.js";

export const leaderboardCommand = defineCommand({
  guildOnly: true,
  data: new SlashCommandBuilder()
    .setName("leaderboard")
    .setDescription(
      "Lihat peringkat member teraktif di Chat Level, Voice Level, & Gabungan.",
    )
    .addStringOption((opt) =>
      opt
        .setName("kategori")
        .setDescription("Pilih tab leaderboard awal")
        .setRequired(false)
        .addChoices(
          { name: "💬 Top Chat Level", value: "chat" },
          { name: "🎙️ Top Voice Level", value: "voice" },
          { name: "⭐ Gabungan (Chat + Voice)", value: "combined" },
        ),
    ),

  async execute(interaction, ctx) {
    if (!interaction.guild) return;

    const tab =
      (interaction.options.getString("kategori") as LeaderboardTab | null) ??
      "chat";

    const card = buildLeaderboardContainer({
      guild: interaction.guild,
      tab,
      page: 1,
      requesterId: interaction.user.id,
      ctx,
    });

    await interaction.reply({
      components: [card],
      flags: MessageFlags.IsComponentsV2,
      allowedMentions: { parse: [] },
    });
  },
});
