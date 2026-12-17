import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  type Guild,
  GuildFeature,
  GuildMember,
  MessageFlags,
  ModalBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextDisplayBuilder,
  TextInputBuilder,
  TextInputStyle,
  UserSelectMenuBuilder,
} from "discord.js";
import {
  defineButton,
  defineModal,
  defineUserSelect,
} from "../../../core/types.js";
import {
  createErrorEmbed,
  createInfoEmbed,
  createSuccessEmbed,
} from "../../../shared/embeds.js";
import {
  BOOSTER_CUSTOM_IDS,
  BOOSTER_DELETE_EMOJI_NAME,
  BOOSTER_EMOJI_NAME,
  BOOSTER_ICON_EMOJI_NAME,
  BOOSTER_SHARE_EMOJI_NAME,
  BOOSTER_STATUS_EMOJI_NAME,
} from "../booster.constants.js";
import {
  deleteBoosterRole,
  getBoosterGuildConfig,
  getBoosterMaxShareFriends,
  getMemberBoosterRecord,
  isBoosterEligible,
  syncBoosterSharedFriends,
  updateBoosterRoleIcon,
  upsertBoosterRole,
} from "../booster.service.js";

async function resolveMember(
  guild: Guild,
  member: unknown,
  userId: string,
): Promise<GuildMember> {
  return member instanceof GuildMember ? member : guild.members.fetch(userId);
}

