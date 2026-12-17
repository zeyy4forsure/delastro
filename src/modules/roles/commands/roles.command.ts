import {
  ChannelType,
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
  getRoleGroupMeta,
  ROLE_GROUPS,
  type RoleGroupId,
} from "../role.constants.js";
import {
  addRoleToGroup,
  getGroupEntries,
  initPresetRolesForGuild,
  refreshLiveRoleHubPanel,
  removeRoleFromGroup,
  sendRoleHubPanel,
} from "../role.service.js";

const GROUP_CHOICES = ROLE_GROUPS.map((g) => ({
  name: `${g.label} (${g.mode})`,
  value: g.id,
}));

export const rolesCommand = defineCommand({
  data: new SlashCommandBuilder()
    .setName("roles")
    .setDescription("Kelola Delastro Role Hub (self-role dropdown).")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub
        .setName("init-preset")
        .setDescription(
          "Buat otomatis role Region (10), Umur (2), & Jam Aktif (3) lalu isi ke Role Hub.",
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("add")
        .setDescription(
          "Tambahkan / tautkan role Discord yang sudah ada ke grup Role Hub.",
        )
        .addStringOption((opt) =>
          opt
            .setName("group")
            .setDescription("Pilih grup tujuan")
            .addChoices(...GROUP_CHOICES)
            .setRequired(true),
        )
        .addRoleOption((opt) =>
          opt
            .setName("role")
            .setDescription("Role Discord yang ingin ditambahkan")
            .setRequired(true),
        )
        .addStringOption((opt) =>
          opt
            .setName("label")
            .setDescription("Nama tampilan di dropdown (opsional, default nama role)"),
        )
        .addStringOption((opt) =>
          opt
            .setName("description")
            .setDescription("Deskripsi singkat di dropdown (opsional)"),
        )
        .addStringOption((opt) =>
          opt
            .setName("emoji")
            .setDescription("Emoji Unicode atau custom emoji <:nama:id> (opsional)"),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("remove")
        .setDescription("Hapus role dari grup Role Hub.")
        .addStringOption((opt) =>
          opt
            .setName("group")
            .setDescription("Pilih grup asal")
            .addChoices(...GROUP_CHOICES)
            .setRequired(true),
        )
        .addRoleOption((opt) =>
          opt
            .setName("role")
            .setDescription("Role yang ingin dilepas dari dropdown")
            .setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("list")
        .setDescription("Lihat seluruh daftar role yang terpasang di Role Hub.")
        .addStringOption((opt) =>
          opt
            .setName("group")
            .setDescription("Filter grup tertentu (opsional)")
            .addChoices(...GROUP_CHOICES),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("panel")
        .setDescription("Kirim panel Delastro Role Hub ke channel pilihan.")
        .addChannelOption((opt) =>
          opt
            .setName("channel")
            .setDescription("Channel tujuan panel (default: channel ini)")
            .addChannelTypes(
              ChannelType.GuildText,
              ChannelType.GuildAnnouncement,
            ),
        ),
    ),
  guildOnly: true,
  async execute(interaction, ctx) {
    if (!interaction.guild) return;

    const subcommand = interaction.options.getSubcommand();

    if (subcommand === "init-preset") {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const botMember = interaction.guild.members.me;
      if (!botMember?.permissions.has(PermissionFlagsBits.ManageRoles)) {
        await interaction.editReply({
          embeds: [
            createErrorEmbed(
              "Permission Bot Kurang",
              "Bot memerlukan izin **Manage Roles** untuk membuat dan mengatur self-role.",
            ),
          ],
        });
        return;
      }

      const res = await initPresetRolesForGuild({
        guild: interaction.guild,
        updatedBy: interaction.user.id,
        logger: ctx.logger,
      });

      const refreshed = await refreshLiveRoleHubPanel(
        interaction.guild,
        ctx.emojis,
        ctx.logger,
      );

      await interaction.editReply({
        embeds: [
          createSuccessEmbed(
            "Preset Role Hub Siap ✨",
            [
              `• **Role baru dibuat:** ${res.createdCount}`,
              `• **Role sudah ada (dipakai ulang):** ${res.reusedCount}`,
              `• **Total role terdaftar:** ${res.totalConfigured}`,
              "",
              "Grup **Region (10)**, **Umur (2)**, dan **Jam Aktif (3)** sudah terisi otomatis!",
              "Untuk **Minat Game** & **Notification Ping**, tautkan role servermu pakai `/roles add`.",
              refreshed
                ? "\n♻️ Panel Role Hub yang sudah ada telah di-refresh otomatis."
                : "\nJalankan `/roles panel` untuk menampilkan panel Role Hub.",
            ].join("\n"),
          ),
        ],
      });
      return;
    }

    if (subcommand === "add") {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const groupId = interaction.options.getString(
        "group",
        true,
      ) as RoleGroupId;
      const selectedRole = interaction.options.getRole("role", true);
      const label = interaction.options.getString("label") ?? undefined;
      const description =
        interaction.options.getString("description") ?? undefined;
      const emoji = interaction.options.getString("emoji") ?? undefined;

      const role =
        interaction.guild.roles.cache.get(selectedRole.id) ??
        (await interaction.guild.roles.fetch(selectedRole.id).catch(() => null));

      if (!role || role.managed || role.id === interaction.guild.roles.everyone.id) {
        await interaction.editReply({
          embeds: [
            createErrorEmbed(
              "Role Tidak Valid",
              "Pilih role biasa (bukan `@everyone` atau role otomatis milik bot/integrasi).",
            ),
          ],
        });
        return;
      }

      const botMember = interaction.guild.members.me;
      if (botMember && role.position >= botMember.roles.highest.position) {
        await interaction.editReply({
          embeds: [
            createErrorEmbed(
              "Posisi Role Bot Terlalu Rendah",
              `Role ${role} berada di atas atau sejajar dengan role tertinggi bot. Geser role bot ke atas ${role} di **Server Settings → Roles** dulu agar bot bisa memasangnya ke member.`,
            ),
          ],
        });
        return;
      }

      const result = await addRoleToGroup({
        guildId: interaction.guild.id,
        groupId,
        role,
        label,
        description,
        emoji,
        updatedBy: interaction.user.id,
      });

      if (!result.ok) {
        await interaction.editReply({
          embeds: [createErrorEmbed("Gagal Menambahkan Role", result.reason)],
        });
        return;
      }

      const refreshed = await refreshLiveRoleHubPanel(
        interaction.guild,
        ctx.emojis,
        ctx.logger,
      );
      const meta = getRoleGroupMeta(groupId);

      await interaction.editReply({
        embeds: [
          createSuccessEmbed(
            "Role Ditambahkan ke Role Hub ✨",
            [
              `• **Grup:** ${meta?.label ?? groupId}`,
              `• **Role:** ${role} (\`${result.entry.label}\`)`,
              refreshed
                ? "\n♻️ Panel Role Hub otomatis diperbarui!"
                : "\nJalankan `/roles panel` jika panel belum dikirim.",
            ].join("\n"),
          ),
        ],
      });
      return;
    }

    if (subcommand === "remove") {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const groupId = interaction.options.getString(
        "group",
        true,
      ) as RoleGroupId;
      const role = interaction.options.getRole("role", true);

      const removed = await removeRoleFromGroup(
        interaction.guild.id,
        groupId,
        role.id,
        interaction.user.id,
      );

      if (!removed) {
        await interaction.editReply({
          embeds: [
            createInfoEmbed(
              "Role Tidak Ditemukan",
              `Role ${role} tidak terdaftar di grup **${getRoleGroupMeta(groupId)?.label ?? groupId}**.`,
            ),
          ],
        });
        return;
      }

      const refreshed = await refreshLiveRoleHubPanel(
        interaction.guild,
        ctx.emojis,
        ctx.logger,
      );

      await interaction.editReply({
        embeds: [
          createSuccessEmbed(
            "Role Dihapus dari Role Hub",
            `Role ${role} telah dilepas dari grup **${getRoleGroupMeta(groupId)?.label ?? groupId}**.${refreshed ? "\n♻️ Panel Role Hub otomatis diperbarui." : ""}`,
          ),
        ],
      });
      return;
    }

    if (subcommand === "list") {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const filterGroup = interaction.options.getString(
        "group",
      ) as RoleGroupId | null;

      const targetGroups = filterGroup
        ? ROLE_GROUPS.filter((g) => g.id === filterGroup)
        : ROLE_GROUPS;

      const sections = targetGroups.map((group) => {
        const icon = ctx.emojis.format(group.emojiName, group.fallbackEmoji);
        const entries = getGroupEntries(interaction.guild!.id, group.id);
        if (entries.length === 0) {
          return `${icon} **${group.label}** *(kosong)*`;
        }
        const items = entries
          .map((e) => `<@&${e.roleId}>`)
          .join(", ");
        return `${icon} **${group.label}** (\`${entries.length}\`): ${items}`;
      });

      await interaction.editReply({
        embeds: [
          createInfoEmbed("Daftar Role — Delastro Role Hub", sections.join("\n\n")),
        ],
      });
      return;
    }

    if (subcommand === "panel") {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const totalRoles = ROLE_GROUPS.reduce(
        (sum, g) => sum + getGroupEntries(interaction.guild!.id, g.id).length,
        0,
      );

      if (totalRoles === 0) {
        await interaction.editReply({
          embeds: [
            createErrorEmbed(
              "Role Hub Masih Kosong",
              "Jalankan `/roles init-preset` atau `/roles add` terlebih dahulu sebelum mengirim panel.",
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
              "Panel Role Hub hanya dapat dikirim ke channel bertipe **Text** atau **Announcement**.",
            ),
          ],
        });
        return;
      }

      await sendRoleHubPanel(target, ctx.emojis);

      await interaction.editReply({
        embeds: [
          createSuccessEmbed(
            "Delastro Role Hub Terkirim ✨",
            `Panel self-role berhasil dikirim ke ${target}.\nSetiap kali kamu menambah/menghapus role lewat \`/roles add\` atau \`/roles remove\`, panel ini akan ikut ter-refresh otomatis!`,
          ),
        ],
      });
    }
  },
});
