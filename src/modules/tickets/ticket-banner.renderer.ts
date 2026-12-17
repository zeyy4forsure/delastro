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
import {
  TICKET_CATEGORIES,
  type TicketCategoryId,
  type TicketCategoryMeta,
} from "./ticket.constants.js";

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

export interface TicketChannelBannerInput {
  ticketNumber: number;
  category: TicketCategoryMeta;
  username: string;
  avatarUrl: string;
}

interface CategoryBannerTemplate {
  readonly base: Canvas;
  readonly orbitFront: Canvas;
}

interface CachedAvatarEntry {
  image: Image;
  expiresAt: number;
}

let cachedBgCanvas: Canvas | null = null;
let cachedPanelBanner: Buffer | null = null;
const cachedCategoryTemplates = new Map<
  TicketCategoryId,
  CategoryBannerTemplate
>();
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

async function getCosmicBase(): Promise<Canvas> {
  if (cachedBgCanvas) return cachedBgCanvas;

  const bgImg = await loadImage(BG_ASSET_PATH);
  const canvas = createCanvas(BANNER_WIDTH, BANNER_HEIGHT);
  const ctx = canvas.getContext("2d");

  drawImageCover(ctx, bgImg, 0, 0, BANNER_WIDTH, BANNER_HEIGHT, 0.5, 0.48);

  const scrim = ctx.createLinearGradient(0, 0, BANNER_WIDTH, 0);
  scrim.addColorStop(0, "rgba(7, 9, 20, 0.5)");
  scrim.addColorStop(0.5, "rgba(10, 12, 26, 0.36)");
  scrim.addColorStop(1, "rgba(7, 8, 20, 0.6)");
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, BANNER_WIDTH, BANNER_HEIGHT);

  const vignette = ctx.createRadialGradient(
    BANNER_WIDTH * 0.5,
    BANNER_HEIGHT * 0.5,
    BANNER_HEIGHT * 0.25,
    BANNER_WIDTH * 0.5,
    BANNER_HEIGHT * 0.5,
    BANNER_WIDTH * 0.66,
  );
  vignette.addColorStop(0, "rgba(130, 150, 255, 0.05)");
  vignette.addColorStop(1, "rgba(4, 5, 14, 0.62)");
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, BANNER_WIDTH, BANNER_HEIGHT);

  cachedBgCanvas = canvas;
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
  ctx.fillStyle = "rgba(10, 13, 28, 0.72)";
  ctx.fill();
  ctx.strokeStyle = "rgba(215, 225, 255, 0.34)";
  ctx.lineWidth = 1.2;
  ctx.stroke();

  const dotX = pillX + padLeft + dotR;
  ctx.save();
  ctx.beginPath();
  ctx.arc(dotX, midY, dotR, 0, Math.PI * 2);
  ctx.fillStyle = dotColor;
  ctx.shadowColor = dotColor;
  ctx.shadowBlur = 9;
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = "rgba(240, 245, 255, 0.95)";
  drawTrackedText(ctx, label, dotX + dotR + dotGap, midY + 0.5, tracking);
  ctx.restore();
}

/**
 * Pre-renders static template (base + front orbit overlay) for a single category.
 */
