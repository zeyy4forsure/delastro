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
  deleteBoosterRole,
  getAllBoosterRecords,
  getBoosterGuildConfig,
  saveBoosterGuildConfig,
  sendBoostAnnouncement,
  sendBoosterPanel,
} from "../booster.service.js";

export const boosterCommand = defineCommand({
  data: new SlashCommandBuilder()
    .setName("booster")
    .setDescription("Kelola Delastro Booster Role Panel & custom role booster.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub
        .setName("setup")
        .setDescription(
          "Atur channel announce boost, anchor role, role tambahan, & auto-cleanup.",
        )
        .addChannelOption((opt) =>
          opt
            .setName("announce-channel")
            .setDescription("Channel untuk pengumuman Server Boost baru")
            .addChannelTypes(
              ChannelType.GuildText,
              ChannelType.GuildAnnouncement,
            ),
        )
        .addRoleOption((opt) =>
          opt
            .setName("anchor-role")
            .setDescription(
              "Custom role booster otomatis diletakkan di bawah role ini (opsional)",
            ),
        )
        .addRoleOption((opt) =>
          opt
            .setName("extra-role")
            .setDescription(
              "Role tambahan (misal Donatur/VIP) yang juga boleh bikin custom role",
            ),
        )
        .addBooleanOption((opt) =>
          opt
            .setName("auto-cleanup")
            .setDescription(
              "Hapus custom role otomatis saat boost berakhir (default: true)",
            ),
        )
        .addIntegerOption((opt) =>
          opt
            .setName("max-share")
            .setDescription(
              "Maksimal teman yang bisa di-share custom role (0–10, default: 2)",
            )
            .setMinValue(0)
            .setMaxValue(10),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("panel")
        .setDescription("Kirim Panel Booster Role ke channel pilihan.")
        .addChannelOption((opt) =>
          opt
            .setName("channel")
            .setDescription("Channel tujuan panel (default: channel ini)")
            .addChannelTypes(
              ChannelType.GuildText,
              ChannelType.GuildAnnouncement,
            ),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("test-announce")
        .setDescription(
          "Kirim simulasi kartu Boost Announcement V2 menggunakan profilmu.",
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("list")
        .setDescription("Lihat semua member yang memiliki custom role booster."),
    )
    .addSubcommand((sub) =>
      sub
        .setName("revoke")
        .setDescription("Hapus custom role booster milik member tertentu.")
        .addUserOption((opt) =>
          opt
            .setName("user")
            .setDescription("Member yang custom role-nya ingin dihapus")
            .setRequired(true),
        ),
    ),
  guildOnly: true,
  async execute(interaction, ctx) {
    if (!interaction.guild) return;

    const subcommand = interaction.options.getSubcommand();

    if (subcommand === "setup") {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const existing = getBoosterGuildConfig(interaction.guild.id);
      const announceChannel = interaction.options.getChannel("announce-channel");
      const anchorRole = interaction.options.getRole("anchor-role");
      const extraRole = interaction.options.getRole("extra-role");
      const autoCleanup = interaction.options.getBoolean("auto-cleanup");
      const maxShareFriends = interaction.options.getInteger("max-share");

      const extraList = new Set(existing?.extraAllowedRoleIds ?? []);
      if (extraRole) extraList.add(extraRole.id);

      await saveBoosterGuildConfig(interaction.guild.id, {
        ...existing,
        announceChannelId: announceChannel
          ? announceChannel.id
          : existing?.announceChannelId,
        anchorRoleId: anchorRole ? anchorRole.id : existing?.anchorRoleId,
        extraAllowedRoleIds: Array.from(extraList),
        autoCleanup: autoCleanup ?? existing?.autoCleanup ?? true,
        maxShareFriends: maxShareFriends ?? existing?.maxShareFriends ?? 2,
        updatedBy: interaction.user.id,
        updatedAt: new Date().toISOString(),
      });

      const updated = getBoosterGuildConfig(interaction.guild.id)!;

      await interaction.editReply({
        embeds: [
          createSuccessEmbed(
            "Konfigurasi Booster Perks Disimpan ✨",
            [
              `• **Channel Announce Boost:** ${updated.announceChannelId ? `<#${updated.announceChannelId}>` : "Belum diatur"}`,
              `• **Anchor Role:** ${updated.anchorRoleId ? `<@&${updated.anchorRoleId}>` : "Default (posisi otomatis)"}`,
              `• **Role Tambahan Diizinkan:** ${updated.extraAllowedRoleIds?.length ? updated.extraAllowedRoleIds.map((id) => `<@&${id}>`).join(", ") : "Hanya Server Booster"}`,
              `• **Maksimal Share Teman:** \`${updated.maxShareFriends ?? 2}\` teman`,
              `• **Auto-Cleanup saat Stop Boost:** ${updated.autoCleanup !== false ? "Aktif" : "Nonaktif"}`,
              "",
              "Jalankan `/booster panel` untuk panel custom role, atau `/booster test-announce` untuk tes pengumuman boost!",
            ].join("\n"),
          ),
        ],
      });
      return;
    }

    if (subcommand === "test-announce") {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const member =
        interaction.member instanceof GuildMember
          ? interaction.member
          : await interaction.guild.members.fetch(interaction.user.id);

      const sentChannel = await sendBoostAnnouncement({
        member,
        logger: ctx.logger,
        emojis: ctx.emojis,
      });

      if (!sentChannel) {
        await interaction.editReply({
          embeds: [
            createErrorEmbed(
              "Channel Announce Belum Diatur",
              "Jalankan `/booster setup announce-channel:#channel` terlebih dahulu.",
            ),
          ],
        });
        return;
      }

      await interaction.editReply({
        embeds: [
          createSuccessEmbed(
            "Simulasi Boost Announcement Terkirim ✨",
            `Kartu pengumuman boost lengkap berhasil dikirim ke ${sentChannel}.`,
          ),
        ],
      });
      return;
    }

    if (subcommand === "panel") {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const selected = interaction.options.getChannel("channel");
      const targetId = selected?.id ?? interaction.channelId;
      const target =
        interaction.guild.channels.cache.get(targetId) ??
        (await interaction.guild.channels.fetch(targetId).catch(() => null));

      if (
        !target ||
        (target.type !== ChannelType.GuildText &&
          target.type !== ChannelType.GuildAnnouncement)
      ) {
        await interaction.editReply({
          embeds: [
            createErrorEmbed(
              "Channel Tidak Valid",
              "Panel Booster hanya dapat dikirim ke channel bertipe **Text** atau **Announcement**.",
            ),
          ],
        });
        return;
      }

      await sendBoosterPanel(target, ctx.emojis);

      await interaction.editReply({
        embeds: [
          createSuccessEmbed(
            "Panel Booster Terkirim ✨",
            `Delastro Booster Role Panel berhasil dikirim ke ${target}.`,
          ),
        ],
      });
      return;
    }

    if (subcommand === "list") {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const records = getAllBoosterRecords(interaction.guild.id);
      if (records.length === 0) {
        await interaction.editReply({
          embeds: [
            createInfoEmbed(
              "Daftar Custom Booster Role",
              "Belum ada member yang membuat custom role booster.",
            ),
          ],
        });
        return;
      }

      const lines = records.map(
        (r, i) =>
          `${i + 1}. <@${r.userId}> — <@&${r.roleId}> (\`${r.colorHex}\`${r.secondaryColorHex ? ` → \`${r.secondaryColorHex}\`` : ""})`,
      );

      await interaction.editReply({
        embeds: [
          createInfoEmbed(
            `Custom Booster Roles (${records.length})`,
            lines.join("\n"),
          ),
        ],
      });
      return;
    }

    if (subcommand === "revoke") {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const targetUser = interaction.options.getUser("user", true);
      const result = await deleteBoosterRole({
        guild: interaction.guild,
        userId: targetUser.id,
        reason: `Dicabut oleh admin ${interaction.user.username}`,
        logger: ctx.logger,
      });

      if (!result.ok) {
        await interaction.editReply({
          embeds: [createErrorEmbed("Gagal Mencabut Role", result.reason)],
        });
        return;
      }

      await interaction.editReply({
        embeds: [
          createSuccessEmbed(
            "Custom Role Dicabut",
            `Custom role **${result.roleName}** milik ${targetUser} telah dihapus.`,
          ),
        ],
      });
    }
  },
});
