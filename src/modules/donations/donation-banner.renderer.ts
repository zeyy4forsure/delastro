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

export interface DonationBannerInput {
  readonly donorDisplayName: string;
  readonly amountFormatted: string;
  readonly avatarUrl?: string;
  readonly badgeLabel?: string;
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

interface CachedTemplate {
  readonly base: Canvas;
  readonly orbitFront: Canvas;
}

interface CachedAvatarEntry {
  image: Image;
  expiresAt: number;
}

let cachedTemplate: CachedTemplate | null = null;
let cachedInfoBanner: Buffer | null = null;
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

function drawBadgePill(ctx: SKRSContext2D, label: string): void {
  ctx.save();
  ctx.font = `700 11.5px ${FONT_STACK}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";

  const tracking = 2.0;
  const textW = measureTrackedText(ctx, label, tracking);
  const dotR = 3.2;
  const dotGap = 9;
  const padLeft = 14;
  const padRight = 16;
  const pillH = 29;
  const pillW = padLeft + dotR * 2 + dotGap + textW + padRight;
  const pillX = BANNER_WIDTH - pillW - 24;
  const pillY = 20;
  const midY = pillY + pillH / 2;

  drawRoundedRectPath(ctx, pillX, pillY, pillW, pillH, pillH / 2);
  ctx.fillStyle = "rgba(26, 16, 38, 0.80)";
  ctx.fill();
  ctx.strokeStyle = "rgba(250, 204, 21, 0.48)";
  ctx.lineWidth = 1.2;
  ctx.stroke();

  const dotX = pillX + padLeft + dotR;
  ctx.save();
  ctx.beginPath();
  ctx.arc(dotX, midY, dotR, 0, Math.PI * 2);
  ctx.fillStyle = "#facc15";
  ctx.shadowColor = "#facc15";
  ctx.shadowBlur = 10;
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = "rgba(254, 249, 195, 0.96)";
  drawTrackedText(ctx, label, dotX + dotR + dotGap, midY + 0.5, tracking);
  ctx.restore();
}

function buildTemplate(bgImg: Image): CachedTemplate {
  const base = createCanvas(BANNER_WIDTH, BANNER_HEIGHT);
  const ctx = base.getContext("2d");

  drawRoundedRectPath(ctx, 0, 0, BANNER_WIDTH, BANNER_HEIGHT, 24);
  ctx.clip();

  drawImageCover(ctx, bgImg, 0, 0, BANNER_WIDTH, BANNER_HEIGHT, 0.5, 0.48);

  // Royal purple-gold cosmic scrim
  const scrim = ctx.createLinearGradient(0, 0, BANNER_WIDTH, 0);
  scrim.addColorStop(0, "rgba(14, 9, 28, 0.62)");
  scrim.addColorStop(0.5, "rgba(24, 12, 42, 0.46)");
  scrim.addColorStop(1, "rgba(12, 8, 24, 0.72)");
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, BANNER_WIDTH, BANNER_HEIGHT);

  // Gold + violet nebula glow
  const glow = ctx.createRadialGradient(
    AVATAR_CX + 85,
    AVATAR_CY,
    24,
    AVATAR_CX + 85,
    AVATAR_CY,
    420,
  );
  glow.addColorStop(0, "rgba(250, 204, 21, 0.26)");
  glow.addColorStop(0.45, "rgba(168, 85, 247, 0.22)");
  glow.addColorStop(1, "rgba(6, 5, 16, 0.64)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, BANNER_WIDTH, BANNER_HEIGHT);

  // Back half of planetary orbit
  ctx.save();
  ctx.translate(AVATAR_CX, AVATAR_CY);
  ctx.rotate(ORBIT_ROT);
  ctx.beginPath();
  ctx.ellipse(0, 0, ORBIT_RX, ORBIT_RY, 0, Math.PI, Math.PI * 2);
  ctx.strokeStyle = "rgba(253, 224, 71, 0.68)";
  ctx.lineWidth = 2.4;
  ctx.shadowColor = "#facc15";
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
    AVATAR_R + 30,
  );
  halo.addColorStop(0, "rgba(250, 204, 21, 0.34)");
  halo.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(AVATAR_CX, AVATAR_CY, AVATAR_R + 30, 0, Math.PI * 2);
  ctx.fill();

  // Twinkling stars
  drawFourPointStar(ctx, 792, 224, 9, "#fde68a", 14);
  drawFourPointStar(ctx, 826, 196, 5, "#ffffff", 10);
  drawFourPointStar(ctx, 294, 52, 6, "#e9d5ff", 10);
  drawFourPointStar(ctx, 50, 222, 5, "#fef08a", 8);

  // Static eyebrow
  ctx.save();
  ctx.font = `700 12px ${FONT_STACK}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(254, 240, 138, 0.84)";
  drawTrackedText(ctx, "DELASTRO'S  •  STARLIGHT DONATION", TEXT_X, 74, 2.2);
  ctx.restore();

  // Gold-to-violet accent divider bar
  const barGrad = ctx.createLinearGradient(TEXT_X, 0, TEXT_X + 270, 0);
  barGrad.addColorStop(0, "#facc15");
  barGrad.addColorStop(0.55, "#c084fc");
  barGrad.addColorStop(1, "rgba(192, 132, 252, 0)");
  ctx.fillStyle = barGrad;
  drawRoundedRectPath(ctx, TEXT_X, 172, 270, 3, 2);
  ctx.fill();

  // Inner subtle frame border
  drawRoundedRectPath(ctx, 1, 1, BANNER_WIDTH - 2, BANNER_HEIGHT - 2, 23);
  ctx.strokeStyle = "rgba(250, 204, 21, 0.36)";
  ctx.lineWidth = 2;
  ctx.stroke();

  // Front half of orbit ring
  const orbitFront = createCanvas(ORBIT_FRONT_W, BANNER_HEIGHT);
  const fctx = orbitFront.getContext("2d");
  fctx.save();
  fctx.translate(AVATAR_CX - ORBIT_FRONT_X, AVATAR_CY);
  fctx.rotate(ORBIT_ROT);
  fctx.beginPath();
  fctx.ellipse(0, 0, ORBIT_RX, ORBIT_RY, 0, 0, Math.PI);
  fctx.strokeStyle = "rgba(254, 240, 138, 0.78)";
  fctx.lineWidth = 2.6;
  fctx.shadowColor = "#facc15";
  fctx.shadowBlur = 12;
  fctx.stroke();

  const dotAngle = 0.65;
  const mx = Math.cos(dotAngle) * ORBIT_RX;
  const my = Math.sin(dotAngle) * ORBIT_RY;
  fctx.beginPath();
  fctx.arc(mx, my, 4.2, 0, Math.PI * 2);
  fctx.fillStyle = "#ffffff";
  fctx.shadowColor = "#facc15";
  fctx.shadowBlur = 12;
  fctx.fill();
  fctx.restore();

  return { base, orbitFront };
}

function buildInfoPanelBanner(bgImg: Image): Buffer {
  const canvas = createCanvas(BANNER_WIDTH, BANNER_HEIGHT);
  const ctx = canvas.getContext("2d");

  drawRoundedRectPath(ctx, 0, 0, BANNER_WIDTH, BANNER_HEIGHT, 24);
  ctx.clip();

  drawImageCover(ctx, bgImg, 0, 0, BANNER_WIDTH, BANNER_HEIGHT, 0.5, 0.48);

  const scrim = ctx.createLinearGradient(0, 0, BANNER_WIDTH, 0);
  scrim.addColorStop(0, "rgba(14, 9, 28, 0.66)");
  scrim.addColorStop(0.5, "rgba(24, 12, 42, 0.46)");
  scrim.addColorStop(1, "rgba(14, 9, 28, 0.66)");
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, BANNER_WIDTH, BANNER_HEIGHT);

