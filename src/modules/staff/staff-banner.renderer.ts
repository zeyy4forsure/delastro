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

let cachedStaffBanner: Buffer | null = null;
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
  ctx.fillStyle = "rgba(18, 12, 34, 0.78)";
  ctx.fill();
  ctx.strokeStyle = "rgba(250, 204, 21, 0.42)";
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

async function buildStaffBanner(): Promise<Buffer> {
  const bgImg = await loadImage(BG_ASSET_PATH);
  const canvas = createCanvas(BANNER_WIDTH, BANNER_HEIGHT);
  const ctx = canvas.getContext("2d");

  // Rounded clip
  drawRoundedRectPath(ctx, 0, 0, BANNER_WIDTH, BANNER_HEIGHT, 24);
  ctx.clip();

  // Cosmic background
  drawImageCover(ctx, bgImg, 0, 0, BANNER_WIDTH, BANNER_HEIGHT, 0.5, 0.46);

  // Royal indigo-violet scrim
  const scrim = ctx.createLinearGradient(0, 0, BANNER_WIDTH, 0);
  scrim.addColorStop(0, "rgba(10, 8, 24, 0.64)");
  scrim.addColorStop(0.5, "rgba(18, 11, 38, 0.44)");
  scrim.addColorStop(1, "rgba(10, 8, 24, 0.64)");
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, BANNER_WIDTH, BANNER_HEIGHT);

  // Center violet-gold cosmic nebula glow
  const glow = ctx.createRadialGradient(
    BANNER_WIDTH / 2,
    BANNER_HEIGHT / 2,
    24,
    BANNER_WIDTH / 2,
    BANNER_HEIGHT / 2,
    430,
  );
  glow.addColorStop(0, "rgba(168, 85, 247, 0.30)");
  glow.addColorStop(0.45, "rgba(250, 204, 21, 0.12)");
  glow.addColorStop(1, "rgba(5, 5, 16, 0.64)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, BANNER_WIDTH, BANNER_HEIGHT);

  // Subtle decorative orbital arcs framing the center
  ctx.save();
  ctx.translate(BANNER_WIDTH / 2, BANNER_HEIGHT / 2 + 8);
  ctx.rotate(-0.08);
  ctx.beginPath();
  ctx.ellipse(0, 0, 355, 88, 0, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(196, 181, 253, 0.20)";
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.rotate(0.16);
  ctx.beginPath();
  ctx.ellipse(0, 0, 315, 72, 0, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(253, 224, 71, 0.16)";
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();

  // Twinkling cosmic stars
  drawFourPointStar(ctx, 118, 72, 10, "#fde68a", 16);
  drawFourPointStar(ctx, 88, 198, 6, "#ddd6fe", 12);
  drawFourPointStar(ctx, 764, 204, 10, "#c4b5fd", 16);
  drawFourPointStar(ctx, 796, 172, 5, "#fef08a", 10);
  drawFourPointStar(ctx, 166, 218, 4.5, "#ffffff", 8);

  // Top-right badge
  drawBadgePill(ctx, "OFFICIAL TEAM");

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

  // Main Hero Title: STAFF DIRECTORY
  ctx.save();
  ctx.font = `900 54px ${FONT_STACK}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const hero = "STAFF DIRECTORY";
  const heroTracking = 4.2;
  const heroW = measureTrackedText(ctx, hero, heroTracking);
  const heroX = (BANNER_WIDTH - heroW) / 2;

  const titleGrad = ctx.createLinearGradient(0, 106, 0, 170);
  titleGrad.addColorStop(0, "#ffffff");
  titleGrad.addColorStop(0.6, "#ede9fe");
  titleGrad.addColorStop(1, "#fde68a");
  ctx.fillStyle = titleGrad;
  ctx.shadowColor = "rgba(168, 85, 247, 0.65)";
  ctx.shadowBlur = 24;
  drawTrackedText(ctx, hero, heroX, 138, heroTracking);
  ctx.restore();

  // Accent divider line
  const lineW = 240;
  const lineX = (BANNER_WIDTH - lineW) / 2;
  const lineGrad = ctx.createLinearGradient(lineX, 0, lineX + lineW, 0);
  lineGrad.addColorStop(0, "rgba(168, 85, 247, 0)");
  lineGrad.addColorStop(0.3, "rgba(192, 132, 252, 0.85)");
  lineGrad.addColorStop(0.7, "rgba(250, 204, 21, 0.85)");
  lineGrad.addColorStop(1, "rgba(250, 204, 21, 0)");
  ctx.fillStyle = lineGrad;
  drawRoundedRectPath(ctx, lineX, 176, lineW, 3, 2);
  ctx.fill();

  // Subtitle
  ctx.save();
  ctx.font = `600 15.5px ${FONT_STACK}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(233, 228, 255, 0.86)";
  ctx.fillText(
    "Jajaran Pengurus & Tim Resmi Komunitas Delastro",
    BANNER_WIDTH / 2,
    206,
  );
  ctx.restore();

  // Inner subtle border
  drawRoundedRectPath(ctx, 1, 1, BANNER_WIDTH - 2, BANNER_HEIGHT - 2, 23);
  ctx.strokeStyle = "rgba(196, 181, 253, 0.36)";
  ctx.lineWidth = 2;
  ctx.stroke();

  return canvas.toBuffer("image/png");
}

export async function prewarmStaffBanner(): Promise<Buffer> {
  if (cachedStaffBanner) return cachedStaffBanner;
  if (prewarmPromise) return prewarmPromise;

  prewarmPromise = buildStaffBanner().then((buf) => {
    cachedStaffBanner = buf;
    return buf;
  });

  try {
    return await prewarmPromise;
  } finally {
    prewarmPromise = null;
  }
}

export async function renderStaffBanner(): Promise<Buffer> {
  return prewarmStaffBanner();
}
