import type {
  ButtonInteraction,
  ChatInputCommandInteraction,
  Client,
  ClientEvents,
  Collection,
  GatewayIntentBits,
  ModalSubmitInteraction,
  RESTPostAPIChatInputApplicationCommandsJSONBody,
  RoleSelectMenuInteraction,
  StringSelectMenuInteraction,
  UserSelectMenuInteraction,
} from "discord.js";
import type { AppConfig } from "../config/env.js";
import type { EmojiRegistry } from "./emoji-sync.js";
import type { Logger } from "./logger.js";

export interface BotContext {
  readonly client: Client;
  readonly config: AppConfig;
  readonly logger: Logger;
  readonly commands: ReadonlyMap<string, SlashCommand>;
  readonly modules: ReadonlyArray<BotModule>;
  readonly emojis: EmojiRegistry;
}

export interface SlashCommandData {
  readonly name: string;
  toJSON(): RESTPostAPIChatInputApplicationCommandsJSONBody;
}

export interface SlashCommand {
  readonly data: SlashCommandData;
  readonly guildOnly?: boolean;
  execute(
    interaction: ChatInputCommandInteraction,
    ctx: BotContext,
  ): Promise<void>;
}

export interface ButtonHandler {
  /** Prefix atau exact customId yang dicocokkan dengan interaction.customId */
  readonly customIdPrefix: string;
  readonly guildOnly?: boolean;
  execute(interaction: ButtonInteraction, ctx: BotContext): Promise<void>;
}

export interface StringSelectHandler {
  /** Prefix atau exact customId yang dicocokkan dengan interaction.customId */
  readonly customIdPrefix: string;
  readonly guildOnly?: boolean;
  execute(
    interaction: StringSelectMenuInteraction,
    ctx: BotContext,
  ): Promise<void>;
}

export interface RoleSelectHandler {
  /** Prefix atau exact customId yang dicocokkan dengan interaction.customId */
  readonly customIdPrefix: string;
  readonly guildOnly?: boolean;
  execute(
    interaction: RoleSelectMenuInteraction,
    ctx: BotContext,
  ): Promise<void>;
}

export interface UserSelectHandler {
  /** Prefix atau exact customId yang dicocokkan dengan interaction.customId */
  readonly customIdPrefix: string;
  readonly guildOnly?: boolean;
  execute(
    interaction: UserSelectMenuInteraction,
    ctx: BotContext,
  ): Promise<void>;
}

export interface ModalHandler {
  /** Prefix atau exact customId yang dicocokkan dengan interaction.customId */
  readonly customIdPrefix: string;
  readonly guildOnly?: boolean;
  execute(interaction: ModalSubmitInteraction, ctx: BotContext): Promise<void>;
}

export interface BotEventDefinition<K extends keyof ClientEvents> {
  readonly name: K;
  readonly once?: boolean;
  execute(ctx: BotContext, ...args: ClientEvents[K]): Promise<void> | void;
}

export interface BotEvent {
  readonly name: keyof ClientEvents;
  readonly once: boolean;
  register(client: Client, ctx: BotContext): void;
}

export interface BotModule {
  readonly name: string;
  readonly description: string;
  readonly enabled?: boolean;
  readonly intents?: ReadonlyArray<GatewayIntentBits>;
  readonly commands?: ReadonlyArray<SlashCommand>;
  readonly buttons?: ReadonlyArray<ButtonHandler>;
  readonly selectMenus?: ReadonlyArray<StringSelectHandler>;
  readonly roleSelectMenus?: ReadonlyArray<RoleSelectHandler>;
  readonly userSelectMenus?: ReadonlyArray<UserSelectHandler>;
  readonly modals?: ReadonlyArray<ModalHandler>;
  readonly events?: ReadonlyArray<BotEvent>;
  onInit?(ctx: BotContext): Promise<void> | void;
  onShutdown?(ctx: BotContext): Promise<void> | void;
}

export type CommandRegistry = Collection<string, SlashCommand>;

export function defineCommand(command: SlashCommand): SlashCommand {
  return command;
}

export function defineButton(handler: ButtonHandler): ButtonHandler {
  return handler;
}

export function defineStringSelect(
  handler: StringSelectHandler,
): StringSelectHandler {
  return handler;
}

export function defineRoleSelect(
  handler: RoleSelectHandler,
): RoleSelectHandler {
  return handler;
}

export function defineUserSelect(
  handler: UserSelectHandler,
): UserSelectHandler {
  return handler;
}

export function defineModal(handler: ModalHandler): ModalHandler {
  return handler;
}

export function defineEvent<K extends keyof ClientEvents>(
  definition: BotEventDefinition<K>,
): BotEvent {
  const once = definition.once ?? false;

  return {
    name: definition.name,
    once,
    register(client, ctx) {
      const listener = (...args: ClientEvents[K]) => {
        void Promise.resolve(definition.execute(ctx, ...args)).catch(
          (error: unknown) => {
            ctx.logger.error(
              `Unhandled error pada event "${String(definition.name)}"`,
              error,
            );
          },
        );
      };

      if (once) {
        client.once(definition.name, listener);
      } else {
        client.on(definition.name, listener);
      }
    },
  };
}

export function defineModule(module: BotModule): BotModule {
  return module;
}
