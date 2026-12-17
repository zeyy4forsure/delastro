import {
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  DiscordAPIError,
  type Interaction,
  MessageFlags,
  type ModalSubmitInteraction,
  RESTJSONErrorCodes,
  type RoleSelectMenuInteraction,
  type StringSelectMenuInteraction,
  type UserSelectMenuInteraction,
} from "discord.js";
import { createErrorEmbed } from "../shared/embeds.js";
import type {
  BotContext,
  ButtonHandler,
  ModalHandler,
  RoleSelectHandler,
  StringSelectHandler,
  UserSelectHandler,
} from "./types.js";

export interface ComponentRegistries {
  readonly buttons: ReadonlyArray<ButtonHandler>;
  readonly selectMenus: ReadonlyArray<StringSelectHandler>;
  readonly roleSelectMenus: ReadonlyArray<RoleSelectHandler>;
  readonly userSelectMenus: ReadonlyArray<UserSelectHandler>;
  readonly modals: ReadonlyArray<ModalHandler>;
}

type RepliableInteraction =
  | ChatInputCommandInteraction
  | ButtonInteraction
  | StringSelectMenuInteraction
  | RoleSelectMenuInteraction
  | UserSelectMenuInteraction
  | ModalSubmitInteraction;

async function handleExecutionError(
  interaction: RepliableInteraction,
  label: string,
  ageMs: number,
  logger: BotContext["logger"],
  error: unknown,
): Promise<void> {
  if (
    error instanceof DiscordAPIError &&
    error.code === RESTJSONErrorCodes.UnknownInteraction
  ) {
    logger.warn(
      `Interaction expired (10062 Unknown interaction) pada ${label} (age saat diterima: ${ageMs}ms, total: ${Date.now() - interaction.createdTimestamp}ms).`,
    );
    return;
  }

  logger.error(`Gagal mengeksekusi ${label}`, error);

  const errorEmbed = createErrorEmbed(
    "Terjadi Kesalahan",
    "Maaf, terjadi error saat memproses interaksi ini. Silakan coba lagi nanti.",
  );

  if (interaction.deferred || interaction.replied) {
    await interaction.editReply({ embeds: [errorEmbed] }).catch(() => {});
  } else {
    await interaction
      .reply({ embeds: [errorEmbed], flags: MessageFlags.Ephemeral })
      .catch(() => {});
  }
}

function matchByPrefix<T extends { customIdPrefix: string }>(
  handlers: ReadonlyArray<T>,
  customId: string,
): T | undefined {
  return handlers.find(
    (h) =>
      customId === h.customIdPrefix ||
      customId.startsWith(`${h.customIdPrefix}:`),
  );
}

