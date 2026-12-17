import path from "node:path";
import {
  createCanvas,
  type Image,
  loadImage,
  type SKRSContext2D,
} from "@napi-rs/canvas";

const BANNER_WIDTH = 880;
const BANNER_HEIGHT = 272;
const BG_ASSET_PATH = path.resolve(
  process.cwd(),
  "assets",
  "welcome-banner-bg.jpg",
);
const FONT_STACK = "'Montserrat', 'Segoe UI', 'Arial', sans-serif";

let cachedVerifiedBanner: Buffer | null = null;
let prewarmPromise: Promise<Buffer> | null = null;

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
  ctx.fillStyle = "rgba(8, 26, 28, 0.80)";
  ctx.fill();
  ctx.strokeStyle = "rgba(52, 211, 153, 0.48)";
  ctx.lineWidth = 1.2;
  ctx.stroke();

  const dotX = pillX + padLeft + dotR;
  ctx.save();
  ctx.beginPath();
  ctx.arc(dotX, midY, dotR, 0, Math.PI * 2);
  ctx.fillStyle = "#34d399";
  ctx.shadowColor = "#34d399";
  ctx.shadowBlur = 10;
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = "rgba(209, 250, 229, 0.96)";
  drawTrackedText(ctx, label, dotX + dotR + dotGap, midY + 0.5, tracking);
  ctx.restore();
}

async function buildVerifiedBanner(): Promise<Buffer> {
  const bgImg = await loadImage(BG_ASSET_PATH);
  const canvas = createCanvas(BANNER_WIDTH, BANNER_HEIGHT);
  const ctx = canvas.getContext("2d");

  drawRoundedRectPath(ctx, 0, 0, BANNER_WIDTH, BANNER_HEIGHT, 24);
  ctx.clip();

  drawImageCover(ctx, bgImg, 0, 0, BANNER_WIDTH, BANNER_HEIGHT, 0.5, 0.48);

  // Dark cosmic scrim
  const scrim = ctx.createLinearGradient(0, 0, BANNER_WIDTH, 0);
  scrim.addColorStop(0, "rgba(7, 14, 24, 0.66)");
  scrim.addColorStop(0.5, "rgba(8, 22, 32, 0.46)");
  scrim.addColorStop(1, "rgba(7, 14, 24, 0.66)");
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, BANNER_WIDTH, BANNER_HEIGHT);

  // Emerald-cyan aurora glow
  const glow = ctx.createRadialGradient(
    BANNER_WIDTH / 2,
    BANNER_HEIGHT / 2,
    24,
    BANNER_WIDTH / 2,
    BANNER_HEIGHT / 2,
    430,
  );
  glow.addColorStop(0, "rgba(52, 211, 153, 0.28)");
  glow.addColorStop(0.5, "rgba(56, 189, 248, 0.16)");
  glow.addColorStop(1, "rgba(4, 8, 18, 0.65)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, BANNER_WIDTH, BANNER_HEIGHT);

  // Subtle orbital arcs
  ctx.save();
  ctx.translate(BANNER_WIDTH / 2, BANNER_HEIGHT / 2 + 8);
  ctx.rotate(-0.07);
  ctx.beginPath();
  ctx.ellipse(0, 0, 355, 86, 0, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(110, 231, 183, 0.22)";
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.rotate(0.14);
  ctx.beginPath();
  ctx.ellipse(0, 0, 315, 70, 0, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(125, 211, 252, 0.18)";
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();

  // Stars
  drawFourPointStar(ctx, 114, 76, 10, "#a7f3d0", 16);
  drawFourPointStar(ctx, 84, 200, 6, "#bae6fd", 12);
  drawFourPointStar(ctx, 768, 204, 10, "#6ee7b7", 16);
  drawFourPointStar(ctx, 798, 170, 5, "#ffffff", 10);

  // Top-right badge
  drawBadgePill(ctx, "SERVER TAG VERIFIED");

  // Eyebrow
  ctx.save();
  ctx.font = `700 13px ${FONT_STACK}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const eyebrow = "DELASTRO'S";
  const eyebrowW = measureTrackedText(ctx, eyebrow, 4.2);
  ctx.fillStyle = "rgba(167, 243, 208, 0.9)";
  drawTrackedText(ctx, eyebrow, (BANNER_WIDTH - eyebrowW) / 2, 82, 4.2);
  ctx.restore();

  // Main Hero Title: VERIFIED MEMBER
  ctx.save();
  ctx.font = `900 54px ${FONT_STACK}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const hero = "VERIFIED MEMBER";
  const heroTracking = 4.0;
  const heroW = measureTrackedText(ctx, hero, heroTracking);
  const heroX = (BANNER_WIDTH - heroW) / 2;

  const titleGrad = ctx.createLinearGradient(0, 106, 0, 170);
  titleGrad.addColorStop(0, "#ffffff");
  titleGrad.addColorStop(0.55, "#d1fae5");
  titleGrad.addColorStop(1, "#6ee7b7");
  ctx.fillStyle = titleGrad;
  ctx.shadowColor = "rgba(52, 211, 153, 0.65)";
  ctx.shadowBlur = 24;
  drawTrackedText(ctx, hero, heroX, 138, heroTracking);
  ctx.restore();

  // Accent divider bar
  const lineW = 240;
  const lineX = (BANNER_WIDTH - lineW) / 2;
  const lineGrad = ctx.createLinearGradient(lineX, 0, lineX + lineW, 0);
  lineGrad.addColorStop(0, "rgba(52, 211, 153, 0)");
  lineGrad.addColorStop(0.3, "rgba(52, 211, 153, 0.9)");
  lineGrad.addColorStop(0.7, "rgba(56, 189, 248, 0.9)");
  lineGrad.addColorStop(1, "rgba(56, 189, 248, 0)");
  ctx.fillStyle = lineGrad;
  drawRoundedRectPath(ctx, lineX, 176, lineW, 3, 2);
  ctx.fill();

  // Subtitle
  ctx.save();
  ctx.font = `600 15.5px ${FONT_STACK}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(224, 242, 254, 0.88)";
  ctx.fillText(
    "Pasang Server Tag & Dapatkan Role Verified Otomatis",
    BANNER_WIDTH / 2,
    206,
  );
  ctx.restore();

  // Inner frame border
  drawRoundedRectPath(ctx, 1, 1, BANNER_WIDTH - 2, BANNER_HEIGHT - 2, 23);
  ctx.strokeStyle = "rgba(110, 231, 183, 0.36)";
  ctx.lineWidth = 2;
  ctx.stroke();

  return canvas.toBuffer("image/png");
}

export async function prewarmVerifiedBanner(): Promise<Buffer> {
  if (cachedVerifiedBanner) return cachedVerifiedBanner;
  if (prewarmPromise) return prewarmPromise;

  prewarmPromise = buildVerifiedBanner().then((buf) => {
    cachedVerifiedBanner = buf;
    return buf;
  });

  try {
    return await prewarmPromise;
  } finally {
    prewarmPromise = null;
  }
}

export async function renderVerifiedBanner(): Promise<Buffer> {
  return prewarmVerifiedBanner();
}
