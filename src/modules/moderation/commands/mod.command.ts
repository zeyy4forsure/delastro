import {
  ChannelType,
  type ChatInputCommandInteraction,
  ContainerBuilder,
  type GuildMember,
  MessageFlags,
  PermissionFlagsBits,
  SeparatorBuilder,
  SeparatorSpacingSize,
  SlashCommandBuilder,
  TextDisplayBuilder,
  type User,
} from "discord.js";
import { defineCommand } from "../../../core/types.js";
import { BRAND } from "../../../shared/constants.js";
import {
  getActiveWarnings,
  getGuildCaseStats,
  getModerationConfig,
  getUserCases,
  parseTimeoutDuration,
  recordPunishmentCase,
  resolveAnnounceChannel,
  revokeWarningCase,
  saveModerationConfig,
  sendPublicPunishmentAnnouncement,
  sendPunishmentDm,
  validateModerationTarget,
} from "../moderation.service.js";
import type { PunishmentAction, PunishmentCase } from "../moderation.store.js";
import {
  ACTION_VISUALS,
  MOD_CLEAR_EMOJI_NAME,
  MOD_SHIELD_EMOJI_NAME,
  formatActionEmoji,
  formatDurationId,
} from "../moderation.ui.js";

function hasPerm(
  member: GuildMember,
  perm: bigint,
): boolean {
  return (
    member.permissions.has(PermissionFlagsBits.Administrator) ||
    member.permissions.has(perm)
  );
}

async function resolveGuildMember(
  interaction: ChatInputCommandInteraction,
  user: User,
): Promise<GuildMember | null> {
  if (!interaction.guild) return null;
  return (
    interaction.guild.members.cache.get(user.id) ??
    (await interaction.guild.members.fetch(user.id).catch(() => null))
  );
}

