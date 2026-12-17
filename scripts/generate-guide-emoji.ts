import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { type Canvas, createCanvas, type SKRSContext2D } from "@napi-rs/canvas";
import gifenc from "gifenc";

const { applyPalette, GIFEncoder, quantize } = gifenc;

const SIZE = 128;
const FRAMES = 24;
const DELAY_MS = 55;

function drawSparkle(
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

function drawSheen(ctx: SKRSContext2D, t: number): void {
  const sweepX = -70 + t * 260;
  ctx.save();
  ctx.translate(sweepX, 64);
  ctx.rotate(-0.44);
  const sheen = ctx.createLinearGradient(-20, 0, 20, 0);
  sheen.addColorStop(0, "rgba(255, 255, 255, 0)");
  sheen.addColorStop(0.42, "rgba(186, 230, 253, 0.5)");
  sheen.addColorStop(0.5, "rgba(255, 255, 255, 0.94)");
  sheen.addColorStop(0.58, "rgba(221, 214, 254, 0.5)");
  sheen.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = sheen;
  ctx.fillRect(-24, -120, 48, 240);
  ctx.restore();
}

function renderGuideFrame(i: number): Canvas {
  const t = i / FRAMES;
  const tau = t * Math.PI * 2;
  const floatY = Math.sin(tau) * 2.0;
  const needleWobble = Math.sin(tau) * 0.22;

  const canvas = createCanvas(SIZE, SIZE);
  const ctx = canvas.getContext("2d");

  ctx.save();
  ctx.translate(0, floatY);

  // Outer sky-cyan -> indigo cosmic compass ring
  ctx.save();
  ctx.beginPath();
  ctx.arc(64, 64, 54, 0, Math.PI * 2);
  ctx.clip();
  const rim = ctx.createLinearGradient(10, 10, 118, 118);
  rim.addColorStop(0, "#e0f2fe");
  rim.addColorStop(0.35, "#38bdf8");
  rim.addColorStop(0.75, "#818cf8");
  rim.addColorStop(1, "#312e81");
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, SIZE, SIZE);
  drawSheen(ctx, t);
  ctx.restore();

  // Inner galaxy nebula face
  ctx.save();
  ctx.beginPath();
  ctx.arc(64, 64, 45, 0, Math.PI * 2);
  ctx.clip();

  const base = ctx.createLinearGradient(16, 16, 112, 112);
  base.addColorStop(0, "#0c2448");
  base.addColorStop(0.5, "#171442");
  base.addColorStop(1, "#09081e");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, SIZE, SIZE);

  const n1x = 46 + Math.cos(tau) * 14;
  const n1y = 46 + Math.sin(tau) * 12;
  const g1 = ctx.createRadialGradient(n1x, n1y, 3, n1x, n1y, 46);
  g1.addColorStop(0, "rgba(56, 189, 248, 0.92)");
  g1.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, SIZE, SIZE);

  const n2x = 82 + Math.cos(tau + 2.3) * 14;
  const n2y = 84 + Math.sin(tau + 2.3) * 12;
  const g2 = ctx.createRadialGradient(n2x, n2y, 3, n2x, n2y, 44);
  g2.addColorStop(0, "rgba(168, 85, 247, 0.86)");
  g2.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, SIZE, SIZE);

  // Cardinal tick dots
  ctx.fillStyle = "rgba(224, 242, 254, 0.78)";
  for (const [tx, ty] of [
    [64, 26],
    [102, 64],
    [64, 102],
    [26, 64],
  ] as const) {
    ctx.beginPath();
    ctx.arc(tx, ty, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }

  // Animated Star Compass Needle
  ctx.save();
  ctx.translate(64, 64);
  ctx.rotate(0.68 + needleWobble);

  // North half (glowing white-cyan)
  ctx.fillStyle = "#ffffff";
  ctx.shadowColor = "#38bdf8";
  ctx.shadowBlur = 12;
  ctx.beginPath();
  ctx.moveTo(0, -31);
  ctx.lineTo(10, 0);
  ctx.lineTo(-10, 0);
  ctx.closePath();
  ctx.fill();

  // South half (soft lavender-cyan)
  ctx.fillStyle = "#93c5fd";
  ctx.shadowBlur = 6;
  ctx.beginPath();
  ctx.moveTo(0, 31);
  ctx.lineTo(10, 0);
  ctx.lineTo(-10, 0);
  ctx.closePath();
  ctx.fill();

  // Center jewel pin
  ctx.fillStyle = "#0f172a";
  ctx.beginPath();
  ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#fde047";
  ctx.beginPath();
  ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  drawSheen(ctx, t);
  ctx.restore();

  ctx.restore();

  const sp1 = Math.max(0, Math.sin(tau));
  const sp2 = Math.max(0, Math.sin(tau + Math.PI));
  drawSparkle(ctx, 108, 22, 9 * sp1, sp1, "#bae6fd");
  drawSparkle(ctx, 18, 102, 8 * sp2, sp2, "#ddd6fe");
  return canvas;
}

async function main(): Promise<void> {
  const outDir = path.resolve(process.cwd(), "assets", "emojis");
  await mkdir(outDir, { recursive: true });

  const gif = GIFEncoder();
  for (let i = 0; i < FRAMES; i++) {
    const canvas = renderGuideFrame(i);
    const ctx = canvas.getContext("2d");
    const rgba = ctx.getImageData(0, 0, SIZE, SIZE).data;

    for (let p = 0; p < rgba.length; p += 4) {
      if ((rgba[p + 3] ?? 0) < 40) {
        rgba[p] = 0;
        rgba[p + 1] = 0;
        rgba[p + 2] = 0;
        rgba[p + 3] = 0;
      }
    }

    const palette = quantize(rgba, 256, {
      format: "rgba4444",
      oneBitAlpha: true,
    });
    const index = applyPalette(rgba, palette, "rgba4444");
    const transparentIndex = palette.findIndex((c) => (c[3] ?? 255) === 0);

    gif.writeFrame(index, SIZE, SIZE, {
      palette,
      delay: DELAY_MS,
      transparent: transparentIndex >= 0,
      transparentIndex: transparentIndex >= 0 ? transparentIndex : 0,
      dispose: 2,
    });
  }

  gif.finish();
  const bytes = Buffer.from(gif.bytes());
  const outPath = path.join(outDir, "guide_galaxy.gif");
  await writeFile(outPath, bytes);
  console.log(`guide_galaxy.gif: ${(bytes.length / 1024).toFixed(1)} KB`);
}

void main();
