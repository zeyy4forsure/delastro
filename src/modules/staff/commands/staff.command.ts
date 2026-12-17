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
  getStaffGuildData,
  publishOrRefreshStaffPanel,
  saveStaffGuildData,
  upsertStaffRole,
} from "../staff.service.js";
import { STAFF_ICON_PRESETS } from "../staff.store.js";

export const staffCommand = defineCommand({
  guildOnly: true,
  data: new SlashCommandBuilder()
    .setName("staff")
    .setDescription("Kelola panel Staff Directory V2 Delastro (auto-update)")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub
        .setName("role-add")
        .setDescription(
          "Tambahkan atau perbarui role staf di daftar Staff Directory",
        )
        .addRoleOption((opt) =>
          opt
            .setName("role")
            .setDescription("Role Discord yang ingin ditampilkan")
            .setRequired(true),
        )
        .addStringOption((opt) =>
          opt
            .setName("icon")
            .setDescription("Pilih icon Delastro Galaxy untuk jabatan ini")
            .setRequired(false)
            .addChoices(
              ...STAFF_ICON_PRESETS.map((p) => ({
                name: p.name,
                value: p.emojiName,
              })),
            ),
        )
        .addStringOption((opt) =>
          opt
            .setName("label")
            .setDescription(
              "Opsional: nama judul kustom (kosongkan agar pakai mention role)",
            )
            .setMaxLength(60)
            .setRequired(false),
        )
        .addIntegerOption((opt) =>
          opt
            .setName("urutan")
            .setDescription("Opsional: nomor urut posisi (1 = paling atas)")
            .setMinValue(1)
            .setMaxValue(20)
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("role-remove")
        .setDescription("Hapus role dari daftar Staff Directory")
        .addRoleOption((opt) =>
          opt
            .setName("role")
            .setDescription("Role yang ingin dihapus dari direktori")
            .setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("list")
        .setDescription("Lihat urutan role & konfigurasi Staff Directory"),
    )
    .addSubcommand((sub) =>
      sub
        .setName("panel")
        .setDescription(
          "Kirim panel Staff Directory V2 + banner ke channel pilihan",
        )
        .addChannelOption((opt) =>
          opt
            .setName("channel")
            .setDescription(
              "Channel tujuan (kosongkan untuk channel saat ini)",
            )
            .addChannelTypes(
              ChannelType.GuildText,
              ChannelType.GuildAnnouncement,
            )
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("refresh")
        .setDescription("Perbarui isi panel Staff Directory sekarang"),
    )
    .addSubcommand((sub) =>
      sub
        .setName("settings")
        .setDescription("Atur auto-sync & deduplikasi member di Staff Directory")
        .addBooleanOption((opt) =>
          opt
            .setName("auto-sync")
            .setDescription(
              "Update panel otomatis saat role staf berubah (default: aktif)",
            )
            .setRequired(false),
        )
        .addBooleanOption((opt) =>
          opt
            .setName("deduplikasi")
            .setDescription(
              "Tampilkan member hanya di jabatan tertingginya saja (default: aktif)",
            )
            .setRequired(false),
        ),
    ),

  async execute(interaction, ctx) {
    if (!interaction.guild) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const guild = interaction.guild;
    const sub = interaction.options.getSubcommand();
    const data = getStaffGuildData(guild.id);

    // ── /staff role-add ───────────────────────────────────────────────────
    if (sub === "role-add") {
      const role = interaction.options.getRole("role", true);
      const iconChoice =
        interaction.options.getString("icon") ?? "mod_shield_galaxy";
      const label = interaction.options.getString("label")?.trim() || undefined;
      const position = interaction.options.getInteger("urutan") ?? undefined;

      const preset =
        STAFF_ICON_PRESETS.find((p) => p.emojiName === iconChoice) ??
        STAFF_ICON_PRESETS[4]!;

      const nextRoles = upsertStaffRole(
        data.roles,
        {
          roleId: role.id,
          label,
          emojiName: preset.emojiName,
          fallbackEmoji: preset.fallback,
        },
        position,
      );

      const updated = {
        ...data,
        roles: nextRoles,
        updatedAt: new Date().toISOString(),
        updatedBy: interaction.user.id,
      };
      await saveStaffGuildData(guild.id, updated);

      // Auto-refresh panel live jika sudah ada
      let liveMsg = "";
      if (updated.panelChannelId && updated.panelMessageId) {
        const res = await publishOrRefreshStaffPanel({
          guild,
          logger: ctx.logger,
          emojis: ctx.emojis,
        });
        if (res) {
          liveMsg = `\n🔄 Panel live di <#${res.channelId}> ikut diperbarui.`;
        }
      }

      const iconStr = ctx.emojis.format(preset.emojiName, preset.fallback);
      await interaction.editReply({
        content: `✅ ${iconStr} <@&${role.id}> ditambahkan ke **Staff Directory** (total \`${nextRoles.length}\` divisi).${liveMsg}`,
      });
      return;
    }

    // ── /staff role-remove ────────────────────────────────────────────────
    if (sub === "role-remove") {
      const role = interaction.options.getRole("role", true);
      const nextRoles = data.roles.filter((r) => r.roleId !== role.id);

      if (nextRoles.length === data.roles.length) {
        await interaction.editReply({
          content: `❌ <@&${role.id}> tidak ada di daftar Staff Directory.`,
        });
        return;
      }

      const updated = {
        ...data,
        roles: nextRoles,
        updatedAt: new Date().toISOString(),
        updatedBy: interaction.user.id,
      };
      await saveStaffGuildData(guild.id, updated);

      if (updated.panelChannelId && updated.panelMessageId) {
        await publishOrRefreshStaffPanel({
          guild,
          logger: ctx.logger,
          emojis: ctx.emojis,
        });
      }

      await interaction.editReply({
        content: `🗑️ <@&${role.id}> dihapus dari **Staff Directory**.`,
      });
      return;
    }

    // ── /staff list ───────────────────────────────────────────────────────
    if (sub === "list") {
      const lines =
        data.roles.length > 0
          ? data.roles.map((r, idx) => {
              const icon = ctx.emojis.format(r.emojiName, r.fallbackEmoji);
              const labelPart = r.label ? ` — **${r.label}**` : "";
              return `\`${String(idx + 1).padStart(2, "0")}\` ${icon} <@&${r.roleId}>${labelPart}`;
            })
          : ["*Belum ada role yang ditambahkan (`/staff role-add`).*"];

      const card = new ContainerBuilder()
        .setAccentColor(BRAND.COLORS.PRIMARY)
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            [
              `-# ${guild.name} • Staff Directory Config`,
              "### 📋 Daftar Role Staff Directory",
              ...lines,
              "",
              `• **Panel Live:** ${data.panelChannelId ? `<#${data.panelChannelId}>` : "*Belum dikirim (`/staff panel`)*"}`,
              `• **Auto-Sync:** ${data.autoSync ? "✅ Aktif" : "❌ Nonaktif"}`,
              `• **Deduplikasi Jabatan:** ${data.deduplicateMembers ? "✅ Aktif (hanya jabatan tertinggi)" : "❌ Nonaktif (tampil di semua role)"}`,
            ].join("\n"),
          ),
        );

      await interaction.editReply({
        components: [card],
        flags: MessageFlags.IsComponentsV2,
      });
      return;
    }

    // ── /staff settings ───────────────────────────────────────────────────
    if (sub === "settings") {
      const autoSync = interaction.options.getBoolean("auto-sync");
      const deduplicate = interaction.options.getBoolean("deduplikasi");

      const updated = {
        ...data,
        autoSync: autoSync ?? data.autoSync,
        deduplicateMembers: deduplicate ?? data.deduplicateMembers,
        updatedAt: new Date().toISOString(),
        updatedBy: interaction.user.id,
      };
      await saveStaffGuildData(guild.id, updated);

      if (updated.panelChannelId && updated.panelMessageId) {
        await publishOrRefreshStaffPanel({
          guild,
          logger: ctx.logger,
          emojis: ctx.emojis,
        });
      }

      await interaction.editReply({
        content: [
          "✅ **Pengaturan Staff Directory diperbarui!**",
          `• **Auto-Sync:** ${updated.autoSync ? "Aktif" : "Nonaktif"}`,
          `• **Deduplikasi Jabatan:** ${updated.deduplicateMembers ? "Aktif" : "Nonaktif"}`,
        ].join("\n"),
      });
      return;
    }

    // ── /staff refresh ────────────────────────────────────────────────────
    if (sub === "refresh") {
      if (!data.panelChannelId) {
        await interaction.editReply({
          content:
            "❌ Panel Staff Directory belum pernah dikirim. Jalankan `/staff panel` terlebih dahulu.",
        });
        return;
      }

      const res = await publishOrRefreshStaffPanel({
        guild,
        logger: ctx.logger,
        emojis: ctx.emojis,
        updatedBy: interaction.user.id,
      });

      await interaction.editReply({
        content: res
          ? `🔄 Panel **Staff Directory** di <#${res.channelId}> berhasil diperbarui!`
          : "❌ Gagal memperbarui panel. Pastikan channel masih ada dan bot punya izin mengirim/mengedit pesan.",
      });
      return;
    }

    // ── /staff panel ──────────────────────────────────────────────────────
    if (sub === "panel") {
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

      const res = await publishOrRefreshStaffPanel({
        guild,
        logger: ctx.logger,
        emojis: ctx.emojis,
        targetChannel: chosen as TextChannel | NewsChannel,
        forceNewMessage: true,
        updatedBy: interaction.user.id,
      });

      await interaction.editReply({
        content: res
          ? `✅ Panel **Staff Directory V2** beserta banner berhasil dikirim ke <#${res.channelId}>!`
          : `❌ Gagal mengirim panel ke <#${chosen.id}>.`,
      });
    }
  },
});
