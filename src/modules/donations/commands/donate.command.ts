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
  formatRupiah,
  getDonationGuildData,
  processDonation,
  saveDonationGuildConfig,
} from "../donations.service.js";

export const donateCommand = defineCommand({
  guildOnly: true,
  data: new SlashCommandBuilder()
    .setName("donate")
    .setDescription(
      "Kelola pengumuman donasi Saweria, tier donatur, & Starlight Donation Delastro",
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub
        .setName("setup")
        .setDescription(
          "Atur channel announce donasi, link Saweria, channel info, ping role, & auto-thread",
        )
        .addChannelOption((opt) =>
          opt
            .setName("channel")
            .setDescription("Channel Starlight Donation / pengumuman donasi")
            .addChannelTypes(
              ChannelType.GuildText,
              ChannelType.GuildAnnouncement,
            )
            .setRequired(false),
        )
        .addStringOption((opt) =>
          opt
            .setName("saweria-url")
            .setDescription("Link halaman Saweria server (contoh: https://saweria.co/delastro)")
            .setRequired(false),
        )
        .addChannelOption((opt) =>
          opt
            .setName("info-channel")
            .setDescription("Channel info benefit & cara donasi (Text / Announcement / Forum / Thread)")
            .addChannelTypes(
              ChannelType.GuildText,
              ChannelType.GuildAnnouncement,
              ChannelType.GuildForum,
              ChannelType.PublicThread,
              ChannelType.PrivateThread,
            )
            .setRequired(false),
        )
        .addRoleOption((opt) =>
          opt
            .setName("ping-role")
            .setDescription("Role yang ditampilkan / di-mention di footer pengumuman")
            .setRequired(false),
        )
        .addBooleanOption((opt) =>
          opt
            .setName("auto-thread")
            .setDescription(
              'Otomatis buka thread "💬 Makasih untuk <Nama>!" di bawah pengumuman (default: aktif)',
            )
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("tier-add")
        .setDescription(
          "Tambah / perbarui tier donasi (otomatis kasih role jika nominal >= minimal)",
        )
        .addIntegerOption((opt) =>
          opt
            .setName("min-nominal")
            .setDescription("Nominal minimal donasi dalam Rupiah (contoh: 50000)")
            .setMinValue(1000)
            .setRequired(true),
        )
        .addRoleOption((opt) =>
          opt
            .setName("role")
            .setDescription("Role Discord yang diberikan untuk tier ini")
            .setRequired(true),
        )
        .addStringOption((opt) =>
          opt
            .setName("label")
            .setDescription("Nama tier (contoh: Royal Patron (3 Bulan))")
            .setMaxLength(80)
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("tier-remove")
        .setDescription("Hapus tier donasi berdasarkan role")
        .addRoleOption((opt) =>
          opt
            .setName("role")
            .setDescription("Role tier yang ingin dihapus")
            .setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("announce")
        .setDescription(
          "Umumkan donasi secara manual (otomatis masuk data leaderboard & dapat banner)",
        )
        .addIntegerOption((opt) =>
          opt
            .setName("nominal")
            .setDescription("Nominal donasi dalam Rupiah (contoh: 70000)")
            .setMinValue(1000)
            .setRequired(true),
        )
        .addUserOption((opt) =>
          opt
            .setName("member")
            .setDescription("Member Discord yang berdonasi (opsional)")
            .setRequired(false),
        )
        .addStringOption((opt) =>
          opt
            .setName("nama-donatur")
            .setDescription("Nama donatur jika bukan member Discord (opsional)")
            .setMaxLength(60)
            .setRequired(false),
        )
        .addStringOption((opt) =>
          opt
            .setName("pesan")
            .setDescription("Pesan dukungan dari donatur (opsional)")
            .setMaxLength(400)
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("test")
        .setDescription(
          "Kirim simulasi kartu & banner donasi Saweria menggunakan profilmu (tidak disimpan)",
        )
        .addIntegerOption((opt) =>
          opt
            .setName("nominal")
            .setDescription("Nominal simulasi (default: 70000)")
            .setMinValue(1000)
            .setRequired(false),
        )
        .addStringOption((opt) =>
          opt
            .setName("pesan")
            .setDescription("Pesan simulasi (opsional)")
            .setMaxLength(400)
            .setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("status")
        .setDescription(
          "Lihat konfigurasi donasi, daftar tier, statistik, & endpoint webhook Saweria",
        ),
    ),

  async execute(interaction, ctx) {
    if (!interaction.guild) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const guild = interaction.guild;
    const sub = interaction.options.getSubcommand();
    const data = getDonationGuildData(guild.id);
    const config = data.config;

    // ── /donate setup ─────────────────────────────────────────────────────
    if (sub === "setup") {
      const channel = interaction.options.getChannel("channel");
      const saweriaUrlRaw = interaction.options.getString("saweria-url")?.trim();
      const infoChannel = interaction.options.getChannel("info-channel");
      const pingRole = interaction.options.getRole("ping-role");
      const autoThread = interaction.options.getBoolean("auto-thread");

      if (saweriaUrlRaw) {
        try {
          const parsed = new URL(saweriaUrlRaw);
          if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
            throw new Error("invalid");
          }
        } catch {
          await interaction.editReply({
            content:
              "❌ Link Saweria tidak valid. Contoh: `https://saweria.co/delastro`",
          });
          return;
        }
      }

      const updated = {
        ...config,
        announceChannelId: channel?.id ?? config.announceChannelId,
        saweriaUrl: saweriaUrlRaw ?? config.saweriaUrl,
        infoChannelId: infoChannel?.id ?? config.infoChannelId,
        pingRoleId: pingRole?.id ?? config.pingRoleId,
        autoThread: autoThread ?? config.autoThread,
        updatedAt: new Date().toISOString(),
        updatedBy: interaction.user.id,
      };
      await saveDonationGuildConfig(guild.id, updated);

      await interaction.editReply({
        content: [
          "✅ **Pengaturan Donasi Saweria diperbarui!**",
          `• **Channel Pengumuman Donasi:** ${updated.announceChannelId ? `<#${updated.announceChannelId}>` : "*Belum diatur*"}`,
          `• **Link Saweria:** ${updated.saweriaUrl ?? "*Belum diatur*"}`,
          `• **Channel Info Donasi:** ${updated.infoChannelId ? `<#${updated.infoChannelId}>` : "*Belum diatur*"}`,
          `• **Ping Role:** ${updated.pingRoleId ? `<@&${updated.pingRoleId}>` : "*Tidak ada*"}`,
          `• **Auto-Thread Apresiasi:** ${updated.autoThread ? "Aktif" : "Nonaktif"}`,
          "Jalankan `/donate test` untuk melihat preview kartu & banner donasinya!",
        ].join("\n"),
      });
      return;
    }

    // ── /donate tier-add ──────────────────────────────────────────────────
    if (sub === "tier-add") {
      const minAmount = interaction.options.getInteger("min-nominal", true);
      const role = interaction.options.getRole("role", true);
      const label =
        interaction.options.getString("label")?.trim() || role.name;

      const filtered = config.tiers.filter((t) => t.roleId !== role.id);
      const nextTiers = [...filtered, { minAmount, roleId: role.id, label }].sort(
        (a, b) => b.minAmount - a.minAmount,
      );

      await saveDonationGuildConfig(guild.id, {
        ...config,
        tiers: nextTiers,
        updatedAt: new Date().toISOString(),
        updatedBy: interaction.user.id,
      });

      await interaction.editReply({
        content: `✅ Tier donasi **${label}** (<@&${role.id}>) untuk donasi ≥ **${formatRupiah(minAmount)}** berhasil disimpan!`,
      });
      return;
    }

    // ── /donate tier-remove ───────────────────────────────────────────────
    if (sub === "tier-remove") {
      const role = interaction.options.getRole("role", true);
      const nextTiers = config.tiers.filter((t) => t.roleId !== role.id);

      if (nextTiers.length === config.tiers.length) {
        await interaction.editReply({
          content: `❌ Role <@&${role.id}> tidak terdaftar sebagai tier donasi.`,
        });
        return;
      }

      await saveDonationGuildConfig(guild.id, {
        ...config,
        tiers: nextTiers,
        updatedAt: new Date().toISOString(),
        updatedBy: interaction.user.id,
      });

      await interaction.editReply({
        content: `🗑️ Tier donasi untuk <@&${role.id}> telah dihapus.`,
      });
      return;
    }

    // ── /donate announce ──────────────────────────────────────────────────
    if (sub === "announce") {
      if (!config.announceChannelId) {
        await interaction.editReply({
          content:
            "❌ Channel pengumuman donasi belum diatur. Jalankan `/donate setup channel:#channel` terlebih dahulu.",
        });
        return;
      }

      const amount = interaction.options.getInteger("nominal", true);
      const user = interaction.options.getUser("member");
      const rawDonorName = interaction.options.getString("nama-donatur")?.trim();
      const message = interaction.options.getString("pesan") ?? "";

      const member = user
        ? (guild.members.cache.get(user.id) ??
          (await guild.members.fetch(user.id).catch(() => null)))
        : null;

      const donorName =
        rawDonorName ?? member?.displayName ?? user?.username ?? "Donatur Anonim";

      const result = await processDonation({
        guild,
        ctx,
        donationId: `manual-${Date.now()}`,
        donorName,
        amount,
        message,
        source: "manual",
        explicitMember: member,
      });

      await interaction.editReply({
        content: result.announced
          ? `✅ Pengumuman donasi **${formatRupiah(amount)}** dari **${donorName}** berhasil dikirim ke <#${config.announceChannelId}> dan dicatat ke data leaderboard!`
          : "❌ Gagal mengirim pengumuman donasi. Pastikan bot punya izin **Send Messages**, **Attach Files**, & **Create Public Threads**.",
      });
      return;
    }

    // ── /donate test ──────────────────────────────────────────────────────
    if (sub === "test") {
      if (!config.announceChannelId) {
        await interaction.editReply({
          content:
            "❌ Channel pengumuman donasi belum diatur. Jalankan `/donate setup channel:#channel` terlebih dahulu.",
        });
        return;
      }

      const amount = interaction.options.getInteger("nominal") ?? 70_000;
      const message =
        interaction.options.getString("pesan") ??
        "Semangat terus buat DELASTRO'S! ✨";

      const member =
        guild.members.cache.get(interaction.user.id) ??
        (await guild.members.fetch(interaction.user.id).catch(() => null));

      const result = await processDonation({
        guild,
        ctx,
        donationId: `preview-${Date.now()}`,
        donorName: member?.displayName ?? interaction.user.username,
        amount,
        message,
        source: "saweria",
        explicitMember: member,
        isPreview: true,
      });

      await interaction.editReply({
        content: result.announced
          ? `✅ Preview kartu & banner donasi **${formatRupiah(amount)}** berhasil dikirim ke <#${config.announceChannelId}>!`
          : `❌ Gagal mengirim preview ke <#${config.announceChannelId}>.`,
      });
      return;
    }

    // ── /donate status ────────────────────────────────────────────────────
    if (sub === "status") {
      const donateIcon = ctx.emojis.format("ticket_donasi_galaxy", "💜");
      const tierLines =
        config.tiers.length > 0
          ? config.tiers
              .map(
                (t) =>
                  `• ≥ **${formatRupiah(t.minAmount)}** → <@&${t.roleId}> (**${t.label}**)`,
              )
              .join("\n")
          : "*Belum ada tier donasi (`/donate tier-add`).*";

      const totalDonors = Object.keys(data.donors).length;
      const totalCollected = Object.values(data.donors).reduce(
        (sum, d) => sum + d.totalAmount,
        0,
      );

      const webhookInfo = ctx.config.saweria.enabled
        ? `\`http://127.0.0.1:${ctx.config.saweria.port}/webhook/saweria\` (${ctx.config.saweria.streamKey ? "HMAC verified" : "tanpa SAWERIA_STREAM_KEY"})`
        : "*Nonaktif*";

      const card = new ContainerBuilder()
        .setAccentColor(BRAND.COLORS.PRIMARY)
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            [
              `-# ${guild.name} • Saweria Donations`,
              `### ${donateIcon} Status Sistem Donasi`,
              `• **Channel Donasi:** ${config.announceChannelId ? `<#${config.announceChannelId}>` : "*Belum diatur*"}`,
              `• **Link Saweria:** ${config.saweriaUrl ?? "*Belum diatur*"}`,
              `• **Info Channel:** ${config.infoChannelId ? `<#${config.infoChannelId}>` : "*Belum diatur*"}`,
              `• **Ping Role:** ${config.pingRoleId ? `<@&${config.pingRoleId}>` : "*Tidak ada*"}`,
              `• **Auto-Thread:** ${config.autoThread ? "✅ Aktif" : "❌ Nonaktif"}`,
              `• **Webhook Lokal:** ${webhookInfo}`,
              `• **Tercatat (siap leaderboard):** \`${totalDonors}\` donatur • Total **${formatRupiah(totalCollected)}**`,
              "",
              "**Tier Donasi:**",
              tierLines,
            ].join("\n"),
          ),
        );

      await interaction.editReply({
        components: [card],
        flags: MessageFlags.IsComponentsV2,
      });
    }
  },
});
