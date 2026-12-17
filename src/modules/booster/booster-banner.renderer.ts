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

const BG_ASSET_PATH = path.resolve(
  process.cwd(),
  "assets",
  "welcome-banner-bg.jpg",
);
const FONT_STACK = "'Montserrat', 'Segoe UI', 'Arial', sans-serif";

const AVATAR_CACHE_TTL_MS = 5 * 60_000;
const AVATAR_CACHE_MAX_ENTRIES = 32;

export interface BoostAnnouncementBannerInput {
  username: string;
  avatarUrl: string;
  boostCount: number;
  boostTier: number;
}

interface AnnounceTemplate {
  readonly base: Canvas;
  readonly orbitFront: Canvas;
}

interface CachedAvatarEntry {
  image: Image;
  expiresAt: number;
}

let cachedCosmicBg: Canvas | null = null;
let cachedBoosterBanner: Buffer | null = null;
let cachedAnnounceTemplate: AnnounceTemplate | null = null;
let prewarmPromise: Promise<void> | null = null;
const avatarCache = new Map<string, CachedAvatarEntry>();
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
  color = "#ffffff",
  glowBlur = 14,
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
): void {
  ctx.save();
  ctx.font = `700 12px ${FONT_STACK}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";

  const tracking = 2.0;
  const textW = measureTrackedText(ctx, label, tracking);
  const dotR = 3.2;
  const dotGap = 9;
  const padLeft = 14;
  const padRight = 16;
  const pillH = 30;
  const pillW = padLeft + dotR * 2 + dotGap + textW + padRight;
  const pillX = BANNER_WIDTH - pillW - 24;
  const pillY = 20;
  const midY = pillY + pillH / 2;

  drawRoundedRectPath(ctx, pillX, pillY, pillW, pillH, pillH / 2);
  ctx.fillStyle = "rgba(24, 10, 28, 0.74)";
  ctx.fill();
  ctx.strokeStyle = "rgba(249, 168, 212, 0.4)";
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

  ctx.fillStyle = "rgba(255, 241, 247, 0.96)";
  drawTrackedText(ctx, label, dotX + dotR + dotGap, midY + 0.5, tracking);
  ctx.restore();
}

async function getNitroCosmicBg(): Promise<Canvas> {
  if (cachedCosmicBg) return cachedCosmicBg;

  const bgImg = await loadImage(BG_ASSET_PATH);
  const canvas = createCanvas(BANNER_WIDTH, BANNER_HEIGHT);
  const ctx = canvas.getContext("2d");

  drawImageCover(ctx, bgImg, 0, 0, BANNER_WIDTH, BANNER_HEIGHT, 0.5, 0.48);

  const scrim = ctx.createLinearGradient(0, 0, BANNER_WIDTH, 0);
  scrim.addColorStop(0, "rgba(12, 7, 22, 0.52)");
  scrim.addColorStop(0.5, "rgba(20, 8, 32, 0.36)");
  scrim.addColorStop(1, "rgba(12, 7, 22, 0.6)");
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, BANNER_WIDTH, BANNER_HEIGHT);

  const glow = ctx.createRadialGradient(
    BANNER_WIDTH * 0.52,
    BANNER_HEIGHT * 0.5,
    24,
    BANNER_WIDTH * 0.52,
    BANNER_HEIGHT * 0.5,
    370,
  );
  glow.addColorStop(0, "rgba(244, 114, 182, 0.26)");
  glow.addColorStop(0.55, "rgba(168, 85, 247, 0.14)");
  glow.addColorStop(1, "rgba(4, 5, 14, 0.6)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, BANNER_WIDTH, BANNER_HEIGHT);

  cachedCosmicBg = canvas;
  return canvas;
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

async function buildBoosterPanelBanner(): Promise<Buffer> {
  const bg = await getNitroCosmicBg();
  const canvas = createCanvas(BANNER_WIDTH, BANNER_HEIGHT);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(bg, 0, 0);

  ctx.save();
  ctx.translate(BANNER_WIDTH / 2, BANNER_HEIGHT / 2 + 4);
  ctx.rotate(-0.1);
  ctx.beginPath();
  ctx.ellipse(0, 0, 345, 84, 0, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(249, 168, 212, 0.26)";
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.rotate(0.2);
  ctx.beginPath();
  ctx.ellipse(0, 0, 388, 96, 0, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(216, 180, 254, 0.16)";
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();

  const title = "DELASTRO";
  const tracking = 6;
  ctx.save();
  ctx.font = `900 84px ${FONT_STACK}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  const titleW = measureTrackedText(ctx, title, tracking);
  const titleX = (BANNER_WIDTH - titleW) / 2;
  const titleY = 152;

  const grad = ctx.createLinearGradient(titleX, 82, titleX + titleW, titleY);
  grad.addColorStop(0, "#ffffff");
  grad.addColorStop(0.32, "#fce7f3");
  grad.addColorStop(0.66, "#f472b6");
  grad.addColorStop(1, "#c084fc");

  ctx.fillStyle = grad;
  ctx.shadowColor = "rgba(244, 114, 182, 0.68)";
  ctx.shadowBlur = 26;
  drawTrackedText(ctx, title, titleX, titleY, tracking);

  ctx.shadowColor = "rgba(255, 255, 255, 0.28)";
  ctx.shadowBlur = 5;
  drawTrackedText(ctx, title, titleX, titleY, tracking);
  ctx.restore();

  drawFourPointStar(ctx, titleX + titleW + 18, 86, 22, "#ffffff", 18);
  drawFourPointStar(ctx, titleX + titleW + 44, 114, 9, "#f9a8d4", 10);
  drawFourPointStar(ctx, titleX - 28, 134, 11, "#e9d5ff", 10);

  const divW = 240;
  const divX = (BANNER_WIDTH - divW) / 2;
  const divGrad = ctx.createLinearGradient(divX, 174, divX + divW, 174);
  divGrad.addColorStop(0, "rgba(249, 168, 212, 0)");
  divGrad.addColorStop(0.5, "rgba(252, 231, 243, 0.72)");
  divGrad.addColorStop(1, "rgba(249, 168, 212, 0)");
  ctx.fillStyle = divGrad;
  ctx.fillRect(divX, 173, divW, 1.6);

  const subtitle = "SERVER BOOSTER  •  CUSTOM ROLE";
  ctx.save();
  ctx.font = `600 14.5px ${FONT_STACK}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  const subTracking = 4.2;
  const subW = measureTrackedText(ctx, subtitle, subTracking);
  ctx.fillStyle = "rgba(255, 241, 247, 0.94)";
  ctx.shadowColor = "rgba(244, 114, 182, 0.52)";
  ctx.shadowBlur = 10;
  drawTrackedText(ctx, subtitle, (BANNER_WIDTH - subW) / 2, 206, subTracking);
  ctx.restore();

  drawBadgePill(ctx, "BOOSTER PERKS", "#f472b6");

  ctx.strokeStyle = "rgba(249, 168, 212, 0.28)";
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, BANNER_WIDTH - 2, BANNER_HEIGHT - 2);

  return canvas.toBuffer("image/png");
}

async function buildAnnounceTemplate(): Promise<AnnounceTemplate> {
  const bg = await getNitroCosmicBg();
  const base = createCanvas(BANNER_WIDTH, BANNER_HEIGHT);
  const ctx = base.getContext("2d");
  ctx.drawImage(bg, 0, 0);

  // Soft nitro-pink halo behind avatar
  const halo = ctx.createRadialGradient(
    AVATAR_CX,
    AVATAR_CY,
    AVATAR_R * 0.6,
    AVATAR_CX,
    AVATAR_CY,
    AVATAR_R * 1.7,
  );
  halo.addColorStop(0, "rgba(244, 114, 182, 0.34)");
  halo.addColorStop(0.6, "rgba(192, 132, 252, 0.14)");
  halo.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(AVATAR_CX, AVATAR_CY, AVATAR_R * 1.7, 0, Math.PI * 2);
  ctx.fill();

  // Back orbit arc
  ctx.save();
  ctx.translate(AVATAR_CX, AVATAR_CY);
  ctx.rotate(ORBIT_ROT);
  ctx.beginPath();
  ctx.ellipse(0, 0, ORBIT_RX, ORBIT_RY, 0, Math.PI, Math.PI * 2);
  ctx.strokeStyle = "rgba(249, 168, 212, 0.38)";
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.restore();

  // Static tracked header
  ctx.save();
  ctx.font = `600 14px ${FONT_STACK}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "rgba(252, 231, 243, 0.9)";
  drawTrackedText(ctx, "DELASTRO  •  SERVER BOOST", TEXT_X + 2, 92, 3.4);
  ctx.restore();

  // Hero "NEW BOOST!"
  const hero = "NEW BOOST!";
  const heroTracking = 3.5;
  ctx.save();
  ctx.font = `900 66px ${FONT_STACK}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  const heroW = measureTrackedText(ctx, hero, heroTracking);
  const heroY = 160;

  const heroGrad = ctx.createLinearGradient(TEXT_X, 100, TEXT_X + heroW, heroY);
  heroGrad.addColorStop(0, "#ffffff");
  heroGrad.addColorStop(0.35, "#fbcfe8");
  heroGrad.addColorStop(0.7, "#f472b6");
  heroGrad.addColorStop(1, "#c084fc");

  ctx.fillStyle = heroGrad;
  ctx.shadowColor = "rgba(244, 114, 182, 0.7)";
  ctx.shadowBlur = 22;
  drawTrackedText(ctx, hero, TEXT_X, heroY, heroTracking);

  ctx.shadowColor = "rgba(255, 255, 255, 0.25)";
  ctx.shadowBlur = 4;
  drawTrackedText(ctx, hero, TEXT_X, heroY, heroTracking);
  ctx.restore();

  drawFourPointStar(ctx, TEXT_X + heroW + 16, 108, 13, "#ffffff", 14);
  drawFourPointStar(ctx, TEXT_X + heroW + 32, 130, 7, "#f9a8d4", 8);

  // Divider hairline
  const divGrad = ctx.createLinearGradient(TEXT_X + 2, 178, TEXT_X + 200, 178);
  divGrad.addColorStop(0, "#f472b6");
  divGrad.addColorStop(0.6, "rgba(192, 132, 252, 0.5)");
  divGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = divGrad;
  ctx.fillRect(TEXT_X + 2, 177, 200, 1.5);

  // Outer border
  ctx.strokeStyle = "rgba(249, 168, 212, 0.28)";
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, BANNER_WIDTH - 2, BANNER_HEIGHT - 2);

  // Front orbit overlay
  const orbitFront = createCanvas(ORBIT_FRONT_W, BANNER_HEIGHT);
  const fctx = orbitFront.getContext("2d");

  const ringGrad = fctx.createLinearGradient(
    AVATAR_CX - ORBIT_FRONT_X - AVATAR_R,
    AVATAR_CY - AVATAR_R,
    AVATAR_CX - ORBIT_FRONT_X + AVATAR_R,
    AVATAR_CY + AVATAR_R,
  );
  ringGrad.addColorStop(0, "#fff1f7");
  ringGrad.addColorStop(0.5, "#f472b6");
  ringGrad.addColorStop(1, "#c084fc");

  fctx.save();
  fctx.beginPath();
  fctx.arc(AVATAR_CX - ORBIT_FRONT_X, AVATAR_CY, AVATAR_R + 2, 0, Math.PI * 2);
  fctx.strokeStyle = ringGrad;
  fctx.lineWidth = 4;
  fctx.shadowColor = "#f472b6";
  fctx.shadowBlur = 14;
  fctx.stroke();
  fctx.restore();

  fctx.save();
  fctx.translate(AVATAR_CX - ORBIT_FRONT_X, AVATAR_CY);
  fctx.rotate(ORBIT_ROT);
  fctx.beginPath();
  fctx.ellipse(0, 0, ORBIT_RX, ORBIT_RY, 0, 0, Math.PI);
  fctx.strokeStyle = "rgba(252, 231, 243, 0.62)";
  fctx.lineWidth = 1.8;
  fctx.stroke();
  fctx.restore();

  drawFourPointStar(
    fctx,
    AVATAR_CX - ORBIT_FRONT_X + 104,
    AVATAR_CY - 36,
    9.5,
    "#ffffff",
    10,
  );
  drawFourPointStar(
    fctx,
    AVATAR_CX - ORBIT_FRONT_X - 106,
    AVATAR_CY + 36,
    7.5,
    "#f472b6",
    8,
  );

  return { base, orbitFront };
}

export async function renderBoosterBanner(): Promise<Buffer> {
  if (!cachedBoosterBanner) {
    cachedBoosterBanner = await buildBoosterPanelBanner();
  }
  return cachedBoosterBanner;
}

export async function renderBoostAnnouncementBanner(
  input: BoostAnnouncementBannerInput,
): Promise<Buffer> {
  const [template, avatarImg] = await Promise.all([
    cachedAnnounceTemplate
      ? Promise.resolve(cachedAnnounceTemplate)
      : buildAnnounceTemplate().then((t) => {
          cachedAnnounceTemplate = t;
          return t;
        }),
    fetchAvatar(input.avatarUrl),
  ]);

  const canvas = createCanvas(BANNER_WIDTH, BANNER_HEIGHT);
  const ctx = canvas.getContext("2d");

  ctx.drawImage(template.base, 0, 0);

  // Circular booster avatar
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
  } else {
    const fb = ctx.createLinearGradient(
      AVATAR_CX - AVATAR_R,
      AVATAR_CY - AVATAR_R,
      AVATAR_CX + AVATAR_R,
      AVATAR_CY + AVATAR_R,
    );
    fb.addColorStop(0, "#831843");
    fb.addColorStop(1, "#3b0764");
    ctx.fillStyle = fb;
    ctx.fillRect(
      AVATAR_CX - AVATAR_R,
      AVATAR_CY - AVATAR_R,
      AVATAR_R * 2,
      AVATAR_R * 2,
    );
    ctx.fillStyle = "#fff1f7";
    ctx.font = `800 58px ${FONT_STACK}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(
      (input.username[0] || "D").toUpperCase(),
      AVATAR_CX,
      AVATAR_CY + 3,
    );
  }
  ctx.restore();

  ctx.drawImage(template.orbitFront, ORBIT_FRONT_X, 0);

  // Top-right badge pill: LEVEL X • N BOOSTS
  const pillLabel = `LEVEL ${input.boostTier}  •  ${input.boostCount} BOOSTS`;
  drawBadgePill(ctx, pillLabel, "#f472b6");

  // Dynamic "thank you, @username" (auto-fit)
  ctx.save();
  const maxSubW = BANNER_WIDTH - TEXT_X - 28;
  const prefix = "thank you, ";
  let handle = `@${input.username}`;
  let fontSize = 20;
  let prefixW = 0;

  while (fontSize >= 14) {
    ctx.font = `500 ${fontSize}px ${FONT_STACK}`;
    prefixW = ctx.measureText(prefix).width;
    ctx.font = `700 ${fontSize}px ${FONT_STACK}`;
    if (prefixW + ctx.measureText(handle).width <= maxSubW) break;
    fontSize -= 1;
  }

  ctx.font = `500 ${fontSize}px ${FONT_STACK}`;
  ctx.fillStyle = "rgba(251, 207, 232, 0.9)";
  ctx.fillText(prefix, TEXT_X + 2, 212);

  ctx.font = `700 ${fontSize}px ${FONT_STACK}`;
  ctx.fillStyle = "#ffffff";
  ctx.shadowColor = "#f472b6";
  ctx.shadowBlur = 10;
  ctx.fillText(handle, TEXT_X + 2 + prefixW, 212);
  ctx.restore();

  return canvas.toBuffer("image/png");
}

export async function prewarmBoosterBanner(): Promise<void> {
  if (!prewarmPromise) {
    prewarmPromise = (async () => {
      cachedBoosterBanner = await buildBoosterPanelBanner();
      cachedAnnounceTemplate = await buildAnnounceTemplate();
    })().catch((err) => {
      prewarmPromise = null;
      throw err;
    });
  }
  await prewarmPromise;
}

export async function closeBoosterBannerResources(): Promise<void> {
  avatarCache.clear();
  await sharedCdnAgent.close().catch(() => {});
  sharedCdnAgent = createResilientRestAgent();
}
