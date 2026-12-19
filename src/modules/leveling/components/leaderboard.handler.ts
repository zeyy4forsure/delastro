import { MessageFlags } from "discord.js";
import { defineButton } from "../../../core/types.js";
import { buildLeaderboardContainer } from "../leveling.service.js";
import {
  LEVELING_CUSTOM_IDS,
  type LeaderboardTab,
} from "../leveling.store.js";

export const leaderboardButtonHandler = defineButton({
  customIdPrefix: LEVELING_CUSTOM_IDS.LEADERBOARD_BTN,
  guildOnly: true,
  async execute(interaction, ctx) {
    if (!interaction.guild) return;

    // customId format: leveling:lb:<tab>:<page>
    const parts = interaction.customId.split(":");
    const rawTab = parts[2];
    const tab: LeaderboardTab =
      rawTab === "voice" || rawTab === "combined" ? rawTab : "chat";
    const page = Math.max(1, Number.parseInt(parts[3] ?? "1", 10) || 1);

    const card = buildLeaderboardContainer({
      guild: interaction.guild,
      tab,
      page,
      requesterId: interaction.user.id,
      ctx,
    });

    await interaction.update({
      components: [card],
      flags: MessageFlags.IsComponentsV2,
      allowedMentions: { parse: [] },
    });
  },
});
