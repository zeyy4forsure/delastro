import path from "node:path";
import {
  type Canvas,
  createCanvas,
  type Image,
  loadImage,
  type SKRSContext2D,
} from "@napi-rs/canvas";
import { request } from "undici";
import { createResilientRestAgent } from "../../core/network.js";

export type BannerPunishmentAction = "ban" | "kick";

export interface PunishmentBannerInput {
  readonly action: BannerPunishmentAction;
  readonly username: string;
  readonly avatarUrl?: string;
  readonly caseId: number;
}

const BANNER_WIDTH = 880;
const BANNER_HEIGHT = 272;
const AVATAR_CX = 160;
const AVATAR_CY = BANNER_HEIGHT / 2;
const AVATAR_R = 70;
const ORBIT_RX = 120;
const ORBIT_RY = 36;
const ORBIT_ROT = -0.32;
const ORBIT_FRONT_X = 20;
const ORBIT_FRONT_W = 285;
const TEXT_X = 324;
const TEXT_MAX_W = BANNER_WIDTH - TEXT_X - 36;

const BG_ASSET_PATH = path.resolve(
  process.cwd(),
  "assets",
  "welcome-banner-bg.jpg",
);
const FONT_STACK = "'Montserrat', 'Segoe UI', 'Arial', sans-serif";

const AVATAR_CACHE_TTL_MS = 5 * 60_000;
const AVATAR_CACHE_MAX_ENTRIES = 32;

interface ActionPalette {
  readonly heroText: string;
  readonly sublineText: string;
  readonly glowInner: string;
  readonly glowMid: string;
  readonly ringColor: string;
  readonly orbitColor: string;
  readonly titleGradEnd: string;
  readonly dotColor: string;
  readonly borderTint: string;
  readonly starColor: string;
}

const PALETTES: Record<BannerPunishmentAction, ActionPalette> = {
  ban: {
    heroText: "BANNED",
    sublineText: "DELASTRO MODERATION • PERMANENT BAN",
    glowInner: "rgba(220, 38, 38, 0.34)",
    glowMid: "rgba(159, 18, 57, 0.18)",
    ringColor: "#f43f5e",
    orbitColor: "rgba(253, 164, 175, 0.68)",
    titleGradEnd: "#fda4af",
    dotColor: "#ef4444",
    borderTint: "rgba(244, 63, 94, 0.42)",
    starColor: "#fecdd3",
  },
  kick: {
    heroText: "KICKED",
    sublineText: "DELASTRO MODERATION • REMOVED FROM SERVER",
    glowInner: "rgba(249, 115, 22, 0.30)",
    glowMid: "rgba(244, 63, 94, 0.16)",
    ringColor: "#fb923c",
    orbitColor: "rgba(254, 215, 170, 0.66)",
    titleGradEnd: "#fed7aa",
    dotColor: "#fb923c",
    borderTint: "rgba(251, 146, 60, 0.42)",
    starColor: "#ffedd5",
  },
};

interface CachedTemplate {
  readonly base: Canvas;
  readonly orbitFront: Canvas;
}

interface CachedAvatarEntry {
  image: Image;
  expiresAt: number;
}

const templateCache = new Map<BannerPunishmentAction, CachedTemplate>();
const avatarCache = new Map<string, CachedAvatarEntry>();
let prewarmPromise: Promise<void> | null = null;
let sharedCdnAgent = createResilientRestAgent();

