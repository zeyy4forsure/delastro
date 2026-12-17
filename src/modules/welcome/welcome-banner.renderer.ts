import path from "node:path";
import {
  type Canvas,
  createCanvas,
  type Image,
  loadImage,
  type SKRSContext2D,
} from "@napi-rs/canvas";
import gifenc from "gifenc";
import { request } from "undici";
import { createResilientRestAgent } from "../../core/network.js";

const { applyPalette, GIFEncoder, quantize } = gifenc;

export type BannerMode = "welcome" | "goodbye";

export interface WelcomeBannerInput {
  serverName: string;
  username: string;
  avatarUrl: string;
  memberCount: number;
  mode?: BannerMode;
}

const BANNER_WIDTH = 760;
const BANNER_HEIGHT = 236;
const FRAMES = 24;
const FRAME_DELAY_MS = 90; // ~2.16s seamless loop

const AVATAR_RADIUS = 64;
const AVATAR_CX = 142;
const AVATAR_CY = BANNER_HEIGHT / 2;
const ORBIT_RX = 108;
const ORBIT_RY = 33;
const ORBIT_ROT = -0.33;

// Tight horizontal slice covering the avatar + tilted orbit front layer
const ORBIT_FRONT_X = 10;
const ORBIT_FRONT_W = 264;

const TEXT_X = 286;
const SUBTITLE_BASELINE_Y = 176;

const BG_ASSET_PATH = path.resolve(
  process.cwd(),
  "assets",
  "welcome-banner-bg.jpg",
);
const FONT_STACK = "'Montserrat', 'Segoe UI', 'Arial', sans-serif";

interface TwinkleStar {
  x: number;
  y: number;
  size: number;
  phase: number;
  color: string;
  sparkle: boolean;
}

const TWINKLE_STARS: ReadonlyArray<TwinkleStar> = [
  { x: 56, y: 36, size: 5.0, phase: 0.05, color: "#e0e7ff", sparkle: true },
  { x: 250, y: 42, size: 6.5, phase: 0.25, color: "#ffffff", sparkle: true },
  { x: 396, y: 30, size: 4.2, phase: 0.58, color: "#bae6fd", sparkle: true },
  { x: 534, y: 44, size: 3.6, phase: 0.82, color: "#e9d5ff", sparkle: false },
  { x: 722, y: 106, size: 5.0, phase: 0.42, color: "#f8fbff", sparkle: true },
  { x: 590, y: 194, size: 5.8, phase: 0.68, color: "#e0f2fe", sparkle: true },
  { x: 678, y: 182, size: 4.6, phase: 0.14, color: "#ddd6fe", sparkle: true },
  { x: 306, y: 204, size: 4.0, phase: 0.91, color: "#c7d2fe", sparkle: false },
  { x: 82, y: 200, size: 4.5, phase: 0.36, color: "#ffffff", sparkle: true },
  { x: 468, y: 210, size: 3.2, phase: 0.5, color: "#93c5fd", sparkle: false },
  { x: 648, y: 64, size: 3.2, phase: 0.77, color: "#ffffff", sparkle: false },
  { x: 212, y: 206, size: 3.2, phase: 0.19, color: "#e9d5ff", sparkle: false },
];

interface PreRenderedTemplateCache {
  readonly baseFrames: ReadonlyArray<Canvas>;
  readonly orbitFrontFrames: ReadonlyArray<Canvas>;
}

interface CachedAvatarEntry {
  image: Image;
  expiresAt: number;
}

const AVATAR_CACHE_TTL_MS = 5 * 60_000;
const AVATAR_CACHE_MAX_ENTRIES = 32;

let cachedTemplates: PreRenderedTemplateCache | null = null;
let cachedTemplatesPromise: Promise<PreRenderedTemplateCache> | null = null;
const avatarCache = new Map<string, CachedAvatarEntry>();
let sharedCdnAgent = createResilientRestAgent();

export function formatMemberNumber(count: number): string {
  return new Intl.NumberFormat("id-ID").format(count);
}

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

