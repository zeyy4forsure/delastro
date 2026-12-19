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
import {
  awardXp,
  getLevelingGuildData,
  saveLevelingGuildData,
} from "../leveling.service.js";
import {
  type LevelTrack,
  createEmptyUserRecord,
} from "../leveling.store.js";

const TRACK_CHOICES = [
  { name: "💬 Chat Level", value: "chat" },
  { name: "🎙️ Voice Level", value: "voice" },
] as const;

export const levelCommand = defineCommand({
  guildOnly: true,
  data: new SlashCommandBuilder()
    .setName("level")
    .setDescription(
      "Kelola sistem Dual Leveling (Chat & Voice XP, Reward Role, Channel Notifikasi).",
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub
        .setName("set-channel")
        .setDescription(
          "Atur channel notifikasi naik level terpisah untuk Chat & Voice.",
        )
        .addStringOption((opt) =>
          opt
            .setName("track")
            .setDescription("Pilih notifikasi untuk Chat Level, Voice Level, atau Keduanya")
            .addChoices(
              { name: "💬 Chat Level-Up", value: "chat" },
              { name: "🎙️ Voice Level-Up", value: "voice" },
              { name: "✨ Keduanya (Chat & Voice)", value: "both" },
            )
            .setRequired(true),
        )
        .addChannelOption((opt) =>
          opt
            .setName("channel")
            .setDescription("Channel teks tujuan notifikasi level-up")
            .addChannelTypes(
              ChannelType.GuildText,
              ChannelType.GuildAnnouncement,
            ),
        )
        .addBooleanOption((opt) =>
          opt
            .setName("clear")
            .setDescription("Set true untuk mematikan notifikasi pada track pilihan"),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("reward-add")
        .setDescription(
          "Tambah reward role otomatis untuk milestone Chat Level atau Voice Level.",
        )
        .addStringOption((opt) =>
          opt
            .setName("track")
            .setDescription("Pilih jalur level (Chat atau Voice)")
            .addChoices(...TRACK_CHOICES)
            .setRequired(true),
        )
        .addIntegerOption((opt) =>
          opt
            .setName("level")
            .setDescription("Level target untuk membuka role (minimal 1)")
            .setMinValue(1)
            .setMaxValue(500)
            .setRequired(true),
        )
        .addRoleOption((opt) =>
          opt
            .setName("role")
            .setDescription("Role Discord yang diberikan saat mencapai level ini")
            .setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("reward-remove")
        .setDescription("Hapus reward role pada jalur & level tertentu.")
        .addStringOption((opt) =>
          opt
            .setName("track")
            .setDescription("Pilih jalur level (Chat atau Voice)")
            .addChoices(...TRACK_CHOICES)
            .setRequired(true),
        )
        .addIntegerOption((opt) =>
          opt
            .setName("level")
            .setDescription("Level reward yang ingin dihapus")
            .setMinValue(1)
            .setMaxValue(500)
            .setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("reward-list")
        .setDescription("Lihat semua daftar reward role Chat Level & Voice Level."),
    )
    .addSubcommand((sub) =>
      sub
        .setName("ignore-channel")
        .setDescription(
          "Tambah atau hapus channel dari daftar abaikan XP (misal #bot-commands).",
        )
        .addChannelOption((opt) =>
          opt
            .setName("channel")
            .setDescription("Channel teks atau voice yang ingin di-toggle")
            .addChannelTypes(
              ChannelType.GuildText,
              ChannelType.GuildAnnouncement,
              ChannelType.GuildVoice,
            )
            .setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("add-xp")
        .setDescription("Tambah atau kurangi XP member secara manual.")
        .addUserOption((opt) =>
          opt
            .setName("user")
            .setDescription("Member target")
            .setRequired(true),
        )
        .addStringOption((opt) =>
          opt
            .setName("track")
            .setDescription("Jalur XP yang ingin diubah")
            .addChoices(...TRACK_CHOICES)
            .setRequired(true),
        )
        .addIntegerOption((opt) =>
          opt
            .setName("amount")
            .setDescription("Jumlah XP (boleh negatif untuk mengurangi)")
            .setMinValue(-1000000)
            .setMaxValue(1000000)
            .setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("reset")
        .setDescription("Reset seluruh data Chat & Voice XP milik satu member.")
        .addUserOption((opt) =>
          opt
            .setName("user")
            .setDescription("Member yang ingin di-reset XP-nya")
            .setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("config")
        .setDescription("Lihat konfigurasi aktif sistem Dual Leveling server."),
    ),

  async execute(interaction, ctx) {
    if (!interaction.guild) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const guild = interaction.guild;
    const sub = interaction.options.getSubcommand();
    const data = getLevelingGuildData(guild.id);

    if (sub === "set-channel") {
      const trackChoice = interaction.options.getString("track", true) as
        | LevelTrack
        | "both";
      const clear = interaction.options.getBoolean("clear") ?? false;
      const channel = interaction.options.getChannel("channel");

      const trackLabel =
        trackChoice === "chat"
          ? "💬 Chat Level-Up"
          : trackChoice === "voice"
            ? "🎙️ Voice Level-Up"
            : "✨ Chat & Voice Level-Up";

      if (clear) {
        if (trackChoice === "chat" || trackChoice === "both") {
          data.config.chatLevelUpChannelId = undefined;
        }
        if (trackChoice === "voice" || trackChoice === "both") {
          data.config.voiceLevelUpChannelId = undefined;
        }
        if (trackChoice === "both") {
          data.config.levelUpChannelId = undefined;
        }
        await saveLevelingGuildData(guild.id, data);
        await interaction.editReply({
          content: `🔕 Notifikasi **${trackLabel}** telah dinonaktifkan (XP & reward role tetap berjalan).`,
        });
        return;
      }

      if (!channel) {
        await interaction.editReply({
          content:
            "❌ Pilih channel tujuan, atau set `clear: true` untuk menonaktifkan notifikasi.",
        });
        return;
      }

      if (trackChoice === "chat" || trackChoice === "both") {
        data.config.chatLevelUpChannelId = channel.id;
      }
      if (trackChoice === "voice" || trackChoice === "both") {
        data.config.voiceLevelUpChannelId = channel.id;
      }
      await saveLevelingGuildData(guild.id, data);

      await interaction.editReply({
        content: `✅ Channel notifikasi **${trackLabel}** berhasil diatur ke <#${channel.id}>!`,
      });
      return;
    }

    if (sub === "reward-add") {
      const track = interaction.options.getString("track", true) as LevelTrack;
      const level = interaction.options.getInteger("level", true);
      const role = interaction.options.getRole("role", true);

      const filtered = data.rewards.filter(
        (r) => !(r.track === track && r.level === level),
      );
      filtered.push({ track, level, roleId: role.id });
      filtered.sort((a, b) =>
        a.track === b.track
          ? a.level - b.level
          : a.track.localeCompare(b.track),
      );

      data.rewards = filtered;
      await saveLevelingGuildData(guild.id, data);

      const trackName = track === "chat" ? "💬 Chat Level" : "🎙️ Voice Level";
      await interaction.editReply({
        content: `✅ Reward **${trackName} ${level}** berhasil diatur ke <@&${role.id}> *(Mode: Stack — role sebelumnya tetap disimpan)*.`,
        allowedMentions: { parse: [] },
      });
      return;
    }

    if (sub === "reward-remove") {
      const track = interaction.options.getString("track", true) as LevelTrack;
      const level = interaction.options.getInteger("level", true);

      const before = data.rewards.length;
      data.rewards = data.rewards.filter(
        (r) => !(r.track === track && r.level === level),
      );

      if (data.rewards.length === before) {
        await interaction.editReply({
          content: `❌ Tidak ada reward role untuk **${track === "chat" ? "Chat" : "Voice"} Level ${level}**.`,
        });
        return;
      }

      await saveLevelingGuildData(guild.id, data);
      await interaction.editReply({
        content: `🗑️ Reward role untuk **${track === "chat" ? "Chat" : "Voice"} Level ${level}** telah dihapus.`,
      });
      return;
    }

    if (sub === "reward-list") {
      const chatRewards = data.rewards
        .filter((r) => r.track === "chat")
        .sort((a, b) => a.level - b.level);
      const voiceRewards = data.rewards
        .filter((r) => r.track === "voice")
        .sort((a, b) => a.level - b.level);

      const chatLines =
        chatRewards.length > 0
          ? chatRewards.map((r) => `• **Lv.${r.level}** → <@&${r.roleId}>`)
          : ["*Belum ada reward Chat Level.*"];
      const voiceLines =
        voiceRewards.length > 0
          ? voiceRewards.map((r) => `• **Lv.${r.level}** → <@&${r.roleId}>`)
          : ["*Belum ada reward Voice Level.*"];

      const card = new ContainerBuilder()
        .setAccentColor(BRAND.COLORS.PRIMARY)
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            [
              `-# ✦ ${guild.name} • Level Role Rewards`,
              "### 💬 Chat Level Rewards",
              ...chatLines,
              "",
              "### 🎙️ Voice Level Rewards",
              ...voiceLines,
              "",
              `-# Mode Role: **${data.config.stackRoles ? "Stack (disimpan semua)" : "Replace"}**`,
            ].join("\n"),
          ),
        );

      await interaction.editReply({
        components: [card],
        flags: MessageFlags.IsComponentsV2,
        allowedMentions: { parse: [] },
      });
      return;
    }

    if (sub === "ignore-channel") {
      const channel = interaction.options.getChannel("channel", true);
      const exists = data.config.ignoredChannelIds.includes(channel.id);

      data.config.ignoredChannelIds = exists
        ? data.config.ignoredChannelIds.filter((id) => id !== channel.id)
        : [...data.config.ignoredChannelIds, channel.id];

      await saveLevelingGuildData(guild.id, data);

      await interaction.editReply({
        content: exists
          ? `✅ <#${channel.id}> dihapus dari daftar ignore — XP kembali aktif di channel tersebut.`
          : `🚫 <#${channel.id}> ditambahkan ke daftar ignore — aktivitas di channel tersebut tidak menambah XP.`,
      });
      return;
    }

    if (sub === "add-xp") {
      const targetUser = interaction.options.getUser("user", true);
      const track = interaction.options.getString("track", true) as LevelTrack;
      const amount = interaction.options.getInteger("amount", true);

      if (targetUser.bot) {
        await interaction.editReply({
          content: "❌ Tidak dapat mengubah XP milik bot.",
        });
        return;
      }

      const member =
        guild.members.cache.get(targetUser.id) ??
        (await guild.members.fetch(targetUser.id).catch(() => null));

      if (!member) {
        await interaction.editReply({
          content: "❌ Member tidak ditemukan di server ini.",
        });
        return;
      }

      const result = await awardXp({
        guild,
        member,
        track,
        baseXp: amount,
        skipMultiplier: true,
        ctx,
      });

      const trackLabel = track === "chat" ? "Chat" : "Voice";
      const totalTrackXp =
        track === "chat" ? result.record.chatXp : result.record.voiceXp;

      await interaction.editReply({
        content: `✅ Berhasil mengubah **${amount >= 0 ? `+${amount}` : amount} XP** (${trackLabel}) untuk ${member}.\nSekarang: **${trackLabel} Lv.${result.newLevel}** (\`${totalTrackXp.toLocaleString("id-ID")} XP\`).`,
        allowedMentions: { parse: [] },
      });
      return;
    }

    if (sub === "reset") {
      const targetUser = interaction.options.getUser("user", true);
      data.users[targetUser.id] = createEmptyUserRecord(targetUser.id);
      await saveLevelingGuildData(guild.id, data);

      await interaction.editReply({
        content: `🔄 Data **Chat XP** & **Voice XP** milik <@${targetUser.id}> telah di-reset ke 0.`,
        allowedMentions: { parse: [] },
      });
      return;
    }

    if (sub === "config") {
      const ignored =
        data.config.ignoredChannelIds.length > 0
          ? data.config.ignoredChannelIds.map((id) => `<#${id}>`).join(", ")
          : "*Tidak ada*";

      const chatCh =
        data.config.chatLevelUpChannelId ?? data.config.levelUpChannelId;
      const voiceCh =
        data.config.voiceLevelUpChannelId ?? data.config.levelUpChannelId;

      const card = new ContainerBuilder()
        .setAccentColor(BRAND.COLORS.PRIMARY)
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            [
              `-# ✦ ${guild.name} • Dual Leveling Config`,
              "### ⚙️ Status Sistem Leveling (Chat & Voice)",
              `• **Status:** ${data.config.enabled ? "✅ Aktif" : "⏸️ Nonaktif"}`,
              `• **Channel Level-Up Chat:** ${chatCh ? `<#${chatCh}>` : "*Belum diatur (`/level set-channel`)*"}`,
              `• **Channel Level-Up Voice:** ${voiceCh ? `<#${voiceCh}>` : "*Belum diatur (`/level set-channel`)*"}`,
              `• **Bonus Server Booster:** **${data.config.boosterMultiplier}x XP**`,
              `• **Mode Role Reward:** **${data.config.stackRoles ? "Stack (semua role disimpan)" : "Replace"}**`,
              `• **Chat Cooldown:** \`${data.config.chatCooldownSec} detik\``,
              `• **Total Reward Role:** \`${data.rewards.length}\` role`,
              `• **Total Member Tercatat:** \`${Object.keys(data.users).length}\` member`,
              `• **Ignored Channels:** ${ignored}`,
            ].join("\n"),
          ),
        );

      await interaction.editReply({
        components: [card],
        flags: MessageFlags.IsComponentsV2,
        allowedMentions: { parse: [] },
      });
    }
  },
});
