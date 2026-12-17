import {
  ContainerBuilder,
  MessageFlags,
  TextDisplayBuilder,
} from "discord.js";
import { defineButton } from "../../../core/types.js";
import { BRAND } from "../../../shared/constants.js";
import {
  TAGROLE_CUSTOM_IDS,
  evaluateMemberServerTag,
  getTagRoleData,
  hasGuildServerTag,
} from "../tagrole.service.js";

export const tagRoleClaimButton = defineButton({
  customIdPrefix: TAGROLE_CUSTOM_IDS.CLAIM,
  guildOnly: true,
  async execute(interaction, ctx) {
    if (!interaction.guild) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const guild = interaction.guild;
    const data = getTagRoleData(guild.id);

    if (!data.enabled || !data.roleId) {
      await interaction.editReply({
        content:
          "⚠️ Sistem verifikasi Server Tag sedang tidak aktif atau belum diatur oleh staf.",
      });
      return;
    }

    // Fetch fresh user data agar status primaryGuild terbaru langsung terbaca
    const freshUser = await ctx.client.users
      .fetch(interaction.user.id, { force: true })
      .catch(() => interaction.user);

    const member =
      guild.members.cache.get(interaction.user.id) ??
      (await guild.members.fetch(interaction.user.id).catch(() => null));

    if (!member) {
      await interaction.editReply({
        content: "Gagal memuat data member. Silakan coba lagi.",
      });
      return;
    }

    const wearingTag = hasGuildServerTag(freshUser, guild.id);
    const clearIcon = ctx.emojis.format("mod_clear_galaxy", "✅");

    if (!wearingTag) {
      await interaction.editReply({
        content: [
          `❌ Server Tag **${guild.name}** belum terdeteksi di profilmu.`,
          "Pastikan kamu sudah memasang Server Tag resmi kami (klik tombol **Panduan PC & HP** kalau butuh langkahnya), lalu klik **Cek & Klaim Verified** lagi!",
        ].join("\n"),
      });
      return;
    }

    if (member.roles.cache.has(data.roleId)) {
      await interaction.editReply({
        content: `${clearIcon} Kamu sudah terverifikasi dan memiliki role <@&${data.roleId}>! Terima kasih sudah memakai Server Tag **${guild.name}** ✦`,
      });
      return;
    }

    const res = await evaluateMemberServerTag(member, ctx, { announce: true });
    if (res === "added") {
      await interaction.editReply({
        content: `${clearIcon} **Selamat! Akunmu berhasil Verified!**\nRole <@&${data.roleId}> sudah aktif di profilmu. Terima kasih sudah mendukung **${guild.name}** ✦`,
      });
    } else {
      await interaction.editReply({
        content:
          "⚠️ Server Tag kamu terdeteksi, tapi bot gagal memberikan role. Mohon hubungi staf (pastikan posisi role bot di atas role Verified).",
      });
    }
  },
});

export const tagRoleHowToButton = defineButton({
  customIdPrefix: TAGROLE_CUSTOM_IDS.HOWTO,
  guildOnly: true,
  async execute(interaction, ctx) {
    if (!interaction.guild) return;

    const guildName = interaction.guild.name;
    const clearIcon = ctx.emojis.format("mod_clear_galaxy", "✅");

    const guide = new ContainerBuilder()
      .setAccentColor(BRAND.COLORS.INFO)
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          [
            `-# ${guildName} • Panduan Server Tag`,
            `### ${clearIcon} Cara Pasang Server Tag (PC & HP)`,
            "",
            "**💻 Di Discord Desktop / Web:**",
            `1. Klik nama server **${guildName}** di pojok kiri atas.`,
            "2. Pilih **Server Tag** (atau buka *User Settings → Profiles → Server Tag*).",
            `3. Pilih **${guildName}** lalu klik **Save / Apply**.`,
            "",
            "**📱 Di Discord Mobile (Android / iOS):**",
            `1. Buka server **${guildName}**, lalu tap nama server di bagian atas.`,
            "2. Tap **Server Tag** (atau *Edit Server Profile* → *Server Tag*).",
            `3. Pilih tag **${guildName}** dan simpan.`,
            "",
            "-# Setelah terpasang, role Verified otomatis masuk (atau klik tombol Cek & Klaim Verified).",
          ].join("\n"),
        ),
      );

    await interaction.reply({
      components: [guide],
      flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    });
  },
});
