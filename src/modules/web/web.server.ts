import { readFile } from "node:fs/promises";
import http, {
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import path from "node:path";
import {
  AttachmentBuilder,
  ChannelType,
  DiscordAPIError,
  type Guild,
  type MessageMentionOptions,
  MessageFlags,
  type TextBasedChannel,
} from "discord.js";
import type { BotContext } from "../../core/types.js";
import {
  buildMessagePayload,
  messageToStudioDocument,
  type StudioDocument,
  StudioValidationError,
} from "./web.payload.js";
import { sanitizeTemplateName, templateStore } from "./web.store.js";

const MAX_BODY_BYTES = 16 * 1024 * 1024; // 16 MB (for base64 image uploads)
const PUBLIC_DIR = path.resolve(
  process.cwd(),
  "src",
  "modules",
  "web",
  "public",
);

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
};

interface UploadedFilePayload {
  name: string;
  dataUrl: string;
}

interface SendRequestBody {
  guildId: string;
  channelId: string;
  editMessageId?: string;
  forumTitle?: string;
  forumTagIds?: string[];
  allowRoleMentions?: boolean;
  allowEveryone?: boolean;
  pinMessage?: boolean;
  document: StudioDocument;
  files?: UploadedFilePayload[];
}

interface FetchMessageRequestBody {
  guildId?: string;
  channelId?: string;
  messageId?: string;
  messageLink?: string;
}

function sendJson(
  res: ServerResponse,
  status: number,
  payload: unknown,
): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(body);
}

async function readJsonBody<T>(req: IncomingMessage): Promise<T> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;

    req.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new StudioValidationError("Ukuran payload melebihi batas 16 MB."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8").trim();
        resolve((raw ? JSON.parse(raw) : {}) as T);
      } catch {
        reject(new StudioValidationError("Format JSON request tidak valid."));
      }
    });

    req.on("error", reject);
  });
}

function decodeUploadedFiles(
  files?: UploadedFilePayload[],
): AttachmentBuilder[] {
  if (!Array.isArray(files) || files.length === 0) return [];
  if (files.length > 10) {
    throw new StudioValidationError("Maksimal 10 file lampiran per pesan.");
  }

  return files.map((file) => {
    const safeName = path
      .basename(file.name || "image.png")
      .replace(/[^a-zA-Z0-9._-]/g, "_");
    const match = /^data:([^;]+);base64,(.+)$/.exec(file.dataUrl || "");
    if (!match) {
      throw new StudioValidationError(
        `Lampiran "${safeName}" harus berformat data URL base64.`,
      );
    }
    const buffer = Buffer.from(match[2]!, "base64");
    return new AttachmentBuilder(buffer, { name: safeName });
  });
}

function parseDiscordMessageLink(
  input: string,
): { guildId: string; channelId: string; messageId: string } | null {
  const match =
    /https?:\/\/(?:canary\.|ptb\.)?discord(?:app)?\.com\/channels\/(\d+)\/(\d+)\/(\d+)/.exec(
      input.trim(),
    );
  if (!match) return null;
  return {
    guildId: match[1]!,
    channelId: match[2]!,
    messageId: match[3]!,
  };
}