async function buildCategoryTemplate(
  category: TicketCategoryMeta,
): Promise<CategoryBannerTemplate> {
  const cosmicBase = await getCosmicBase();
  const base = createCanvas(BANNER_WIDTH, BANNER_HEIGHT);
  const ctx = base.getContext("2d");
  ctx.drawImage(cosmicBase, 0, 0);

  // Category-tinted cosmic nebula wash
  const accentWash = ctx.createRadialGradient(
    BANNER_WIDTH * 0.62,
    BANNER_HEIGHT * 0.52,
    24,
    BANNER_WIDTH * 0.62,
    BANNER_HEIGHT * 0.52,
    380,
  );
  accentWash.addColorStop(0, category.bannerGlowRgba);
  accentWash.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = accentWash;
  ctx.fillRect(0, 0, BANNER_WIDTH, BANNER_HEIGHT);

  // Soft category halo behind avatar
  const halo = ctx.createRadialGradient(
    AVATAR_CX,
    AVATAR_CY,
    AVATAR_R * 0.6,
    AVATAR_CX,
    AVATAR_CY,
    AVATAR_R * 1.65,
  );
  halo.addColorStop(0, category.bannerGlowRgba);
  halo.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(AVATAR_CX, AVATAR_CY, AVATAR_R * 1.65, 0, Math.PI * 2);
  ctx.fill();

  // Back orbit arc
  ctx.save();
  ctx.translate(AVATAR_CX, AVATAR_CY);
  ctx.rotate(ORBIT_ROT);
  ctx.beginPath();
  ctx.ellipse(0, 0, ORBIT_RX, ORBIT_RY, 0, Math.PI, Math.PI * 2);
  ctx.strokeStyle = "rgba(215, 225, 255, 0.34)";
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.restore();

  // Static tracked subtitle
  const maxW = BANNER_WIDTH - TEXT_X - 28;
  ctx.save();
  ctx.font = `600 14px ${FONT_STACK}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "rgba(226, 232, 255, 0.85)";
  drawTrackedText(ctx, "DELASTRO  •  LAYANAN TIKET", TEXT_X + 2, 92, 3.2);
  ctx.restore();

  // Hero category title (pre-rendered with glow & gradient!)
  ctx.save();
  let heroSize = 68;
  const heroTracking = 3.5;
  ctx.font = `900 ${heroSize}px ${FONT_STACK}`;
  while (
    measureTrackedText(ctx, category.bannerTitle, heroTracking) > maxW &&
    heroSize > 44
  ) {
    heroSize -= 2;
    ctx.font = `900 ${heroSize}px ${FONT_STACK}`;
  }
  const heroW = measureTrackedText(ctx, category.bannerTitle, heroTracking);
  const heroY = 160;
  const heroGrad = ctx.createLinearGradient(TEXT_X, 102, TEXT_X + heroW, heroY);
  heroGrad.addColorStop(0, category.bannerGradient[0]);
  heroGrad.addColorStop(0.5, category.bannerGradient[1]);
  heroGrad.addColorStop(1, category.bannerGradient[2]);

  ctx.fillStyle = heroGrad;
  ctx.shadowColor = category.badgeDotColor;
  ctx.shadowBlur = 20;
  drawTrackedText(ctx, category.bannerTitle, TEXT_X, heroY, heroTracking);

  ctx.shadowColor = "rgba(255, 255, 255, 0.2)";
  ctx.shadowBlur = 4;
  drawTrackedText(ctx, category.bannerTitle, TEXT_X, heroY, heroTracking);
  ctx.restore();

  // Category divider hairline
  const divGrad = ctx.createLinearGradient(TEXT_X + 2, 178, TEXT_X + 190, 178);
  divGrad.addColorStop(0, category.badgeDotColor);
  divGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = divGrad;
  ctx.fillRect(TEXT_X + 2, 177, 190, 1.5);

  // Outer glass hairline border
  ctx.strokeStyle = "rgba(215, 225, 255, 0.22)";
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, BANNER_WIDTH - 2, BANNER_HEIGHT - 2);

  // Pre-rendered front orbit overlay (drawn over avatar)
  const orbitFront = createCanvas(ORBIT_FRONT_W, BANNER_HEIGHT);
  const fctx = orbitFront.getContext("2d");

  // Glowing metallic ring around avatar edge
  const ringGrad = fctx.createLinearGradient(
    AVATAR_CX - ORBIT_FRONT_X - AVATAR_R,
    AVATAR_CY - AVATAR_R,
    AVATAR_CX - ORBIT_FRONT_X + AVATAR_R,
    AVATAR_CY + AVATAR_R,
  );
  ringGrad.addColorStop(0, category.bannerGradient[0]);
  ringGrad.addColorStop(0.5, category.bannerGradient[1]);
  ringGrad.addColorStop(1, category.bannerGradient[2]);

  fctx.save();
  fctx.beginPath();
  fctx.arc(AVATAR_CX - ORBIT_FRONT_X, AVATAR_CY, AVATAR_R + 2, 0, Math.PI * 2);
  fctx.strokeStyle = ringGrad;
  fctx.lineWidth = 4;
  fctx.shadowColor = category.badgeDotColor;
  fctx.shadowBlur = 14;
  fctx.stroke();
  fctx.restore();

  // Front orbit arc
  fctx.save();
  fctx.translate(AVATAR_CX - ORBIT_FRONT_X, AVATAR_CY);
  fctx.rotate(ORBIT_ROT);
  fctx.beginPath();
  fctx.ellipse(0, 0, ORBIT_RX, ORBIT_RY, 0, 0, Math.PI);
  fctx.strokeStyle = "rgba(226, 232, 255, 0.58)";
  fctx.lineWidth = 1.8;
  fctx.stroke();
  fctx.restore();

  drawFourPointStar(
    fctx,
    AVATAR_CX - ORBIT_FRONT_X + 104,
    AVATAR_CY - 36,
    9,
    "#ffffff",
    10,
  );
  drawFourPointStar(
    fctx,
    AVATAR_CX - ORBIT_FRONT_X - 106,
    AVATAR_CY + 36,
    7,
    category.badgeDotColor,
    8,
  );

  return { base, orbitFront };
}

async function getCategoryTemplate(
  category: TicketCategoryMeta,
): Promise<CategoryBannerTemplate> {
  const existing = cachedCategoryTemplates.get(category.id);
  if (existing) return existing;

  const built = await buildCategoryTemplate(category);
  cachedCategoryTemplates.set(category.id, built);
  return built;
}

/**
 * Renders the centered cosmic DELASTRO Ticket Panel banner (cached in memory).
 */
export async function renderTicketPanelBanner(): Promise<Buffer> {
  if (cachedPanelBanner) return cachedPanelBanner;

  const base = await getCosmicBase();
  const canvas = createCanvas(BANNER_WIDTH, BANNER_HEIGHT);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(base, 0, 0);

  ctx.save();
  ctx.translate(BANNER_WIDTH / 2, BANNER_HEIGHT / 2 + 4);
  ctx.rotate(-0.12);
  ctx.beginPath();
  ctx.ellipse(0, 0, 340, 82, 0, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(199, 210, 254, 0.22)";
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(0, 0, 390, 102, 0, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(147, 197, 253, 0.12)";
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();

  const centerGlow = ctx.createRadialGradient(
    BANNER_WIDTH / 2,
    BANNER_HEIGHT / 2,
    20,
    BANNER_WIDTH / 2,
    BANNER_HEIGHT / 2,
    280,
  );
  centerGlow.addColorStop(0, "rgba(165, 180, 252, 0.2)");
  centerGlow.addColorStop(0.6, "rgba(99, 102, 241, 0.08)");
  centerGlow.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = centerGlow;
  ctx.fillRect(0, 0, BANNER_WIDTH, BANNER_HEIGHT);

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
  grad.addColorStop(0.35, "#d8e2ff");
  grad.addColorStop(0.7, "#93c5fd");
  grad.addColorStop(1, "#c4b5fd");

  ctx.fillStyle = grad;
  ctx.shadowColor = "rgba(165, 180, 252, 0.65)";
  ctx.shadowBlur = 26;
  drawTrackedText(ctx, title, titleX, titleY, tracking);

  ctx.shadowColor = "rgba(255, 255, 255, 0.28)";
  ctx.shadowBlur = 5;
  drawTrackedText(ctx, title, titleX, titleY, tracking);
  ctx.restore();

  drawFourPointStar(ctx, titleX + titleW + 18, 86, 22, "#ffffff", 18);
  drawFourPointStar(ctx, titleX + titleW + 44, 114, 9, "#bae6fd", 10);
  drawFourPointStar(ctx, titleX - 28, 134, 11, "#e9d5ff", 10);

  const divW = 240;
  const divX = (BANNER_WIDTH - divW) / 2;
  const divGrad = ctx.createLinearGradient(divX, 174, divX + divW, 174);
  divGrad.addColorStop(0, "rgba(199, 210, 254, 0)");
  divGrad.addColorStop(0.5, "rgba(224, 231, 255, 0.65)");
  divGrad.addColorStop(1, "rgba(199, 210, 254, 0)");
  ctx.fillStyle = divGrad;
  ctx.fillRect(divX, 173, divW, 1.6);

  const subtitle = "SUPPORT ORBIT  •  TICKET CENTER";
  ctx.save();
  ctx.font = `600 14.5px ${FONT_STACK}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  const subTracking = 4.2;
  const subW = measureTrackedText(ctx, subtitle, subTracking);
  ctx.fillStyle = "rgba(226, 232, 255, 0.9)";
  ctx.shadowColor = "rgba(147, 197, 253, 0.5)";
  ctx.shadowBlur = 10;
  drawTrackedText(ctx, subtitle, (BANNER_WIDTH - subW) / 2, 206, subTracking);
  ctx.restore();

  drawBadgePill(ctx, "TICKET DESK", "#a5f3fc");

  ctx.strokeStyle = "rgba(215, 225, 255, 0.22)";
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, BANNER_WIDTH - 2, BANNER_HEIGHT - 2);

  cachedPanelBanner = canvas.toBuffer("image/png");
  return cachedPanelBanner;
}

