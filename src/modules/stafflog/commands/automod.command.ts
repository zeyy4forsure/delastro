import {
  ChannelType,
  ContainerBuilder,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
  TextDisplayBuilder,
} from "discord.js";
import { defineCommand } from "../../../core/types.js";
import { BRAND } from "../../../shared/constants.js";
import { getStaffLogData, saveStaffLogData } from "../stafflog.service.js";
import type { AutoModConfig } from "../stafflog.store.js";

type AutoModToggleKey =
  | "enabled"
  | "antiInvite"
  | "antiSpam"
  | "antiMentionSpam"
  | "antiPhishing"
  | "antiCaps";

const TOGGLE_LABELS: Record<AutoModToggleKey, string> = {
  enabled: "Master Auto-Mod",
  antiInvite: "Anti-Invite Link Server Lain",
  antiSpam: "Anti-Spam / Flood (5 pesan / 5 detik)",
  antiMentionSpam: "Anti-Mention Spam (>5 mention)",
  antiPhishing: "Anti-Phishing / Link Berbahaya",
  antiCaps: "Anti-Caps Lock Berlebihan",
};

export const autoModCommand = defineCommand({
  guildOnly: true,
  data: new SlashCommandBuilder()
    .setName("automod")
    .setDescription("Atur perlindungan otomatis Delastro Auto-Mod")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub
        .setName("status")
        .setDescription("Lihat status seluruh filter Auto-Mod & daftar bypass"),
    )
    .addSubcommand((sub) =>
      sub
        .setName("toggle")
        .setDescription("Aktifkan atau matikan fitur Auto-Mod")
        .addStringOption((opt) =>
          opt
            .setName("fitur")
            .setDescription("Filter Auto-Mod yang ingin diatur")
            .setRequired(true)
            .addChoices(
              { name: "🛡️ Master Auto-Mod (Semua)", value: "enabled" },
              { name: "🔗 Anti-Invite Link", value: "antiInvite" },
              { name: "⚡ Anti-Spam / Flood", value: "antiSpam" },
              { name: "📣 Anti-Mention Spam", value: "antiMentionSpam" },
              { name: "☠️ Anti-Phishing / Scam Link", value: "antiPhishing" },
              { name: "🔠 Anti-Caps Lock Berlebihan", value: "antiCaps" },
            ),
        )
        .addBooleanOption((opt) =>
          opt
            .setName("aktif")
            .setDescription("True = aktifkan, False = matikan")
            .setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("bypass-role")
        .setDescription("Tambah atau hapus role yang kebal dari Auto-Mod")
        .addStringOption((opt) =>
          opt
            .setName("aksi")
            .setDescription("Tambah atau hapus")
            .setRequired(true)
            .addChoices(
              { name: "Tambah Role", value: "add" },
              { name: "Hapus Role", value: "remove" },
            ),
        )
        .addRoleOption((opt) =>
          opt
            .setName("role")
            .setDescription("Role yang ingin diatur")
            .setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("bypass-channel")
        .setDescription(
          "Tambah atau hapus channel yang bebas dari Auto-Mod (misal #promo)",
        )
        .addStringOption((opt) =>
          opt
            .setName("aksi")
            .setDescription("Tambah atau hapus")
            .setRequired(true)
            .addChoices(
              { name: "Tambah Channel", value: "add" },
              { name: "Hapus Channel", value: "remove" },
            ),
        )
        .addChannelOption((opt) =>
          opt
            .setName("channel")
            .setDescription("Channel yang ingin diatur")
            .addChannelTypes(
              ChannelType.GuildText,
              ChannelType.GuildAnnouncement,
              ChannelType.GuildForum,
            )
            .setRequired(true),
        ),
    ),

  async execute(interaction, ctx) {
    if (!interaction.guild) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const guild = interaction.guild;
    const sub = interaction.options.getSubcommand();
    const data = getStaffLogData(guild.id);
    const am = data.automod;

    // ── /automod status ───────────────────────────────────────────────────
    if (sub === "status") {
      const shieldIcon = ctx.emojis.format("mod_shield_galaxy", "🛡️");
      const flag = (v: boolean) => (v ? "✅ Aktif" : "❌ Nonaktif");

      const rolesText =
        am.bypassRoleIds.length > 0
          ? am.bypassRoleIds.map((id) => `<@&${id}>`).join(", ")
          : "*Tidak ada (Admin/Mod otomatis kebal)*";

      const channelsText =
        am.bypassChannelIds.length > 0
          ? am.bypassChannelIds.map((id) => `<#${id}>`).join(", ")
          : "*Tidak ada*";

      const card = new ContainerBuilder()
        .setAccentColor(am.enabled ? BRAND.COLORS.SUCCESS : BRAND.COLORS.ERROR)
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            [
              `-# ${guild.name} • Delastro Auto-Mod`,
              `### ${shieldIcon} Status Auto-Mod`,
              `• **Master Auto-Mod:** ${flag(am.enabled)}`,
              `• **Anti-Invite Link:** ${flag(am.antiInvite)}`,
              `• **Anti-Spam / Flood:** ${flag(am.antiSpam)}`,
              `• **Anti-Mention Spam:** ${flag(am.antiMentionSpam)}`,
              `• **Anti-Phishing / Link Berbahaya:** ${flag(am.antiPhishing)}`,
              `• **Anti-Caps Lock Berlebihan:** ${flag(am.antiCaps)}`,
              "",
              `**Whitelist Link:** YouTube, Spotify, Instagram, TikTok`,
              `**Role Kebal:** ${rolesText}`,
              `**Channel Bebas:** ${channelsText}`,
              `**Staff Log:** ${data.log.targetChannelId ? `<#${data.log.targetChannelId}>` : "*Belum diatur (`/stafflog setup`)*"}`,
            ].join("\n"),
          ),
        );

      await interaction.editReply({
        components: [card],
        flags: MessageFlags.IsComponentsV2,
      });
      return;
    }

    // ── /automod toggle ───────────────────────────────────────────────────
    if (sub === "toggle") {
      const key = interaction.options.getString(
        "fitur",
        true,
      ) as AutoModToggleKey;
      const enabled = interaction.options.getBoolean("aktif", true);

      const nextAutoMod: AutoModConfig = { ...am, [key]: enabled };
      await saveStaffLogData(guild.id, {
        ...data,
        automod: nextAutoMod,
        updatedAt: new Date().toISOString(),
        updatedBy: interaction.user.id,
      });

      await interaction.editReply({
        content: `${enabled ? "✅" : "⏸️"} **${TOGGLE_LABELS[key]}** sekarang **${enabled ? "Aktif" : "Nonaktif"}**.`,
      });
      return;
    }

    // ── /automod bypass-role ──────────────────────────────────────────────
    if (sub === "bypass-role") {
      const action = interaction.options.getString("aksi", true);
      const role = interaction.options.getRole("role", true);

      const set = new Set(am.bypassRoleIds);
      if (action === "add") set.add(role.id);
      else set.delete(role.id);

      await saveStaffLogData(guild.id, {
        ...data,
        automod: { ...am, bypassRoleIds: [...set] },
        updatedAt: new Date().toISOString(),
        updatedBy: interaction.user.id,
      });

      await interaction.editReply({
        content:
          action === "add"
            ? `✅ <@&${role.id}> ditambahkan ke daftar **bypass Auto-Mod**.`
            : `🗑️ <@&${role.id}> dihapus dari daftar **bypass Auto-Mod**.`,
      });
      return;
    }

    // ── /automod bypass-channel ───────────────────────────────────────────
    if (sub === "bypass-channel") {
      const action = interaction.options.getString("aksi", true);
      const channel = interaction.options.getChannel("channel", true);

      const set = new Set(am.bypassChannelIds);
      if (action === "add") set.add(channel.id);
      else set.delete(channel.id);

      await saveStaffLogData(guild.id, {
        ...data,
        automod: { ...am, bypassChannelIds: [...set] },
        updatedAt: new Date().toISOString(),
        updatedBy: interaction.user.id,
      });

      await interaction.editReply({
        content:
          action === "add"
            ? `✅ <#${channel.id}> ditambahkan ke daftar **channel bebas Auto-Mod**.`
            : `🗑️ <#${channel.id}> dihapus dari daftar **channel bebas Auto-Mod**.`,
      });
    }
  },
});
