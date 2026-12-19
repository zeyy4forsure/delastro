import path from "node:path";
import {
  createCanvas,
  type Image,
  loadImage,
  type SKRSContext2D,
} from "@napi-rs/canvas";
import {
  type LevelProgress,
  formatVoiceDuration,
} from "./leveling.service.js";

const CARD_WIDTH = 900;
const CARD_HEIGHT = 320;
const BG_ASSET_PATH = path.resolve(
  process.cwd(),
  "assets",
  "welcome-banner-bg.jpg",
);
const FONT_STACK = "'Montserrat', 'Segoe UI', 'Arial', sans-serif";

let cachedBgImage: Image | null = null;

export interface RankCardRenderInput {
  displayName: string;
  username: string;
  guildName: string;
  avatarUrl: string;
  isBooster: boolean;
  chatProgress: LevelProgress;
  chatRank: number;
  totalMessages: number;
  voiceProgress: LevelProgress;
  voiceRank: number;
  voiceMinutes: number;
}

function drawRoundedRect(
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
): void {
  const imgRatio = img.width / img.height;
  const targetRatio = w / h;
  let drawW: number;
  let drawH: number;
  let ox: number;
  let oy: number;

  if (imgRatio > targetRatio) {
    drawH = h;
    drawW = h * imgRatio;
    ox = x - (drawW - w) * 0.5;
    oy = y;
  } else {
    drawW = w;
    drawH = w / imgRatio;
    ox = x;
    oy = y - (drawH - h) * 0.5;
  }

  ctx.drawImage(img, ox, oy, drawW, drawH);
}