function buildGuildMeta(guild: Guild) {
  const channels: Array<{
    id: string;
    name: string;
    type: "text" | "announcement" | "forum" | "thread";
    parentName?: string;
    position: number;
    availableTags?: Array<{ id: string; name: string; emoji?: string }>;
  }> = [];

  for (const ch of guild.channels.cache.values()) {
    if (
      ch.type === ChannelType.GuildText ||
      ch.type === ChannelType.GuildAnnouncement
    ) {
      channels.push({
        id: ch.id,
        name: ch.name,
        type: ch.type === ChannelType.GuildAnnouncement ? "announcement" : "text",
        parentName: ch.parent?.name,
        position: ch.rawPosition,
      });
    } else if (ch.type === ChannelType.GuildForum) {
      channels.push({
        id: ch.id,
        name: ch.name,
        type: "forum",
        parentName: ch.parent?.name,
        position: ch.rawPosition,
        availableTags: ch.availableTags.map((tag) => ({
          id: tag.id,
          name: tag.name,
          emoji: tag.emoji?.name ?? undefined,
        })),
      });
    } else if (
      (ch.type === ChannelType.PublicThread ||
        ch.type === ChannelType.PrivateThread ||
        ch.type === ChannelType.AnnouncementThread) &&
      !ch.archived
    ) {
      channels.push({
        id: ch.id,
        name: ch.name,
        type: "thread",
        parentName: ch.parent?.name,
        position: 9999,
      });
    }
  }

  channels.sort((a, b) => {
    const order = { text: 0, announcement: 1, forum: 2, thread: 3 };
    if (order[a.type] !== order[b.type]) return order[a.type] - order[b.type];
    return a.position - b.position;
  });

  const roles = Array.from(guild.roles.cache.values())
    .filter((r) => r.id !== guild.roles.everyone.id && !r.managed)
    .sort((a, b) => b.position - a.position)
    .map((r) => ({
      id: r.id,
      name: r.name,
      color: r.color ? `#${r.color.toString(16).padStart(6, "0")}` : "#99aab5",
    }));

  const serverEmojis = Array.from(guild.emojis.cache.values()).map((e) => ({
    id: e.id,
    name: e.name ?? "emoji",
    animated: Boolean(e.animated),
    url: e.imageURL({ size: 64 }),
    source: "guild" as const,
  }));

  return {
    id: guild.id,
    name: guild.name,
    iconUrl: guild.iconURL({ size: 128 }),
    channels,
    roles,
    serverEmojis,
  };
}

export class WebStudioServer {
  private server: Server | null = null;
  private readonly ctx: BotContext;
  private readonly port: number;

  constructor(ctx: BotContext, port: number) {
    this.ctx = ctx;
    this.port = port;
  }

  public async start(): Promise<void> {
    if (this.server) return;
    await templateStore.load();

    this.server = http.createServer((req, res) => {
      void this.handleRequest(req, res);
    });

    await new Promise<void>((resolve, reject) => {
      this.server!.once("error", reject);
      this.server!.listen(this.port, "127.0.0.1", () => {
        this.server?.removeListener("error", reject);
        resolve();
      });
    });

    this.ctx.logger.info(
      `Delastro Web Studio aktif di http://127.0.0.1:${this.port} 🌐`,
    );
  }

  public async stop(): Promise<void> {
    if (!this.server) return;
    const srv = this.server;
    this.server = null;
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }

