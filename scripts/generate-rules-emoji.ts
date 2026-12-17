import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { createCanvas, type SKRSContext2D } from "@napi-rs/canvas";
import gifenc from "gifenc";

const { applyPalette, GIFEncoder, quantize } = gifenc;

const SIZE = 128;
const FRAMES = 24;
const DELAY_MS = 50; // 20 fps, 1.2s seamless loop

/**
 * Rounded heraldic shield path matching the user's reference silhouette.
 * Centered around (64, 64), scaled by `scale`.
 */
function traceShieldPath(ctx: SKRSContext2D, scale = 1): void {
  const cx = 64;
  const cy = 63;
  const s = (v: number) => cx + (v - cx) * scale;
  const sy = (v: number) => cy + (v - cy) * scale;

  ctx.beginPath();
  // Top-center crest
  ctx.moveTo(s(64), sy(12));
  // Top-right curve to upper-right shoulder
  ctx.bezierCurveTo(s(85), sy(12), s(106), sy(21), s(110), sy(35));
  // Right flank curving smoothly down toward lower taper
  ctx.bezierCurveTo(s(114), sy(52), s(109), sy(78), s(94), sy(96));
  // Lower-right curve into rounded bottom tip
  ctx.bezierCurveTo(s(84), sy(108), s(72), sy(116), s(64), sy(116));
  // Lower-left curve from bottom tip
  ctx.bezierCurveTo(s(56), sy(116), s(44), sy(108), s(34), sy(96));
  // Left flank back up to upper-left shoulder
  ctx.bezierCurveTo(s(19), sy(78), s(14), sy(52), s(18), sy(35));
  // Top-left curve back to top-center crest
  ctx.bezierCurveTo(s(22), sy(21), s(43), sy(12), s(64), sy(12));
  ctx.closePath();
}

/**
 * Rounded 5-point star centered at (cx, cy).
 */
function traceRoundedStarPath(
  ctx: SKRSContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
): void {
  const points: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < 10; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? outerR : innerR;
    points.push({
      x: cx + Math.cos(angle) * r,
      y: cy + Math.sin(angle) * r,
    });
  }

  ctx.beginPath();
  const len = points.length;
  for (let i = 0; i < len; i++) {
    const prev = points[(i - 1 + len) % len];
    const curr = points[i];
    const next = points[(i + 1) % len];

    // Smooth corner rounding using quadratic curves
    const round = i % 2 === 0 ? 0.16 : 0.22;
    const p1x = curr.x + (prev.x - curr.x) * round;
    const p1y = curr.y + (prev.y - curr.y) * round;
    const p2x = curr.x + (next.x - curr.x) * round;
    const p2y = curr.y + (next.y - curr.y) * round;

    if (i === 0) {
      ctx.moveTo(p1x, p1y);
    } else {
      ctx.lineTo(p1x, p1y);
    }
    ctx.quadraticCurveTo(curr.x, curr.y, p2x, p2y);
  }
  ctx.closePath();
}