function drawFourPointSparkle(
  ctx: SKRSContext2D,
  x: number,
  y: number,
  size: number,
  alpha: number,
  color: string,
): void {
  if (size <= 0.4 || alpha <= 0.04) return;
  ctx.save();
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.translate(x, y);
  ctx.fillStyle = color;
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

function drawOrbitArc(
  ctx: SKRSContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  rotationRad: number,
  startAngle: number,
  endAngle: number,
  alpha: number,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotationRad);
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, startAngle, endAngle);
  ctx.strokeStyle = `rgba(199, 212, 255, ${alpha})`;
  ctx.lineWidth = 1.5;
  ctx.shadowColor = "rgba(165, 180, 252, 0.7)";
  ctx.shadowBlur = 7;
  ctx.stroke();
  ctx.restore();
}

function getOrbitPoint(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  rotationRad: number,
  angle: number,
): { x: number; y: number; inFront: boolean } {
  const localX = Math.cos(angle) * rx;
  const localY = Math.sin(angle) * ry;
  return {
    x: cx + localX * Math.cos(rotationRad) - localY * Math.sin(rotationRad),
    y: cy + localX * Math.sin(rotationRad) + localY * Math.cos(rotationRad),
    inFront: Math.sin(angle) >= 0,
  };
}

function drawOrbitNode(
  ctx: SKRSContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
  inFront: boolean,
): void {
  ctx.save();
  ctx.globalAlpha = inFront ? 1 : 0.55;
  const scale = inFront ? 1 : 0.78;
  ctx.beginPath();
  ctx.arc(x, y, radius * scale, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = inFront ? 10 : 5;
  ctx.fill();
  ctx.restore();
}

function drawDelastroHero(
  targetCtx: SKRSContext2D,
  x: number,
  baselineY: number,
  t: number,
): void {
  const title = "DELASTRO";
  const spacing = 3.5;

  const off = createCanvas(470, 104);
  const ctx = off.getContext("2d");

  ctx.font = `900 66px ${FONT_STACK}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";

  const textW = measureTrackedText(ctx, title, spacing);
  const localX = 14;
  const localBaseline = 76;

  const grad = ctx.createLinearGradient(
    localX,
    20,
    localX + textW,
    localBaseline,
  );
  grad.addColorStop(0, "#f8fbff");
  grad.addColorStop(0.34, "#c7d2fe");
  grad.addColorStop(0.68, "#93c5fd");
  grad.addColorStop(1, "#c4b5fd");

  ctx.fillStyle = grad;
  drawTrackedText(ctx, title, localX, localBaseline, spacing);

  if (t >= 0.1 && t <= 0.76) {
    const p = (t - 0.1) / 0.66;
    const sweepX = -80 + p * (textW + 190);

    ctx.save();
    ctx.globalCompositeOperation = "source-atop";
    ctx.translate(sweepX, localBaseline - 26);
    ctx.rotate(-0.42);
    const sheen = ctx.createLinearGradient(-40, 0, 40, 0);
    sheen.addColorStop(0, "rgba(255, 255, 255, 0)");
    sheen.addColorStop(0.4, "rgba(224, 242, 254, 0.35)");
    sheen.addColorStop(0.5, "rgba(255, 255, 255, 0.92)");
    sheen.addColorStop(0.6, "rgba(233, 213, 255, 0.35)");
    sheen.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = sheen;
    ctx.fillRect(-44, -90, 88, 180);
    ctx.restore();
  }

  targetCtx.save();
  targetCtx.shadowColor = "rgba(165, 180, 252, 0.58)";
  targetCtx.shadowBlur = 18;
  targetCtx.drawImage(off, x - localX, baselineY - localBaseline);

  targetCtx.shadowColor = "rgba(255, 255, 255, 0.18)";
  targetCtx.shadowBlur = 3;
  targetCtx.drawImage(off, x - localX, baselineY - localBaseline);
  targetCtx.restore();
}

/**
 * Pre-renders all member-independent animation layers once at startup:
 * - baseFrames[0..23]: Gambar 2 + scrim + twinkling stars + breathing avatar halo
 *   + back orbit + DELASTRO wordmark with starlight shimmer + divider + outer frame
 * - orbitFrontFrames[0..23]: front 3D orbit arc & front orbiting star nodes
 */
async function getPreRenderedTemplates(): Promise<PreRenderedTemplateCache> {
  if (cachedTemplates) return cachedTemplates;
  if (!cachedTemplatesPromise) {
    cachedTemplatesPromise = (async () => {
      const bgImg = await loadImage(BG_ASSET_PATH);

      // Build static cosmic artwork base once
      const staticBg = createCanvas(BANNER_WIDTH, BANNER_HEIGHT);
      const bgCtx = staticBg.getContext("2d");
      drawImageCover(bgCtx, bgImg, 0, 0, BANNER_WIDTH, BANNER_HEIGHT, 0.5, 0.48);

      const scrim = bgCtx.createLinearGradient(0, 0, BANNER_WIDTH, 0);
      scrim.addColorStop(0, "rgba(7, 9, 20, 0.44)");
      scrim.addColorStop(0.36, "rgba(10, 12, 26, 0.24)");
      scrim.addColorStop(0.66, "rgba(10, 11, 24, 0.44)");
      scrim.addColorStop(1, "rgba(7, 8, 20, 0.62)");
      bgCtx.fillStyle = scrim;
      bgCtx.fillRect(0, 0, BANNER_WIDTH, BANNER_HEIGHT);

      const vignette = bgCtx.createRadialGradient(
        BANNER_WIDTH * 0.5,
        BANNER_HEIGHT * 0.5,
        BANNER_HEIGHT * 0.24,
        BANNER_WIDTH * 0.5,
        BANNER_HEIGHT * 0.5,
        BANNER_WIDTH * 0.65,
      );
      vignette.addColorStop(0, "rgba(130, 150, 255, 0.04)");
      vignette.addColorStop(1, "rgba(4, 5, 14, 0.58)");
      bgCtx.fillStyle = vignette;
      bgCtx.fillRect(0, 0, BANNER_WIDTH, BANNER_HEIGHT);

      const baseFrames: Canvas[] = [];
      const orbitFrontFrames: Canvas[] = [];

      for (let i = 0; i < FRAMES; i++) {
        const t = i / FRAMES;
        const tau = t * Math.PI * 2;
        const pulse = 0.5 + 0.5 * Math.sin(tau);

        // --- Base Frame (everything behind avatar + static/animated hero wordmark) ---
        const base = createCanvas(BANNER_WIDTH, BANNER_HEIGHT);
        const ctx = base.getContext("2d");
        ctx.drawImage(staticBg, 0, 0);

        // Twinkling cosmic stars
        for (const star of TWINKLE_STARS) {
          const tw =
            0.2 + 0.8 * (0.5 + 0.5 * Math.sin(tau + star.phase * Math.PI * 2));
          if (star.sparkle) {
            drawFourPointSparkle(
              ctx,
              star.x,
              star.y,
              star.size * (0.65 + 0.45 * tw),
              tw * 0.9,
              star.color,
            );
          } else {
            ctx.save();
            ctx.globalAlpha = tw * 0.85;
            ctx.fillStyle = star.color;
            ctx.beginPath();
            ctx.arc(star.x, star.y, star.size * 0.42, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
        }

        // Breathing avatar halo glow
        const haloR = AVATAR_RADIUS * (1.58 + pulse * 0.14);
        const haloGlow = ctx.createRadialGradient(
          AVATAR_CX,
          AVATAR_CY,
          AVATAR_RADIUS * 0.65,
          AVATAR_CX,
          AVATAR_CY,
          haloR,
        );
        haloGlow.addColorStop(0, `rgba(165, 185, 255, ${0.28 + pulse * 0.12})`);
        haloGlow.addColorStop(
          0.55,
          `rgba(129, 140, 248, ${0.12 + pulse * 0.06})`,
        );
        haloGlow.addColorStop(1, "rgba(129, 140, 248, 0)");
        ctx.fillStyle = haloGlow;
        ctx.beginPath();
        ctx.arc(AVATAR_CX, AVATAR_CY, haloR, 0, Math.PI * 2);
        ctx.fill();

        // Orbit ring BACK half + back-side orbiting star nodes
        drawOrbitArc(
          ctx,
          AVATAR_CX,
          AVATAR_CY,
          ORBIT_RX,
          ORBIT_RY,
          ORBIT_ROT,
          Math.PI,
          Math.PI * 2,
          0.3,
        );

        const node1 = getOrbitPoint(
          AVATAR_CX,
          AVATAR_CY,
          ORBIT_RX,
          ORBIT_RY,
          ORBIT_ROT,
          tau - 0.25,
        );
        const node2 = getOrbitPoint(
          AVATAR_CX,
          AVATAR_CY,
          ORBIT_RX,
          ORBIT_RY,
          ORBIT_ROT,
          tau - 0.25 + Math.PI,
        );

        if (!node1.inFront) {
          drawOrbitNode(ctx, node1.x, node1.y, 3.8, "#f8fbff", false);
        }
        if (!node2.inFront) {
          drawOrbitNode(ctx, node2.x, node2.y, 2.9, "#c4b5fd", false);
        }

        // Hero "DELASTRO" wordmark with starlight shimmer
        drawDelastroHero(ctx, TEXT_X, 129, t);

        // Cosmic divider hairline under DELASTRO
        const lineGrad = ctx.createLinearGradient(
          TEXT_X + 2,
          144,
          TEXT_X + 150,
          144,
        );
        lineGrad.addColorStop(0, "rgba(199, 210, 254, 0.55)");
        lineGrad.addColorStop(0.55, "rgba(147, 197, 253, 0.3)");
        lineGrad.addColorStop(1, "rgba(147, 197, 253, 0)");
        ctx.fillStyle = lineGrad;
        ctx.fillRect(TEXT_X + 2, 143, 148, 1.4);

        // Outer glass frame hairline
        ctx.strokeStyle = "rgba(210, 222, 255, 0.2)";
        ctx.lineWidth = 2;
        ctx.strokeRect(1, 1, BANNER_WIDTH - 2, BANNER_HEIGHT - 2);

        baseFrames.push(base);

        // --- Front Orbit Layer (drawn OVER the member's circular avatar) ---
        const front = createCanvas(ORBIT_FRONT_W, BANNER_HEIGHT);
        const fctx = front.getContext("2d");
        drawOrbitArc(
          fctx,
          AVATAR_CX - ORBIT_FRONT_X,
          AVATAR_CY,
          ORBIT_RX,
          ORBIT_RY,
          ORBIT_ROT,
          0,
          Math.PI,
          0.56,
        );

        if (node1.inFront) {
          drawOrbitNode(
            fctx,
            node1.x - ORBIT_FRONT_X,
            node1.y,
            3.8,
            "#f8fbff",
            true,
          );
        }
        if (node2.inFront) {
          drawOrbitNode(
            fctx,
            node2.x - ORBIT_FRONT_X,
            node2.y,
            2.9,
            "#c4b5fd",
            true,
          );
        }

        orbitFrontFrames.push(front);
      }

      cachedTemplates = { baseFrames, orbitFrontFrames };
      return cachedTemplates;
    })().catch((err) => {
      cachedTemplatesPromise = null;
      throw err;
    });
  }
  return cachedTemplatesPromise;
}

export async function prewarmWelcomeBanner(): Promise<void> {
  await getPreRenderedTemplates();
}

async function fetchAvatarImage(avatarUrl: string): Promise<Image | null> {
  const now = Date.now();
  const cached = avatarCache.get(avatarUrl);
  if (cached && cached.expiresAt > now) {
    return cached.image;
  }

  try {
    const res = await request(avatarUrl, {
      dispatcher: sharedCdnAgent,
      headersTimeout: 5_000,
      bodyTimeout: 5_000,
    });

    if (res.statusCode < 200 || res.statusCode >= 300) {
      await res.body.dump();
      return null;
    }

    const buffer = Buffer.from(await res.body.arrayBuffer());
    const image = await loadImage(buffer);

    if (avatarCache.size >= AVATAR_CACHE_MAX_ENTRIES) {
      const oldestKey = avatarCache.keys().next().value;
      if (oldestKey) avatarCache.delete(oldestKey);
    }
    avatarCache.set(avatarUrl, { image, expiresAt: now + AVATAR_CACHE_TTL_MS });
    return image;
  } catch {
    return null;
  }
}

function buildAvatarSprite(
  avatarImg: Image | null,
  username: string,
): Canvas {
  const pad = 20;
  const dim = (AVATAR_RADIUS + pad) * 2;
  const cx = dim / 2;
  const cy = dim / 2;

  const canvas = createCanvas(dim, dim);
  const ctx = canvas.getContext("2d");

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, AVATAR_RADIUS + 9.5, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(199, 210, 254, 0.22)";
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, AVATAR_RADIUS, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();

  if (avatarImg) {
    drawImageCover(
      ctx,
      avatarImg,
      cx - AVATAR_RADIUS,
      cy - AVATAR_RADIUS,
      AVATAR_RADIUS * 2,
      AVATAR_RADIUS * 2,
    );
  } else {
    const grad = ctx.createLinearGradient(
      cx - AVATAR_RADIUS,
      cy - AVATAR_RADIUS,
      cx + AVATAR_RADIUS,
      cy + AVATAR_RADIUS,
    );
    grad.addColorStop(0, "#312e81");
    grad.addColorStop(1, "#1e1b4b");
    ctx.fillStyle = grad;
    ctx.fillRect(
      cx - AVATAR_RADIUS,
      cy - AVATAR_RADIUS,
      AVATAR_RADIUS * 2,
      AVATAR_RADIUS * 2,
    );

    const initial = (username.trim()[0] || "D").toUpperCase();
    ctx.fillStyle = "#e0e7ff";
    ctx.font = `800 ${Math.round(AVATAR_RADIUS * 0.92)}px ${FONT_STACK}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(initial, cx, cy + 3);
  }
  ctx.restore();

  const ringGrad = ctx.createLinearGradient(
    cx - AVATAR_RADIUS,
    cy - AVATAR_RADIUS,
    cx + AVATAR_RADIUS,
    cy + AVATAR_RADIUS,
  );
  ringGrad.addColorStop(0, "#f1f5ff");
  ringGrad.addColorStop(0.5, "#a5b4fc");
  ringGrad.addColorStop(1, "#7c8cff");

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, AVATAR_RADIUS + 1.8, 0, Math.PI * 2);
  ctx.strokeStyle = ringGrad;
  ctx.lineWidth = 3.5;
  ctx.shadowColor = "rgba(165, 180, 252, 0.85)";
  ctx.shadowBlur = 12;
  ctx.stroke();
  ctx.restore();

  return canvas;
}

