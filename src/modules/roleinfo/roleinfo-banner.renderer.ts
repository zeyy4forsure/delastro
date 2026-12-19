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

let cachedRoleInfoBanner: Buffer | null = null;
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

async function generateRoleInfoBanner(): Promise<Buffer> {
  const canvas = createCanvas(BANNER_WIDTH, BANNER_HEIGHT);
  const ctx = canvas.getContext("2d");

  ctx.save();
  drawRoundedRectPath(ctx, 0, 0, BANNER_WIDTH, BANNER_HEIGHT, 24);
  ctx.clip();

  try {
    const bg = await loadImage(BG_ASSET_PATH);
    drawImageCover(ctx, bg, 0, 0, BANNER_WIDTH, BANNER_HEIGHT, 0.5, 0.42);
  } catch {
    const fallback = ctx.createLinearGradient(0, 0, BANNER_WIDTH, BANNER_HEIGHT);
    fallback.addColorStop(0, "#120c29");
    fallback.addColorStop(0.5, "#1d1442");
    fallback.addColorStop(1, "#0f172a");
    ctx.fillStyle = fallback;
    ctx.fillRect(0, 0, BANNER_WIDTH, BANNER_HEIGHT);
  }

  // Dark cosmic nebula overlay
  const overlay = ctx.createLinearGradient(0, 0, BANNER_WIDTH, BANNER_HEIGHT);
  overlay.addColorStop(0, "rgba(15, 10, 38, 0.80)");
  overlay.addColorStop(0.5, "rgba(30, 18, 66, 0.72)");
  overlay.addColorStop(1, "rgba(12, 18, 42, 0.84)");
  ctx.fillStyle = overlay;
  ctx.fillRect(0, 0, BANNER_WIDTH, BANNER_HEIGHT);

  // Violet & cyan ambient glows
  const glowLeft = ctx.createRadialGradient(180, 70, 10, 180, 70, 260);
  glowLeft.addColorStop(0, "rgba(168, 85, 247, 0.34)");
  glowLeft.addColorStop(1, "rgba(168, 85, 247, 0)");
  ctx.fillStyle = glowLeft;
  ctx.fillRect(0, 0, BANNER_WIDTH, BANNER_HEIGHT);

  const glowRight = ctx.createRadialGradient(710, 210, 10, 710, 210, 250);
  glowRight.addColorStop(0, "rgba(56, 189, 248, 0.28)");
  glowRight.addColorStop(1, "rgba(56, 189, 248, 0)");
  ctx.fillStyle = glowRight;
  ctx.fillRect(0, 0, BANNER_WIDTH, BANNER_HEIGHT);

  // Decorative stars
  drawFourPointStar(ctx, 118, 66, 12, "#e9d5ff", 16);
  drawFourPointStar(ctx, 766, 74, 14, "#bae6fd", 18);
  drawFourPointStar(ctx, 712, 208, 8, "#f0abfc", 10);
  drawFourPointStar(ctx, 168, 206, 9, "#7dd3fc", 12);

  // Top badge pill
  const pillText = "DELASTRO ROLE DIRECTORY";
  ctx.font = `700 13px ${FONT_STACK}`;
  const pillTextW = measureTrackedText(ctx, pillText, 3.2);
  const pillW = pillTextW + 44;
  const pillH = 30;
  const pillX = (BANNER_WIDTH - pillW) / 2;
  const pillY = 48;

  ctx.save();
  drawRoundedRectPath(ctx, pillX, pillY, pillW, pillH, 15);
  ctx.fillStyle = "rgba(168, 85, 247, 0.18)";
  ctx.fill();
  ctx.strokeStyle = "rgba(216, 180, 254, 0.45)";
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = "#e9d5ff";
  ctx.textBaseline = "middle";
  drawTrackedText(ctx, pillText, pillX + 22, pillY + pillH / 2 + 0.5, 3.2);
  ctx.restore();

  // Main title
  const mainTitle = "ROLE INFORMATION";
  ctx.save();
  ctx.font = `800 50px ${FONT_STACK}`;
  const titleW = measureTrackedText(ctx, mainTitle, 5.5);
  const titleX = (BANNER_WIDTH - titleW) / 2;
  const titleY = 148;

  const titleGrad = ctx.createLinearGradient(titleX, titleY - 30, titleX + titleW, titleY + 12);
  titleGrad.addColorStop(0, "#ffffff");
  titleGrad.addColorStop(0.5, "#e9d5ff");
  titleGrad.addColorStop(1, "#bae6fd");

  ctx.shadowColor = "rgba(168, 85, 247, 0.55)";
  ctx.shadowBlur = 22;
  ctx.fillStyle = titleGrad;
  ctx.textBaseline = "middle";
  drawTrackedText(ctx, mainTitle, titleX, titleY, 5.5);
  ctx.restore();

  // Subtitle
  const subTitle = "STAFF  •  BOOSTER & DONATOR  •  VERIFIED  •  LEVEL  •  SELF-ROLES  •  FUN";
  ctx.save();
  ctx.font = `600 13px ${FONT_STACK}`;
  const subW = measureTrackedText(ctx, subTitle, 1.4);
  const subX = (BANNER_WIDTH - subW) / 2;
  ctx.fillStyle = "rgba(226, 232, 240, 0.86)";
  ctx.textBaseline = "middle";
  drawTrackedText(ctx, subTitle, subX, 206, 1.4);
  ctx.restore();

  // Inner glass border
  drawRoundedRectPath(ctx, 1, 1, BANNER_WIDTH - 2, BANNER_HEIGHT - 2, 23);
  ctx.strokeStyle = "rgba(216, 180, 254, 0.28)";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.restore();

  return canvas.toBuffer("image/png");
}

export async function renderRoleInfoBanner(): Promise<Buffer> {
  if (cachedRoleInfoBanner) return cachedRoleInfoBanner;
  if (!prewarmPromise) {
    prewarmPromise = generateRoleInfoBanner().then((buf) => {
      cachedRoleInfoBanner = buf;
      return buf;
    });
  }
  return prewarmPromise;
}

export async function prewarmRoleInfoBanner(): Promise<void> {
  await renderRoleInfoBanner();
}