/**
 * Stamps only dynamic member info (avatar, ticket number, @username) onto
 * the pre-rendered category template for ultra-fast ticket opening.
 */
export async function renderTicketChannelBanner(
  input: TicketChannelBannerInput,
): Promise<Buffer> {
  const [template, avatarImg] = await Promise.all([
    getCategoryTemplate(input.category),
    fetchAvatar(input.avatarUrl),
  ]);

  const canvas = createCanvas(BANNER_WIDTH, BANNER_HEIGHT);
  const ctx = canvas.getContext("2d");

  // 1. Pre-rendered category base (bg + nebula + halo + back orbit + hero title + border)
  ctx.drawImage(template.base, 0, 0);

  // 2. Clipped member circular avatar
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
    fb.addColorStop(0, "#312e81");
    fb.addColorStop(1, "#1e1b4b");
    ctx.fillStyle = fb;
    ctx.fillRect(
      AVATAR_CX - AVATAR_R,
      AVATAR_CY - AVATAR_R,
      AVATAR_R * 2,
      AVATAR_R * 2,
    );
    ctx.fillStyle = "#f8fbff";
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

  // 3. Pre-rendered metallic ring + front orbit arc + orbit stars
  ctx.drawImage(template.orbitFront, ORBIT_FRONT_X, 0);

  // 4. Dynamic ticket number badge
  const ticketTag = `TICKET #${String(input.ticketNumber).padStart(3, "0")}`;
  drawBadgePill(ctx, ticketTag, input.category.badgeDotColor);

  // 5. Dynamic "opened by @username" (auto-fit for long usernames)
  ctx.save();
  const maxSubW = BANNER_WIDTH - TEXT_X - 28;
  const prefix = "opened by ";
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

  ctx.font = `700 ${fontSize}px ${FONT_STACK}`;
  while (
    handle.length > 4 &&
    prefixW + ctx.measureText(`${handle}…`).width > maxSubW
  ) {
    handle = handle.slice(0, -1);
  }
  if (prefixW + ctx.measureText(handle).width > maxSubW) {
    handle = `${handle}…`;
  }

  ctx.font = `500 ${fontSize}px ${FONT_STACK}`;
  ctx.fillStyle = "rgba(203, 213, 255, 0.88)";
  ctx.fillText(prefix, TEXT_X + 2, 212);

  ctx.font = `700 ${fontSize}px ${FONT_STACK}`;
  ctx.fillStyle = "#ffffff";
  ctx.shadowColor = input.category.badgeDotColor;
  ctx.shadowBlur = 10;
  ctx.fillText(handle, TEXT_X + 2 + prefixW, 212);
  ctx.restore();

  return canvas.toBuffer("image/png");
}

/**
 * Pre-warms the panel banner buffer AND all 5 category templates at bot startup.
 */
export async function prewarmTicketBanners(): Promise<void> {
  if (!prewarmPromise) {
    prewarmPromise = (async () => {
      await renderTicketPanelBanner();
      for (const category of TICKET_CATEGORIES) {
        await getCategoryTemplate(category);
      }
    })().catch((err) => {
      prewarmPromise = null;
      throw err;
    });
  }
  await prewarmPromise;
}

export async function closeTicketBannerResources(): Promise<void> {
  avatarCache.clear();
  await sharedCdnAgent.close().catch(() => {});
  sharedCdnAgent = createResilientRestAgent();
}
