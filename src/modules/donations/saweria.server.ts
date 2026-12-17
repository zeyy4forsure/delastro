import crypto from "node:crypto";
import http, { type IncomingMessage, type ServerResponse } from "node:http";
import type { Guild } from "discord.js";
import type { BotContext } from "../../core/types.js";
import { processDonation } from "./donations.service.js";
import { donationsStore } from "./donations.store.js";

const MAX_BODY_BYTES = 128 * 1024; // 128 KB

interface SaweriaWebhookPayload {
  id?: string;
  version?: string;
  created_at?: string;
  type?: string;
  amount_raw?: number | string;
  cut?: number | string;
  donator_name?: string;
  donator_email?: string;
  message?: string;
}

function readRawBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;

    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        req.destroy();
        reject(new Error("Payload melebihi batas ukuran."));
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function verifySaweriaSignature(
  payload: SaweriaWebhookPayload,
  signatureHeader: string | undefined,
  streamKey: string,
): boolean {
  if (!signatureHeader) return false;
  // Format resmi Saweria Webhook HMAC-SHA256: version + id + amount_raw + donator_name + donator_email
  const signedString = [
    payload.version ?? "",
    payload.id ?? "",
    String(payload.amount_raw ?? ""),
    payload.donator_name ?? "",
    payload.donator_email ?? "",
  ].join("");

  const expected = crypto
    .createHmac("sha256", streamKey)
    .update(signedString)
    .digest("hex");

  const actual = signatureHeader.trim().toLowerCase();
  if (actual.length !== expected.length) return false;

  return crypto.timingSafeEqual(
    Buffer.from(actual, "utf8"),
    Buffer.from(expected, "utf8"),
  );
}

function resolveTargetGuild(ctx: BotContext): Guild | null {
  const configuredId = ctx.config.saweria.guildId;
  if (configuredId) {
    const g = ctx.client.guilds.cache.get(configuredId);
    if (g) return g;
  }

  // Fallback: cari guild pertama yang sudah mengatur channel announce donasi
  for (const guild of ctx.client.guilds.cache.values()) {
    const data = donationsStore.get(guild.id);
    if (data?.config.announceChannelId) return guild;
  }

  return ctx.client.guilds.cache.first() ?? null;
}

function sendJson(
  res: ServerResponse,
  status: number,
  body: Record<string, unknown>,
): void {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

export class SaweriaWebhookServer {
  private server?: http.Server;

  public async start(ctx: BotContext): Promise<void> {
    if (!ctx.config.saweria.enabled) return;

    const port = ctx.config.saweria.port;
    const host = "127.0.0.1";

    this.server = http.createServer((req, res) => {
      void this.handleRequest(req, res, ctx);
    });

    await new Promise<void>((resolve, reject) => {
      this.server!.once("error", reject);
      this.server!.listen(port, host, () => {
        ctx.logger.info(
          `Saweria Webhook Listener aktif di http://${host}:${port}/webhook/saweria`,
        );
        resolve();
      });
    });
  }

  public async stop(): Promise<void> {
    if (!this.server) return;
    const srv = this.server;
    this.server = undefined;
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }

  private async handleRequest(
    req: IncomingMessage,
    res: ServerResponse,
    ctx: BotContext,
  ): Promise<void> {
    const urlPath = (req.url ?? "/").split("?")[0] ?? "/";

    if (req.method === "GET" && urlPath === "/health") {
      sendJson(res, 200, { ok: true, service: "delastro-saweria-webhook" });
      return;
    }

    if (req.method !== "POST" || urlPath !== "/webhook/saweria") {
      sendJson(res, 404, { ok: false, error: "Not found" });
      return;
    }

    try {
      const raw = await readRawBody(req);
      const payload = JSON.parse(raw.toString("utf8")) as SaweriaWebhookPayload;

      // Verifikasi signature jika SAWERIA_STREAM_KEY diisi di .env
      const streamKey = ctx.config.saweria.streamKey;
      if (streamKey) {
        const sig =
          (req.headers["saweria-callback-signature"] as string | undefined) ??
          (req.headers["x-saweria-signature"] as string | undefined);
        if (!verifySaweriaSignature(payload, sig, streamKey)) {
          ctx.logger.warn("Webhook Saweria ditolak: signature tidak valid.");
          sendJson(res, 401, { ok: false, error: "Invalid signature" });
          return;
        }
      }

      const amount = Number(payload.amount_raw ?? 0);
      if (!Number.isFinite(amount) || amount <= 0) {
        sendJson(res, 400, { ok: false, error: "Invalid amount_raw" });
        return;
      }

      const guild = resolveTargetGuild(ctx);
      if (!guild) {
        sendJson(res, 503, { ok: false, error: "Bot belum siap / guild tidak ditemukan" });
        return;
      }

      const donationId =
        payload.id?.trim() || `saweria-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      const result = await processDonation({
        guild,
        ctx,
        donationId,
        donorName: payload.donator_name?.trim() || "Donatur Saweria",
        amount,
        message: payload.message ?? "",
        source: "saweria",
        createdAt: payload.created_at,
      });

      sendJson(res, 200, {
        ok: true,
        duplicate: Boolean(result.duplicate),
        announced: result.announced,
      });
    } catch (error) {
      ctx.logger.error("Error saat memproses webhook Saweria", error);
      sendJson(res, 400, { ok: false, error: "Bad request" });
    }
  }
}
