import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

export interface KeyValueStore<T> {
  load(): Promise<void>;
  get(key: string): T | undefined;
  set(key: string, value: T): Promise<void>;
  delete(key: string): Promise<boolean>;
  entries(): Array<[string, T]>;
}

const DEFAULT_DATA_DIR = path.resolve(process.cwd(), "data");

/**
 * Store JSON berbasis key-value yang ringan, atomic-write, dan siap diganti
 * ke database (SQLite/PostgreSQL) tanpa mengubah service/command modul.
 */
export class JsonKeyValueStore<T> implements KeyValueStore<T> {
  private readonly filePath: string;
  private data: Record<string, T> = {};
  private loaded = false;
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(namespace: string, baseDir: string = DEFAULT_DATA_DIR) {
    const safeName = namespace.replace(/[^a-zA-Z0-9._-]/g, "_");
    this.filePath = path.join(baseDir, `${safeName}.json`);
  }

  public async load(): Promise<void> {
    if (this.loaded) return;

    try {
      const raw = await readFile(this.filePath, "utf8");
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        this.data = parsed as Record<string, T>;
      }
    } catch (error) {
      const nodeError = error as NodeJS.ErrnoException;
      if (nodeError.code !== "ENOENT") {
        throw error;
      }
      this.data = {};
    }

    this.loaded = true;
  }

  public get(key: string): T | undefined {
    return this.data[key];
  }

  public async set(key: string, value: T): Promise<void> {
    if (!this.loaded) {
      await this.load();
    }
    this.data[key] = value;
    await this.persist();
  }

  public async delete(key: string): Promise<boolean> {
    if (!this.loaded) {
      await this.load();
    }
    if (!(key in this.data)) {
      return false;
    }
    delete this.data[key];
    await this.persist();
    return true;
  }

  public entries(): Array<[string, T]> {
    return Object.entries(this.data);
  }

  private persist(): Promise<void> {
    const snapshot = `${JSON.stringify(this.data, null, 2)}\n`;

    this.writeQueue = this.writeQueue.then(async () => {
      await mkdir(path.dirname(this.filePath), { recursive: true });
      const tempPath = `${this.filePath}.tmp`;
      await writeFile(tempPath, snapshot, "utf8");
      await rename(tempPath, this.filePath);
    });

    return this.writeQueue;
  }
}

export function createJsonStore<T>(namespace: string): KeyValueStore<T> {
  return new JsonKeyValueStore<T>(namespace);
}
