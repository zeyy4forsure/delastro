import {
  ChannelType,
  ContainerBuilder,
  MessageFlags,
  type NewsChannel,
  PermissionFlagsBits,
  SlashCommandBuilder,
  type TextChannel,
  TextDisplayBuilder,
} from "discord.js";
import { defineCommand } from "../../../core/types.js";
import { BRAND } from "../../../shared/constants.js";
import {
  getTagRoleData,
  saveTagRoleData,
  sendTagThankYouAnnouncement,
  sendVerifiedPanel,
  syncAllGuildServerTags,
} from "../tagrole.service.js";

export const tagRoleCommand = defineCommand({
  guildOnly: true,
  data: new SlashCommandBuilder()
    .setName("tagrole")
    .setDescription(
      "Autorole otomatis + ucapan terima kasih untuk pemakai Server Tag DELASTRO'S",
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub
        .setName("setup")
        .setDescription(
          "Atur role reward Server Tag, channel ucapan terima kasih, & auto-remove",
        )
        .addRoleOption((opt) =>
          opt
            .setName("role")
            .setDescription("Role yang otomatis diberikan saat memakai Server Tag")
            .setRequired(true),
        )
        .addChannelOption((opt) =>
          opt
            .setName("channel-ucapan")
            .setDescription(
              "Channel untuk mengirim kartu ucapan terima kasih V2 (opsional)",
            )
            .addChannelTypes(
              ChannelType.GuildText,
              ChannelType.GuildAnnouncement,
            )
            .setRequired(false),
        )
        .addBooleanOption((opt) =>
          opt
            .setName("auto-remove")
            .setDescription(
              "Copot role otomatis saat member melepas Server Tag (default: aktif)",
            )
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("toggle")
        .setDescription("Aktifkan atau matikan sistem autorole Server Tag")
        .addBooleanOption((opt) =>
          opt
            .setName("aktif")
            .setDescription("True = aktifkan, False = matikan")
            .setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("sync")
        .setDescription(
          "Scan semua member sekarang & sinkronkan role Server Tag tanpa spam ucapan",
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("status")
        .setDescription("Lihat konfigurasi & jumlah pemakai role Server Tag"),
    )
    .addSubcommand((sub) =>
      sub
        .setName("panel")
        .setDescription(
          "Kirim Dashboard Verified V2 + banner & panduan How to Verify ke channel",
        )
        .addChannelOption((opt) =>
          opt
            .setName("channel")
            .setDescription("Channel tujuan (kosongkan untuk channel saat ini)")
            .addChannelTypes(
              ChannelType.GuildText,
              ChannelType.GuildAnnouncement,
            )
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("test")
        .setDescription(
          "Kirim preview kartu ucapan terima kasih Server Tag ke channel ucapan",
        ),
    ),

  async execute(interaction, ctx) {
    if (!interaction.guild) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const guild = interaction.guild;
    const sub = interaction.options.getSubcommand();
    const data = getTagRoleData(guild.id);

    // ── /tagrole setup ────────────────────────────────────────────────────
    if (sub === "setup") {
      const role = interaction.options.getRole("role", true);
      const announceChannel = interaction.options.getChannel("channel-ucapan");
      const autoRemove = interaction.options.getBoolean("auto-remove");

      const me = guild.members.me;
      const guildRole = guild.roles.cache.get(role.id);
      const hierarchyWarning =
        me && guildRole && me.roles.highest.comparePositionTo(guildRole) <= 0
          ? "\n⚠️ **Catatan:** Posisi role bot saat ini belum di atas role tersebut. Naikkan posisi role bot agar bisa memberikan/mencopot role ini."
          : "";

      const updated = {
        ...data,
        enabled: true,
        roleId: role.id,
        announceChannelId: announceChannel?.id ?? data.announceChannelId,
        autoRemove: autoRemove ?? data.autoRemove,
        updatedAt: new Date().toISOString(),
        updatedBy: interaction.user.id,
      };
      await saveTagRoleData(guild.id, updated);

      await interaction.editReply({
        content: [
          "✅ **Autorole Server Tag berhasil diatur!**",
          `• **Role Reward:** <@&${updated.roleId}>`,
          `• **Channel Ucapan:** ${updated.announceChannelId ? `<#${updated.announceChannelId}>` : "*Belum diatur*"}`,
          `• **Auto-Remove saat lepas tag:** ${updated.autoRemove ? "Aktif" : "Nonaktif"}`,
          "Jalankan `/tagrole sync` untuk langsung memberikan role ke member yang sudah memakai Server Tag saat ini.",
          hierarchyWarning,
        ]
          .filter(Boolean)
          .join("\n"),
      });
      return;
    }

    // ── /tagrole toggle ───────────────────────────────────────────────────
    if (sub === "toggle") {
      const enabled = interaction.options.getBoolean("aktif", true);
      await saveTagRoleData(guild.id, {
        ...data,
        enabled,
        updatedAt: new Date().toISOString(),
        updatedBy: interaction.user.id,
      });

      await interaction.editReply({
        content: `${enabled ? "✅" : "⏸️"} Sistem **Autorole Server Tag** sekarang **${enabled ? "Aktif" : "Nonaktif"}**.`,
      });
      return;
    }

    // ── /tagrole sync ─────────────────────────────────────────────────────
    if (sub === "sync") {
      if (!data.roleId) {
        await interaction.editReply({
          content:
            "❌ Role Server Tag belum diatur. Jalankan `/tagrole setup` terlebih dahulu.",
        });
        return;
      }

      const result = await syncAllGuildServerTags(guild, ctx);
      await interaction.editReply({
        content: [
          "🔄 **Sinkronisasi Server Tag selesai!**",
          `• **Member memakai Server Tag:** \`${result.totalWithTag}\``,
          `• **Role diberikan:** \`+${result.added}\``,
          `• **Role dicopot:** \`-${result.removed}\``,
        ].join("\n"),
      });
      return;
    }

    // ── /tagrole status ───────────────────────────────────────────────────
    if (sub === "status") {
      const role = data.roleId ? guild.roles.cache.get(data.roleId) : undefined;
      const holderCount = role ? role.members.size : 0;

      const card = new ContainerBuilder()
        .setAccentColor(BRAND.COLORS.PRIMARY)
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            [
              `-# ${guild.name} • Server Tag Autorole`,
              "### 🏷️ Status Autorole Server Tag",
              `• **Status:** ${data.enabled ? "✅ Aktif" : "❌ Nonaktif"}`,
              `• **Role Reward:** ${data.roleId ? `<@&${data.roleId}> (\`${holderCount}\` pemegang di cache)` : "*Belum diatur (`/tagrole setup`)*"}`,
              `• **Channel Ucapan:** ${data.announceChannelId ? `<#${data.announceChannelId}>` : "*Belum diatur*"}`,
              `• **Auto-Remove:** ${data.autoRemove ? "✅ Aktif" : "❌ Nonaktif"}`,
            ].join("\n"),
          ),
        );

      await interaction.editReply({
        components: [card],
        flags: MessageFlags.IsComponentsV2,
      });
      return;
    }

    // ── /tagrole panel ────────────────────────────────────────────────────
    if (sub === "panel") {
      if (!data.roleId) {
        await interaction.editReply({
          content:
            "❌ Atur role Verified dulu lewat `/tagrole setup role:@Verified` sebelum mengirim dashboard.",
        });
        return;
      }

      const chosen =
        interaction.options.getChannel("channel") ?? interaction.channel;

      if (
        !chosen ||
        (chosen.type !== ChannelType.GuildText &&
          chosen.type !== ChannelType.GuildAnnouncement)
      ) {
        await interaction.editReply({
          content:
            "❌ Pilih channel teks biasa atau channel pengumuman (Announcement).",
        });
        return;
      }

      try {
        await sendVerifiedPanel({
          guild,
          channel: chosen as TextChannel | NewsChannel,
          roleId: data.roleId,
          ctx,
        });
        await interaction.editReply({
          content: `✅ **Dashboard Verified V2** beserta banner & panduan *How to Verify* berhasil dikirim ke <#${chosen.id}>!`,
        });
      } catch (error) {
        ctx.logger.error("Gagal mengirim Dashboard Verified", error);
        await interaction.editReply({
          content: `❌ Gagal mengirim dashboard ke <#${chosen.id}>. Pastikan bot punya izin **Send Messages** & **Attach Files**.`,
        });
      }
      return;
    }

    // ── /tagrole test ─────────────────────────────────────────────────────
    if (sub === "test") {
      if (!data.roleId || !data.announceChannelId) {
        await interaction.editReply({
          content:
            "❌ Atur `role` dan `channel-ucapan` dulu lewat `/tagrole setup` sebelum menjalankan preview.",
        });
        return;
      }

      const member =
        guild.members.cache.get(interaction.user.id) ??
        (await guild.members.fetch(interaction.user.id).catch(() => null));
      if (!member) return;

      const ch =
        guild.channels.cache.get(data.announceChannelId) ??
        (await guild.channels.fetch(data.announceChannelId).catch(() => null));
      if (
        !ch ||
        (ch.type !== ChannelType.GuildText &&
          ch.type !== ChannelType.GuildAnnouncement)
      ) {
        await interaction.editReply({
          content: "❌ Channel ucapan tidak ditemukan.",
        });
        return;
      }

      const sent = await sendTagThankYouAnnouncement({
        guild,
        member,
        roleId: data.roleId,
        tagText: member.user.primaryGuild?.tag ?? guild.name.slice(0, 4).toUpperCase(),
        ctx,
        isPreview: true,
        overrideChannel: ch as TextChannel | NewsChannel,
      });

      await interaction.editReply({
        content: sent
          ? `✅ Kartu preview ucapan terima kasih Server Tag berhasil dikirim ke <#${ch.id}>!`
          : `❌ Gagal mengirim preview ke <#${ch.id}>.`,
      });
    }
  },
});