function drawRoundedRectPath(
  ctx: SKRSContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawImageCover(
  ctx: SKRSContext2D,
  img: Image,
  x: number,
  y: number,
  w: number,
  h: number,
  focusX = 0.5,
  focusY = 0.5,
): void {
  const imgRatio = img.width / img.height;
  const targetRatio = w / h;

  let drawW: number;
  let drawH: number;
  let offsetX: number;
  let offsetY: number;

  if (imgRatio > targetRatio) {
    drawH = h;
    drawW = h * imgRatio;
    offsetX = x - (drawW - w) * focusX;
    offsetY = y;
  } else {
    drawW = w;
    drawH = w / imgRatio;
    offsetX = x;
    offsetY = y - (drawH - h) * focusY;
  }

  ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
}

function drawTrackedText(
  ctx: SKRSContext2D,
  text: string,
  x: number,
  y: number,
  letterSpacing: number,
): void {
  let cursorX = x;
  for (const char of text) {
    ctx.fillText(char, cursorX, y);
    cursorX += ctx.measureText(char).width + letterSpacing;
  }
}

function measureTrackedText(
  ctx: SKRSContext2D,
  text: string,
  letterSpacing: number,
): number {
  if (text.length === 0) return 0;
  let total = 0;
  for (let i = 0; i < text.length; i++) {
    total += ctx.measureText(text[i]!).width;
    if (i < text.length - 1) total += letterSpacing;
  }
  return total;
}

function drawFourPointStar(
  ctx: SKRSContext2D,
  x: number,
  y: number,
  size: number,
  color: string,
  glowBlur = 12,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = glowBlur;
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.quadraticCurveTo(0, 0, size, 0);
  ctx.quadraticCurveTo(0, 0, 0, size);
  ctx.quadraticCurveTo(0, 0, -size, 0);
  ctx.quadraticCurveTo(0, 0, 0, -size);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawBadgePill(
  ctx: SKRSContext2D,
  label: string,
  dotColor: string,
  borderColor: string,
): void {
  ctx.save();
  ctx.font = `700 12px ${FONT_STACK}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";

  const tracking = 2.0;
  const textW = measureTrackedText(ctx, label, tracking);
  const dotR = 3.4;
  const dotGap = 9;
  const padLeft = 14;
  const padRight = 16;
  const pillH = 30;
  const pillW = padLeft + dotR * 2 + dotGap + textW + padRight;
  const pillX = BANNER_WIDTH - pillW - 24;
  const pillY = 20;
  const midY = pillY + pillH / 2;

  drawRoundedRectPath(ctx, pillX, pillY, pillW, pillH, pillH / 2);
  ctx.fillStyle = "rgba(22, 8, 16, 0.78)";
  ctx.fill();
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  const dotX = pillX + padLeft + dotR;
  ctx.save();
  ctx.beginPath();
  ctx.arc(dotX, midY, dotR, 0, Math.PI * 2);
  ctx.fillStyle = dotColor;
  ctx.shadowColor = dotColor;
  ctx.shadowBlur = 10;
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = "rgba(255, 241, 242, 0.96)";
  drawTrackedText(ctx, label, dotX + dotR + dotGap, midY + 0.5, tracking);
  ctx.restore();
}

function buildTemplate(
  bgImg: Image,
  action: BannerPunishmentAction,
): CachedTemplate {
  const palette = PALETTES[action];
  const base = createCanvas(BANNER_WIDTH, BANNER_HEIGHT);
  const ctx = base.getContext("2d");

  // Rounded outer clip
  drawRoundedRectPath(ctx, 0, 0, BANNER_WIDTH, BANNER_HEIGHT, 24);
  ctx.clip();

  // Cosmic background
  drawImageCover(ctx, bgImg, 0, 0, BANNER_WIDTH, BANNER_HEIGHT, 0.5, 0.48);

  // Dark moderation scrim
  const scrim = ctx.createLinearGradient(0, 0, BANNER_WIDTH, 0);
  scrim.addColorStop(0, "rgba(14, 6, 14, 0.62)");
  scrim.addColorStop(0.5, "rgba(24, 6, 16, 0.48)");
  scrim.addColorStop(1, "rgba(10, 5, 14, 0.72)");
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, BANNER_WIDTH, BANNER_HEIGHT);

  // Crimson / coral nebula radial glow
  const glow = ctx.createRadialGradient(
    AVATAR_CX + 70,
    AVATAR_CY,
    24,
    AVATAR_CX + 70,
    AVATAR_CY,
    410,
  );
  glow.addColorStop(0, palette.glowInner);
  glow.addColorStop(0.55, palette.glowMid);
  glow.addColorStop(1, "rgba(4, 4, 12, 0.65)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, BANNER_WIDTH, BANNER_HEIGHT);

  // Back half of planetary orbit around avatar
  ctx.save();
  ctx.translate(AVATAR_CX, AVATAR_CY);
  ctx.rotate(ORBIT_ROT);
  ctx.beginPath();
  ctx.ellipse(0, 0, ORBIT_RX, ORBIT_RY, 0, Math.PI, Math.PI * 2);
  ctx.strokeStyle = palette.orbitColor;
  ctx.lineWidth = 2.4;
  ctx.shadowColor = palette.ringColor;
  ctx.shadowBlur = 12;
  ctx.stroke();
  ctx.restore();

  // Avatar outer glow halo
  const halo = ctx.createRadialGradient(
    AVATAR_CX,
    AVATAR_CY,
    AVATAR_R - 4,
    AVATAR_CX,
    AVATAR_CY,
    AVATAR_R + 28,
  );
  halo.addColorStop(0, palette.glowInner);
  halo.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(AVATAR_CX, AVATAR_CY, AVATAR_R + 28, 0, Math.PI * 2);
  ctx.fill();

  // Subtle decorative stars
  drawFourPointStar(ctx, 792, 224, 9, palette.starColor, 14);
  drawFourPointStar(ctx, 824, 198, 5, "#ffffff", 10);
  drawFourPointStar(ctx, 294, 52, 6, palette.starColor, 10);
  drawFourPointStar(ctx, 52, 222, 5, "#ffffff", 8);

  // Static eyebrow subline
  ctx.save();
  ctx.font = `700 12px ${FONT_STACK}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(255, 228, 230, 0.72)";
  drawTrackedText(ctx, palette.sublineText, TEXT_X, 74, 2.2);
  ctx.restore();

  // Static Hero Title (BANNED / KICKED)
  ctx.save();
  ctx.font = `900 62px ${FONT_STACK}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const titleGrad = ctx.createLinearGradient(TEXT_X, 95, TEXT_X, 175);
  titleGrad.addColorStop(0, "#ffffff");
  titleGrad.addColorStop(1, palette.titleGradEnd);
  ctx.fillStyle = titleGrad;
  ctx.shadowColor = palette.ringColor;
  ctx.shadowBlur = 24;
  drawTrackedText(ctx, palette.heroText, TEXT_X, 132, 4.5);
  ctx.restore();

  // Subtle accent divider bar under hero title
  const barGrad = ctx.createLinearGradient(TEXT_X, 0, TEXT_X + 260, 0);
  barGrad.addColorStop(0, palette.ringColor);
  barGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = barGrad;
  drawRoundedRectPath(ctx, TEXT_X, 172, 260, 3, 2);
  ctx.fill();

  // Subtle inner frame border
  drawRoundedRectPath(ctx, 1, 1, BANNER_WIDTH - 2, BANNER_HEIGHT - 2, 23);
  ctx.strokeStyle = palette.borderTint;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Front half of orbit ring (drawn AFTER avatar)
  const orbitFront = createCanvas(ORBIT_FRONT_W, BANNER_HEIGHT);
  const fctx = orbitFront.getContext("2d");
  fctx.save();
  fctx.translate(AVATAR_CX - ORBIT_FRONT_X, AVATAR_CY);
  fctx.rotate(ORBIT_ROT);
  fctx.beginPath();
  fctx.ellipse(0, 0, ORBIT_RX, ORBIT_RY, 0, 0, Math.PI);
  fctx.strokeStyle = palette.orbitColor;
  fctx.lineWidth = 2.6;
  fctx.shadowColor = palette.ringColor;
  fctx.shadowBlur = 12;
  fctx.stroke();

  // Tiny orbiting moon dot on front arc
  const dotAngle = 0.65;
  const mx = Math.cos(dotAngle) * ORBIT_RX;
  const my = Math.sin(dotAngle) * ORBIT_RY;
  fctx.beginPath();
  fctx.arc(mx, my, 4.2, 0, Math.PI * 2);
  fctx.fillStyle = "#ffffff";
  fctx.shadowColor = palette.ringColor;
  fctx.shadowBlur = 12;
  fctx.fill();
  fctx.restore();

  return { base, orbitFront };
}

export async function prewarmModerationBanners(): Promise<void> {
  if (templateCache.size === 2) return;
  if (prewarmPromise) return prewarmPromise;

  prewarmPromise = (async () => {
    const bgImg = await loadImage(BG_ASSET_PATH);
    templateCache.set("ban", buildTemplate(bgImg, "ban"));
    templateCache.set("kick", buildTemplate(bgImg, "kick"));
  })();

  try {
    await prewarmPromise;
  } finally {
    prewarmPromise = null;
  }
}

async function fetchAvatar(url: string): Promise<Image | null> {
  const now = Date.now();
  const cached = avatarCache.get(url);
  if (cached && cached.expiresAt > now) {
    return cached.image;
  }

  try {
    const res = await request(url, {
      dispatcher: sharedCdnAgent,
      headersTimeout: 5_000,
      bodyTimeout: 5_000,
    });
    if (res.statusCode < 200 || res.statusCode >= 300) {
      await res.body.dump();
      return null;
    }

    const image = await loadImage(Buffer.from(await res.body.arrayBuffer()));
    if (avatarCache.size >= AVATAR_CACHE_MAX_ENTRIES) {
      const oldestKey = avatarCache.keys().next().value;
      if (oldestKey) avatarCache.delete(oldestKey);
    }
    avatarCache.set(url, { image, expiresAt: now + AVATAR_CACHE_TTL_MS });
    return image;
  } catch {
    return null;
  }
}

function fitUsernameText(
  ctx: SKRSContext2D,
  rawName: string,
  maxWidth: number,
): { text: string; fontSize: number } {
  const clean = rawName.startsWith("@") ? rawName : `@${rawName}`;

  for (const fontSize of [28, 25, 22, 19]) {
    ctx.font = `700 ${fontSize}px ${FONT_STACK}`;
    if (ctx.measureText(clean).width <= maxWidth) {
      return { text: clean, fontSize };
    }
  }

  ctx.font = `700 19px ${FONT_STACK}`;
  let truncated = clean;
  while (
    truncated.length > 4 &&
    ctx.measureText(`${truncated}…`).width > maxWidth
  ) {
    truncated = truncated.slice(0, -1);
  }
  return { text: `${truncated}…`, fontSize: 19 };
}

export async function renderPunishmentBanner(
  input: PunishmentBannerInput,
): Promise<Buffer> {
  await prewarmModerationBanners();
  const template = templateCache.get(input.action);
  if (!template) {
    throw new Error(`Template banner "${input.action}" belum tersedia.`);
  }

  const palette = PALETTES[input.action];
  const avatarImg = input.avatarUrl ? await fetchAvatar(input.avatarUrl) : null;

  const canvas = createCanvas(BANNER_WIDTH, BANNER_HEIGHT);
  const ctx = canvas.getContext("2d");

  // 1. Pre-rendered base layer
  ctx.drawImage(template.base, 0, 0);

  // 2. Circular avatar (or cosmic monogram fallback)
  ctx.save();
  ctx.beginPath();
  ctx.arc(AVATAR_CX, AVATAR_CY, AVATAR_R, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();

  if (avatarImg) {
    drawImageCover(
      ctx,
      avatarImg,
      AVATAR_CX - AVATAR_R,
      AVATAR_CY - AVATAR_R,
      AVATAR_R * 2,
      AVATAR_R * 2,
    );
    // Subtle dark crimson/coral tint over avatar for dramatic look
    ctx.fillStyle =
      input.action === "ban"
        ? "rgba(220, 38, 38, 0.14)"
        : "rgba(249, 115, 22, 0.12)";
    ctx.fillRect(
      AVATAR_CX - AVATAR_R,
      AVATAR_CY - AVATAR_R,
      AVATAR_R * 2,
      AVATAR_R * 2,
    );
  } else {
    ctx.fillStyle = "#1f1022";
    ctx.fillRect(
      AVATAR_CX - AVATAR_R,
      AVATAR_CY - AVATAR_R,
      AVATAR_R * 2,
      AVATAR_R * 2,
    );
    const initial = (input.username.replace(/^@/, "")[0] ?? "?").toUpperCase();
    ctx.font = `800 54px ${FONT_STACK}`;
    ctx.fillStyle = palette.titleGradEnd;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(initial, AVATAR_CX, AVATAR_CY + 2);
  }
  ctx.restore();

  // Avatar glowing ring border
  ctx.save();
  ctx.beginPath();
  ctx.arc(AVATAR_CX, AVATAR_CY, AVATAR_R, 0, Math.PI * 2);
  ctx.strokeStyle = palette.ringColor;
  ctx.lineWidth = 3.5;
  ctx.shadowColor = palette.ringColor;
  ctx.shadowBlur = 16;
  ctx.stroke();
  ctx.restore();

  // 3. Front orbit ring overlapping avatar
  ctx.drawImage(template.orbitFront, ORBIT_FRONT_X, 0);

  // 4. Target username (auto-sized)
  ctx.save();
  const { text: displayUsername, fontSize } = fitUsernameText(
    ctx,
    input.username,
    TEXT_MAX_W,
  );
  ctx.font = `700 ${fontSize}px ${FONT_STACK}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(255, 245, 247, 0.96)";
  ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
  ctx.shadowBlur = 10;
  ctx.fillText(displayUsername, TEXT_X, 206);
  ctx.restore();

  // 5. Case badge pill (top right)
  drawBadgePill(
    ctx,
    `CASE #${input.caseId}`,
    palette.dotColor,
    palette.borderTint,
  );

  return canvas.toBuffer("image/png");
}

export async function closeModerationBannerResources(): Promise<void> {
  const prev = sharedCdnAgent;
  sharedCdnAgent = createResilientRestAgent();
  await prev.close().catch(() => {});
}
