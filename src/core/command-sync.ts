import { createHash } from "node:crypto";
import type {
  Client,
  Guild,
  RESTPostAPIChatInputApplicationCommandsJSONBody,
} from "discord.js";
import type { CommandSyncMode } from "../config/env.js";
import type { Logger } from "./logger.js";
import { createJsonStore, type KeyValueStore } from "./storage.js";
import type { SlashCommand } from "./types.js";

interface SyncStateRecord {
  hash: string;
  syncedAt: string;
  commandCount: number;
}

function buildPayload(
  commands: ReadonlyMap<string, SlashCommand>,
): RESTPostAPIChatInputApplicationCommandsJSONBody[] {
  return Array.from(commands.values())
    .sort((a, b) => a.data.name.localeCompare(b.data.name))
    .map((command) => command.data.toJSON());
}

function hashPayload(
  payload: RESTPostAPIChatInputApplicationCommandsJSONBody[],
): string {
  return createHash("sha256").update(JSON.stringify(payload)).digest("hex");
}

export class CommandSyncManager {
  private readonly store: KeyValueStore<SyncStateRecord>;
  private readonly mode: CommandSyncMode;
  private readonly targetGuildId?: string;
  private readonly logger: Logger;
  private readonly payload: RESTPostAPIChatInputApplicationCommandsJSONBody[];
  private readonly payloadHash: string;

  constructor(options: {
    commands: ReadonlyMap<string, SlashCommand>;
    mode: CommandSyncMode;
    targetGuildId?: string;
    logger: Logger;
  }) {
    this.store = createJsonStore<SyncStateRecord>(".command-sync");
    this.mode = options.mode;
    this.targetGuildId = options.targetGuildId;
    this.logger = options.logger;
    this.payload = buildPayload(options.commands);
    this.payloadHash = hashPayload(this.payload);
  }

  private getEffectiveScope(): "global" | "guild" {
    if (this.mode === "global") {
      return "global";
    }
    return "guild";
  }

  private async ensureGlobalCleared(client: Client<true>): Promise<void> {
    const existingGlobal = this.store.get("global");
    if (existingGlobal && existingGlobal.commandCount === 0) {
      return;
    }

    const remoteGlobal = await client.application.commands.fetch();
    if (remoteGlobal.size > 0) {
      await client.application.commands.set([]);
      this.logger.info(
        `Membersihkan ${remoteGlobal.size} global slash command lama agar tidak duplikat dengan guild sync.`,
      );
    }

    await this.store.set("global", {
      hash: "cleared",
      syncedAt: new Date().toISOString(),
      commandCount: 0,
    });
  }

  private async ensureGuildCleared(guild: Guild): Promise<void> {
    const key = `guild:${guild.id}`;
    const existing = this.store.get(key);
    if (existing && existing.commandCount === 0) {
      return;
    }

    const remoteGuild = await guild.commands.fetch();
    if (remoteGuild.size > 0) {
      await guild.commands.set([]);
      this.logger.info(
        `Membersihkan ${remoteGuild.size} guild slash command lama di "${guild.name}" agar tidak duplikat dengan global sync.`,
      );
    }

    await this.store.set(key, {
      hash: "cleared",
      syncedAt: new Date().toISOString(),
      commandCount: 0,
    });
  }

  public async syncAll(client: Client<true>): Promise<void> {
    await this.store.load();

    const scope = this.getEffectiveScope();

    if (scope === "global") {
      const current = this.store.get("global");
      if (current?.hash === this.payloadHash) {
        this.logger.info(
          `Global slash commands sudah up-to-date (${this.payload.length} commands), skip sync.`,
        );
      } else {
        await client.application.commands.set(this.payload);
        await this.store.set("global", {
          hash: this.payloadHash,
          syncedAt: new Date().toISOString(),
          commandCount: this.payload.length,
        });
        this.logger.info(
          `Auto-sync global selesai (${this.payload.length} commands).`,
        );
      }

      for (const guild of client.guilds.cache.values()) {
        await this.ensureGuildCleared(guild).catch((error) => {
          this.logger.warn(
            `Gagal membersihkan guild commands di "${guild.name}"`,
            error,
          );
        });
      }
      return;
    }

    // Scope: guild (instan untuk tiap server, atau spesifik GUILD_ID bila diatur)
    await this.ensureGlobalCleared(client).catch((error) => {
      this.logger.warn("Gagal memeriksa global commands lama", error);
    });

    if (this.mode === "guild" && this.targetGuildId) {
      const guild = await client.guilds
        .fetch(this.targetGuildId)
        .catch(() => null);
      if (!guild) {
        this.logger.warn(
          `GUILD_ID (${this.targetGuildId}) tidak ditemukan di cache/API. Pastikan bot sudah masuk ke server tersebut.`,
        );
        return;
      }
      await this.syncGuild(guild);
      return;
    }

    const guilds = Array.from(client.guilds.cache.values());
    if (guilds.length === 0) {
      this.logger.warn(
        "Bot belum bergabung di server mana pun. Slash commands akan otomatis disinkronkan saat bot masuk ke server.",
      );
      return;
    }

    for (const guild of guilds) {
      await this.syncGuild(guild).catch((error) => {
        this.logger.error(
          `Gagal auto-sync slash commands ke server "${guild.name}" (${guild.id})`,
          error,
        );
      });
    }
  }

  public async syncGuild(guild: Guild): Promise<void> {
    if (this.getEffectiveScope() !== "guild") {
      await this.ensureGuildCleared(guild).catch(() => {});
      return;
    }

    if (
      this.mode === "guild" &&
      this.targetGuildId &&
      guild.id !== this.targetGuildId
    ) {
      return;
    }

    await this.store.load();

    const key = `guild:${guild.id}`;
    const current = this.store.get(key);

    if (current?.hash === this.payloadHash) {
      this.logger.info(
        `Slash commands di "${guild.name}" sudah up-to-date (${this.payload.length} commands), skip sync.`,
      );
      return;
    }

    await guild.commands.set(this.payload);
    await this.store.set(key, {
      hash: this.payloadHash,
      syncedAt: new Date().toISOString(),
      commandCount: this.payload.length,
    });

    this.logger.info(
      `Auto-sync ${this.payload.length} slash commands ke server "${guild.name}" (${guild.id}) selesai.`,
    );
  }
}
