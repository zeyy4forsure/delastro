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
  buildTicketPermissionsContainer,
  getActiveTicketByChannel,
  getActiveTicketsCount,
  getGlobalStaffRoleIds,
  getTicketGuildConfig,
  isTicketStaff,
  saveTicketGuildConfig,
  sendTicketPanel,
} from "../ticket.service.js";
import { TICKET_CATEGORIES } from "../ticket.constants.js";

export const ticketCommand = defineCommand({
  data: new SlashCommandBuilder()
    .setName("ticket")
    .setDescription("Kelola sistem tiket layanan Delastro.")
    .addSubcommand((sub) =>
      sub
        .setName("setup")
        .setDescription(
          "Atur category tiket, staff role, dan channel transcript log.",
        )
        .addChannelOption((opt) =>
          opt
            .setName("category")
            .setDescription("Category tempat channel tiket privat dibuat")
            .addChannelTypes(ChannelType.GuildCategory)
            .setRequired(true),
        )
        .addRoleOption((opt) =>
          opt
            .setName("staff-role")
            .setDescription("Role staf yang dapat melihat & mengklaim tiket")
            .setRequired(true),
        )
        .addChannelOption((opt) =>
          opt
            .setName("log-channel")
            .setDescription("Channel untuk menyimpan transcript tiket (opsional)")
            .addChannelTypes(ChannelType.GuildText),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("panel")
        .setDescription("Kirim panel dropdown layanan tiket ke channel.")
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
        .setName("permissions")
        .setDescription(
          "Buka panel interaktif untuk mengatur multi-role staf (Global & per-kategori).",
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("status")
        .setDescription("Lihat konfigurasi dan jumlah tiket aktif server."),
    )
    .addSubcommand((sub) =>
      sub
        .setName("add")
        .setDescription("Tambahkan member ke dalam channel tiket aktif ini.")
        .addUserOption((opt) =>
          opt
            .setName("user")
            .setDescription("Member yang ingin ditambahkan")
            .setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("remove")
        .setDescription("Keluarkan member dari channel tiket aktif ini.")
        .addUserOption((opt) =>
          opt
            .setName("user")
            .setDescription("Member yang ingin dikeluarkan")
            .setRequired(true),
        ),
    ),
  guildOnly: true,
  async execute(interaction, ctx) {
    if (!interaction.guild) return;

    const subcommand = interaction.options.getSubcommand();
    const member =
      interaction.member instanceof GuildMember
        ? interaction.member
        : await interaction.guild.members.fetch(interaction.user.id);

    const isAdmin =
      member.permissions.has(PermissionFlagsBits.ManageGuild) ||
      member.permissions.has(PermissionFlagsBits.Administrator);

    if (
      (subcommand === "setup" ||
        subcommand === "panel" ||
        subcommand === "permissions" ||
        subcommand === "status") &&
      !isAdmin
    ) {
      await interaction.reply({
        embeds: [
          createErrorEmbed(
            "Akses Ditolak",
            "Command ini memerlukan izin **Manage Server**.",
          ),
        ],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    if (subcommand === "setup") {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const category = interaction.options.getChannel("category", true);
      const staffRole = interaction.options.getRole("staff-role", true);
      const logChannel = interaction.options.getChannel("log-channel");

      const existing = getTicketGuildConfig(interaction.guild.id);
      const mergedStaffRoles = Array.from(
        new Set([staffRole.id, ...getGlobalStaffRoleIds(existing)]),
      ).slice(0, 10);

      await saveTicketGuildConfig(interaction.guild.id, {
        ...existing,
        categoryChannelId: category.id,
        staffRoleId: staffRole.id,
        staffRoleIds: mergedStaffRoles,
        logChannelId: logChannel?.id,
        updatedBy: interaction.user.id,
        updatedAt: new Date().toISOString(),
      });

      ctx.logger.info(
        `Ticket setup server "${interaction.guild.name}" diperbarui oleh ${interaction.user.username}`,
      );

      await interaction.editReply({
        embeds: [
          createSuccessEmbed(
            "Konfigurasi Tiket Disimpan ✨",
            [
              `• **Category Tiket:** <#${category.id}>`,
              `• **Global Staff Roles:** ${mergedStaffRoles.map((id) => `<@&${id}>`).join(", ")}`,
              `• **Log Transcript:** ${logChannel ? `<#${logChannel.id}>` : "Belum diatur"}`,
              "",
              "Gunakan `/ticket permissions` untuk menambah/atur banyak role (Global & per-kategori), dan `/ticket panel` untuk kirim panel dropdown!",
            ].join("\n"),
          ),
        ],
      });
      return;
    }

    if (subcommand === "permissions") {
      const config = getTicketGuildConfig(interaction.guild.id);
      if (!config) {
        await interaction.reply({
          embeds: [
            createErrorEmbed(
              "Belum Di-Setup",
              "Jalankan `/ticket setup` terlebih dahulu sebelum mengatur permission role tiket.",
            ),
          ],
          flags: MessageFlags.Ephemeral,
        });
        return;
      }

      const container = buildTicketPermissionsContainer(
        interaction.guild.id,
        "global",
        ctx.emojis,
      );

      await interaction.reply({
        components: [container],
        flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2,
      });
      return;
    }

    if (subcommand === "panel") {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const config = getTicketGuildConfig(interaction.guild.id);
      if (!config) {
        await interaction.editReply({
          embeds: [
            createErrorEmbed(
              "Belum Di-Setup",
              "Jalankan `/ticket setup` terlebih dahulu untuk menentukan Category Tiket dan Staff Role.",
            ),
          ],
        });
        return;
      }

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
              "Panel tiket hanya dapat dikirim ke channel bertipe **Text** atau **Announcement**.",
            ),
          ],
        });
        return;
      }

      await sendTicketPanel(target, ctx.emojis);

      await interaction.editReply({
        embeds: [
          createSuccessEmbed(
            "Panel Tiket Terkirim ✨",
            `Panel layanan tiket Delastro berhasil dikirim ke ${target}.`,
          ),
        ],
      });
      return;
    }

    if (subcommand === "status") {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const config = getTicketGuildConfig(interaction.guild.id);
      const activeCount = getActiveTicketsCount(interaction.guild.id);

      if (!config) {
        await interaction.editReply({
          embeds: [
            createInfoEmbed(
              "Status Tiket — Belum Diatur",
              "Sistem tiket belum dikonfigurasi. Jalankan `/ticket setup` untuk mulai.",
            ),
          ],
        });
        return;
      }

      const globalRoles = getGlobalStaffRoleIds(config);
      const customOverrides = TICKET_CATEGORIES.map((cat) => {
        const roles = config.categoryRoleIds?.[cat.id];
        if (!roles || roles.length === 0) return null;
        return `  ↳ **${cat.label}:** ${roles.map((id) => `<@&${id}>`).join(", ")}`;
      }).filter(Boolean);

      await interaction.editReply({
        embeds: [
          createInfoEmbed(
            "Status Sistem Tiket — Delastro",
            [
              `• **Category Tiket:** <#${config.categoryChannelId}>`,
              `• **Global Staff Roles:** ${globalRoles.map((id) => `<@&${id}>`).join(", ") || "*Belum diatur*"}`,
              ...(customOverrides.length > 0
                ? ["• **Override Per-Kategori:**", ...customOverrides]
                : []),
              `• **Log Transcript:** ${config.logChannelId ? `<#${config.logChannelId}>` : "Tidak aktif"}`,
              `• **Tiket Aktif Saat Ini:** **${activeCount}**`,
            ].join("\n"),
          ),
        ],
      });
      return;
    }

    if (subcommand === "add" || subcommand === "remove") {
      if (
        !interaction.channel ||
        interaction.channel.type !== ChannelType.GuildText
      ) {
        await interaction.reply({
          embeds: [
            createErrorEmbed(
              "Bukan Channel Tiket",
              "Command ini hanya bisa dipakai di dalam channel tiket aktif.",
            ),
          ],
          flags: MessageFlags.Ephemeral,
        });
        return;
      }

      const ticket = getActiveTicketByChannel(
        interaction.guild.id,
        interaction.channel.id,
      );
      const config = getTicketGuildConfig(interaction.guild.id);

      if (!ticket) {
        await interaction.reply({
          embeds: [
            createErrorEmbed(
              "Bukan Tiket Aktif",
              "Channel ini tidak terdaftar sebagai tiket aktif.",
            ),
          ],
          flags: MessageFlags.Ephemeral,
        });
        return;
      }

      if (!isTicketStaff(member, config, ticket.categoryId)) {
        await interaction.reply({
          embeds: [
            createErrorEmbed(
              "Khusus Staf",
              "Hanya staf yang dapat menambah atau mengeluarkan member di tiket.",
            ),
          ],
          flags: MessageFlags.Ephemeral,
        });
        return;
      }

      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const targetUser = interaction.options.getUser("user", true);

      if (subcommand === "add") {
        await interaction.channel.permissionOverwrites.edit(targetUser.id, {
          ViewChannel: true,
          SendMessages: true,
          ReadMessageHistory: true,
          AttachFiles: true,
          EmbedLinks: true,
        });

        await interaction.channel.send({
          content: `➕ ${targetUser} telah ditambahkan ke tiket ini oleh ${member}.`,
        });

        await interaction.editReply({
          embeds: [
            createSuccessEmbed(
              "Member Ditambahkan",
              `${targetUser} sekarang dapat melihat dan mengirim pesan di tiket ini.`,
            ),
          ],
        });
        return;
      }

      if (targetUser.id === ticket.openerId) {
        await interaction.editReply({
          embeds: [
            createErrorEmbed(
              "Tidak Diizinkan",
              "Tidak dapat mengeluarkan pembuat tiket dari tiketnya sendiri.",
            ),
          ],
        });
        return;
      }

      await interaction.channel.permissionOverwrites.delete(targetUser.id);

      await interaction.channel.send({
        content: `➖ ${targetUser} telah dikeluarkan dari tiket ini oleh ${member}.`,
      });

      await interaction.editReply({
        embeds: [
          createSuccessEmbed(
            "Member Dikeluarkan",
            `${targetUser} tidak lagi memiliki akses ke tiket ini.`,
          ),
        ],
      });
    }
  },
});
