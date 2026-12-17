import { Client, Collection, Events, GatewayIntentBits } from "discord.js";
import type { Agent } from "undici";
import type { AppConfig } from "../config/env.js";
import { CommandSyncManager } from "./command-sync.js";
import { EmojiSyncManager } from "./emoji-sync.js";
import { routeInteraction } from "./interaction-router.js";
import { createLogger, type Logger } from "./logger.js";
import { createResilientRestAgent } from "./network.js";
import type {
  BotContext,
  BotModule,
  ButtonHandler,
  ModalHandler,
  RoleSelectHandler,
  SlashCommand,
  StringSelectHandler,
  UserSelectHandler,
} from "./types.js";

function collectIntents(modules: ReadonlyArray<BotModule>): GatewayIntentBits[] {
  const intents = new Set<GatewayIntentBits>([GatewayIntentBits.Guilds]);

  for (const mod of modules) {
    if (!mod.intents) continue;
    for (const intent of mod.intents) {
      intents.add(intent);
    }
  }

  return Array.from(intents);
}

export class DelastroBot {
  public readonly client: Client;
  public readonly config: AppConfig;
  public readonly logger: Logger;
  public readonly modules: ReadonlyArray<BotModule>;
  public readonly commands: Collection<string, SlashCommand>;
  private readonly buttons: ButtonHandler[] = [];
  private readonly selectMenus: StringSelectHandler[] = [];
  private readonly roleSelectMenus: RoleSelectHandler[] = [];
  private readonly userSelectMenus: UserSelectHandler[] = [];
  private readonly modals: ModalHandler[] = [];
  private readonly restAgent: Agent;
  private readonly emojiSync: EmojiSyncManager;
  private commandSync?: CommandSyncManager;
  private started = false;

  constructor(config: AppConfig, modules: ReadonlyArray<BotModule>) {
    this.config = config;
    this.logger = createLogger("delastro", config.env === "development");
    this.modules = modules.filter((mod) => mod.enabled !== false);
    this.commands = new Collection<string, SlashCommand>();
    this.restAgent = createResilientRestAgent();
    this.emojiSync = new EmojiSyncManager(this.logger.child("emoji-sync"));

    const intents = collectIntents(this.modules);
    this.client = new Client({
      intents,
      rest: {
        agent: this.restAgent,
      },
    });
  }

  private createContext(scope?: string): BotContext {
    return {
      client: this.client,
      config: this.config,
      logger: scope ? this.logger.child(scope) : this.logger,
      commands: this.commands,
      modules: this.modules,
      emojis: this.emojiSync,
    };
  }

  private loadModules(): void {
    const loadedNames = new Set<string>();

    for (const mod of this.modules) {
      if (loadedNames.has(mod.name)) {
        throw new Error(`Nama modul duplikat terdeteksi: "${mod.name}"`);
      }
      loadedNames.add(mod.name);

      const moduleCtx = this.createContext(`mod:${mod.name}`);

      for (const command of mod.commands ?? []) {
        if (this.commands.has(command.data.name)) {
          throw new Error(
            `Slash command duplikat "/${command.data.name}" di modul "${mod.name}"`,
          );
        }
        this.commands.set(command.data.name, command);
      }

      for (const button of mod.buttons ?? []) {
        this.buttons.push(button);
      }

      for (const selectMenu of mod.selectMenus ?? []) {
        this.selectMenus.push(selectMenu);
      }

      for (const roleSelectMenu of mod.roleSelectMenus ?? []) {
        this.roleSelectMenus.push(roleSelectMenu);
      }

      for (const userSelectMenu of mod.userSelectMenus ?? []) {
        this.userSelectMenus.push(userSelectMenu);
      }

      for (const modal of mod.modals ?? []) {
        this.modals.push(modal);
      }

      for (const event of mod.events ?? []) {
        event.register(this.client, moduleCtx);
      }

      this.logger.info(
        `Modul "${mod.name}" dimuat (${mod.commands?.length ?? 0} commands, ${mod.events?.length ?? 0} events, ${(mod.buttons?.length ?? 0) + (mod.selectMenus?.length ?? 0) + (mod.roleSelectMenus?.length ?? 0) + (mod.userSelectMenus?.length ?? 0) + (mod.modals?.length ?? 0)} components)`,
      );
    }
  }

  private registerCoreListeners(): void {
    const routerCtx = this.createContext("router");

    this.commandSync = new CommandSyncManager({
      commands: this.commands,
      mode: this.config.discord.commandSyncMode,
      targetGuildId: this.config.discord.guildId,
      logger: this.logger.child("auto-sync"),
    });

    this.client.once(Events.ClientReady, async (readyClient) => {
      this.logger.info(`Bot aktif sebagai ${readyClient.user.tag} 🚀`);

      await Promise.all([
        this.commandSync
          ?.syncAll(readyClient)
          .catch((error) =>
            this.logger.error(
              "Gagal auto-sync slash commands saat startup",
              error,
            ),
          ),
        this.emojiSync
          .syncAll(readyClient)
          .catch((error) =>
            this.logger.error(
              "Gagal auto-sync application emojis saat startup",
              error,
            ),
          ),
      ]);
    });

    this.client.on(Events.GuildCreate, async (guild) => {
      this.logger.info(
        `Bot bergabung ke server baru: "${guild.name}" (${guild.id})`,
      );
      try {
        await this.commandSync?.syncGuild(guild);
      } catch (error) {
        this.logger.error(
          `Gagal auto-sync slash commands di server baru "${guild.name}"`,
          error,
        );
      }
    });

    this.client.on(Events.InteractionCreate, (interaction) => {
      void routeInteraction(interaction, routerCtx, {
        buttons: this.buttons,
        selectMenus: this.selectMenus,
        roleSelectMenus: this.roleSelectMenus,
        userSelectMenus: this.userSelectMenus,
        modals: this.modals,
      });
    });
  }

  public async start(): Promise<void> {
    if (this.started) {
      return;
    }

    this.loadModules();
    this.registerCoreListeners();

    for (const mod of this.modules) {
      if (mod.onInit) {
        await mod.onInit(this.createContext(`mod:${mod.name}`));
      }
    }

    await this.client.login(this.config.discord.token);
    this.started = true;
  }

  public async stop(signal?: string): Promise<void> {
    if (!this.started) {
      return;
    }

    this.started = false;
    this.logger.info(
      `Mematikan bot${signal ? ` (${signal})` : ""} secara graceful...`,
    );

    for (const mod of [...this.modules].reverse()) {
      if (mod.onShutdown) {
        try {
          await mod.onShutdown(this.createContext(`mod:${mod.name}`));
        } catch (error) {
          this.logger.error(
            `Error saat shutdown modul "${mod.name}"`,
            error,
          );
        }
      }
    }

    await this.client.destroy();
    await this.restAgent.close().catch(() => {});
    this.logger.info("Bot berhasil dimatikan.");
  }
}
