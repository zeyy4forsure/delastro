import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { APIMessageComponentEmoji, Client } from "discord.js";
import type { Logger } from "./logger.js";
import { createJsonStore, type KeyValueStore } from "./storage.js";

export interface SyncedAppEmoji {
  readonly id: string;
  readonly name: string;
  readonly animated: boolean;
}

export interface EmojiRegistry {
  get(name: string): SyncedAppEmoji | undefined;
  list(): SyncedAppEmoji[];
  format(name: string, fallback: string): string;
  forButton(name: string, fallback: string): APIMessageComponentEmoji | string;
}

interface EmojiSyncRecord {
  id: string;
  name: string;
  animated: boolean;
  hash: string;
  syncedAt: string;
}

const SUPPORTED_EXTENSIONS = new Set([".gif", ".png", ".webp", ".jpg", ".jpeg"]);
const DEFAULT_EMOJI_DIR = path.resolve(process.cwd(), "assets", "emojis");

function normalizeEmojiName(filename: string): string {
  const base = path.parse(filename).name;
  return base.replace(/[^a-zA-Z0-9_]/g, "_").slice(0, 32);
}

function hashBuffer(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

export class EmojiSyncManager implements EmojiRegistry {
  private readonly store: KeyValueStore<EmojiSyncRecord>;
  private readonly emojiDir: string;
  private readonly logger: Logger;
  private readonly cache = new Map<string, SyncedAppEmoji>();

  constructor(logger: Logger, emojiDir: string = DEFAULT_EMOJI_DIR) {
    this.store = createJsonStore<EmojiSyncRecord>(".emoji-sync");
    this.emojiDir = emojiDir;
    this.logger = logger;
  }

  public get(name: string): SyncedAppEmoji | undefined {
    return this.cache.get(name);
  }

  public list(): SyncedAppEmoji[] {
    return Array.from(this.cache.values());
  }

  public format(name: string, fallback: string): string {
    const emoji = this.cache.get(name);
    if (!emoji) return fallback;
    return emoji.animated
      ? `<a:${emoji.name}:${emoji.id}>`
      : `<:${emoji.name}:${emoji.id}>`;
  }

  public forButton(
    name: string,
    fallback: string,
  ): APIMessageComponentEmoji | string {
    const emoji = this.cache.get(name);
    if (!emoji) return fallback;
    return {
      id: emoji.id,
      name: emoji.name,
      animated: emoji.animated,
    };
  }

  public async syncAll(client: Client<true>): Promise<void> {
    await this.store.load();

    let files: string[];
    try {
      files = await readdir(this.emojiDir);
    } catch (error) {
      const nodeErr = error as NodeJS.ErrnoException;
      if (nodeErr.code === "ENOENT") {
        this.logger.debug("Folder assets/emojis belum ada, skip emoji sync.");
        return;
      }
      throw error;
    }

    const assetFiles = files.filter((file) =>
      SUPPORTED_EXTENSIONS.has(path.extname(file).toLowerCase()),
    );

    if (assetFiles.length === 0) {
      return;
    }

    const remoteEmojis = await client.application.emojis.fetch();
    const remoteByName = new Map(
      Array.from(remoteEmojis.values())
        .filter((e) => Boolean(e.name))
        .map((e) => [e.name!, e]),
    );

    let uploaded = 0;
    let reused = 0;

    for (const file of assetFiles) {
      const name = normalizeEmojiName(file);
      if (name.length < 2) {
        this.logger.warn(`Nama file emoji terlalu pendek, dilewati: ${file}`);
        continue;
      }

      const fullPath = path.join(this.emojiDir, file);
      const buffer = await readFile(fullPath);
      const fileHash = hashBuffer(buffer);
      const saved = this.store.get(name);
      const existingRemote = remoteByName.get(name);

      if (existingRemote && saved?.hash === fileHash && saved.id === existingRemote.id) {
        this.cache.set(name, {
          id: existingRemote.id,
          name,
          animated: Boolean(existingRemote.animated),
        });
        reused += 1;
        continue;
      }

      // If emoji exists remotely with outdated asset, replace it cleanly
      if (existingRemote) {
        await client.application.emojis.delete(existingRemote.id).catch((err) => {
          this.logger.warn(`Gagal menghapus emoji lama "${name}"`, err);
        });
      }

      const created = await client.application.emojis.create({
        attachment: buffer,
        name,
      });

      const record: EmojiSyncRecord = {
        id: created.id,
        name,
        animated: Boolean(created.animated),
        hash: fileHash,
        syncedAt: new Date().toISOString(),
      };

      await this.store.set(name, record);
      this.cache.set(name, {
        id: created.id,
        name,
        animated: Boolean(created.animated),
      });
      uploaded += 1;

      this.logger.info(
        `Application emoji "${name}" (${created.animated ? "animated" : "static"}, id: ${created.id}) berhasil di-sync.`,
      );
    }

    if (uploaded === 0 && reused > 0) {
      this.logger.info(
        `Application emojis sudah up-to-date (${reused} emoji aktif).`,
      );
    }
  }
}