export async function routeInteraction(
  interaction: Interaction,
  ctx: BotContext,
  components: ComponentRegistries,
): Promise<void> {
  const ageMs = Date.now() - interaction.createdTimestamp;

  if (interaction.isChatInputCommand()) {
    const command = ctx.commands.get(interaction.commandName);

    if (!command) {
      ctx.logger.warn(
        `Menerima slash command tidak terdaftar: /${interaction.commandName}`,
      );
      await interaction.reply({
        embeds: [
          createErrorEmbed(
            "Command tidak ditemukan",
            "Command ini belum atau tidak lagi tersedia di bot.",
          ),
        ],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    if (command.guildOnly && !interaction.inGuild()) {
      await interaction.reply({
        embeds: [
          createErrorEmbed(
            "Khusus Server",
            "Command ini hanya dapat digunakan di dalam server Discord.",
          ),
        ],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const commandLogger = ctx.logger.child(`cmd:${command.data.name}`);
    commandLogger.debug(
      `Mengeksekusi /${command.data.name} (interaction age: ${ageMs}ms)`,
    );

    try {
      await command.execute(interaction, { ...ctx, logger: commandLogger });
    } catch (error) {
      await handleExecutionError(
        interaction,
        `/${command.data.name}`,
        ageMs,
        commandLogger,
        error,
      );
    }
    return;
  }

  if (interaction.isButton()) {
    const handler = matchByPrefix(components.buttons, interaction.customId);
    if (!handler) return;

    if (handler.guildOnly && !interaction.inGuild()) {
      await interaction.reply({
        embeds: [
          createErrorEmbed(
            "Khusus Server",
            "Tombol ini hanya dapat digunakan di dalam server Discord.",
          ),
        ],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const btnLogger = ctx.logger.child(`btn:${handler.customIdPrefix}`);
    btnLogger.debug(
      `Klik tombol "${interaction.customId}" (interaction age: ${ageMs}ms)`,
    );

    try {
      await handler.execute(interaction, { ...ctx, logger: btnLogger });
    } catch (error) {
      await handleExecutionError(
        interaction,
        `button:${interaction.customId}`,
        ageMs,
        btnLogger,
        error,
      );
    }
    return;
  }

  if (interaction.isStringSelectMenu()) {
    const handler = matchByPrefix(components.selectMenus, interaction.customId);
    if (!handler) return;

    if (handler.guildOnly && !interaction.inGuild()) {
      await interaction.reply({
        embeds: [
          createErrorEmbed(
            "Khusus Server",
            "Menu ini hanya dapat digunakan di dalam server Discord.",
          ),
        ],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const menuLogger = ctx.logger.child(`select:${handler.customIdPrefix}`);
    menuLogger.debug(
      `Pilihan menu "${interaction.customId}" (interaction age: ${ageMs}ms)`,
    );

    try {
      await handler.execute(interaction, { ...ctx, logger: menuLogger });
    } catch (error) {
      await handleExecutionError(
        interaction,
        `select:${interaction.customId}`,
        ageMs,
        menuLogger,
        error,
      );
    }
    return;
  }

  if (interaction.isRoleSelectMenu()) {
    const handler = matchByPrefix(
      components.roleSelectMenus,
      interaction.customId,
    );
    if (!handler) return;

    if (handler.guildOnly && !interaction.inGuild()) {
      await interaction.reply({
        embeds: [
          createErrorEmbed(
            "Khusus Server",
            "Menu ini hanya dapat digunakan di dalam server Discord.",
          ),
        ],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const roleMenuLogger = ctx.logger.child(
      `role-select:${handler.customIdPrefix}`,
    );
    roleMenuLogger.debug(
      `Pilihan role menu "${interaction.customId}" (interaction age: ${ageMs}ms)`,
    );

    try {
      await handler.execute(interaction, { ...ctx, logger: roleMenuLogger });
    } catch (error) {
      await handleExecutionError(
        interaction,
        `role-select:${interaction.customId}`,
        ageMs,
        roleMenuLogger,
        error,
      );
    }
    return;
  }

  if (interaction.isUserSelectMenu()) {
    const handler = matchByPrefix(
      components.userSelectMenus,
      interaction.customId,
    );
    if (!handler) return;

    if (handler.guildOnly && !interaction.inGuild()) {
      await interaction.reply({
        embeds: [
          createErrorEmbed(
            "Khusus Server",
            "Menu ini hanya dapat digunakan di dalam server Discord.",
          ),
        ],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const userMenuLogger = ctx.logger.child(
      `user-select:${handler.customIdPrefix}`,
    );
    userMenuLogger.debug(
      `Pilihan user menu "${interaction.customId}" (interaction age: ${ageMs}ms)`,
    );

    try {
      await handler.execute(interaction, { ...ctx, logger: userMenuLogger });
    } catch (error) {
      await handleExecutionError(
        interaction,
        `user-select:${interaction.customId}`,
        ageMs,
        userMenuLogger,
        error,
      );
    }
    return;
  }

  if (interaction.isModalSubmit()) {
    const handler = matchByPrefix(components.modals, interaction.customId);
    if (!handler) return;

    if (handler.guildOnly && !interaction.inGuild()) {
      await interaction.reply({
        embeds: [
          createErrorEmbed(
            "Khusus Server",
            "Form ini hanya dapat digunakan di dalam server Discord.",
          ),
        ],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const modalLogger = ctx.logger.child(`modal:${handler.customIdPrefix}`);
    modalLogger.debug(
      `Submit modal "${interaction.customId}" (interaction age: ${ageMs}ms)`,
    );

    try {
      await handler.execute(interaction, { ...ctx, logger: modalLogger });
    } catch (error) {
      await handleExecutionError(
        interaction,
        `modal:${interaction.customId}`,
        ageMs,
        modalLogger,
        error,
      );
    }
  }
}
