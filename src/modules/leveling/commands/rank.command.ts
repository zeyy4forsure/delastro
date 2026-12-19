import { AttachmentBuilder, SlashCommandBuilder } from "discord.js";
import { defineCommand } from "../../../core/types.js";
import {
  computeLevelProgress,
  getUserLevelRecord,
  getUserRank,
} from "../leveling.service.js";
import { renderRankCard } from "../rank-card.renderer.js";

export const rankCommand = defineCommand({
  guildOnly: true,
  data: new SlashCommandBuilder()
    .setName("rank")
    .setDescription(
      "Lihat kartu profil Dual Leveling (Chat Level & Voice Level) kamu atau member lain.",
    )
    .addUserOption((opt) =>
      opt
        .setName("user")
        .setDescription("Member yang ingin dilihat (kosongkan untuk dirimu sendiri)")
        .setRequired(false),
    ),

  async execute(interaction) {
    if (!interaction.guild) return;

    await interaction.deferReply();

    const targetUser = interaction.options.getUser("user") ?? interaction.user;
    if (targetUser.bot) {
      await interaction.editReply({
        content: "🤖 Bot tidak memiliki level XP.",
      });
      return;
    }

    const member =
      interaction.guild.members.cache.get(targetUser.id) ??
      (await interaction.guild.members.fetch(targetUser.id).catch(() => null));

    const record = getUserLevelRecord(interaction.guild.id, targetUser.id);
    const chatProgress = computeLevelProgress(record.chatXp);
    const voiceProgress = computeLevelProgress(record.voiceXp);
    const chatRank = getUserRank(interaction.guild.id, targetUser.id, "chat").rank;
    const voiceRank = getUserRank(
      interaction.guild.id,
      targetUser.id,
      "voice",
    ).rank;

    const avatarUrl = (member ?? targetUser).displayAvatarURL({
      extension: "png",
      size: 256,
    });

    const cardBuf = await renderRankCard({
      displayName: member?.displayName ?? targetUser.displayName,
      username: targetUser.username,
      guildName: interaction.guild.name,
      avatarUrl,
      isBooster: Boolean(member?.premiumSince),
      chatProgress,
      chatRank,
      totalMessages: record.totalMessages,
      voiceProgress,
      voiceRank,
      voiceMinutes: record.voiceMinutes,
    });

    const attachment = new AttachmentBuilder(cardBuf, {
      name: `delastro-rank-${targetUser.id}.png`,
    });

    await interaction.editReply({
      files: [attachment],
      allowedMentions: { parse: [] },
    });
  },
});