  private async handleRequest(
    req: IncomingMessage,
    res: ServerResponse,
  ): Promise<void> {
    const method = req.method ?? "GET";
    const parsedUrl = new URL(req.url ?? "/", `http://127.0.0.1:${this.port}`);
    const pathname = parsedUrl.pathname;

    try {
      // Static frontend routes
      if (method === "GET" && (pathname === "/" || pathname === "/index.html")) {
        await this.serveStaticFile(res, "index.html");
        return;
      }
      if (method === "GET" && pathname.startsWith("/assets/")) {
        const rel = pathname.slice("/assets/".length);
        await this.serveStaticFile(res, rel);
        return;
      }

      // API: Meta (bot info, guilds, channels, forums, roles, app emojis)
      if (method === "GET" && pathname === "/api/meta") {
        const client = this.ctx.client;
        const appEmojis = this.ctx.emojis.list().map((e) => ({
          id: e.id,
          name: e.name,
          animated: e.animated,
          url: `https://cdn.discordapp.com/emojis/${e.id}.${e.animated ? "gif" : "png"}?size=64`,
          source: "app" as const,
        }));

        const guilds = Array.from(client.guilds.cache.values()).map(
          buildGuildMeta,
        );

        sendJson(res, 200, {
          ready: client.isReady(),
          bot: client.user
            ? {
                id: client.user.id,
                username: client.user.username,
                avatarUrl: client.user.displayAvatarURL({ size: 128 }),
              }
            : null,
          appEmojis,
          guilds,
        });
        return;
      }

      // API: Templates
      if (method === "GET" && pathname === "/api/templates") {
        const items = templateStore
          .entries()
          .map(([, tpl]) => tpl)
          .sort((a, b) => b.savedAt.localeCompare(a.savedAt));
        sendJson(res, 200, { templates: items });
        return;
      }

      if (method === "POST" && pathname === "/api/templates") {
        const body = await readJsonBody<{
          name?: string;
          document?: StudioDocument;
        }>(req);
        const name = sanitizeTemplateName(body.name);
        if (!name) {
          throw new StudioValidationError("Nama template wajib diisi.");
        }
        if (!body.document) {
          throw new StudioValidationError("Dokumen template kosong.");
        }
        const record = {
          name,
          savedAt: new Date().toISOString(),
          document: body.document,
        };
        await templateStore.set(name.toLowerCase(), record);
        sendJson(res, 200, { ok: true, template: record });
        return;
      }

      if (method === "DELETE" && pathname === "/api/templates") {
        const name = sanitizeTemplateName(parsedUrl.searchParams.get("name"));
        if (!name) {
          throw new StudioValidationError("Parameter name wajib diisi.");
        }
        const deleted = await templateStore.delete(name.toLowerCase());
        sendJson(res, 200, { ok: true, deleted });
        return;
      }

      // API: Fetch existing message for editing
      if (method === "POST" && pathname === "/api/fetch-message") {
        const body = await readJsonBody<FetchMessageRequestBody>(req);
        let channelId = body.channelId?.trim();
        let messageId = body.messageId?.trim();

        if (body.messageLink) {
          const parsed = parseDiscordMessageLink(body.messageLink);
          if (!parsed) {
            throw new StudioValidationError(
              "Link pesan Discord tidak valid. Format: https://discord.com/channels/GUILD/CHANNEL/MESSAGE",
            );
          }
          channelId = parsed.channelId;
          messageId = parsed.messageId;
        }

        if (!channelId || !messageId) {
          throw new StudioValidationError(
            "Masukkan link pesan Discord atau pilih channel + isi Message ID.",
          );
        }

        const channel = await this.ctx.client.channels
          .fetch(channelId)
          .catch(() => null);
        if (!channel || !channel.isTextBased() || channel.isDMBased()) {
          throw new StudioValidationError(
            "Channel tidak ditemukan atau bukan text/thread channel.",
          );
        }

        const message = await channel.messages
          .fetch(messageId)
          .catch(() => null);
        if (!message) {
          throw new StudioValidationError(
            "Pesan tidak ditemukan di channel tersebut.",
          );
        }

        const document = messageToStudioDocument(message);
        sendJson(res, 200, {
          ok: true,
          channelId: channel.id,
          guildId: channel.guildId,
          messageId: message.id,
          isBotAuthor: message.author.id === this.ctx.client.user?.id,
          document,
        });
        return;
      }

      // API: Send or Edit message (Text, Announcement, Thread, or Forum!)
      if (method === "POST" && pathname === "/api/send") {
        const body = await readJsonBody<SendRequestBody>(req);
        if (!this.ctx.client.isReady()) {
          throw new StudioValidationError("Bot belum selesai login ke Discord.");
        }

        if (!body.channelId) {
          throw new StudioValidationError("Pilih channel tujuan terlebih dahulu.");
        }

        const payload = buildMessagePayload(body.document);
        const files = decodeUploadedFiles(body.files);

        const parseMentions: ("users" | "roles" | "everyone")[] = ["users"];
        if (body.allowRoleMentions !== false) parseMentions.push("roles");
        if (body.allowEveryone) parseMentions.push("everyone");
        const allowedMentions: MessageMentionOptions = {
          parse: parseMentions,
        };

        const channel = await this.ctx.client.channels
          .fetch(body.channelId)
          .catch(() => null);

        if (!channel || channel.isDMBased()) {
          throw new StudioValidationError(
            "Channel tujuan tidak ditemukan atau bot tidak punya akses.",
          );
        }

        // Case 1: Forum Channel -> create new Forum Post (Thread)
        if (channel.type === ChannelType.GuildForum) {
          const forumTitle = body.forumTitle?.trim();
          if (!forumTitle) {
            throw new StudioValidationError(
              "Judul post (Thread Name) wajib diisi saat mengirim ke Forum Channel.",
            );
          }

          const validTagIds = new Set(channel.availableTags.map((t) => t.id));
          const appliedTags = (body.forumTagIds ?? [])
            .filter((id) => validTagIds.has(id))
            .slice(0, 5);

          const messagePayload = payload.isComponentsV2
            ? {
                components: payload.components,
                files,
                flags: MessageFlags.IsComponentsV2 as const,
                allowedMentions,
              }
            : {
                content: payload.content,
                embeds: payload.embeds,
                components: payload.components,
                files,
                allowedMentions,
              };

          const thread = await channel.threads.create({
            name: forumTitle.slice(0, 100),
            appliedTags,
            message: messagePayload,
          });

          if (body.pinMessage) {
            const starter = await thread.fetchStarterMessage().catch(() => null);
            await starter?.pin().catch(() => {});
          }

          this.ctx.logger.info(
            `Forum post "${thread.name}" dibuat di #${channel.name} lewat Web Studio.`,
          );

          sendJson(res, 200, {
            ok: true,
            action: "forum_created",
            channelId: thread.id,
            messageId: thread.id,
            url: `https://discord.com/channels/${thread.guildId}/${thread.id}`,
          });
          return;
        }

        if (!channel.isTextBased() || !channel.isSendable()) {
          throw new StudioValidationError(
            "Channel ini tidak mendukung pengiriman pesan.",
          );
        }

        const textChannel = channel;

        // Case 2: Edit existing bot message
        const editId = body.editMessageId?.trim();
        if (editId) {
          const existing = await textChannel.messages
            .fetch(editId)
            .catch(() => null);
          if (!existing) {
            throw new StudioValidationError(
              `Pesan dengan ID ${editId} tidak ditemukan di channel ini.`,
            );
          }
          if (existing.author.id !== this.ctx.client.user?.id) {
            throw new StudioValidationError(
              "Bot hanya bisa mengedit pesan yang dikirim oleh bot Delastro sendiri.",
            );
          }

          const updated = payload.isComponentsV2
            ? await existing.edit({
                content: null,
                embeds: [],
                components: payload.components,
                ...(files.length > 0 ? { files } : {}),
                flags: MessageFlags.IsComponentsV2,
                allowedMentions,
              })
            : await existing.edit({
                content: payload.content ?? null,
                embeds: payload.embeds ?? [],
                components: payload.components,
                ...(files.length > 0 ? { files } : {}),
                allowedMentions,
              });

          if (body.pinMessage && !updated.pinned) {
            await updated.pin().catch(() => {});
          }

          sendJson(res, 200, {
            ok: true,
            action: "edited",
            channelId: textChannel.id,
            messageId: updated.id,
            url: updated.url,
          });
          return;
        }

        // Case 3: Send new message to Text / Announcement / Thread
        const sent = payload.isComponentsV2
          ? await textChannel.send({
              components: payload.components,
              files,
              flags: MessageFlags.IsComponentsV2,
              allowedMentions,
            })
          : await textChannel.send({
              content: payload.content,
              embeds: payload.embeds,
              components: payload.components,
              files,
              allowedMentions,
            });

        if (body.pinMessage) {
          await sent.pin().catch(() => {});
        }

        this.ctx.logger.info(
          `Pesan ${payload.isComponentsV2 ? "Components V2" : "Classic Embed"} dikirim ke #${textChannel.name ?? textChannel.id} lewat Web Studio.`,
        );

        sendJson(res, 200, {
          ok: true,
          action: "sent",
          channelId: textChannel.id,
          messageId: sent.id,
          url: sent.url,
        });
        return;
      }

      sendJson(res, 404, { ok: false, error: "Endpoint tidak ditemukan." });
    } catch (error) {
      if (error instanceof StudioValidationError) {
        sendJson(res, 400, { ok: false, error: error.message });
        return;
      }
      if (error instanceof DiscordAPIError) {
        this.ctx.logger.warn(
          `Discord API error dari Web Studio (${error.code}): ${error.message}`,
        );
        sendJson(res, 400, {
          ok: false,
          error: `Discord API [${error.code}]: ${error.message}`,
        });
        return;
      }

      this.ctx.logger.error("Internal error di Web Studio", error);
      sendJson(res, 500, {
        ok: false,
        error: "Terjadi kesalahan internal pada server Web Studio.",
      });
    }
  }

  private async serveStaticFile(
    res: ServerResponse,
    relativePath: string,
  ): Promise<void> {
    const safePath = path.normalize(relativePath).replace(/^(\.\.(\/|\\|$))+/, "");
    const fullPath = path.join(PUBLIC_DIR, safePath);

    if (!fullPath.startsWith(PUBLIC_DIR)) {
      sendJson(res, 403, { ok: false, error: "Forbidden" });
      return;
    }

    try {
      const content = await readFile(fullPath);
      const ext = path.extname(fullPath).toLowerCase();
      res.writeHead(200, {
        "Content-Type": MIME_TYPES[ext] ?? "application/octet-stream",
        "Cache-Control": "no-cache",
      });
      res.end(content);
    } catch {
      sendJson(res, 404, { ok: false, error: "Asset tidak ditemukan." });
    }
  }
}
