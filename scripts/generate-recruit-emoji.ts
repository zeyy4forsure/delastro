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
  sheen.addColorStop(0.45, "rgba(167, 243, 208, 0.5)");
  sheen.addColorStop(0.5, "rgba(255, 255, 255, 0.95)");
  sheen.addColorStop(0.55, "rgba(186, 230, 253, 0.5)");
  sheen.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = sheen;
  ctx.fillRect(-24, -120, 48, 240);
  ctx.restore();
}

/**
 * Celestial Staff / Crew Crest Badge (emerald-cyan-indigo galaxy) for Open Recruitment.
 */
function renderFrame(i: number): ReturnType<typeof createCanvas> {
  const t = i / FRAMES;
  const tau = t * Math.PI * 2;
  const pulse = 0.5 + 0.5 * Math.sin(tau);

  const canvas = createCanvas(SIZE, SIZE);
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, SIZE, SIZE);

  const cx = 64;
  const cy = 64;

  // Outer octagonal celestial star-crest rim
  function traceCrest(rad: number): void {
    ctx.beginPath();
    for (let k = 0; k < 8; k++) {
      const a = -Math.PI / 2 + (k * Math.PI) / 4;
      const r = k % 2 === 0 ? rad : rad * 0.88;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  ctx.save();
  traceCrest(56);
  ctx.clip();
  const rim = ctx.createLinearGradient(12, 12, 116, 116);
  rim.addColorStop(0, "#ecfdf5");
  rim.addColorStop(0.32, "#34d399");
  rim.addColorStop(0.68, "#38bdf8");
  rim.addColorStop(1, "#6366f1");
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, SIZE, SIZE);
  drawSheen(ctx, t);
  ctx.restore();

  // Inner galaxy nebula chamber
  ctx.save();
  traceCrest(44);
  ctx.clip();

  const base = ctx.createLinearGradient(18, 18, 110, 110);
  base.addColorStop(0, "#0b2936");
  base.addColorStop(0.5, "#0d1636");
  base.addColorStop(1, "#080b1f");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, SIZE, SIZE);

  const n1x = 48 + Math.cos(tau) * 14;
  const n1y = 48 + Math.sin(tau) * 12;
  const neb1 = ctx.createRadialGradient(n1x, n1y, 3, n1x, n1y, 44);
  neb1.addColorStop(0, "rgba(52, 211, 153, 0.85)");
  neb1.addColorStop(1, "rgba(52, 211, 153, 0)");
  ctx.fillStyle = neb1;
  ctx.fillRect(0, 0, SIZE, SIZE);

  const n2x = 80 + Math.cos(tau + 2.4) * 14;
  const n2y = 82 + Math.sin(tau + 2.4) * 12;
  const neb2 = ctx.createRadialGradient(n2x, n2y, 3, n2x, n2y, 42);
  neb2.addColorStop(0, "rgba(56, 189, 248, 0.85)");
  neb2.addColorStop(1, "rgba(56, 189, 248, 0)");
  ctx.fillStyle = neb2;
  ctx.fillRect(0, 0, SIZE, SIZE);

  // Luminous pulsing 4-point crew commander star in center
  drawFourPointSparkle(ctx, cx, cy, 24 + pulse * 4, 1, "#ffffff");
  drawFourPointSparkle(ctx, cx, cy, 14 + pulse * 2, 0.9, "#a7f3d0");
  ctx.restore();

  // Corner sparkles
  const sp1 = Math.max(0, Math.sin(tau));
  const sp2 = Math.max(0, Math.sin(tau + Math.PI));
  drawFourPointSparkle(ctx, 104, 24, 9 * sp1, sp1, "#a7f3d0");
  drawFourPointSparkle(ctx, 24, 104, 7.5 * sp2, sp2, "#bae6fd");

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
  const outPath = path.resolve("assets", "emojis", "recruit_galaxy.gif");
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
