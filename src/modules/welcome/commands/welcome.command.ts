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
  GENERAL_WELCOME_EMOJI_1,
  GUIDE_WELCOME_EMOJI_NAME,
  getWelcomeGuildConfig,
  hasPlainSendPermissions,
  hasWelcomeSendPermissions,
  isSupportedWelcomeChannel,
  resetWelcomeChannelConfig,
  resolveWelcomeChannel,
  ROLEINFO_WELCOME_EMOJI_NAME,
  ROLES_EMOJI_NAME,
  RULES_EMOJI_NAME,
  sendGeneralWelcomeMessage,
  sendWelcomeMessage,
  setGeneralWelcomeChannelConfig,
  setWelcomeChannelConfig,
  setWelcomeQuickLinksConfig,
  type WelcomeChannelSource,
} from "../welcome.service.js";
import type { WelcomeQuickLinks } from "../welcome.store.js";

const SOURCE_LABELS: Record<WelcomeChannelSource, string> = {
  slash: "Diatur via `/welcome set-channel`",
  welcome_fallback: "Mengikuti channel `/welcome set-channel`",
  env: "Fallback dari `.env` (`WELCOME_CHANNEL_ID`)",
  system: "Fallback ke System Messages Channel server",
};

export const welcomeCommand = defineCommand({
  data: new SlashCommandBuilder()
    .setName("welcome")
    .setDescription("Kelola pengaturan pesan sambutan (welcome) di server ini.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub
        .setName("set-channel")
        .setDescription("Atur channel tujuan untuk kartu welcome otomatis.")
        .addChannelOption((opt) =>
          opt
            .setName("channel")
            .setDescription("Pilih text atau announcement channel tujuan")
            .addChannelTypes(
              ChannelType.GuildText,
              ChannelType.GuildAnnouncement,
            )
            .setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("set-general")
        .setDescription(
          "Atur channel general untuk sapaan welcome compact embed (bahasa Inggris).",
        )
        .addChannelOption((opt) =>
          opt
            .setName("channel")
            .setDescription("Pilih channel general tujuan")
            .addChannelTypes(
              ChannelType.GuildText,
              ChannelType.GuildAnnouncement,
            ),
        )
        .addBooleanOption((opt) =>
          opt
            .setName("clear")
            .setDescription("Set true untuk menonaktifkan sapaan di general"),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("set-links")
        .setDescription(
          "Atur channel Rules, About Us, Take Role, Server Guide, & Role Info di kartu welcome.",
        )
        .addChannelOption((opt) =>
          opt
            .setName("rules")
            .setDescription("Channel aturan server (Rules)")
            .addChannelTypes(
              ChannelType.GuildText,
              ChannelType.GuildAnnouncement,
            ),
        )
        .addChannelOption((opt) =>
          opt
            .setName("about")
            .setDescription("Channel perkenalan / info server (About Us)")
            .addChannelTypes(
              ChannelType.GuildText,
              ChannelType.GuildAnnouncement,
            ),
        )
        .addChannelOption((opt) =>
          opt
            .setName("roles")
            .setDescription("Channel ambil role (Take Role)")
            .addChannelTypes(
              ChannelType.GuildText,
              ChannelType.GuildAnnouncement,
            ),
        )
        .addChannelOption((opt) =>
          opt
            .setName("guide")
            .setDescription("Channel panduan server (Server Guide)")
            .addChannelTypes(
              ChannelType.GuildText,
              ChannelType.GuildAnnouncement,
            ),
        )
        .addChannelOption((opt) =>
          opt
            .setName("role-info")
            .setDescription("Channel informasi role (Role Info)")
            .addChannelTypes(
              ChannelType.GuildText,
              ChannelType.GuildAnnouncement,
            ),
        )
        .addBooleanOption((opt) =>
          opt
            .setName("clear")
            .setDescription("Set true untuk menghapus semua quick links"),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("status")
        .setDescription("Lihat channel welcome & quick links yang aktif saat ini."),
    )
    .addSubcommand((sub) =>
      sub
        .setName("reset")
        .setDescription("Hapus seluruh pengaturan welcome custom server ini."),
    )
    .addSubcommand((sub) =>
      sub
        .setName("test")
        .setDescription("Kirim simulasi kartu welcome lengkap menggunakan profilmu."),
    ),
  guildOnly: true,
  async execute(interaction, ctx) {
    if (!interaction.guild) {
      await interaction.reply({
        embeds: [
          createErrorEmbed(
            "Khusus Server",
            "Command ini hanya bisa dipakai di dalam server.",
          ),
        ],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const subcommand = interaction.options.getSubcommand();

    if (subcommand === "set-channel") {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const selected = interaction.options.getChannel("channel", true);
      const fetched =
        interaction.guild.channels.cache.get(selected.id) ??
        (await interaction.guild.channels.fetch(selected.id).catch(() => null));

      if (!isSupportedWelcomeChannel(fetched)) {
        await interaction.editReply({
          embeds: [
            createErrorEmbed(
              "Channel Tidak Didukung",
              "Pilih channel bertipe **Text** atau **Announcement**.",
            ),
          ],
        });
        return;
      }

      if (!hasWelcomeSendPermissions(fetched)) {
        await interaction.editReply({
          embeds: [
            createErrorEmbed(
              "Permission Bot Kurang",
              `Bot tidak memiliki izin **View Channel**, **Send Messages**, atau **Attach Files** di ${fetched}. Berikan izin tersebut dulu lalu coba lagi.`,
            ),
          ],
        });
        return;
      }

      await setWelcomeChannelConfig(
        interaction.guild.id,
        fetched.id,
        interaction.user.id,
      );

      ctx.logger.info(
        `Channel welcome server "${interaction.guild.name}" diubah ke #${fetched.name} (${fetched.id}) oleh ${interaction.user.username}`,
      );

      await interaction.editReply({
        embeds: [
          createSuccessEmbed(
            "Channel Welcome Diperbarui ✨",
            `Pesan sambutan member baru sekarang akan dikirim ke ${fetched}.\nGunakan \`/welcome test\` untuk melihat hasilnya, atau \`/welcome set-links\` untuk menambah tombol Rules / About Us / Take Role.`,
          ),
        ],
      });
      return;
    }

    if (subcommand === "set-general") {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const clear = interaction.options.getBoolean("clear") ?? false;
      const selected = interaction.options.getChannel("channel");

      if (clear) {
        await setGeneralWelcomeChannelConfig(
          interaction.guild.id,
          undefined,
          interaction.user.id,
        );
        await interaction.editReply({
          embeds: [
            createSuccessEmbed(
              "Sapaan General Dinonaktifkan",
              "Bot tidak lagi mengirim sapaan welcome 1 baris ke channel general.",
            ),
          ],
        });
        return;
      }

      if (!selected) {
        await interaction.editReply({
          embeds: [
            createErrorEmbed(
              "Channel Belum Dipilih",
              "Pilih opsi `channel` tujuan, atau isi `clear: true` untuk menonaktifkan sapaan general.",
            ),
          ],
        });
        return;
      }

      const fetched =
        interaction.guild.channels.cache.get(selected.id) ??
        (await interaction.guild.channels.fetch(selected.id).catch(() => null));

      if (!isSupportedWelcomeChannel(fetched)) {
        await interaction.editReply({
          embeds: [
            createErrorEmbed(
              "Channel Tidak Didukung",
              "Pilih channel bertipe **Text** atau **Announcement**.",
            ),
          ],
        });
        return;
      }

      if (!hasPlainSendPermissions(fetched)) {
        await interaction.editReply({
          embeds: [
            createErrorEmbed(
              "Permission Bot Kurang",
              `Bot tidak memiliki izin **View Channel**, **Send Messages**, atau **Embed Links** di ${fetched}.`,
            ),
          ],
        });
        return;
      }

      await setGeneralWelcomeChannelConfig(
        interaction.guild.id,
        fetched.id,
        interaction.user.id,
      );

      const e1 = ctx.emojis.format(GENERAL_WELCOME_EMOJI_1, "✦");

      ctx.logger.info(
        `Channel general welcome server "${interaction.guild.name}" diubah ke #${fetched.name} (${fetched.id}) oleh ${interaction.user.username}`,
      );

      await interaction.editReply({
        embeds: [
          createSuccessEmbed(
            "Channel General Diperbarui",
            `Sapaan welcome compact sekarang akan dikirim ke ${fetched} setiap ada member baru ${e1}\nJalankan \`/welcome test\` untuk mencobanya.`,
          ),
        ],
      });
      return;
    }

    if (subcommand === "set-links") {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const clear = interaction.options.getBoolean("clear") ?? false;
      const rules = interaction.options.getChannel("rules");
      const about = interaction.options.getChannel("about");
      const roles = interaction.options.getChannel("roles");
      const guide = interaction.options.getChannel("guide");
      const roleInfo = interaction.options.getChannel("role-info");

      if (clear) {
        await setWelcomeQuickLinksConfig(
          interaction.guild.id,
          undefined,
          interaction.user.id,
        );
        await interaction.editReply({
          embeds: [
            createSuccessEmbed(
              "Quick Links Dihapus",
              "Bagian **Mulai dari sini** dan tombol link pada kartu welcome telah dihapus.",
            ),
          ],
        });
        return;
      }

      if (!rules && !about && !roles && !guide && !roleInfo) {
        await interaction.editReply({
          embeds: [
            createErrorEmbed(
              "Belum Ada Channel Dipilih",
              "Pilih minimal satu opsi (`rules`, `about`, `roles`, `guide`, atau `role-info`), atau isi `clear: true` untuk menghapus semua link.",
            ),
          ],
        });
        return;
      }

      const existing = getWelcomeGuildConfig(interaction.guild.id)?.links ?? {};
      const updatedLinks: WelcomeQuickLinks = {
        rulesChannelId: rules ? rules.id : existing.rulesChannelId,
        aboutChannelId: about ? about.id : existing.aboutChannelId,
        rolesChannelId: roles ? roles.id : existing.rolesChannelId,
        guideChannelId: guide ? guide.id : existing.guideChannelId,
        roleInfoChannelId: roleInfo ? roleInfo.id : existing.roleInfoChannelId,
      };

      await setWelcomeQuickLinksConfig(
        interaction.guild.id,
        updatedLinks,
        interaction.user.id,
      );

      const rulesEmoji = ctx.emojis.format(RULES_EMOJI_NAME, "🛡️");
      const rolesEmoji = ctx.emojis.format(ROLES_EMOJI_NAME, "💎");
      const guideEmoji = ctx.emojis.format(GUIDE_WELCOME_EMOJI_NAME, "🧭");
      const roleInfoEmoji = ctx.emojis.format(ROLEINFO_WELCOME_EMOJI_NAME, "🎭");
      const summary = [
        updatedLinks.rulesChannelId
          ? `${rulesEmoji} **Rules:** <#${updatedLinks.rulesChannelId}>`
          : null,
        updatedLinks.aboutChannelId
          ? `📘 **About Us:** <#${updatedLinks.aboutChannelId}>`
          : null,
        updatedLinks.rolesChannelId
          ? `${rolesEmoji} **Take Role:** <#${updatedLinks.rolesChannelId}>`
          : null,
        updatedLinks.guideChannelId
          ? `${guideEmoji} **Server Guide:** <#${updatedLinks.guideChannelId}>`
          : null,
        updatedLinks.roleInfoChannelId
          ? `${roleInfoEmoji} **Role Info:** <#${updatedLinks.roleInfoChannelId}>`
          : null,
      ]
        .filter(Boolean)
        .join("\n");

      await interaction.editReply({
        embeds: [
          createSuccessEmbed(
            "Quick Links Diperbarui ✨",
            `${summary}\n\nJalankan \`/welcome test\` untuk melihat kartu welcome dengan tombol barunya.`,
          ),
        ],
      });
      return;
    }

    if (subcommand === "status") {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const resolved = await resolveWelcomeChannel(
        interaction.guild,
        ctx.logger,
        ctx.config.welcome.defaultChannelId,
      );
      const saved = getWelcomeGuildConfig(interaction.guild.id);

      if (!resolved) {
        await interaction.editReply({
          embeds: [
            createInfoEmbed(
              "Status Welcome — Belum Aktif",
              "Belum ada channel welcome yang dikonfigurasi.\nJalankan `/welcome set-channel` untuk memilih channel tujuan.",
            ),
          ],
        });
        return;
      }

      const links = saved?.links;
      const rulesEmoji = ctx.emojis.format(RULES_EMOJI_NAME, "🛡️");
      const rolesEmoji = ctx.emojis.format(ROLES_EMOJI_NAME, "💎");
      const guideEmoji = ctx.emojis.format(GUIDE_WELCOME_EMOJI_NAME, "🧭");
      const roleInfoEmoji = ctx.emojis.format(ROLEINFO_WELCOME_EMOJI_NAME, "🎭");
      const linkSummary = [
        links?.rulesChannelId
          ? `${rulesEmoji} Rules: <#${links.rulesChannelId}>`
          : null,
        links?.aboutChannelId ? `📘 About Us: <#${links.aboutChannelId}>` : null,
        links?.rolesChannelId
          ? `${rolesEmoji} Take Role: <#${links.rolesChannelId}>`
          : null,
        links?.guideChannelId
          ? `${guideEmoji} Server Guide: <#${links.guideChannelId}>`
          : null,
        links?.roleInfoChannelId
          ? `${roleInfoEmoji} Role Info: <#${links.roleInfoChannelId}>`
          : null,
      ]
        .filter(Boolean)
        .join("\n");

      const embed = createInfoEmbed(
        "Status Welcome — Aktif",
        `Pesan welcome saat ini diarahkan ke ${resolved.channel}.`,
      ).addFields(
        {
          name: "Sumber Konfigurasi",
          value: SOURCE_LABELS[resolved.source],
          inline: false,
        },
        {
          name: "Sapaan General (Compact)",
          value: saved?.generalChannelId
            ? `<#${saved.generalChannelId}>`
            : "Belum diatur (`/welcome set-general`)",
          inline: false,
        },
        {
          name: "Quick Links (Mulai dari sini)",
          value: linkSummary || "Belum diatur (`/welcome set-links`)",
          inline: false,
        },
      );

      if (saved && resolved.source === "slash") {
        embed.addFields({
          name: "Terakhir Diubah Oleh",
          value: `<@${saved.updatedBy}>`,
          inline: true,
        });
      }

      await interaction.editReply({
        embeds: [embed],
      });
      return;
    }

    if (subcommand === "reset") {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const removed = await resetWelcomeChannelConfig(interaction.guild.id);

      await interaction.editReply({
        embeds: [
          removed
            ? createSuccessEmbed(
                "Pengaturan Direset",
                "Pengaturan channel welcome & quick links custom server ini telah dihapus. Bot akan menggunakan fallback `.env` atau System Channel jika tersedia.",
              )
            : createInfoEmbed(
                "Tidak Ada Pengaturan Custom",
                "Server ini memang belum memiliki pengaturan welcome custom.",
              ),
        ],
      });
      return;
    }

    if (subcommand === "test") {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const member =
        interaction.member instanceof GuildMember
          ? interaction.member
          : await interaction.guild.members.fetch(interaction.user.id);

      const [resolved, generalChannel] = await Promise.all([
        sendWelcomeMessage(
          member,
          ctx.logger,
          ctx.config.welcome.defaultChannelId,
          ctx.emojis,
        ),
        sendGeneralWelcomeMessage(member, ctx.logger, ctx.emojis),
      ]);

      if (!resolved && !generalChannel) {
        await interaction.editReply({
          embeds: [
            createErrorEmbed(
              "Channel Welcome Belum Diatur",
              "Gunakan `/welcome set-channel` atau `/welcome set-general` terlebih dahulu.",
            ),
          ],
        });
        return;
      }

      const sentTargets = [
        resolved ? `• Kartu welcome → ${resolved.channel}` : null,
        generalChannel ? `• Sapaan general (compact) → ${generalChannel}` : null,
      ]
        .filter(Boolean)
        .join("\n");

      await interaction.editReply({
        embeds: [
          createSuccessEmbed("Simulasi Terkirim ✨", sentTargets),
        ],
      });
    }
  },
});