/**
 * Pre-renders the member's `welcome, @username` sprite ONCE per join,
 * then each animation frame simply blits it with `globalAlpha` & `offsetY`.
 */
function buildSubtitleSprite(
  username: string,
  maxWidth: number,
  mode: BannerMode,
): { canvas: Canvas; offsetX: number; offsetY: number } {
  const padX = 14;
  const padTop = 34;
  const padBottom = 18;
  const canvas = createCanvas(maxWidth + padX * 2, padTop + padBottom);
  const ctx = canvas.getContext("2d");

  const isGoodbye = mode === "goodbye";
  const prefix = isGoodbye ? "goodbye, " : "welcome, ";
  const cleanHandle = `@${username.trim() || "member"}`;

  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";

  let fontSize = 21;
  let prefixW = 0;
  let handleW = 0;
  let displayHandle = cleanHandle;

  while (fontSize >= 14) {
    ctx.font = `500 ${fontSize}px ${FONT_STACK}`;
    prefixW = ctx.measureText(prefix).width;
    ctx.font = `700 ${fontSize}px ${FONT_STACK}`;
    handleW = ctx.measureText(displayHandle).width;

    if (prefixW + handleW <= maxWidth) break;
    fontSize -= 1;
  }

  if (prefixW + handleW > maxWidth) {
    ctx.font = `700 ${fontSize}px ${FONT_STACK}`;
    while (
      displayHandle.length > 4 &&
      prefixW + ctx.measureText(`${displayHandle}…`).width > maxWidth
    ) {
      displayHandle = displayHandle.slice(0, -1);
    }
    displayHandle = `${displayHandle}…`;
  }

  ctx.font = `500 ${fontSize}px ${FONT_STACK}`;
  ctx.fillStyle = isGoodbye
    ? "rgba(253, 186, 200, 0.9)"
    : "rgba(203, 213, 255, 0.88)";
  ctx.shadowColor = isGoodbye
    ? "rgba(244, 63, 94, 0.42)"
    : "rgba(129, 140, 248, 0.35)";
  ctx.shadowBlur = 7;
  ctx.fillText(prefix, padX, padTop);

  ctx.font = `700 ${fontSize}px ${FONT_STACK}`;
  ctx.fillStyle = isGoodbye ? "#fff1f2" : "#f8fbff";
  ctx.shadowColor = isGoodbye
    ? "rgba(251, 113, 133, 0.72)"
    : "rgba(147, 197, 253, 0.72)";
  ctx.shadowBlur = 10;
  ctx.fillText(displayHandle, padX + prefixW, padTop);

  return { canvas, offsetX: -padX, offsetY: -padTop };
}