function drawFourPointSparkle(
  ctx: SKRSContext2D,
  x: number,
  y: number,
  size: number,
  alpha: number,
  color = "#ffffff",
): void {
  if (size <= 0.4 || alpha <= 0.05) return;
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

// Deterministic twinkling stars inside the galaxy shield
const INTERIOR_STARS = [
  { x: 35, y: 39, r: 1.8, phase: 0.0, color: "#ffffff" },
  { x: 92, y: 40, r: 2.0, phase: 0.32, color: "#bae6fd" },
  { x: 28, y: 63, r: 1.5, phase: 0.65, color: "#e9d5ff" },
  { x: 99, y: 64, r: 1.7, phase: 0.18, color: "#ffffff" },
  { x: 42, y: 88, r: 1.9, phase: 0.48, color: "#c7d2fe" },
  { x: 86, y: 86, r: 1.6, phase: 0.82, color: "#f5d0fe" },
  { x: 64, y: 27, r: 1.6, phase: 0.24, color: "#e0f2fe" },
  { x: 64, y: 98, r: 1.8, phase: 0.57, color: "#ffffff" },
  { x: 47, y: 31, r: 1.2, phase: 0.74, color: "#93c5fd" },
  { x: 82, y: 32, r: 1.2, phase: 0.11, color: "#ddd6fe" },
  { x: 34, y: 76, r: 1.3, phase: 0.9, color: "#ffffff" },
  { x: 93, y: 76, r: 1.3, phase: 0.42, color: "#a5f3fc" },
];

function renderFrame(frameIndex: number): ReturnType<typeof createCanvas> {
  const t = frameIndex / FRAMES; // 0 .. <1 seamless cycle
  const tau = t * Math.PI * 2;
  const pulse = 0.5 + 0.5 * Math.sin(tau);

  const canvas = createCanvas(SIZE, SIZE);
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, SIZE, SIZE);

  // 1. OUTER METALLIC COSMIC SHIELD RIM
  ctx.save();
  traceShieldPath(ctx, 1.0);
  ctx.clip();

  // Base cosmic silver-lavender-indigo metallic bevel gradient
  const rimGrad = ctx.createLinearGradient(16, 12, 112, 116);
  rimGrad.addColorStop(0, "#f1f5ff");
  rimGrad.addColorStop(0.26, "#a5b4fc");
  rimGrad.addColorStop(0.55, "#818cf8");
  rimGrad.addColorStop(0.82, "#6366f1");
  rimGrad.addColorStop(1, "#4338ca");
  ctx.fillStyle = rimGrad;
  ctx.fillRect(0, 0, SIZE, SIZE);

  // Subtle top bevel highlight
  const topHighlight = ctx.createRadialGradient(54, 24, 6, 64, 52, 72);
  topHighlight.addColorStop(0, "rgba(255, 255, 255, 0.55)");
  topHighlight.addColorStop(0.6, "rgba(224, 231, 255, 0.12)");
  topHighlight.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = topHighlight;
  ctx.fillRect(0, 0, SIZE, SIZE);

  // Animated sweeping diagonal starlight sheen across the metallic rim
  const sweepPos = -90 + t * 290;
  ctx.save();
  ctx.translate(sweepPos, 64);
  ctx.rotate(-0.45);
  const sheen = ctx.createLinearGradient(-22, 0, 22, 0);
  sheen.addColorStop(0, "rgba(255, 255, 255, 0)");
  sheen.addColorStop(0.42, "rgba(224, 242, 254, 0.45)");
  sheen.addColorStop(0.5, "rgba(255, 255, 255, 0.92)");
  sheen.addColorStop(0.58, "rgba(233, 213, 255, 0.45)");
  sheen.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = sheen;
  ctx.fillRect(-26, -120, 52, 240);
  ctx.restore();

  // Crisp subtle outer rim shadow for 3D depth
  traceShieldPath(ctx, 1.0);
  ctx.strokeStyle = "rgba(30, 27, 75, 0.65)";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();

  // 2. INNER GALAXY NEBULA SHIELD BODY
  ctx.save();
  traceShieldPath(ctx, 0.8);
  ctx.clip();

  // Deep cosmic midnight base
  const spaceBase = ctx.createLinearGradient(20, 18, 108, 110);
  spaceBase.addColorStop(0, "#17113a");
  spaceBase.addColorStop(0.5, "#0d0b24");
  spaceBase.addColorStop(1, "#070717");
  ctx.fillStyle = spaceBase;
  ctx.fillRect(0, 0, SIZE, SIZE);

  // Orbiting cosmic nebula clouds (violet, cyan-blue, magenta-indigo)
  const neb1X = 48 + Math.cos(tau) * 14;
  const neb1Y = 46 + Math.sin(tau) * 10;
  const neb1 = ctx.createRadialGradient(neb1X, neb1Y, 3, neb1X, neb1Y, 44);
  neb1.addColorStop(0, "rgba(168, 85, 247, 0.72)");
  neb1.addColorStop(0.5, "rgba(109, 40, 217, 0.34)");
  neb1.addColorStop(1, "rgba(109, 40, 217, 0)");
  ctx.fillStyle = neb1;
  ctx.fillRect(0, 0, SIZE, SIZE);

  const neb2X = 82 + Math.cos(tau + 2.2) * 14;
  const neb2Y = 74 + Math.sin(tau + 2.2) * 12;
  const neb2 = ctx.createRadialGradient(neb2X, neb2Y, 2, neb2X, neb2Y, 42);
  neb2.addColorStop(0, "rgba(56, 189, 248, 0.62)");
  neb2.addColorStop(0.5, "rgba(59, 130, 246, 0.25)");
  neb2.addColorStop(1, "rgba(59, 130, 246, 0)");
  ctx.fillStyle = neb2;
  ctx.fillRect(0, 0, SIZE, SIZE);

  const neb3X = 64 + Math.sin(tau * 2) * 10;
  const neb3Y = 90 + Math.cos(tau) * 8;
  const neb3 = ctx.createRadialGradient(neb3X, neb3Y, 2, neb3X, neb3Y, 34);
  neb3.addColorStop(0, "rgba(232, 121, 249, 0.45)");
  neb3.addColorStop(1, "rgba(232, 121, 249, 0)");
  ctx.fillStyle = neb3;
  ctx.fillRect(0, 0, SIZE, SIZE);

  // Subtle diagonal galaxy dust band
  ctx.save();
  ctx.translate(64, 62);
  ctx.rotate(-0.48);
  const bandGrad = ctx.createLinearGradient(-50, 0, 50, 0);
  bandGrad.addColorStop(0, "rgba(147, 197, 253, 0)");
  bandGrad.addColorStop(0.35, "rgba(196, 181, 253, 0.22)");
  bandGrad.addColorStop(0.65, "rgba(125, 211, 252, 0.24)");
  bandGrad.addColorStop(1, "rgba(147, 197, 253, 0)");
  ctx.fillStyle = bandGrad;
  ctx.fillRect(-55, -14, 110, 28);
  ctx.restore();

  // Twinkling interior stars
  for (const star of INTERIOR_STARS) {
    const twinkle = 0.28 + 0.72 * (0.5 + 0.5 * Math.sin(tau + star.phase * Math.PI * 2));
    ctx.save();
    ctx.globalAlpha = twinkle;
    ctx.fillStyle = star.color;
    ctx.beginPath();
    ctx.arc(star.x, star.y, star.r * (0.75 + 0.35 * twinkle), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Inner shadow bevel along the rim seam (gives rich inset depth like original icon)
  traceShieldPath(ctx, 0.8);
  ctx.strokeStyle = "rgba(6, 5, 20, 0.75)";
  ctx.lineWidth = 5;
  ctx.stroke();

  // Soft cosmic radial glow behind the center star (pulsing smoothly)
  const starGlowR = 32 + pulse * 8;
  const starGlow = ctx.createRadialGradient(64, 61, 4, 64, 61, starGlowR);
  starGlow.addColorStop(0, `rgba(224, 242, 254, ${0.42 + pulse * 0.24})`);
  starGlow.addColorStop(0.55, `rgba(165, 180, 252, ${0.22 + pulse * 0.14})`);
  starGlow.addColorStop(1, "rgba(129, 140, 248, 0)");
  ctx.fillStyle = starGlow;
  ctx.beginPath();
  ctx.arc(64, 61, starGlowR, 0, Math.PI * 2);
  ctx.fill();

  // 3. CENTER 5-POINT STAR (celestial luminous white-ice-lavender)
  const starScale = 1 + pulse * 0.045;
  ctx.save();
  traceRoundedStarPath(ctx, 64, 61, 25.5 * starScale, 11.8 * starScale);
  const starGrad = ctx.createLinearGradient(44, 38, 84, 86);
  starGrad.addColorStop(0, "#ffffff");
  starGrad.addColorStop(0.55, "#eef2ff");
  starGrad.addColorStop(1, "#c7d2fe");
  ctx.fillStyle = starGrad;
  ctx.shadowColor = "rgba(199, 210, 254, 0.9)";
  ctx.shadowBlur = 10 + pulse * 6;
  ctx.fill();

  // Subtle crisp star edge
  ctx.strokeStyle = "rgba(255, 255, 255, 0.9)";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();

  // Two twinkling 4-point sparkles inside upper-right and lower-left
  const sp1 = Math.max(0, Math.sin(tau));
  const sp2 = Math.max(0, Math.sin(tau + Math.PI));
  drawFourPointSparkle(ctx, 88, 37, 6.5 * sp1, sp1, "#ffffff");
  drawFourPointSparkle(ctx, 40, 84, 5.5 * sp2, sp2, "#e0f2fe");

  ctx.restore();

  // Crisp inner rim edge highlight
  ctx.save();
  traceShieldPath(ctx, 0.8);
  ctx.strokeStyle = "rgba(224, 231, 255, 0.32)";
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();

  // 4. Crisp 1-bit alpha cleanup for clean GIF edges (no ugly white/gray halo)
  const imgData = ctx.getImageData(0, 0, SIZE, SIZE);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3];
    if (a < 140) {
      d[i] = 0;
      d[i + 1] = 0;
      d[i + 2] = 0;
      d[i + 3] = 0;
    } else {
      // Un-premultiply slightly against dark cosmic edge so Discord dark mode looks razor crisp
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);

  return canvas;
}

async function main(): Promise<void> {
  const outGifPath = path.resolve("assets", "emojis", "rules_galaxy.gif");
  const scratchDir =
    "C:/Users/Admin/.gemini/antigravity/brain/aaa75de5-7565-41a2-8ad4-c4df8a68f53e/scratch";

  await mkdir(path.dirname(outGifPath), { recursive: true });
  await mkdir(scratchDir, { recursive: true });

  const gif = GIFEncoder();
  const previewFrames: Array<ReturnType<typeof createCanvas>> = [];

  for (let i = 0; i < FRAMES; i++) {
    const frameCanvas = renderFrame(i);
    if (i === 0 || i === 6 || i === 12 || i === 18) {
      previewFrames.push(frameCanvas);
    }

    const ctx = frameCanvas.getContext("2d");
    const { data } = ctx.getImageData(0, 0, SIZE, SIZE);

    // Reserve index 0 for transparency by quantizing RGBA with 128 colors
    const palette = quantize(data, 128, { format: "rgba4444", oneBitAlpha: true });
    let transparentIndex = palette.findIndex((c) => c[3] === 0);
    if (transparentIndex === -1) {
      palette.push([0, 0, 0, 0]);
      transparentIndex = palette.length - 1;
    }

    const index = applyPalette(data, palette, "rgba4444");
    // Ensure every transparent pixel maps cleanly to transparentIndex
    for (let p = 0; p < SIZE * SIZE; p++) {
      if (data[p * 4 + 3] === 0) {
        index[p] = transparentIndex;
      }
    }

    gif.writeFrame(index, SIZE, SIZE, {
      palette,
      delay: DELAY_MS,
      repeat: 0,
      transparent: true,
      transparentIndex,
      dispose: 2,
    });
  }

  gif.finish();
  const gifBytes = Buffer.from(gif.bytes());
  await writeFile(outGifPath, gifBytes);

  // Build 4-frame preview sheet on Discord dark button background
  const sheet = createCanvas(SIZE * 4 + 50, SIZE + 56);
  const sctx = sheet.getContext("2d");
  sctx.fillStyle = "#2b2d31";
  sctx.fillRect(0, 0, sheet.width, sheet.height);

  previewFrames.forEach((frame, idx) => {
    const x = 10 + idx * (SIZE + 10);
    sctx.fillStyle = "#383a40";
    sctx.fillRect(x, 12, SIZE, SIZE);
    sctx.drawImage(frame, x, 12);

    // Also render actual Discord button-size preview (20x20) underneath
    sctx.fillStyle = "#383a40";
    sctx.fillRect(x + 20, SIZE + 20, 88, 28);
    sctx.drawImage(frame, x + 28, SIZE + 24, 20, 20);
    sctx.fillStyle = "#f2f3f5";
    sctx.font = "600 13px 'Segoe UI', sans-serif";
    sctx.fillText("Rules", x + 54, SIZE + 39);
  });

  await writeFile(
    path.join(scratchDir, "rules-emoji-frames.png"),
    sheet.toBuffer("image/png"),
  );

  console.log(
    `Generated ${outGifPath}: ${gifBytes.length} bytes (${(gifBytes.length / 1024).toFixed(1)} KB, ${FRAMES} frames)`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
