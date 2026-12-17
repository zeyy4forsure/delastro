import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { createCanvas, type SKRSContext2D } from "@napi-rs/canvas";
import gifenc from "gifenc";

const { applyPalette, GIFEncoder, quantize } = gifenc;

const SIZE = 128;
const FRAMES = 24;
const DELAY_MS = 55;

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

function drawSheen(ctx: SKRSContext2D, t: number): void {
  const sweepX = -70 + t * 260;
  ctx.save();
  ctx.translate(sweepX, 64);
  ctx.rotate(-0.44);
  const sheen = ctx.createLinearGradient(-20, 0, 20, 0);
  sheen.addColorStop(0, "rgba(255, 255, 255, 0)");
  sheen.addColorStop(0.45, "rgba(251, 207, 232, 0.5)");
  sheen.addColorStop(0.5, "rgba(255, 255, 255, 0.95)");
  sheen.addColorStop(0.55, "rgba(233, 213, 255, 0.5)");
  sheen.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = sheen;
  ctx.fillRect(-24, -120, 48, 240);
  ctx.restore();
}

/**
 * Iconic Discord Server Boost vertical hexagonal crystal silhouette,
 * reimagined in Delastro cosmic nitro-pink & violet galaxy theme.
 */
function traceBoosterCrystal(ctx: SKRSContext2D, scale = 1): void {
  const cx = 64;
  const cy = 64;
  const s = (x: number, y: number): [number, number] => [
    cx + (x - cx) * scale,
    cy + (y - cy) * scale,
  ];
  ctx.beginPath();
  ctx.moveTo(...s(64, 10));
  ctx.lineTo(...s(104, 42));
  ctx.lineTo(...s(104, 86));
  ctx.lineTo(...s(64, 118));
  ctx.lineTo(...s(24, 86));
  ctx.lineTo(...s(24, 42));
  ctx.closePath();
}

function renderFrame(i: number): ReturnType<typeof createCanvas> {
  const t = i / FRAMES;
  const tau = t * Math.PI * 2;
  const pulse = 0.5 + 0.5 * Math.sin(tau);
  const floatY = Math.sin(tau) * 2.2;

  const canvas = createCanvas(SIZE, SIZE);
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, SIZE, SIZE);

  ctx.save();
  ctx.translate(0, floatY);

  // Outer metallic nitro-pink-lavender crystal rim
  ctx.save();
  traceBoosterCrystal(ctx, 1.0);
  ctx.clip();
  const rim = ctx.createLinearGradient(24, 10, 104, 118);
  rim.addColorStop(0, "#fff1f7");
  rim.addColorStop(0.3, "#f472b6");
  rim.addColorStop(0.65, "#c084fc");
  rim.addColorStop(1, "#7e22ce");
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, SIZE, SIZE);
  drawSheen(ctx, t);
  ctx.restore();

  // Inner galaxy nebula crystal facets
  ctx.save();
  traceBoosterCrystal(ctx, 0.84);
  ctx.clip();

  const base = ctx.createLinearGradient(24, 16, 104, 112);
  base.addColorStop(0, "#3b0764");
  base.addColorStop(0.5, "#1e0a3c");
  base.addColorStop(1, "#0f0722");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, SIZE, SIZE);

  const n1x = 48 + Math.cos(tau) * 14;
  const n1y = 48 + Math.sin(tau) * 12;
  const neb1 = ctx.createRadialGradient(n1x, n1y, 3, n1x, n1y, 44);
  neb1.addColorStop(0, "rgba(244, 114, 182, 0.92)");
  neb1.addColorStop(1, "rgba(244, 114, 182, 0)");
  ctx.fillStyle = neb1;
  ctx.fillRect(0, 0, SIZE, SIZE);

  const n2x = 80 + Math.cos(tau + 2.4) * 14;
  const n2y = 82 + Math.sin(tau + 2.4) * 12;
  const neb2 = ctx.createRadialGradient(n2x, n2y, 3, n2x, n2y, 42);
  neb2.addColorStop(0, "rgba(192, 132, 252, 0.88)");
  neb2.addColorStop(1, "rgba(192, 132, 252, 0)");
  ctx.fillStyle = neb2;
  ctx.fillRect(0, 0, SIZE, SIZE);

  // Inner luminous boost diamond core
  ctx.save();
  const sc = 0.42 + pulse * 0.05;
  traceBoosterCrystal(ctx, sc);
  const coreGrad = ctx.createLinearGradient(44, 34, 84, 94);
  coreGrad.addColorStop(0, "#ffffff");
  coreGrad.addColorStop(0.5, "#fbcfe8");
  coreGrad.addColorStop(1, "#e879f9");
  ctx.fillStyle = coreGrad;
  ctx.fill();
  ctx.restore();

  // Facet highlight lines
  ctx.strokeStyle = "rgba(255, 255, 255, 0.45)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(64, 18);
  ctx.lineTo(64, 110);
  ctx.moveTo(30, 46);
  ctx.lineTo(98, 82);
  ctx.moveTo(98, 46);
  ctx.lineTo(30, 82);
  ctx.stroke();

  drawSheen(ctx, t);
  ctx.restore();

  ctx.restore();

  // Alternating cosmic sparkles
  const sp1 = Math.max(0, Math.sin(tau));
  const sp2 = Math.max(0, Math.sin(tau + Math.PI));
  drawFourPointSparkle(ctx, 102, 22, 9 * sp1, sp1, "#fce7f3");
  drawFourPointSparkle(ctx, 24, 102, 7.5 * sp2, sp2, "#f5d0fe");

  // Crisp 1-bit GIF alpha
  const imgData = ctx.getImageData(0, 0, SIZE, SIZE);
  const d = imgData.data;
  for (let p = 0; p < d.length; p += 4) {
    if (d[p + 3]! < 130) {
      d[p] = 0;
      d[p + 1] = 0;
      d[p + 2] = 0;
      d[p + 3] = 0;
    } else {
      d[p + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);

  return canvas;
}

async function main(): Promise<void> {
  const outPath = path.resolve("assets", "emojis", "booster_galaxy.gif");
  await mkdir(path.dirname(outPath), { recursive: true });

  const gif = GIFEncoder();
  for (let i = 0; i < FRAMES; i++) {
    const canvas = renderFrame(i);
    const { data } = canvas.getContext("2d").getImageData(0, 0, SIZE, SIZE);
    const palette = quantize(data, 128, {
      format: "rgba4444",
      oneBitAlpha: true,
    });
    let transparentIndex = palette.findIndex((c) => c[3] === 0);
    if (transparentIndex === -1) {
      palette.push([0, 0, 0, 0]);
      transparentIndex = palette.length - 1;
    }
    const index = applyPalette(data, palette, "rgba4444");
    for (let p = 0; p < SIZE * SIZE; p++) {
      if (data[p * 4 + 3] === 0) index[p] = transparentIndex;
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
  const bytes = Buffer.from(gif.bytes());
  await writeFile(outPath, bytes);
  console.log(
    `Generated ${outPath}: ${bytes.length} bytes (${(bytes.length / 1024).toFixed(1)} KB, ${FRAMES} frames)`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