/**
 * Pre-renders the `MEMBER #...` / `MEMBERS ...` pill sprite ONCE per event.
 */
function buildMemberBadgeSprite(
  memberCount: number,
  mode: BannerMode,
): {
  canvas: Canvas;
  drawX: number;
  drawY: number;
  dotCenterX: number;
  dotCenterY: number;
  dotFill: string;
  dotGlow: string;
} {
  const isGoodbye = mode === "goodbye";
  const label = isGoodbye
    ? `MEMBERS ${formatMemberNumber(memberCount)}`
    : `MEMBER #${formatMemberNumber(memberCount)}`;
  const tracking = 1.8;
  const dotRadius = 2.8;
  const dotGap = 8.5;
  const padLeft = 12;
  const padRight = 14;
  const pillH = 26;

  const measureCanvas = createCanvas(10, 10);
  const mctx = measureCanvas.getContext("2d");
  mctx.font = `700 11px ${FONT_STACK}`;
  const textWidth = measureTrackedText(mctx, label, tracking);

  const pillW = Math.ceil(
    padLeft + dotRadius * 2 + dotGap + textWidth + padRight,
  );
  const canvas = createCanvas(pillW + 4, pillH + 4);
  const ctx = canvas.getContext("2d");

  const ox = 2;
  const oy = 2;
  const midY = oy + pillH / 2;

  drawRoundedRectPath(ctx, ox, oy, pillW, pillH, pillH / 2);
  ctx.fillStyle = isGoodbye
    ? "rgba(24, 10, 20, 0.72)"
    : "rgba(10, 13, 28, 0.68)";
  ctx.fill();

  const borderGrad = ctx.createLinearGradient(ox, oy, ox + pillW, oy + pillH);
  if (isGoodbye) {
    borderGrad.addColorStop(0, "rgba(254, 205, 211, 0.45)");
    borderGrad.addColorStop(0.5, "rgba(251, 113, 133, 0.34)");
    borderGrad.addColorStop(1, "rgba(196, 181, 253, 0.32)");
  } else {
    borderGrad.addColorStop(0, "rgba(224, 231, 255, 0.42)");
    borderGrad.addColorStop(0.5, "rgba(147, 197, 253, 0.28)");
    borderGrad.addColorStop(1, "rgba(196, 181, 253, 0.36)");
  }
  ctx.strokeStyle = borderGrad;
  ctx.lineWidth = 1.1;
  ctx.stroke();

  const localDotX = ox + padLeft + dotRadius;
  ctx.font = `700 11px ${FONT_STACK}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = isGoodbye
    ? "rgba(255, 241, 242, 0.94)"
    : "rgba(236, 242, 255, 0.94)";
  drawTrackedText(
    ctx,
    label,
    localDotX + dotRadius + dotGap,
    midY + 0.5,
    tracking,
  );

  const drawX = BANNER_WIDTH - pillW - 20 - ox;
  const drawY = 18 - oy;

  return {
    canvas,
    drawX,
    drawY,
    dotCenterX: drawX + localDotX,
    dotCenterY: drawY + midY,
    dotFill: isGoodbye ? "#fb7185" : "#4ade80",
    dotGlow: isGoodbye ? "#f43f5e" : "#22c55e",
  };
}

function getSubtitleEnvelope(t: number): { alpha: number; offsetY: number } {
  const fadeInEnd = 0.24;
  const fadeOutStart = 0.84;

  if (t < fadeInEnd) {
    const p = t / fadeInEnd;
    const eased = 1 - (1 - p) ** 3;
    return { alpha: eased, offsetY: (1 - eased) * 8 };
  }

  if (t <= fadeOutStart) {
    return { alpha: 1, offsetY: 0 };
  }

  const p = (t - fadeOutStart) / (1 - fadeOutStart);
  const eased = p * p;
  return { alpha: 1 - eased, offsetY: -eased * 4 };
}

function compositeMemberFrame(
  ctx: SKRSContext2D,
  templates: PreRenderedTemplateCache,
  avatarSprite: Canvas,
  subtitleSprite: { canvas: Canvas; offsetX: number; offsetY: number },
  badgeSprite: {
    canvas: Canvas;
    drawX: number;
    drawY: number;
    dotCenterX: number;
    dotCenterY: number;
    dotFill: string;
    dotGlow: string;
  },
  frameIndex: number,
): void {
  const t = frameIndex / FRAMES;
  const pulse = 0.5 + 0.5 * Math.sin(t * Math.PI * 2);

  // 1. Pre-rendered cosmic background + stars + halo + back orbit + shimmering DELASTRO
  ctx.drawImage(templates.baseFrames[frameIndex]!, 0, 0);

  // 2. Member circular avatar sprite
  ctx.drawImage(
    avatarSprite,
    AVATAR_CX - avatarSprite.width / 2,
    AVATAR_CY - avatarSprite.height / 2,
  );

  // 3. Pre-rendered 3D front orbit ring & front star nodes
  ctx.drawImage(templates.orbitFrontFrames[frameIndex]!, ORBIT_FRONT_X, 0);

  // 4. Member badge sprite + subtle pulsing status dot
  ctx.drawImage(badgeSprite.canvas, badgeSprite.drawX, badgeSprite.drawY);
  ctx.save();
  ctx.beginPath();
  ctx.arc(badgeSprite.dotCenterX, badgeSprite.dotCenterY, 2.8, 0, Math.PI * 2);
  ctx.fillStyle = badgeSprite.dotFill;
  ctx.shadowColor = badgeSprite.dotGlow;
  ctx.shadowBlur = 5 + pulse * 5;
  ctx.fill();
  ctx.restore();

  // 5. Fade-in "welcome, @username" sprite
  const { alpha, offsetY } = getSubtitleEnvelope(t);
  if (alpha > 0.02) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.drawImage(
      subtitleSprite.canvas,
      TEXT_X + 2 + subtitleSprite.offsetX,
      SUBTITLE_BASELINE_Y + offsetY + subtitleSprite.offsetY,
    );
    ctx.restore();
  }
}

export async function renderWelcomeBannerFrame(
  input: WelcomeBannerInput,
  t: number,
): Promise<Buffer> {
  const [templates, avatarImg] = await Promise.all([
    getPreRenderedTemplates(),
    fetchAvatarImage(input.avatarUrl),
  ]);

  const mode: BannerMode = input.mode ?? "welcome";
  const avatarSprite = buildAvatarSprite(avatarImg, input.username);
  const subtitleSprite = buildSubtitleSprite(
    input.username,
    BANNER_WIDTH - TEXT_X - 24,
    mode,
  );
  const badgeSprite = buildMemberBadgeSprite(input.memberCount, mode);

  const frameIndex = Math.max(
    0,
    Math.min(FRAMES - 1, Math.round(t * FRAMES) % FRAMES),
  );
  const canvas = createCanvas(BANNER_WIDTH, BANNER_HEIGHT);
  compositeMemberFrame(
    canvas.getContext("2d"),
    templates,
    avatarSprite,
    subtitleSprite,
    badgeSprite,
    frameIndex,
  );
  return canvas.toBuffer("image/png");
}

export async function renderWelcomeBanner(
  input: WelcomeBannerInput,
): Promise<Buffer> {
  const [templates, avatarImg] = await Promise.all([
    getPreRenderedTemplates(),
    fetchAvatarImage(input.avatarUrl),
  ]);

  const mode: BannerMode = input.mode ?? "welcome";
  const avatarSprite = buildAvatarSprite(avatarImg, input.username);
  const subtitleSprite = buildSubtitleSprite(
    input.username,
    BANNER_WIDTH - TEXT_X - 24,
    mode,
  );
  const badgeSprite = buildMemberBadgeSprite(input.memberCount, mode);

  const frameCanvas = createCanvas(BANNER_WIDTH, BANNER_HEIGHT);
  const ctx = frameCanvas.getContext("2d");

  const rawFrames: Uint8Array[] = [];

  for (let i = 0; i < FRAMES; i++) {
    compositeMemberFrame(
      ctx,
      templates,
      avatarSprite,
      subtitleSprite,
      badgeSprite,
      i,
    );
    const frameData = ctx.getImageData(0, 0, BANNER_WIDTH, BANNER_HEIGHT).data;
    rawFrames.push(new Uint8Array(frameData));
  }

  // Sample 2 representative frames (shimmer + full subtitle + avatar) for a shared 256-color palette
  const sampleIndices = [4, 11];
  const sampleStride = 16;
  const pixelsPerSample = Math.ceil((BANNER_WIDTH * BANNER_HEIGHT) / 4);
  const sampleBuf = new Uint8Array(sampleIndices.length * pixelsPerSample * 4);
  let outOffset = 0;

  for (const idx of sampleIndices) {
    const src = rawFrames[idx]!;
    for (let p = 0; p < src.length; p += sampleStride) {
      sampleBuf[outOffset++] = src[p]!;
      sampleBuf[outOffset++] = src[p + 1]!;
      sampleBuf[outOffset++] = src[p + 2]!;
      sampleBuf[outOffset++] = 255;
    }
  }

  const palette = quantize(sampleBuf.subarray(0, outOffset), 256, {
    format: "rgb565",
  });

  const gif = GIFEncoder();
  for (let i = 0; i < rawFrames.length; i++) {
    const index = applyPalette(rawFrames[i]!, palette, "rgb565");
    gif.writeFrame(index, BANNER_WIDTH, BANNER_HEIGHT, {
      palette: i === 0 ? palette : undefined,
      delay: FRAME_DELAY_MS,
      repeat: 0,
    });
  }

  gif.finish();
  return Buffer.from(gif.bytes());
}

export async function closeWelcomeBannerResources(): Promise<void> {
  avatarCache.clear();
  await sharedCdnAgent.close().catch(() => {});
  sharedCdnAgent = createResilientRestAgent();
}