export const modCommand = defineCommand({
  guildOnly: true,
  data: new SlashCommandBuilder()
    .setName("mod")
    .setDescription("Sistem moderasi & pengumuman punishment publik Delastro")
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addSubcommand((sub) =>
      sub
        .setName("setup")
        .setDescription(
          "Atur channel pengumuman punishment publik, DM member, & tracking Audit Log",
        )
        .addChannelOption((opt) =>
          opt
            .setName("channel")
            .setDescription("Channel publik untuk pengumuman punishment")
            .addChannelTypes(
              ChannelType.GuildText,
              ChannelType.GuildAnnouncement,
            )
            .setRequired(false),
        )
        .addBooleanOption((opt) =>
          opt
            .setName("dm-member")
            .setDescription(
              "Kirim DM pemberitahuan ke member saat diberi punishment (default: aktif)",
            )
            .setRequired(false),
        )
        .addBooleanOption((opt) =>
          opt
            .setName("audit-log")
            .setDescription(
              "Deteksi otomatis Kick/Ban/Unban/Timeout manual via Discord UI (default: aktif)",
            )
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("status")
        .setDescription("Lihat konfigurasi moderasi & statistik kasus server"),
    )
    .addSubcommand((sub) =>
      sub
        .setName("test")
        .setDescription(
          "Kirim preview kartu pengumuman punishment V2 ke channel publik",
        )
        .addStringOption((opt) =>
          opt
            .setName("action")
            .setDescription("Jenis punishment untuk preview")
            .setRequired(false)
            .addChoices(
              { name: "⚠️ Warn", value: "warn" },
              { name: "⏳ Timeout", value: "timeout" },
              { name: "👢 Kick", value: "kick" },
              { name: "🔨 Ban", value: "ban" },
              { name: "🕊️ Unban", value: "unban" },
            ),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("warn")
        .setDescription("Beri peringatan (warn) ke member")
        .addUserOption((opt) =>
          opt
            .setName("member")
            .setDescription("Member yang diberi peringatan")
            .setRequired(true),
        )
        .addStringOption((opt) =>
          opt
            .setName("alasan")
            .setDescription("Alasan peringatan")
            .setMaxLength(500)
            .setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("warnings")
        .setDescription("Lihat daftar peringatan aktif & riwayat kasus member")
        .addUserOption((opt) =>
          opt
            .setName("member")
            .setDescription("Member yang ingin dicek")
            .setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("unwarn")
        .setDescription("Cabut peringatan berdasarkan nomor Case ID")
        .addIntegerOption((opt) =>
          opt
            .setName("case-id")
            .setDescription("Nomor Case ID warn yang ingin dicabut")
            .setMinValue(1)
            .setRequired(true),
        )
        .addStringOption((opt) =>
          opt
            .setName("alasan")
            .setDescription("Alasan pencabutan warn")
            .setMaxLength(500)
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("timeout")
        .setDescription("Timeout / mute sementara member")
        .addUserOption((opt) =>
          opt
            .setName("member")
            .setDescription("Member yang akan di-timeout")
            .setRequired(true),
        )
        .addStringOption((opt) =>
          opt
            .setName("durasi")
            .setDescription("Contoh: 10m, 1h, 1d, 1d12h (maks 28d)")
            .setRequired(true),
        )
        .addStringOption((opt) =>
          opt
            .setName("alasan")
            .setDescription("Alasan timeout")
            .setMaxLength(500)
            .setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("untimeout")
        .setDescription("Cabut timeout member lebih awal")
        .addUserOption((opt) =>
          opt
            .setName("member")
            .setDescription("Member yang dicabut timeout-nya")
            .setRequired(true),
        )
        .addStringOption((opt) =>
          opt
            .setName("alasan")
            .setDescription("Alasan pencabutan timeout")
            .setMaxLength(500)
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("kick")
        .setDescription("Keluarkan member dari server")
        .addUserOption((opt) =>
          opt
            .setName("member")
            .setDescription("Member yang akan di-kick")
            .setRequired(true),
        )
        .addStringOption((opt) =>
          opt
            .setName("alasan")
            .setDescription("Alasan kick")
            .setMaxLength(500)
            .setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("ban")
        .setDescription("Ban member atau user ID dari server")
        .addUserOption((opt) =>
          opt
            .setName("user")
            .setDescription("Member atau user yang akan di-ban")
            .setRequired(true),
        )
        .addStringOption((opt) =>
          opt
            .setName("alasan")
            .setDescription("Alasan ban")
            .setMaxLength(500)
            .setRequired(true),
        )
        .addIntegerOption((opt) =>
          opt
            .setName("hapus-pesan-hari")
            .setDescription("Hapus pesan user dalam N hari terakhir (0–7)")
            .setMinValue(0)
            .setMaxValue(7)
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("unban")
        .setDescription("Cabut ban user berdasarkan User ID")
        .addStringOption((opt) =>
          opt
            .setName("user-id")
            .setDescription("Discord User ID yang ingin di-unban")
            .setRequired(true),
        )
        .addStringOption((opt) =>
          opt
            .setName("alasan")
            .setDescription("Alasan unban")
            .setMaxLength(500)
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("purge")
        .setDescription("Hapus beberapa pesan sekaligus di channel ini (1–100)")
        .addIntegerOption((opt) =>
          opt
            .setName("jumlah")
            .setDescription("Jumlah pesan yang dihapus (1–100)")
            .setMinValue(1)
            .setMaxValue(100)
            .setRequired(true),
        )
        .addUserOption((opt) =>
          opt
            .setName("member")
            .setDescription("Opsional: hanya hapus pesan dari member ini")
            .setRequired(false),
        ),
    ),

  async execute(interaction, ctx) {
    if (!interaction.guild) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const guild = interaction.guild;
    const moderator =
      guild.members.cache.get(interaction.user.id) ??
      (await guild.members.fetch(interaction.user.id).catch(() => null));

    if (!moderator) {
      await interaction.editReply({
        content: "Gagal memuat data moderator. Coba ulangi.",
      });
      return;
    }

    const sub = interaction.options.getSubcommand();

    // ── /mod setup ────────────────────────────────────────────────────────
    if (sub === "setup") {
      if (!hasPerm(moderator, PermissionFlagsBits.ManageGuild)) {
        await interaction.editReply({
          content:
            "Kamu membutuhkan izin **Manage Server** untuk mengubah pengaturan moderasi.",
        });
        return;
      }

      const current = getModerationConfig(guild.id);
      const channel = interaction.options.getChannel("channel");
      const dmMember = interaction.options.getBoolean("dm-member");
      const auditLog = interaction.options.getBoolean("audit-log");

      const updated = {
        ...current,
        announceChannelId: channel?.id ?? current.announceChannelId,
        dmOnPunish: dmMember ?? current.dmOnPunish,
        trackAuditLog: auditLog ?? current.trackAuditLog,
        updatedAt: new Date().toISOString(),
        updatedBy: interaction.user.id,
      };

      await saveModerationConfig(guild.id, updated);

      const botHasAuditPerm =
        guild.members.me?.permissions.has(PermissionFlagsBits.ViewAuditLog) ??
        false;
      const auditWarning =
        updated.trackAuditLog && !botHasAuditPerm
          ? "\n⚠️ **Catatan:** Bot belum punya izin **View Audit Log**, jadi aksi manual lewat Discord UI belum bisa terdeteksi sampai izin tersebut diberikan."
          : "";

      await interaction.editReply({
        content: [
          "✅ **Pengaturan Moderasi Publik diperbarui!**",
          `• **Channel Pengumuman:** ${updated.announceChannelId ? `<#${updated.announceChannelId}>` : "*Belum diatur*"}`,
          `• **DM Member saat Punishment:** ${updated.dmOnPunish ? "Aktif" : "Nonaktif"}`,
          `• **Auto-Track Audit Log (Manual UI):** ${updated.trackAuditLog ? "Aktif" : "Nonaktif"}`,
          auditWarning,
        ]
          .filter(Boolean)
          .join("\n"),
      });
      return;
    }

    // ── /mod status ───────────────────────────────────────────────────────
    if (sub === "status") {
      const config = getModerationConfig(guild.id);
      const stats = getGuildCaseStats(guild.id);
      const botHasAuditPerm =
        guild.members.me?.permissions.has(PermissionFlagsBits.ViewAuditLog) ??
        false;

      const shieldIcon = ctx.emojis.format(MOD_SHIELD_EMOJI_NAME, "🛡️");
      const clearIcon = ctx.emojis.format(MOD_CLEAR_EMOJI_NAME, "✅");

      const card = new ContainerBuilder()
        .setAccentColor(BRAND.COLORS.PRIMARY)
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            [
              `-# ${guild.name} • Moderation Config`,
              `### ${shieldIcon} Status Moderasi Publik`,
              `• **Channel Pengumuman:** ${config.announceChannelId ? `<#${config.announceChannelId}>` : "*Belum diatur (`/mod setup`)*"}`,
              `• **DM Member:** ${config.dmOnPunish ? `${clearIcon} Aktif` : "❌ Nonaktif"}`,
              `• **Auto-Track Audit Log:** ${config.trackAuditLog ? `${clearIcon} Aktif` : "❌ Nonaktif"} ${botHasAuditPerm ? "(izin View Audit Log OK)" : "(⚠️ belum ada izin View Audit Log)"}`,
              `• **Total Kasus Tercatat:** \`${stats.total}\` (Warn aktif: \`${stats.activeWarns}\`)`,
            ].join("\n"),
          ),
        );

      await interaction.editReply({
        components: [card],
        flags: MessageFlags.IsComponentsV2,
      });
      return;
    }

    // ── /mod test ─────────────────────────────────────────────────────────
    if (sub === "test") {
      if (!hasPerm(moderator, PermissionFlagsBits.ManageGuild)) {
        await interaction.editReply({
          content:
            "Kamu membutuhkan izin **Manage Server** untuk menjalankan preview.",
        });
        return;
      }

      const config = getModerationConfig(guild.id);
      const channel = await resolveAnnounceChannel(
        guild,
        config.announceChannelId,
      );
      if (!channel) {
        await interaction.editReply({
          content:
            "Channel pengumuman publik belum diatur atau tidak ditemukan. Jalankan `/mod setup channel:#channel` terlebih dahulu.",
        });
        return;
      }

      const action = (interaction.options.getString("action") ??
        "warn") as PunishmentAction;
      const now = Date.now();
      const durationMs = action === "timeout" ? 60 * 60 * 1000 : undefined;

      const sample: PunishmentCase = {
        caseId: 999,
        action,
        targetId: interaction.user.id,
        targetTag: interaction.user.tag,
        moderatorId: interaction.user.id,
        moderatorTag: interaction.user.tag,
        reason:
          "Contoh pengumuman punishment publik Delastro (tidak tercatat di database).",
        durationMs,
        expiresAt: durationMs
          ? new Date(now + durationMs).toISOString()
          : undefined,
        source: "command",
        createdAt: new Date(now).toISOString(),
      };

      const sent = await sendPublicPunishmentAnnouncement({
        guild,
        record: sample,
        targetAvatarUrl: interaction.user.displayAvatarURL({
          extension: "png",
          size: 256,
        }),
        activeWarningsCount: action === "warn" ? 1 : undefined,
        logger: ctx.logger,
        emojis: ctx.emojis,
        isPreview: true,
        overrideChannel: channel,
      });

      await interaction.editReply({
        content: sent
          ? `✅ Kartu preview **${ACTION_VISUALS[action].title}** berhasil dikirim ke <#${channel.id}>.`
          : `❌ Gagal mengirim preview ke <#${channel.id}>. Pastikan bot punya izin **Send Messages** di channel tersebut.`,
      });
      return;
    }

    // ── /mod warn ─────────────────────────────────────────────────────────
    if (sub === "warn") {
      const targetUser = interaction.options.getUser("member", true);
      const reason = interaction.options.getString("alasan", true);
      const targetMember = await resolveGuildMember(interaction, targetUser);

      if (!targetMember) {
        await interaction.editReply({
          content: "Member tersebut tidak ditemukan di server ini.",
        });
        return;
      }

      const err = validateModerationTarget(
        guild,
        moderator,
        targetMember,
        "warn",
      );
      if (err) {
        await interaction.editReply({ content: `❌ ${err}` });
        return;
      }

      const record = await recordPunishmentCase({
        guildId: guild.id,
        action: "warn",
        targetId: targetUser.id,
        targetTag: targetUser.tag,
        moderatorId: interaction.user.id,
        moderatorTag: interaction.user.tag,
        reason,
        source: "command",
      });

      const activeCount = getActiveWarnings(guild.id, targetUser.id).length;

      const [dmSent, announced] = await Promise.all([
        sendPunishmentDm(targetUser, guild, record, activeCount, ctx.emojis),
        sendPublicPunishmentAnnouncement({
          guild,
          record,
          targetAvatarUrl: targetUser.displayAvatarURL({
            extension: "png",
            size: 256,
          }),
          activeWarningsCount: activeCount,
          logger: ctx.logger,
          emojis: ctx.emojis,
        }),
      ]);

      await interaction.editReply({
        content: [
          `⚠️ **Case #${record.caseId}** — <@${targetUser.id}> diberi peringatan (Total warn aktif: \`${activeCount}\`).`,
          `• **DM Member:** ${dmSent ? "Terkirim" : "Tidak terkirim / nonaktif"}`,
          `• **Announce Publik:** ${announced ? "Terkirim" : "Belum diatur (`/mod setup`)"}`,
        ].join("\n"),
      });
      return;
    }

    // ── /mod warnings ─────────────────────────────────────────────────────
    if (sub === "warnings") {
      const targetUser = interaction.options.getUser("member", true);
      const activeWarns = getActiveWarnings(guild.id, targetUser.id);
      const allCases = getUserCases(guild.id, targetUser.id).slice(-10).reverse();

      const warnLines =
        activeWarns.length > 0
          ? activeWarns
              .map((w) => {
                const unix = Math.floor(new Date(w.createdAt).getTime() / 1000);
                return `• **Case #${w.caseId}** (<t:${unix}:d>) oleh <@${w.moderatorId}> — ${w.reason}`;
              })
              .join("\n")
          : "*Tidak ada peringatan aktif.*";

      const historyLines =
        allCases.length > 0
          ? allCases
              .map((c) => {
                const badge = formatActionEmoji(c.action, ctx.emojis);
                const unix = Math.floor(new Date(c.createdAt).getTime() / 1000);
                const revoked =
                  c.action === "warn" && c.active === false ? " *(dicabut)*" : "";
                return `• ${badge} **#${c.caseId}** \`${c.action.toUpperCase()}\`${revoked} (<t:${unix}:R>) — ${c.reason}`;
              })
              .join("\n")
          : "*Belum ada riwayat kasus.*";

      const shieldIcon = ctx.emojis.format(MOD_SHIELD_EMOJI_NAME, "🛡️");

      const card = new ContainerBuilder()
        .setAccentColor(
          activeWarns.length > 0 ? BRAND.COLORS.WARNING : BRAND.COLORS.INFO,
        )
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            [
              `-# ${guild.name} • Moderation Record`,
              `### ${shieldIcon} Riwayat Moderasi — ${targetUser.tag}`,
              `**Warn Aktif (${activeWarns.length}):**`,
              warnLines,
            ].join("\n"),
          ),
        )
        .addSeparatorComponents(
          new SeparatorBuilder()
            .setDivider(true)
            .setSpacing(SeparatorSpacingSize.Small),
        )
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            `**10 Kasus Terbaru:**\n${historyLines}`,
          ),
        );

      await interaction.editReply({
        components: [card],
        flags: MessageFlags.IsComponentsV2,
      });
      return;
    }

    // ── /mod unwarn ───────────────────────────────────────────────────────
    if (sub === "unwarn") {
      const caseId = interaction.options.getInteger("case-id", true);
      const reason =
        interaction.options.getString("alasan") ??
        `Pencabutan peringatan Case #${caseId}.`;

      const revoked = await revokeWarningCase(
        guild.id,
        caseId,
        interaction.user.id,
      );

      if (!revoked) {
        await interaction.editReply({
          content: `❌ Warn aktif dengan **Case #${caseId}** tidak ditemukan (atau sudah dicabut sebelumnya).`,
        });
        return;
      }

      const unwarnRecord = await recordPunishmentCase({
        guildId: guild.id,
        action: "unwarn",
        targetId: revoked.targetId,
        targetTag: revoked.targetTag,
        moderatorId: interaction.user.id,
        moderatorTag: interaction.user.tag,
        reason: `[Cabut Case #${caseId}] ${reason}`,
        source: "command",
      });

      const targetUser = await ctx.client.users
        .fetch(revoked.targetId)
        .catch(() => null);

      const announced = await sendPublicPunishmentAnnouncement({
        guild,
        record: unwarnRecord,
        targetAvatarUrl: targetUser?.displayAvatarURL({
          extension: "png",
          size: 256,
        }),
        logger: ctx.logger,
        emojis: ctx.emojis,
      });

      await interaction.editReply({
        content: `✅ Warn **Case #${caseId}** milik <@${revoked.targetId}> berhasil dicabut (dicatat sebagai **Case #${unwarnRecord.caseId}**${announced ? ", diumumkan ke channel publik" : ""}).`,
      });
      return;
    }

    // ── /mod timeout ──────────────────────────────────────────────────────
    if (sub === "timeout") {
      const targetUser = interaction.options.getUser("member", true);
      const durationRaw = interaction.options.getString("durasi", true);
      const reason = interaction.options.getString("alasan", true);

      const durationMs = parseTimeoutDuration(durationRaw);
      if (!durationMs) {
        await interaction.editReply({
          content:
            "❌ Format durasi tidak valid. Gunakan contoh: `10m`, `1h`, `1d`, `1d12h` (minimal `5s`, maksimal `28d`).",
        });
        return;
      }

      const targetMember = await resolveGuildMember(interaction, targetUser);
      if (!targetMember) {
        await interaction.editReply({
          content: "Member tersebut tidak ditemukan di server ini.",
        });
        return;
      }

      const err = validateModerationTarget(
        guild,
        moderator,
        targetMember,
        "timeout",
      );
      if (err) {
        await interaction.editReply({ content: `❌ ${err}` });
        return;
      }

      try {
        await targetMember.timeout(
          durationMs,
          `[${interaction.user.tag}] ${reason}`,
        );
      } catch (error) {
        ctx.logger.error("Gagal timeout member", error);
        await interaction.editReply({
          content:
            "❌ Gagal melakukan timeout. Pastikan bot memiliki izin **Moderate Members** dan role bot lebih tinggi dari target.",
        });
        return;
      }

      const expiresAt = new Date(Date.now() + durationMs).toISOString();
      const record = await recordPunishmentCase({
        guildId: guild.id,
        action: "timeout",
        targetId: targetUser.id,
        targetTag: targetUser.tag,
        moderatorId: interaction.user.id,
        moderatorTag: interaction.user.tag,
        reason,
        durationMs,
        expiresAt,
        source: "command",
      });

      const [dmSent, announced] = await Promise.all([
        sendPunishmentDm(targetUser, guild, record, undefined, ctx.emojis),
        sendPublicPunishmentAnnouncement({
          guild,
          record,
          targetAvatarUrl: targetUser.displayAvatarURL({
            extension: "png",
            size: 256,
          }),
          logger: ctx.logger,
          emojis: ctx.emojis,
        }),
      ]);

      await interaction.editReply({
        content: [
          `⏳ **Case #${record.caseId}** — <@${targetUser.id}> berhasil di-timeout selama **${formatDurationId(durationMs)}**.`,
          `• **DM Member:** ${dmSent ? "Terkirim" : "Tidak terkirim / nonaktif"}`,
          `• **Announce Publik:** ${announced ? "Terkirim" : "Belum diatur (`/mod setup`)"}`,
        ].join("\n"),
      });
      return;
    }

    // ── /mod untimeout ────────────────────────────────────────────────────
    if (sub === "untimeout") {
      const targetUser = interaction.options.getUser("member", true);
      const reason =
        interaction.options.getString("alasan") ?? "Timeout dicabut oleh staf.";

      const targetMember = await resolveGuildMember(interaction, targetUser);
      if (!targetMember) {
        await interaction.editReply({
          content: "Member tersebut tidak ditemukan di server ini.",
        });
        return;
      }

      if (!targetMember.isCommunicationDisabled()) {
        await interaction.editReply({
          content: `<@${targetUser.id}> saat ini tidak sedang dalam masa timeout.`,
        });
        return;
      }

      const err = validateModerationTarget(
        guild,
        moderator,
        targetMember,
        "untimeout",
      );
      if (err) {
        await interaction.editReply({ content: `❌ ${err}` });
        return;
      }

      try {
        await targetMember.timeout(null, `[${interaction.user.tag}] ${reason}`);
      } catch (error) {
        ctx.logger.error("Gagal untimeout member", error);
        await interaction.editReply({
          content: "❌ Gagal mencabut timeout member tersebut.",
        });
        return;
      }

      const record = await recordPunishmentCase({
        guildId: guild.id,
        action: "untimeout",
        targetId: targetUser.id,
        targetTag: targetUser.tag,
        moderatorId: interaction.user.id,
        moderatorTag: interaction.user.tag,
        reason,
        source: "command",
      });

      const [dmSent, announced] = await Promise.all([
        sendPunishmentDm(targetUser, guild, record, undefined, ctx.emojis),
        sendPublicPunishmentAnnouncement({
          guild,
          record,
          targetAvatarUrl: targetUser.displayAvatarURL({
            extension: "png",
            size: 256,
          }),
          logger: ctx.logger,
          emojis: ctx.emojis,
        }),
      ]);

      await interaction.editReply({
        content: [
          `🔊 **Case #${record.caseId}** — Timeout <@${targetUser.id}> berhasil dicabut.`,
          `• **DM Member:** ${dmSent ? "Terkirim" : "Tidak terkirim / nonaktif"}`,
          `• **Announce Publik:** ${announced ? "Terkirim" : "Belum diatur (`/mod setup`)"}`,
        ].join("\n"),
      });
      return;
    }

    // ── /mod kick ─────────────────────────────────────────────────────────
    if (sub === "kick") {
      if (!hasPerm(moderator, PermissionFlagsBits.KickMembers)) {
        await interaction.editReply({
          content:
            "❌ Kamu membutuhkan izin **Kick Members** untuk menjalankan perintah ini.",
        });
        return;
      }

      const targetUser = interaction.options.getUser("member", true);
      const reason = interaction.options.getString("alasan", true);
      const targetMember = await resolveGuildMember(interaction, targetUser);

      if (!targetMember) {
        await interaction.editReply({
          content: "Member tersebut tidak ditemukan di server ini.",
        });
        return;
      }

      const err = validateModerationTarget(
        guild,
        moderator,
        targetMember,
        "kick",
      );
      if (err) {
        await interaction.editReply({ content: `❌ ${err}` });
        return;
      }

      const record = await recordPunishmentCase({
        guildId: guild.id,
        action: "kick",
        targetId: targetUser.id,
        targetTag: targetUser.tag,
        moderatorId: interaction.user.id,
        moderatorTag: interaction.user.tag,
        reason,
        source: "command",
      });

      // Kirim DM dulu sebelum kick agar masih berbagi server
      const dmSent = await sendPunishmentDm(
        targetUser,
        guild,
        record,
        undefined,
        ctx.emojis,
      );

      try {
        await targetMember.kick(`[${interaction.user.tag}] ${reason}`);
      } catch (error) {
        ctx.logger.error("Gagal kick member", error);
        await interaction.editReply({
          content:
            "❌ Gagal melakukan kick. Pastikan bot punya izin **Kick Members** dan posisi role bot lebih tinggi.",
        });
        return;
      }

      const announced = await sendPublicPunishmentAnnouncement({
        guild,
        record,
        targetAvatarUrl: targetUser.displayAvatarURL({
          extension: "png",
          size: 256,
        }),
        logger: ctx.logger,
        emojis: ctx.emojis,
      });

      await interaction.editReply({
        content: [
          `👢 **Case #${record.caseId}** — **${targetUser.tag}** berhasil dikeluarkan dari server.`,
          `• **DM Member:** ${dmSent ? "Terkirim" : "Tidak terkirim / nonaktif"}`,
          `• **Announce Publik:** ${announced ? "Terkirim" : "Belum diatur (`/mod setup`)"}`,
        ].join("\n"),
      });
      return;
    }

    // ── /mod ban ──────────────────────────────────────────────────────────
    if (sub === "ban") {
      if (!hasPerm(moderator, PermissionFlagsBits.BanMembers)) {
        await interaction.editReply({
          content:
            "❌ Kamu membutuhkan izin **Ban Members** untuk menjalankan perintah ini.",
        });
        return;
      }

      const targetUser = interaction.options.getUser("user", true);
      const reason = interaction.options.getString("alasan", true);
      const deleteDays =
        interaction.options.getInteger("hapus-pesan-hari") ?? 0;

      const targetMember = await resolveGuildMember(interaction, targetUser);
      if (targetMember) {
        const err = validateModerationTarget(
          guild,
          moderator,
          targetMember,
          "ban",
        );
        if (err) {
          await interaction.editReply({ content: `❌ ${err}` });
          return;
        }
      } else if (
        targetUser.id === interaction.user.id ||
        targetUser.id === ctx.client.user?.id ||
        targetUser.id === guild.ownerId
      ) {
        await interaction.editReply({
          content: "❌ Tidak bisa melakukan ban terhadap akun tersebut.",
        });
        return;
      }

      const record = await recordPunishmentCase({
        guildId: guild.id,
        action: "ban",
        targetId: targetUser.id,
        targetTag: targetUser.tag,
        moderatorId: interaction.user.id,
        moderatorTag: interaction.user.tag,
        reason,
        source: "command",
      });

      const dmSent = targetMember
        ? await sendPunishmentDm(targetUser, guild, record, undefined, ctx.emojis)
        : false;

      try {
        await guild.members.ban(targetUser.id, {
          reason: `[${interaction.user.tag}] ${reason}`,
          deleteMessageSeconds: deleteDays * 86_400,
        });
      } catch (error) {
        ctx.logger.error("Gagal ban user", error);
        await interaction.editReply({
          content:
            "❌ Gagal melakukan ban. Pastikan bot punya izin **Ban Members** dan posisi role bot lebih tinggi.",
        });
        return;
      }

      const announced = await sendPublicPunishmentAnnouncement({
        guild,
        record,
        targetAvatarUrl: targetUser.displayAvatarURL({
          extension: "png",
          size: 256,
        }),
        logger: ctx.logger,
        emojis: ctx.emojis,
      });

      await interaction.editReply({
        content: [
          `🔨 **Case #${record.caseId}** — **${targetUser.tag}** berhasil di-banned.`,
          `• **DM Member:** ${dmSent ? "Terkirim" : "Tidak terkirim / nonaktif"}`,
          `• **Announce Publik:** ${announced ? "Terkirim" : "Belum diatur (`/mod setup`)"}`,
        ].join("\n"),
      });
      return;
    }

    // ── /mod unban ────────────────────────────────────────────────────────
    if (sub === "unban") {
      if (!hasPerm(moderator, PermissionFlagsBits.BanMembers)) {
        await interaction.editReply({
          content:
            "❌ Kamu membutuhkan izin **Ban Members** untuk menjalankan perintah ini.",
        });
        return;
      }

      const userId = interaction.options
        .getString("user-id", true)
        .trim()
        .replace(/[<@!>]/g, "");
      const reason =
        interaction.options.getString("alasan") ?? "Ban dicabut oleh staf.";

      if (!/^\d{17,20}$/.test(userId)) {
        await interaction.editReply({
          content: "❌ Format User ID tidak valid (harus angka 17–20 digit).",
        });
        return;
      }

      const existingBan = await guild.bans.fetch(userId).catch(() => null);
      if (!existingBan) {
        await interaction.editReply({
          content: `❌ User ID \`${userId}\` tidak ditemukan di daftar ban server ini.`,
        });
        return;
      }

      try {
        await guild.bans.remove(
          userId,
          `[${interaction.user.tag}] ${reason}`,
        );
      } catch (error) {
        ctx.logger.error("Gagal unban user", error);
        await interaction.editReply({
          content: "❌ Gagal mencabut ban user tersebut.",
        });
        return;
      }

      const record = await recordPunishmentCase({
        guildId: guild.id,
        action: "unban",
        targetId: existingBan.user.id,
        targetTag: existingBan.user.tag,
        moderatorId: interaction.user.id,
        moderatorTag: interaction.user.tag,
        reason,
        source: "command",
      });

      const announced = await sendPublicPunishmentAnnouncement({
        guild,
        record,
        targetAvatarUrl: existingBan.user.displayAvatarURL({
          extension: "png",
          size: 256,
        }),
        logger: ctx.logger,
        emojis: ctx.emojis,
      });

      await interaction.editReply({
        content: `🕊️ **Case #${record.caseId}** — Ban untuk **${existingBan.user.tag}** berhasil dicabut${announced ? " dan diumumkan ke channel publik" : ""}.`,
      });
      return;
    }

    // ── /mod purge ────────────────────────────────────────────────────────
    if (sub === "purge") {
      if (!hasPerm(moderator, PermissionFlagsBits.ManageMessages)) {
        await interaction.editReply({
          content:
            "❌ Kamu membutuhkan izin **Manage Messages** untuk menghapus pesan massal.",
        });
        return;
      }

      const amount = interaction.options.getInteger("jumlah", true);
      const filterUser = interaction.options.getUser("member");
      const channel = interaction.channel;

      if (!channel || !("bulkDelete" in channel)) {
        await interaction.editReply({
          content: "❌ Channel ini tidak mendukung penghapusan pesan massal.",
        });
        return;
      }

      try {
        const fetched = await channel.messages.fetch({
          limit: filterUser ? 100 : amount,
        });

        const targets = filterUser
          ? fetched.filter((m) => m.author.id === filterUser.id).first(amount)
          : fetched.first(amount);

        const deleted = await channel.bulkDelete(targets, true);
        await interaction.editReply({
          content: `🧹 Berhasil menghapus **${deleted.size}** pesan${filterUser ? ` milik <@${filterUser.id}>` : ""} *(pesan lebih tua dari 14 hari otomatis dilewati Discord)*.`,
        });
      } catch (error) {
        ctx.logger.error("Gagal purge pesan", error);
        await interaction.editReply({
          content:
            "❌ Gagal menghapus pesan. Pastikan bot memiliki izin **Manage Messages** di channel ini.",
        });
      }
    }
  },
});
