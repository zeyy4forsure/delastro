import {
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from "discord.js";
import { defineCommand } from "../../../core/types.js";
import { createInfoEmbed } from "../../../shared/embeds.js";

export const modulesCommand = defineCommand({
  data: new SlashCommandBuilder()
    .setName("modules")
    .setDescription("Lihat daftar modul yang sedang aktif di bot delastro.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
  guildOnly: true,
  async execute(interaction, ctx) {
    const lines = ctx.modules.map((mod) => {
      const cmdCount = mod.commands?.length ?? 0;
      const evtCount = mod.events?.length ?? 0;
      return `• **${mod.name}** — ${mod.description} *(${cmdCount} cmd, ${evtCount} event)*`;
    });

    const embed = createInfoEmbed(
      "Modul Aktif — delastro",
      lines.join("\n") || "Belum ada modul aktif.",
    );

    await interaction.reply({
      embeds: [embed],
      flags: MessageFlags.Ephemeral,
    });
  },
});
