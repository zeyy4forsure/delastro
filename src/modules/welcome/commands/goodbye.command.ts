import {
  ChannelType,
  GuildMember,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from "discord.js";
import { defineCommand } from "../../../core/types.js";
import {
  createErrorEmbed,
  createInfoEmbed,
  createSuccessEmbed,
} from "../../../shared/embeds.js";
import {
  hasWelcomeSendPermissions,
  isGoodbyeEnabled,
  isSupportedWelcomeChannel,
  resolveGoodbyeChannel,
  sendGoodbyeMessage,
  setGoodbyeChannelConfig,
  setGoodbyeEnabledConfig,
  STATUS_JOIN_EMOJI_NAME,
  STATUS_LEAVE_EMOJI_NAME,
  type WelcomeChannelSource,
} from "../welcome.service.js";

const GOODBYE_SOURCE_LABELS: Record<WelcomeChannelSource, string> = {
  slash: "Diatur khusus via `/goodbye set-channel`",
  welcome_fallback: "Mengikuti channel `/welcome set-channel`",
  env: "Fallback dari `.env` (`WELCOME_CHANNEL_ID`)",
  system: "Fallback ke System Messages Channel server",
};

export const goodbyeCommand = defineCommand({
  data: new SlashCommandBuilder()
    .setName("goodbye")
    .setDescription("Kelola pengaturan pesan perpisahan (goodbye) di server ini.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub
        .setName("set-channel")
        .setDescription("Atur channel khusus untuk pesan goodbye otomatis.")
        .addChannelOption((opt) =>
          opt
            .setName("channel")
            .setDescription("Pilih text atau announcement channel tujuan")
            .addChannelTypes(
              ChannelType.GuildText,
              ChannelType.GuildAnnouncement,
            )
            .setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("toggle")
        .setDescription("Aktifkan atau nonaktifkan pesan goodbye otomatis.")
        .addBooleanOption((opt) =>
          opt
            .setName("enabled")
            .setDescription("True untuk aktif, false untuk nonaktif")
            .setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("status")
        .setDescription("Lihat status & channel goodbye yang sedang aktif."),
    )
    .addSubcommand((sub) =>
      sub
        .setName("reset")
        .setDescription(
          "Hapus channel khusus goodbye (kembali mengikuti channel welcome).",
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("test")
        .setDescription("Kirim simulasi kartu goodbye lengkap menggunakan profilmu."),
    ),
  guildOnly: true,
  async execute(interaction, ctx) {
    if (!interaction.guild) {
      await interaction.reply({
        embeds: [
          createErrorEmbed(
            "Khusus Server",
            "Command ini hanya bisa dipakai di dalam server.",
          ),
        ],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const subcommand = interaction.options.getSubcommand();

    if (subcommand === "set-channel") {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const selected = interaction.options.getChannel("channel", true);
      const fetched =
        interaction.guild.channels.cache.get(selected.id) ??
        (await interaction.guild.channels.fetch(selected.id).catch(() => null));

      if (!isSupportedWelcomeChannel(fetched)) {
        await interaction.editReply({
          embeds: [
            createErrorEmbed(
              "Channel Tidak Didukung",
              "Pilih channel bertipe **Text** atau **Announcement**.",
            ),
          ],
        });
        return;
      }

      if (!hasWelcomeSendPermissions(fetched)) {
        await interaction.editReply({
          embeds: [
            createErrorEmbed(
              "Permission Bot Kurang",
              `Bot tidak memiliki izin **View Channel**, **Send Messages**, atau **Attach Files** di ${fetched}.`,
            ),
          ],
        });
        return;
      }

      await setGoodbyeChannelConfig(
        interaction.guild.id,
        fetched.id,
        interaction.user.id,
      );

      ctx.logger.info(
        `Channel goodbye server "${interaction.guild.name}" diubah ke #${fetched.name} (${fetched.id}) oleh ${interaction.user.username}`,
      );

      await interaction.editReply({
        embeds: [
          createSuccessEmbed(
            "Channel Goodbye Diperbarui",
            `Pesan perpisahan member sekarang akan dikirim ke ${fetched}.\nGunakan \`/goodbye test\` untuk melihat hasilnya.`,
          ),
        ],
      });
      return;
    }

    if (subcommand === "toggle") {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const enabled = interaction.options.getBoolean("enabled", true);
      await setGoodbyeEnabledConfig(
        interaction.guild.id,
        enabled,
        interaction.user.id,
      );

      const statusEmoji = enabled
        ? ctx.emojis.format(STATUS_JOIN_EMOJI_NAME, "🟢")
        : ctx.emojis.format(STATUS_LEAVE_EMOJI_NAME, "🔴");

      await interaction.editReply({
        embeds: [
          createSuccessEmbed(
            enabled ? "Goodbye Diaktifkan" : "Goodbye Dinonaktifkan",
            `${statusEmoji} Pesan goodbye otomatis sekarang **${enabled ? "aktif" : "nonaktif"}** di server ini.`,
          ),
        ],
      });
      return;
    }

    if (subcommand === "status") {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const enabled = isGoodbyeEnabled(interaction.guild.id);
      const resolved = await resolveGoodbyeChannel(
        interaction.guild,
        ctx.logger,
        ctx.config.welcome.defaultChannelId,
      );

      const statusEmoji = enabled
        ? ctx.emojis.format(STATUS_JOIN_EMOJI_NAME, "🟢")
        : ctx.emojis.format(STATUS_LEAVE_EMOJI_NAME, "🔴");

      if (!resolved) {
        await interaction.editReply({
          embeds: [
            createInfoEmbed(
              "Status Goodbye",
              `${statusEmoji} Status: **${enabled ? "Aktif" : "Nonaktif"}**\nBelum ada channel goodbye yang dikonfigurasi. Jalankan \`/goodbye set-channel\` atau \`/welcome set-channel\`.`,
            ),
          ],
        });
        return;
      }

      const embed = createInfoEmbed(
        "Status Goodbye",
        `${statusEmoji} Status: **${enabled ? "Aktif" : "Nonaktif"}**\nChannel tujuan: ${resolved.channel}`,
      ).addFields({
        name: "Sumber Konfigurasi",
        value: GOODBYE_SOURCE_LABELS[resolved.source],
        inline: false,
      });

      await interaction.editReply({ embeds: [embed] });
      return;
    }

    if (subcommand === "reset") {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      await setGoodbyeChannelConfig(
        interaction.guild.id,
        undefined,
        interaction.user.id,
      );

      await interaction.editReply({
        embeds: [
          createSuccessEmbed(
            "Channel Khusus Goodbye Direset",
            "Pesan goodbye sekarang kembali mengikuti channel welcome server (atau fallback `.env` / System Channel).",
          ),
        ],
      });
      return;
    }

    if (subcommand === "test") {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const member =
        interaction.member instanceof GuildMember
          ? interaction.member
          : await interaction.guild.members.fetch(interaction.user.id);

      const resolved = await sendGoodbyeMessage(
        member,
        ctx.logger,
        ctx.config.welcome.defaultChannelId,
        ctx.emojis,
      );

      if (!resolved) {
        await interaction.editReply({
          embeds: [
            createErrorEmbed(
              "Channel Goodbye Belum Diatur",
              "Gunakan `/goodbye set-channel` atau `/welcome set-channel` terlebih dahulu.",
            ),
          ],
        });
        return;
      }

      await interaction.editReply({
        embeds: [
          createSuccessEmbed(
            "Simulasi Goodbye Terkirim",
            `Kartu goodbye lengkap berhasil dikirim ke ${resolved.channel}.`,
          ),
        ],
      });
    }
  },
});
