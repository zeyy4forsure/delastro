import "dotenv/config";

export type CommandSyncMode = "auto" | "guild" | "global";

export interface AppConfig {
  readonly env: "development" | "production" | "test";
  readonly discord: {
    readonly token: string;
    readonly guildId?: string;
    readonly commandSyncMode: CommandSyncMode;
  };
  readonly welcome: {
    readonly defaultChannelId?: string;
  };
  readonly webStudio: {
    readonly enabled: boolean;
    readonly port: number;
  };
  readonly saweria: {
    readonly enabled: boolean;
    readonly port: number;
    readonly streamKey?: string;
    readonly guildId?: string;
  };
}

function getOptionalEnv(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value && value.length > 0 ? value : undefined;
}

function getRequiredEnv(name: string, hint: string): string {
  const value = getOptionalEnv(name);
  if (!value) {
    throw new Error(`Environment variable "${name}" wajib diisi. ${hint}`);
  }
  return value;
}

function parseNodeEnv(value: string | undefined): AppConfig["env"] {
  if (value === "production" || value === "test") {
    return value;
  }
  return "development";
}

function parseBoolean(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  return ["1", "true", "yes", "on"].includes(value.toLowerCase());
}

function parsePort(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 && parsed < 65536
    ? parsed
    : fallback;
}

function parseCommandSyncMode(value: string | undefined): CommandSyncMode {
  if (value === "guild" || value === "global" || value === "auto") {
    return value;
  }
  return "auto";
}

export function loadConfig(): AppConfig {
  const token = getRequiredEnv(
    "DISCORD_TOKEN",
    "Salin .env.example menjadi .env lalu masukkan token bot Discord kamu.",
  );

  if (token === "your_bot_token_here") {
    throw new Error(
      "DISCORD_TOKEN masih berisi nilai placeholder. Ganti dengan token asli dari Discord Developer Portal.",
    );
  }

  return {
    env: parseNodeEnv(getOptionalEnv("NODE_ENV")),
    discord: {
      token,
      guildId: getOptionalEnv("GUILD_ID"),
      commandSyncMode: parseCommandSyncMode(getOptionalEnv("COMMAND_SYNC_MODE")),
    },
    welcome: {
      defaultChannelId: getOptionalEnv("WELCOME_CHANNEL_ID"),
    },
    webStudio: {
      enabled: parseBoolean(getOptionalEnv("WEB_STUDIO_ENABLED"), true),
      port: parsePort(getOptionalEnv("WEB_STUDIO_PORT"), 3000),
    },
    saweria: {
      enabled: parseBoolean(getOptionalEnv("SAWERIA_WEBHOOK_ENABLED"), true),
      port: parsePort(getOptionalEnv("SAWERIA_WEBHOOK_PORT"), 3001),
      streamKey: getOptionalEnv("SAWERIA_STREAM_KEY"),
      guildId:
        getOptionalEnv("SAWERIA_GUILD_ID") ?? getOptionalEnv("GUILD_ID"),
    },
  };
}
