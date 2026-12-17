import { MessageFlags, SlashCommandBuilder } from "discord.js";
import { defineCommand } from "../../../core/types.js";
import { createInfoEmbed } from "../../../shared/embeds.js";

export const pingCommand = defineCommand({
  data: new SlashCommandBuilder()
    .setName("ping")
    .setDescription("Cek status bot delastro dan latensi WebSocket."),
  async execute(interaction, ctx) {
    const latency = Math.round(interaction.client.ws.ping);

    const embed = createInfoEmbed(
      "Pong! 🏓",
      `Bot **delastro** aktif dan berjalan normal.`,
    ).addFields(
      { name: "WebSocket Latency", value: `${latency}ms`, inline: true },
      { name: "Modul Aktif", value: `${ctx.modules.length}`, inline: true },
      { name: "Total Commands", value: `${ctx.commands.size}`, inline: true },
    );

    await interaction.reply({
      embeds: [embed],
      flags: MessageFlags.Ephemeral,
    });
  },
});