function drawStar(
  ctx: SKRSContext2D,
  x: number,
  y: number,
  size: number,
  color: string,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = 12;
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

function truncateText(
  ctx: SKRSContext2D,
  text: string,
  maxWidth: number,
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

function drawTrackBox(
  ctx: SKRSContext2D,
  options: {
    x: number;
    y: number;
    w: number;
    h: number;
    label: string;
    progress: LevelProgress;
    rank: number;
    statText: string;
    colorStart: string;
    colorEnd: string;
    borderColor: string;
  },
): void {
  const {
    x,
    y,
    w,
    h,
    label,
    progress,
    rank,
    statText,
    colorStart,
    colorEnd,
    borderColor,
  } = options;

  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, 18);
  ctx.fillStyle = "rgba(15, 18, 38, 0.72)";
  ctx.fill();
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Track label
  ctx.font = `700 13px ${FONT_STACK}`;
  ctx.fillStyle = colorStart;
  ctx.textBaseline = "top";
  ctx.fillText(label, x + 20, y + 16);

  // Level & Rank on top right
  const levelStr = `LV. ${progress.level}`;
  const rankStr = `RANK #${rank}`;

  ctx.font = `800 22px ${FONT_STACK}`;
  const lvlW = ctx.measureText(levelStr).width;
  ctx.fillStyle = "#ffffff";
  ctx.fillText(levelStr, x + w - 20 - lvlW, y + 12);

  ctx.font = `700 13px ${FONT_STACK}`;
  const rnkW = ctx.measureText(rankStr).width;
  ctx.fillStyle = "rgba(226, 232, 240, 0.78)";
  ctx.fillText(rankStr, x + w - 34 - lvlW - rnkW, y + 18);

  // Stat & XP line
  ctx.font = `600 13px ${FONT_STACK}`;
  ctx.fillStyle = "rgba(203, 213, 225, 0.85)";
  ctx.fillText(statText, x + 20, y + 40);

  const xpText = `${progress.currentLevelXp.toLocaleString("id-ID")} / ${progress.nextLevelXp.toLocaleString("id-ID")} XP`;
  const xpW = ctx.measureText(xpText).width;
  ctx.fillStyle = "rgba(241, 245, 249, 0.9)";
  ctx.fillText(xpText, x + w - 20 - xpW, y + 40);

  // Progress bar track
  const barX = x + 20;
  const barY = y + 66;
  const barW = w - 40;
  const barH = 16;

  drawRoundedRect(ctx, barX, barY, barW, barH, 8);
  ctx.fillStyle = "rgba(255, 255, 255, 0.10)";
  ctx.fill();

  // Progress bar fill
  const fillW = Math.max(barH, Math.round(barW * progress.progress));
  if (progress.progress > 0) {
    const grad = ctx.createLinearGradient(barX, barY, barX + barW, barY);
    grad.addColorStop(0, colorStart);
    grad.addColorStop(1, colorEnd);

    ctx.save();
    drawRoundedRect(ctx, barX, barY, Math.min(barW, fillW), barH, 8);
    ctx.fillStyle = grad;
    ctx.shadowColor = colorStart;
    ctx.shadowBlur = 12;
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

export async function renderRankCard(
  input: RankCardRenderInput,
): Promise<Buffer> {
  const canvas = createCanvas(CARD_WIDTH, CARD_HEIGHT);
  const ctx = canvas.getContext("2d");

  ctx.save();
  drawRoundedRect(ctx, 0, 0, CARD_WIDTH, CARD_HEIGHT, 26);
  ctx.clip();

  // Background image
  try {
    if (!cachedBgImage) {
      cachedBgImage = await loadImage(BG_ASSET_PATH);
    }
    drawImageCover(ctx, cachedBgImage, 0, 0, CARD_WIDTH, CARD_HEIGHT);
  } catch {
    const bgGrad = ctx.createLinearGradient(0, 0, CARD_WIDTH, CARD_HEIGHT);
    bgGrad.addColorStop(0, "#0f1026");
    bgGrad.addColorStop(0.5, "#1a1440");
    bgGrad.addColorStop(1, "#0b132b");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
  }

  // Dark cosmic overlay
  const overlay = ctx.createLinearGradient(0, 0, CARD_WIDTH, CARD_HEIGHT);
  overlay.addColorStop(0, "rgba(11, 13, 30, 0.84)");
  overlay.addColorStop(0.5, "rgba(22, 16, 52, 0.78)");
  overlay.addColorStop(1, "rgba(10, 16, 36, 0.88)");
  ctx.fillStyle = overlay;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  // Ambient glows
  const glowCyan = ctx.createRadialGradient(740, 80, 10, 740, 80, 260);
  glowCyan.addColorStop(0, "rgba(56, 189, 248, 0.24)");
  glowCyan.addColorStop(1, "rgba(56, 189, 248, 0)");
  ctx.fillStyle = glowCyan;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  const glowPurple = ctx.createRadialGradient(160, 220, 10, 160, 220, 260);
  glowPurple.addColorStop(0, "rgba(168, 85, 247, 0.28)");
  glowPurple.addColorStop(1, "rgba(168, 85, 247, 0)");
  ctx.fillStyle = glowPurple;
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  drawStar(ctx, 56, 48, 9, "#bae6fd");
  drawStar(ctx, 256, 62, 7, "#e9d5ff");
  drawStar(ctx, 862, 42, 8, "#f0abfc");

  // Left profile panel
  const leftX = 28;
  const leftY = 26;
  const leftW = 248;
  const leftH = CARD_HEIGHT - 52;

  drawRoundedRect(ctx, leftX, leftY, leftW, leftH, 20);
  ctx.fillStyle = "rgba(15, 18, 38, 0.68)";
  ctx.fill();
  ctx.strokeStyle = "rgba(196, 181, 253, 0.25)";
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Avatar with neon ring
  const avCenterX = leftX + leftW / 2;
  const avCenterY = leftY + 86;
  const avRadius = 56;

  ctx.save();
  const ringGrad = ctx.createLinearGradient(
    avCenterX - avRadius,
    avCenterY - avRadius,
    avCenterX + avRadius,
    avCenterY + avRadius,
  );
  ringGrad.addColorStop(0, "#38bdf8");
  ringGrad.addColorStop(0.5, "#a855f7");
  ringGrad.addColorStop(1, "#f472b6");

  ctx.beginPath();
  ctx.arc(avCenterX, avCenterY, avRadius + 4, 0, Math.PI * 2);
  ctx.strokeStyle = ringGrad;
  ctx.lineWidth = 4;
  ctx.shadowColor = "rgba(168, 85, 247, 0.65)";
  ctx.shadowBlur = 16;
  ctx.stroke();
  ctx.restore();

  try {
    const avatarImg = await loadImage(input.avatarUrl);
    ctx.save();
    ctx.beginPath();
    ctx.arc(avCenterX, avCenterY, avRadius, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(
      avatarImg,
      avCenterX - avRadius,
      avCenterY - avRadius,
      avRadius * 2,
      avRadius * 2,
    );
    ctx.restore();
  } catch {
    ctx.save();
    ctx.beginPath();
    ctx.arc(avCenterX, avCenterY, avRadius, 0, Math.PI * 2);
    ctx.fillStyle = "#312e81";
    ctx.fill();
    ctx.restore();
  }

  // User Display Name & Username
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.font = `800 20px ${FONT_STACK}`;
  ctx.fillStyle = "#ffffff";
  const safeDisplay = truncateText(ctx, input.displayName, leftW - 28);
  ctx.fillText(safeDisplay, avCenterX, leftY + 158);

  ctx.font = `600 13px ${FONT_STACK}`;
  ctx.fillStyle = "rgba(148, 163, 184, 0.9)";
  const safeUser = truncateText(ctx, `@${input.username}`, leftW - 28);
  ctx.fillText(safeUser, avCenterX, leftY + 186);

  // Booster 2x Pill or Server Tag
  if (input.isBooster) {
    const pillW = 148;
    const pillH = 26;
    const pillX = avCenterX - pillW / 2;
    const pillY = leftY + 216;
    drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 13);
    ctx.fillStyle = "rgba(244, 114, 182, 0.22)";
    ctx.fill();
    ctx.strokeStyle = "rgba(244, 114, 182, 0.65)";
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.font = `700 11px ${FONT_STACK}`;
    ctx.fillStyle = "#fbcfe8";
    ctx.textBaseline = "middle";
    ctx.fillText("BOOSTER • 2X XP", avCenterX, pillY + pillH / 2 + 0.5);
  } else {
    ctx.font = `600 11px ${FONT_STACK}`;
    ctx.fillStyle = "rgba(148, 163, 184, 0.72)";
    const safeGuild = truncateText(ctx, input.guildName.toUpperCase(), leftW - 32);
    ctx.fillText(safeGuild, avCenterX, leftY + 224);
  }
  ctx.restore();

  // Right dual track boxes (Chat & Voice)
  const rightX = leftX + leftW + 22;
  const rightW = CARD_WIDTH - rightX - 28;
  const boxH = 104;

  // Header line above boxes
  ctx.save();
  ctx.font = `700 12px ${FONT_STACK}`;
  ctx.fillStyle = "rgba(186, 230, 253, 0.85)";
  ctx.textBaseline = "top";
  ctx.fillText("DELASTRO DUAL LEVELING PROFILE", rightX + 4, 28);
  ctx.restore();

  // Box 1: Chat Level
  drawTrackBox(ctx, {
    x: rightX,
    y: 54,
    w: rightW,
    h: boxH,
    label: "CHAT LEVEL",
    progress: input.chatProgress,
    rank: input.chatRank,
    statText: `${input.totalMessages.toLocaleString("id-ID")} pesan tercatat`,
    colorStart: "#38bdf8",
    colorEnd: "#6366f1",
    borderColor: "rgba(56, 189, 248, 0.35)",
  });

  // Box 2: Voice Level
  drawTrackBox(ctx, {
    x: rightX,
    y: 54 + boxH + 18,
    w: rightW,
    h: boxH,
    label: "VOICE LEVEL",
    progress: input.voiceProgress,
    rank: input.voiceRank,
    statText: `Total voice: ${formatVoiceDuration(input.voiceMinutes)}`,
    colorStart: "#a855f7",
    colorEnd: "#f472b6",
    borderColor: "rgba(168, 85, 247, 0.38)",
  });

  // Outer glass border
  drawRoundedRect(ctx, 1, 1, CARD_WIDTH - 2, CARD_HEIGHT - 2, 25);
  ctx.strokeStyle = "rgba(196, 181, 253, 0.26)";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.restore();

  return canvas.toBuffer("image/png");
}
