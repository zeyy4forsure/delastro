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
  buildStaffLogCard,
  getStaffLogData,
  saveStaffLogData,
  sendStaffLog,
} from "../stafflog.service.js";
import { LOG_CATEGORY_META, type LogCategory } from "../stafflog.store.js";

const CATEGORY_CHOICES: ReadonlyArray<{ name: string; value: LogCategory }> = [
  { name: "💬 Message Logs (Hapus & Edit)", value: "messages" },
  { name: "🎙️ Voice Logs (Join/Leave/Switch)", value: "voice" },
  { name: "👥 Member & Role Logs", value: "members" },
  { name: "⚙️ Server & Channel Logs", value: "server" },
  { name: "🛡️ Auto-Mod Logs", value: "automod" },
];

export const staffLogCommand = defineCommand({
  guildOnly: true,
  data: new SlashCommandBuilder()
    .setName("stafflog")
    .setDescription(
      "Kelola sistem Staff Log internal (support Forum Channel & Text Channel)",
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub
        .setName("setup")
        .setDescription(
          "Atur Forum Channel (auto-thread per kategori) atau Text Channel untuk Staff Log",
        )
        .addChannelOption((opt) =>
          opt
            .setName("channel")
            .setDescription("Forum Channel atau Text Channel tujuan log staf")
            .addChannelTypes(
              ChannelType.GuildForum,
              ChannelType.GuildText,
              ChannelType.GuildAnnouncement,
            )
            .setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("toggle")
        .setDescription("Aktifkan atau matikan kategori log tertentu")
        .addStringOption((opt) =>
          opt
            .setName("kategori")
            .setDescription("Kategori log yang ingin diubah")
            .setRequired(true)
            .addChoices(...CATEGORY_CHOICES),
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
        .setName("status")
        .setDescription("Lihat channel Staff Log, thread Forum, & status kategori"),
    )
    .addSubcommand((sub) =>
      sub
        .setName("test")
        .setDescription("Kirim kartu tes log ke channel/thread Forum tujuan")
        .addStringOption((opt) =>
          opt
            .setName("kategori")
            .setDescription("Kategori log yang ingin dites (default: automod)")
            .setRequired(false)
            .addChoices(...CATEGORY_CHOICES),
        ),
    ),

  async execute(interaction, ctx) {
    if (!interaction.guild) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const guild = interaction.guild;
    const sub = interaction.options.getSubcommand();
    const data = getStaffLogData(guild.id);

    // ── /stafflog setup ───────────────────────────────────────────────────
    if (sub === "setup") {
      const channel = interaction.options.getChannel("channel", true);
      const isForum = channel.type === ChannelType.GuildForum;
      const changedTarget = data.log.targetChannelId !== channel.id;

      await saveStaffLogData(guild.id, {
        ...data,
        log: {
          ...data.log,
          targetChannelId: channel.id,
          forumThreadIds: changedTarget ? {} : data.log.forumThreadIds,
        },
        updatedAt: new Date().toISOString(),
        updatedBy: interaction.user.id,
      });

      const modeNote = isForum
        ? "Mode **Forum Channel** aktif! Bot akan otomatis membuat & memisahkan thread rapi per kategori (`💬 Message Logs`, `🎙️ Voice Logs`, `👥 Member & Role Logs`, `⚙️ Server & Channel Logs`, `🛡️ Auto-Mod Logs`)."
        : "Mode **Text Channel** aktif! Semua log staf akan dikirim ke channel tersebut.";

      await interaction.editReply({
        content: [
          `✅ **Staff Log berhasil diarahkan ke <#${channel.id}>!**`,
          modeNote,
          "Gunakan `/stafflog test` untuk mencoba kirim log sekarang.",
        ].join("\n"),
      });
      return;
    }

    // ── /stafflog toggle ──────────────────────────────────────────────────
    if (sub === "toggle") {
      const category = interaction.options.getString(
        "kategori",
        true,
      ) as LogCategory;
      const enabled = interaction.options.getBoolean("aktif", true);

      await saveStaffLogData(guild.id, {
        ...data,
        log: {
          ...data.log,
          categories: {
            ...data.log.categories,
            [category]: enabled,
          },
        },
        updatedAt: new Date().toISOString(),
        updatedBy: interaction.user.id,
      });

      await interaction.editReply({
        content: `${enabled ? "✅" : "⏸️"} Kategori **${LOG_CATEGORY_META[category].label}** sekarang **${enabled ? "Aktif" : "Nonaktif"}**.`,
      });
      return;
    }

    // ── /stafflog status ──────────────────────────────────────────────────
    if (sub === "status") {
      const catLines = (Object.keys(LOG_CATEGORY_META) as LogCategory[]).map(
        (key) => {
          const meta = LOG_CATEGORY_META[key];
          const on = data.log.categories[key];
          const threadId = data.log.forumThreadIds[key];
          const threadPart = threadId ? ` → <#${threadId}>` : "";
          return `• ${meta.emoji} **${meta.label}:** ${on ? "✅ Aktif" : "❌ Nonaktif"}${threadPart}`;
        },
      );

      const shieldIcon = ctx.emojis.format("mod_shield_galaxy", "🛡️");
      const card = new ContainerBuilder()
        .setAccentColor(BRAND.COLORS.PRIMARY)
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            [
              `-# ${guild.name} • Internal Staff Log`,
              `### ${shieldIcon} Status Staff Log`,
              `**Channel Target:** ${data.log.targetChannelId ? `<#${data.log.targetChannelId}>` : "*Belum diatur (`/stafflog setup`)*"}`,
              "",
              ...catLines,
            ].join("\n"),
          ),
        );

      await interaction.editReply({
        components: [card],
        flags: MessageFlags.IsComponentsV2,
      });
      return;
    }

    // ── /stafflog test ────────────────────────────────────────────────────
    if (sub === "test") {
      if (!data.log.targetChannelId) {
        await interaction.editReply({
          content:
            "❌ Channel Staff Log belum diatur. Jalankan `/stafflog setup` terlebih dahulu.",
        });
        return;
      }

      const category = (interaction.options.getString("kategori") ??
        "automod") as LogCategory;
      const meta = LOG_CATEGORY_META[category];

      const card = buildStaffLogCard({
        guildName: guild.name,
        category,
        title: `${meta.emoji} Tes Staff Log (${meta.label})`,
        lines: [
          `**Dijalankan oleh:** <@${interaction.user.id}>`,
          `**Status:** Koneksi Staff Log & pengiriman Components V2 berjalan lancar!`,
        ],
        footer: "Delastro Staff Log Test",
      });

      const sent = await sendStaffLog({
        guild,
        category,
        card,
        logger: ctx.logger,
        force: true,
      });

      const refreshed = getStaffLogData(guild.id);
      const threadId = refreshed.log.forumThreadIds[category];
      const destMention = threadId
        ? `<#${threadId}>`
        : `<#${refreshed.log.targetChannelId}>`;

      await interaction.editReply({
        content: sent
          ? `✅ Kartu tes **${meta.label}** berhasil dikirim ke ${destMention}!`
          : "❌ Gagal mengirim tes log. Pastikan bot memiliki izin **Send Messages**, **Create Public Threads**, dan **Send Messages in Threads** di channel/forum tujuan.",
      });
    }
  },
});