  const glow = ctx.createRadialGradient(
    BANNER_WIDTH / 2,
    BANNER_HEIGHT / 2,
    24,
    BANNER_WIDTH / 2,
    BANNER_HEIGHT / 2,
    430,
  );
  glow.addColorStop(0, "rgba(250, 204, 21, 0.24)");
  glow.addColorStop(0.45, "rgba(168, 85, 247, 0.24)");
  glow.addColorStop(1, "rgba(6, 5, 16, 0.65)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, BANNER_WIDTH, BANNER_HEIGHT);

  // Decorative orbital arcs
  ctx.save();
  ctx.translate(BANNER_WIDTH / 2, BANNER_HEIGHT / 2 + 8);
  ctx.rotate(-0.07);
  ctx.beginPath();
  ctx.ellipse(0, 0, 355, 86, 0, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(253, 224, 71, 0.22)";
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.rotate(0.14);
  ctx.beginPath();
  ctx.ellipse(0, 0, 315, 70, 0, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(196, 181, 253, 0.20)";
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();

  // Twinkling stars
  drawFourPointStar(ctx, 114, 76, 10, "#fde68a", 16);
  drawFourPointStar(ctx, 84, 200, 6, "#ddd6fe", 12);
  drawFourPointStar(ctx, 768, 204, 10, "#facc15", 16);
  drawFourPointStar(ctx, 798, 170, 5, "#ffffff", 10);

  // Top-right badge
  drawBadgePill(ctx, "SAWERIA OFFICIAL");

  // Eyebrow
  ctx.save();
  ctx.font = `700 13px ${FONT_STACK}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const eyebrow = "DELASTRO'S";
  const eyebrowW = measureTrackedText(ctx, eyebrow, 4.2);
  ctx.fillStyle = "rgba(254, 240, 138, 0.9)";
  drawTrackedText(ctx, eyebrow, (BANNER_WIDTH - eyebrowW) / 2, 82, 4.2);
  ctx.restore();

  // Hero Title: SUPPORT & DONATE
  ctx.save();
  ctx.font = `900 52px ${FONT_STACK}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const hero = "SUPPORT & DONATE";
  const heroTracking = 3.8;
  const heroW = measureTrackedText(ctx, hero, heroTracking);
  const heroX = (BANNER_WIDTH - heroW) / 2;

  const titleGrad = ctx.createLinearGradient(0, 106, 0, 170);
  titleGrad.addColorStop(0, "#ffffff");
  titleGrad.addColorStop(0.55, "#fef9c3");
  titleGrad.addColorStop(1, "#facc15");
  ctx.fillStyle = titleGrad;
  ctx.shadowColor = "rgba(250, 204, 21, 0.55)";
  ctx.shadowBlur = 24;
  drawTrackedText(ctx, hero, heroX, 138, heroTracking);
  ctx.restore();

  // Divider bar
  const lineW = 240;
  const lineX = (BANNER_WIDTH - lineW) / 2;
  const lineGrad = ctx.createLinearGradient(lineX, 0, lineX + lineW, 0);
  lineGrad.addColorStop(0, "rgba(168, 85, 247, 0)");
  lineGrad.addColorStop(0.3, "rgba(192, 132, 252, 0.9)");
  lineGrad.addColorStop(0.7, "rgba(250, 204, 21, 0.9)");
  lineGrad.addColorStop(1, "rgba(250, 204, 21, 0)");
  ctx.fillStyle = lineGrad;
  drawRoundedRectPath(ctx, lineX, 176, lineW, 3, 2);
  ctx.fill();

  // Subtitle
  ctx.save();
  ctx.font = `600 15.5px ${FONT_STACK}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(233, 228, 255, 0.88)";
  ctx.fillText(
    "Dukung Perkembangan Komunitas & Dapatkan Benefit Eksklusif",
    BANNER_WIDTH / 2,
    206,
  );
  ctx.restore();

  drawRoundedRectPath(ctx, 1, 1, BANNER_WIDTH - 2, BANNER_HEIGHT - 2, 23);
  ctx.strokeStyle = "rgba(250, 204, 21, 0.36)";
  ctx.lineWidth = 2;
  ctx.stroke();

  return canvas.toBuffer("image/png");
}

export async function prewarmDonationBanner(): Promise<void> {
  if (cachedTemplate && cachedInfoBanner) return;
  if (prewarmPromise) return prewarmPromise;

  prewarmPromise = (async () => {
    const bgImg = await loadImage(BG_ASSET_PATH);
    cachedTemplate = buildTemplate(bgImg);
    cachedInfoBanner = buildInfoPanelBanner(bgImg);
  })();

  try {
    await prewarmPromise;
  } finally {
    prewarmPromise = null;
  }
}

export async function renderDonationInfoBanner(): Promise<Buffer> {
  await prewarmDonationBanner();
  if (!cachedInfoBanner) {
    throw new Error("Template banner info donasi belum siap.");
  }
  return cachedInfoBanner;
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

function fitText(
  ctx: SKRSContext2D,
  text: string,
  maxWidth: number,
  sizes: number[],
  weight = 800,
): { text: string; fontSize: number } {
  for (const fontSize of sizes) {
    ctx.font = `${weight} ${fontSize}px ${FONT_STACK}`;
    if (ctx.measureText(text).width <= maxWidth) {
      return { text, fontSize };
    }
  }

  const smallest = sizes[sizes.length - 1] ?? 18;
  ctx.font = `${weight} ${smallest}px ${FONT_STACK}`;
  let truncated = text;
  while (
    truncated.length > 4 &&
    ctx.measureText(`${truncated}…`).width > maxWidth
  ) {
    truncated = truncated.slice(0, -1);
  }
  return { text: `${truncated}…`, fontSize: smallest };
}

export async function renderDonationBanner(
  input: DonationBannerInput,
): Promise<Buffer> {
  await prewarmDonationBanner();
  if (!cachedTemplate) {
    throw new Error("Template donation banner belum siap.");
  }

  const avatarImg = input.avatarUrl ? await fetchAvatar(input.avatarUrl) : null;

  const canvas = createCanvas(BANNER_WIDTH, BANNER_HEIGHT);
  const ctx = canvas.getContext("2d");

  // 1. Pre-rendered base layer
  ctx.drawImage(cachedTemplate.base, 0, 0);

  // 2. Circular donor avatar (or golden monogram fallback)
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
    ctx.fillStyle = "#241236";
    ctx.fillRect(
      AVATAR_CX - AVATAR_R,
      AVATAR_CY - AVATAR_R,
      AVATAR_R * 2,
      AVATAR_R * 2,
    );
    const initial = (
      input.donorDisplayName.replace(/^@/, "")[0] ?? "★"
    ).toUpperCase();
    ctx.font = `800 54px ${FONT_STACK}`;
    ctx.fillStyle = "#fde68a";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(initial, AVATAR_CX, AVATAR_CY + 2);
  }
  ctx.restore();

  // Avatar golden ring border
  ctx.save();
  ctx.beginPath();
  ctx.arc(AVATAR_CX, AVATAR_CY, AVATAR_R, 0, Math.PI * 2);
  ctx.strokeStyle = "#facc15";
  ctx.lineWidth = 3.6;
  ctx.shadowColor = "#facc15";
  ctx.shadowBlur = 16;
  ctx.stroke();
  ctx.restore();

  // 3. Front orbit ring overlapping avatar
  ctx.drawImage(cachedTemplate.orbitFront, ORBIT_FRONT_X, 0);

  // 4. Hero amount (e.g. Rp 70.000)
  ctx.save();
  const fittedAmount = fitText(
    ctx,
    input.amountFormatted,
    TEXT_MAX_W,
    [54, 46, 38, 32],
    900,
  );
  ctx.font = `900 ${fittedAmount.fontSize}px ${FONT_STACK}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const amountGrad = ctx.createLinearGradient(TEXT_X, 96, TEXT_X, 166);
  amountGrad.addColorStop(0, "#ffffff");
  amountGrad.addColorStop(0.55, "#fef9c3");
  amountGrad.addColorStop(1, "#facc15");
  ctx.fillStyle = amountGrad;
  ctx.shadowColor = "rgba(250, 204, 21, 0.55)";
  ctx.shadowBlur = 22;
  ctx.fillText(fittedAmount.text, TEXT_X, 130);
  ctx.restore();

  // 5. Donor name (thank you, @name)
  ctx.save();
  const thankLine = `thank you, ${input.donorDisplayName}`;
  const fittedDonor = fitText(ctx, thankLine, TEXT_MAX_W, [25, 22, 19], 700);
  ctx.font = `700 ${fittedDonor.fontSize}px ${FONT_STACK}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(245, 243, 255, 0.96)";
  ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
  ctx.shadowBlur = 10;
  ctx.fillText(fittedDonor.text, TEXT_X, 204);
  ctx.restore();

  // 6. Badge pill
  drawBadgePill(ctx, input.badgeLabel ?? "SAWERIA DONATION");

  return canvas.toBuffer("image/png");
}

export async function closeDonationBannerResources(): Promise<void> {
  const prev = sharedCdnAgent;
  sharedCdnAgent = createResilientRestAgent();
  await prev.close().catch(() => {});
}
