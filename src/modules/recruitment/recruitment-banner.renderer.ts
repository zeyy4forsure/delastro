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

let cachedRecruitBanner: Buffer | null = null;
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
  ctx.fillStyle = "rgba(8, 22, 28, 0.74)";
  ctx.fill();
  ctx.strokeStyle = "rgba(110, 231, 183, 0.4)";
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

  ctx.fillStyle = "rgba(236, 253, 245, 0.96)";
  drawTrackedText(ctx, label, dotX + dotR + dotGap, midY + 0.5, tracking);
  ctx.restore();
}

async function buildRecruitmentBanner(): Promise<Buffer> {
  const bgImg = await loadImage(BG_ASSET_PATH);
  const canvas = createCanvas(BANNER_WIDTH, BANNER_HEIGHT);
  const ctx = canvas.getContext("2d");

  drawImageCover(ctx, bgImg, 0, 0, BANNER_WIDTH, BANNER_HEIGHT, 0.5, 0.48);

  const scrim = ctx.createLinearGradient(0, 0, BANNER_WIDTH, 0);
  scrim.addColorStop(0, "rgba(7, 12, 22, 0.52)");
  scrim.addColorStop(0.5, "rgba(8, 18, 30, 0.36)");
  scrim.addColorStop(1, "rgba(7, 12, 22, 0.6)");
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, BANNER_WIDTH, BANNER_HEIGHT);

  // Emerald-cyan aurora nebula wash
  const glow = ctx.createRadialGradient(
    BANNER_WIDTH * 0.5,
    BANNER_HEIGHT * 0.5,
    24,
    BANNER_WIDTH * 0.5,
    BANNER_HEIGHT * 0.5,
    360,
  );
  glow.addColorStop(0, "rgba(52, 211, 153, 0.22)");
  glow.addColorStop(0.55, "rgba(56, 189, 248, 0.14)");
  glow.addColorStop(1, "rgba(4, 5, 14, 0.62)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, BANNER_WIDTH, BANNER_HEIGHT);

  // Dual cosmic orbits
  ctx.save();
  ctx.translate(BANNER_WIDTH / 2, BANNER_HEIGHT / 2 + 4);
  ctx.rotate(-0.11);
  ctx.beginPath();
  ctx.ellipse(0, 0, 345, 84, 0, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(110, 231, 183, 0.24)";
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.rotate(0.22);
  ctx.beginPath();
  ctx.ellipse(0, 0, 388, 96, 0, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(125, 211, 252, 0.16)";
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();

  // Centered Hero "DELASTRO"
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
  grad.addColorStop(0.35, "#d1fae5");
  grad.addColorStop(0.68, "#5eead4");
  grad.addColorStop(1, "#60a5fa");

  ctx.fillStyle = grad;
  ctx.shadowColor = "rgba(52, 211, 153, 0.62)";
  ctx.shadowBlur = 26;
  drawTrackedText(ctx, title, titleX, titleY, tracking);

  ctx.shadowColor = "rgba(255, 255, 255, 0.26)";
  ctx.shadowBlur = 5;
  drawTrackedText(ctx, title, titleX, titleY, tracking);
  ctx.restore();

  drawFourPointStar(ctx, titleX + titleW + 18, 86, 22, "#ffffff", 18);
  drawFourPointStar(ctx, titleX + titleW + 44, 114, 9, "#a7f3d0", 10);
  drawFourPointStar(ctx, titleX - 28, 134, 11, "#bae6fd", 10);

  const divW = 240;
  const divX = (BANNER_WIDTH - divW) / 2;
  const divGrad = ctx.createLinearGradient(divX, 174, divX + divW, 174);
  divGrad.addColorStop(0, "rgba(110, 231, 183, 0)");
  divGrad.addColorStop(0.5, "rgba(209, 250, 229, 0.72)");
  divGrad.addColorStop(1, "rgba(110, 231, 183, 0)");
  ctx.fillStyle = divGrad;
  ctx.fillRect(divX, 173, divW, 1.6);

  const subtitle = "OPEN RECRUITMENT  •  JOIN THE CREW";
  ctx.save();
  ctx.font = `600 14.5px ${FONT_STACK}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  const subTracking = 4.0;
  const subW = measureTrackedText(ctx, subtitle, subTracking);
  ctx.fillStyle = "rgba(236, 253, 245, 0.94)";
  ctx.shadowColor = "rgba(52, 211, 153, 0.5)";
  ctx.shadowBlur = 10;
  drawTrackedText(ctx, subtitle, (BANNER_WIDTH - subW) / 2, 206, subTracking);
  ctx.restore();

  drawBadgePill(ctx, "RECRUITMENT", "#34d399");

  ctx.strokeStyle = "rgba(110, 231, 183, 0.26)";
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, BANNER_WIDTH - 2, BANNER_HEIGHT - 2);

  return canvas.toBuffer("image/png");
}

export async function renderRecruitmentBanner(): Promise<Buffer> {
  if (cachedRecruitBanner) return cachedRecruitBanner;
  if (!prewarmPromise) {
    prewarmPromise = buildRecruitmentBanner()
      .then((buf) => {
        cachedRecruitBanner = buf;
        return buf;
      })
      .catch((err) => {
        prewarmPromise = null;
        throw err;
      });
  }
  return prewarmPromise;
}

export async function prewarmRecruitmentBanner(): Promise<void> {
  await renderRecruitmentBanner();
}