export const boosterEditButton = defineButton({
  customIdPrefix: BOOSTER_CUSTOM_IDS.EDIT_BUTTON,
  guildOnly: true,
  async execute(interaction) {
    if (!interaction.guild) return;

    const member = await resolveMember(
      interaction.guild,
      interaction.member,
      interaction.user.id,
    );
    const config = getBoosterGuildConfig(interaction.guild.id);

    if (!isBoosterEligible(member, config)) {
      await interaction.reply({
        embeds: [
          createErrorEmbed(
            "Khusus Server Booster",
            "Panel ini khusus untuk **Server Booster aktif** di server ini. Boost server dulu untuk mengklaim custom role pribadimu!",
          ),
        ],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const existing = getMemberBoosterRecord(interaction.guild.id, member.id);

    const modal = new ModalBuilder()
      .setCustomId(BOOSTER_CUSTOM_IDS.EDIT_MODAL)
      .setTitle(existing ? "Edit Custom Booster Role" : "Buat Custom Booster Role");

    const nameInput = new TextInputBuilder()
      .setCustomId(BOOSTER_CUSTOM_IDS.MODAL_ROLE_NAME)
      .setLabel("Nama Custom Role")
      .setPlaceholder("Contoh: Starlight Dreamer")
      .setStyle(TextInputStyle.Short)
      .setMinLength(2)
      .setMaxLength(64)
      .setRequired(true);

    if (existing?.roleName) {
      nameInput.setValue(existing.roleName);
    }

    const colorInput = new TextInputBuilder()
      .setCustomId(BOOSTER_CUSTOM_IDS.MODAL_ROLE_COLOR)
      .setLabel("Warna Utama (Hex 6 digit)")
      .setPlaceholder("Contoh: #f472b6")
      .setStyle(TextInputStyle.Short)
      .setMinLength(6)
      .setMaxLength(7)
      .setRequired(true)
      .setValue(existing?.colorHex ?? "#f472b6");

    const secondaryColorInput = new TextInputBuilder()
      .setCustomId(BOOSTER_CUSTOM_IDS.MODAL_ROLE_SECONDARY_COLOR)
      .setLabel("Warna Kedua / Gradasi (Opsional)")
      .setPlaceholder("Contoh: #c084fc (kosongkan jika 1 warna solid)")
      .setStyle(TextInputStyle.Short)
      .setMaxLength(7)
      .setRequired(false);

    if (existing?.secondaryColorHex) {
      secondaryColorInput.setValue(existing.secondaryColorHex);
    }

    modal.addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(nameInput),
      new ActionRowBuilder<TextInputBuilder>().addComponents(colorInput),
      new ActionRowBuilder<TextInputBuilder>().addComponents(secondaryColorInput),
    );

    await interaction.showModal(modal);
  },
});

export const boosterEditModal = defineModal({
  customIdPrefix: BOOSTER_CUSTOM_IDS.EDIT_MODAL,
  guildOnly: true,
  async execute(interaction, ctx) {
    if (!interaction.guild) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const member = await resolveMember(
      interaction.guild,
      interaction.member,
      interaction.user.id,
    );
    const name = interaction.fields.getTextInputValue(
      BOOSTER_CUSTOM_IDS.MODAL_ROLE_NAME,
    );
    const color = interaction.fields.getTextInputValue(
      BOOSTER_CUSTOM_IDS.MODAL_ROLE_COLOR,
    );
    const secondaryColor = interaction.fields.getTextInputValue(
      BOOSTER_CUSTOM_IDS.MODAL_ROLE_SECONDARY_COLOR,
    );

    const result = await upsertBoosterRole({
      guild: interaction.guild,
      member,
      name,
      colorInput: color,
      secondaryColorInput: secondaryColor,
      logger: ctx.logger,
    });

    if (!result.ok) {
      await interaction.editReply({
        embeds: [createErrorEmbed("Gagal Menyimpan Custom Role", result.reason)],
      });
      return;
    }

    const colorDisplay = result.secondaryColorHex
      ? `\`${result.colorHex}\` → \`${result.secondaryColorHex}\` *(Gradasi 2 Warna)*`
      : `\`${result.colorHex}\``;

    const note = result.gradientFallback
      ? "\n\n⚠️ *Gradasi 2 warna belum terbuka di server ini (memerlukan perk **Enhanced Role Styles**), sehingga sementara memakai warna utama saja.*"
      : "";

    await interaction.editReply({
      embeds: [
        createSuccessEmbed(
          result.created
            ? "Custom Booster Role Dibuat ✨"
            : "Custom Booster Role Diperbarui ✨",
          `Role pribadimu: ${result.role}\nWarna: ${colorDisplay}${note}`,
        ),
      ],
    });
  },
});

export const boosterIconButton = defineButton({
  customIdPrefix: BOOSTER_CUSTOM_IDS.ICON_BUTTON,
  guildOnly: true,
  async execute(interaction) {
    if (!interaction.guild) return;

    const member = await resolveMember(
      interaction.guild,
      interaction.member,
      interaction.user.id,
    );
    const config = getBoosterGuildConfig(interaction.guild.id);

    if (!isBoosterEligible(member, config)) {
      await interaction.reply({
        embeds: [
          createErrorEmbed(
            "Khusus Server Booster",
            "Fitur ini khusus untuk **Server Booster aktif**.",
          ),
        ],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    if (!interaction.guild.features.includes(GuildFeature.RoleIcons)) {
      await interaction.reply({
        embeds: [
          createInfoEmbed(
            "Memerlukan Boost Level 2",
            "Fitur **Role Icons** otomatis aktif begitu server mencapai **Boost Level 2** (7 Boosts).",
          ),
        ],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const existing = getMemberBoosterRecord(interaction.guild.id, member.id);
    if (!existing) {
      await interaction.reply({
        embeds: [
          createErrorEmbed(
            "Belum Punya Custom Role",
            "Buat custom role terlebih dahulu lewat tombol **Buat / Edit Role**.",
          ),
        ],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const modal = new ModalBuilder()
      .setCustomId(BOOSTER_CUSTOM_IDS.ICON_MODAL)
      .setTitle("Atur Icon Custom Booster Role");

    const urlInput = new TextInputBuilder()
      .setCustomId(BOOSTER_CUSTOM_IDS.MODAL_ICON_URL)
      .setLabel("URL Gambar Icon (kosongkan untuk hapus)")
      .setPlaceholder("https://.../icon.png (PNG/JPG/WebP, maks 256 KB)")
      .setStyle(TextInputStyle.Short)
      .setRequired(false);

    modal.addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(urlInput),
    );

    await interaction.showModal(modal);
  },
});

export const boosterIconModal = defineModal({
  customIdPrefix: BOOSTER_CUSTOM_IDS.ICON_MODAL,
  guildOnly: true,
  async execute(interaction) {
    if (!interaction.guild) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const member = await resolveMember(
      interaction.guild,
      interaction.member,
      interaction.user.id,
    );
    const iconUrl = interaction.fields.getTextInputValue(
      BOOSTER_CUSTOM_IDS.MODAL_ICON_URL,
    );

    const result = await updateBoosterRoleIcon({
      guild: interaction.guild,
      member,
      iconUrl,
    });

    if (!result.ok) {
      await interaction.editReply({
        embeds: [createErrorEmbed("Gagal Mengatur Icon", result.reason)],
      });
      return;
    }

    await interaction.editReply({
      embeds: [
        createSuccessEmbed(
          result.cleared ? "Icon Role Dihapus" : "Icon Role Diperbarui 🖼️",
          result.cleared
            ? `Icon pada ${result.role} telah dihapus.`
            : `Icon pada ${result.role} berhasil diperbarui!`,
        ),
      ],
    });
  },
});

export const boosterDeleteButton = defineButton({
  customIdPrefix: BOOSTER_CUSTOM_IDS.DELETE_BUTTON,
  guildOnly: true,
  async execute(interaction, ctx) {
    if (!interaction.guild) return;

    const existing = getMemberBoosterRecord(
      interaction.guild.id,
      interaction.user.id,
    );

    if (!existing) {
      await interaction.reply({
        embeds: [
          createInfoEmbed(
            "Belum Ada Custom Role",
            "Kamu belum memiliki custom role booster di server ini.",
          ),
        ],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const deleteEmoji = ctx.emojis.forButton(BOOSTER_DELETE_EMOJI_NAME, "🗑️");
    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(BOOSTER_CUSTOM_IDS.DELETE_CONFIRM)
        .setLabel("Ya, Hapus Role Saya")
        .setEmoji(deleteEmoji)
        .setStyle(ButtonStyle.Danger),
      new ButtonBuilder()
        .setCustomId(BOOSTER_CUSTOM_IDS.DELETE_CANCEL)
        .setLabel("Batal")
        .setStyle(ButtonStyle.Secondary),
    );

    await interaction.reply({
      embeds: [
        createInfoEmbed(
          "Konfirmasi Hapus Custom Role",
          `Apakah kamu yakin ingin menghapus custom role **${existing.roleName}** (<@&${existing.roleId}>)?`,
        ),
      ],
      components: [row],
      flags: MessageFlags.Ephemeral,
    });
  },
});

export const boosterDeleteConfirmButton = defineButton({
  customIdPrefix: BOOSTER_CUSTOM_IDS.DELETE_CONFIRM,
  guildOnly: true,
  async execute(interaction, ctx) {
    if (!interaction.guild) return;

    await interaction.deferUpdate();

    const result = await deleteBoosterRole({
      guild: interaction.guild,
      userId: interaction.user.id,
      reason: `Dihapus sendiri oleh ${interaction.user.username}`,
      logger: ctx.logger,
    });

    if (!result.ok) {
      await interaction.editReply({
        embeds: [createErrorEmbed("Gagal Menghapus Role", result.reason)],
        components: [],
      });
      return;
    }

    await interaction.editReply({
      embeds: [
        createSuccessEmbed(
          "Custom Role Dihapus",
          `Custom role **${result.roleName}** berhasil dihapus. Kamu bisa membuat baru kapan saja selama masih aktif boost!`,
        ),
      ],
      components: [],
    });
  },
});

export const boosterDeleteCancelButton = defineButton({
  customIdPrefix: BOOSTER_CUSTOM_IDS.DELETE_CANCEL,
  guildOnly: true,
  async execute(interaction) {
    await interaction.update({
      embeds: [
        createInfoEmbed("Dibatalkan", "Custom role booster-mu tetap dipertahankan."),
      ],
      components: [],
    });
  },
});

export const boosterShareButton = defineButton({
  customIdPrefix: BOOSTER_CUSTOM_IDS.SHARE_BUTTON,
  guildOnly: true,
  async execute(interaction, ctx) {
    if (!interaction.guild) return;

    const member = await resolveMember(
      interaction.guild,
      interaction.member,
      interaction.user.id,
    );
    const config = getBoosterGuildConfig(interaction.guild.id);

    if (!isBoosterEligible(member, config)) {
      await interaction.reply({
        embeds: [
          createErrorEmbed(
            "Khusus Server Booster",
            "Fitur **Share ke Teman** khusus untuk **Server Booster aktif**.",
          ),
        ],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const maxShare = getBoosterMaxShareFriends(config);
    if (maxShare <= 0) {
      await interaction.reply({
        embeds: [
          createInfoEmbed(
            "Fitur Share Nonaktif",
            "Fitur berbagi custom role ke teman sedang dinonaktifkan oleh staf.",
          ),
        ],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const existing = getMemberBoosterRecord(
      interaction.guild.id,
      interaction.user.id,
    );

    if (!existing) {
      await interaction.reply({
        embeds: [
          createInfoEmbed(
            "Belum Punya Custom Role",
            "Klik tombol **Buat / Edit Role** dulu sebelum membagikan role ke temanmu!",
          ),
        ],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const currentShared = (existing.sharedWith ?? []).slice(0, maxShare);
    const shareEmoji = ctx.emojis.format(BOOSTER_SHARE_EMOJI_NAME, "👥");

    const selectMenu = new UserSelectMenuBuilder()
      .setCustomId(BOOSTER_CUSTOM_IDS.SHARE_USER_SELECT)
      .setPlaceholder(
        `Pilih hingga ${maxShare} teman (kosongkan untuk cabut semua)...`,
      )
      .setMinValues(0)
      .setMaxValues(maxShare);

    if (currentShared.length > 0) {
      selectMenu.setDefaultUsers(currentShared);
    }

    const card = new ContainerBuilder()
      .setAccentColor(0xf472b6)
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          [
            `-# ${interaction.guild.name} • Booster Role Share`,
            `### ${shareEmoji} Share Custom Role ke Teman`,
            `Role kamu: <@&${existing.roleId}> (**${existing.roleName}**)`,
            `Kamu bisa membagikan custom role ini ke maksimal **${maxShare} teman** sekaligus.`,
            `• **Saat ini di-share ke:** ${currentShared.length > 0 ? currentShared.map((id) => `<@${id}>`).join(", ") : "*Belum ada*"}`,
            "-# Pilih teman di dropdown di bawah — teman yang dihapus dari pilihan akan otomatis dicabut role-nya.",
          ].join("\n"),
        ),
      )
      .addActionRowComponents(
        new ActionRowBuilder<UserSelectMenuBuilder>().addComponents(selectMenu),
      );

    await interaction.reply({
      components: [card],
      flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    });
  },
});

export const boosterShareUserSelect = defineUserSelect({
  customIdPrefix: BOOSTER_CUSTOM_IDS.SHARE_USER_SELECT,
  guildOnly: true,
  async execute(interaction, ctx) {
    if (!interaction.guild) return;

    await interaction.deferUpdate();

    const member = await resolveMember(
      interaction.guild,
      interaction.member,
      interaction.user.id,
    );

    const result = await syncBoosterSharedFriends({
      guild: interaction.guild,
      member,
      selectedUserIds: interaction.values,
      logger: ctx.logger,
    });

    if (!result.ok) {
      await interaction.followUp({
        embeds: [createErrorEmbed("Gagal Share Role", result.reason)],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const shareEmoji = ctx.emojis.format(BOOSTER_SHARE_EMOJI_NAME, "👥");
    const lines = [
      `-# ${interaction.guild.name} • Booster Role Share`,
      `### ${shareEmoji} Daftar Share Diperbarui!`,
      `• **Custom Role:** <@&${result.role.id}>`,
      `• **Penerima Aktif (${result.sharedWith.length}):** ${result.sharedWith.length > 0 ? result.sharedWith.map((id) => `<@${id}>`).join(", ") : "*Tidak ada*"}`,
    ];

    if (result.added.length > 0) {
      lines.push(
        `• **Baru ditambahkan:** ${result.added.map((id) => `<@${id}>`).join(", ")}`,
      );
    }
    if (result.removed.length > 0) {
      lines.push(
        `• **Dicabut:** ${result.removed.map((id) => `<@${id}>`).join(", ")}`,
      );
    }
    if (result.skippedBots > 0) {
      lines.push(
        `-# ${result.skippedBots} akun bot dilewati karena tidak bisa menerima share role.`,
      );
    }

    const doneCard = new ContainerBuilder()
      .setAccentColor(0x57f287)
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(lines.join("\n")),
      );

    await interaction.editReply({
      components: [doneCard],
      flags: MessageFlags.IsComponentsV2,
    });
  },
});

export const boosterStatusButton = defineButton({
  customIdPrefix: BOOSTER_CUSTOM_IDS.STATUS_BUTTON,
  guildOnly: true,
  async execute(interaction, ctx) {
    if (!interaction.guild) return;

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const guild = interaction.guild;
    const member = await resolveMember(
      guild,
      interaction.member,
      interaction.user.id,
    );
    const config = getBoosterGuildConfig(guild.id);
    const eligible = isBoosterEligible(member, config);
    const record = getMemberBoosterRecord(guild.id, interaction.user.id);
    const maxShare = getBoosterMaxShareFriends(config);

    const statusEmoji = ctx.emojis.format(BOOSTER_STATUS_EMOJI_NAME, "ℹ️");
    const boostEmoji = ctx.emojis.format(BOOSTER_EMOJI_NAME, "💎");
    const iconEmoji = ctx.emojis.format(BOOSTER_ICON_EMOJI_NAME, "🖼️");
    const shareEmoji = ctx.emojis.format(BOOSTER_SHARE_EMOJI_NAME, "👥");

    if (!record) {
      const emptyCard = new ContainerBuilder()
        .setAccentColor(0xf472b6)
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            [
              `-# ${guild.name} • Booster Custom Role Status`,
              `### ${statusEmoji} Status Custom Role Kamu`,
              `${boostEmoji} **Status Kelayakan:** ${eligible ? "✅ Aktif *(Server Booster / Diizinkan)*" : "❌ Belum aktif *(Boost server ini untuk membuka fitur)*"}`,
              "• **Custom Role:** *Belum dibuat*",
              eligible
                ? "\nKlik tombol **Buat / Edit Role** di panel untuk membuat custom role pribadimu sekarang!"
                : "",
            ]
              .filter(Boolean)
              .join("\n"),
          ),
        );

      await interaction.editReply({
        components: [emptyCard],
        flags: MessageFlags.IsComponentsV2,
      });
      return;
    }

    const role =
      guild.roles.cache.get(record.roleId) ??
      (await guild.roles.fetch(record.roleId).catch(() => null));

    const colorLabel = record.secondaryColorHex
      ? `\`${record.colorHex}\` → \`${record.secondaryColorHex}\` *(Gradasi 2 Warna)*`
      : `\`${record.colorHex}\` *(Solid)*`;

    const iconStatus = role?.icon ? "✅ Terpasang" : "*Belum dipasang*";

    const sharedList = record.sharedWith ?? [];
    const sharedText =
      sharedList.length > 0
        ? sharedList.map((id) => `<@${id}>`).join(", ")
        : "*Belum di-share ke siapa pun*";

    const createdUnix = Math.floor(new Date(record.createdAt).getTime() / 1000);
    const updatedUnix = Math.floor(new Date(record.updatedAt).getTime() / 1000);
    const boostSincePart = member.premiumSince
      ? ` *(sejak <t:${Math.floor(member.premiumSince.getTime() / 1000)}:D>)*`
      : "";

    const statusCard = new ContainerBuilder()
      .setAccentColor(role?.color || 0xf472b6)
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          [
            `-# ${guild.name} • Booster Custom Role Status`,
            `### ${statusEmoji} Status Custom Role Kamu`,
            `${boostEmoji} **Status Booster:** ${eligible ? `✅ Aktif${boostSincePart}` : "⚠️ Tidak Aktif"}`,
            `• **Custom Role:** ${role ? `<@&${role.id}> (\`${role.name}\`)` : `⚠️ Role hilang (\`${record.roleName}\`)`}`,
            `• **Warna:** ${colorLabel}`,
            `${iconEmoji} **Icon Role:** ${iconStatus}`,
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
          [
            `${shareEmoji} **Di-share ke Teman (${sharedList.length}/${maxShare}):**`,
            sharedText,
            "",
            `-# Dibuat <t:${createdUnix}:R> • Terakhir diubah <t:${updatedUnix}:R>`,
          ].join("\n"),
        ),
      );

    await interaction.editReply({
      components: [statusCard],
      flags: MessageFlags.IsComponentsV2,
    });
  },
});
