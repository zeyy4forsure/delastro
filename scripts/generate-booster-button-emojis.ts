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

function drawSheen(ctx: SKRSContext2D, t: number, tint: string): void {
  const sweepX = -70 + t * 260;
  ctx.save();
  ctx.translate(sweepX, 64);
  ctx.rotate(-0.44);
  const sheen = ctx.createLinearGradient(-20, 0, 20, 0);
  sheen.addColorStop(0, "rgba(255, 255, 255, 0)");
  sheen.addColorStop(0.42, tint);
  sheen.addColorStop(0.5, "rgba(255, 255, 255, 0.92)");
  sheen.addColorStop(0.58, tint);
  sheen.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = sheen;
  ctx.fillRect(-24, -120, 48, 240);
  ctx.restore();
}

function drawCosmicDisc(
  ctx: SKRSContext2D,
  t: number,
  tau: number,
  rimColors: [string, string, string, string],
  sheenTint: string,
  baseColors: [string, string, string],
  neb1: string,
  neb2: string,
  drawSymbol: () => void,
): void {
  ctx.save();
  ctx.beginPath();
  ctx.arc(64, 64, 54, 0, Math.PI * 2);
  ctx.clip();
  const rim = ctx.createLinearGradient(10, 10, 118, 118);
  rim.addColorStop(0, rimColors[0]);
  rim.addColorStop(0.35, rimColors[1]);
  rim.addColorStop(0.75, rimColors[2]);
  rim.addColorStop(1, rimColors[3]);
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, SIZE, SIZE);
  drawSheen(ctx, t, sheenTint);
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.arc(64, 64, 45, 0, Math.PI * 2);
  ctx.clip();

  const base = ctx.createLinearGradient(16, 16, 112, 112);
  base.addColorStop(0, baseColors[0]);
  base.addColorStop(0.5, baseColors[1]);
  base.addColorStop(1, baseColors[2]);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, SIZE, SIZE);

  const n1x = 46 + Math.cos(tau) * 14;
  const n1y = 46 + Math.sin(tau) * 12;
  const g1 = ctx.createRadialGradient(n1x, n1y, 3, n1x, n1y, 46);
  g1.addColorStop(0, neb1);
  g1.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, SIZE, SIZE);

  const n2x = 82 + Math.cos(tau + 2.3) * 14;
  const n2y = 84 + Math.sin(tau + 2.3) * 12;
  const g2 = ctx.createRadialGradient(n2x, n2y, 3, n2x, n2y, 44);
  g2.addColorStop(0, neb2);
  g2.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, SIZE, SIZE);

  drawSymbol();
  drawSheen(ctx, t, sheenTint);
  ctx.restore();
}

// 1. Atur Icon — Nitro-Pink Cosmic Image Frame
function renderIconFrame(i: number): Canvas {
  const t = i / FRAMES;
  const tau = t * Math.PI * 2;
  const floatY = Math.sin(tau) * 2.0;

  const canvas = createCanvas(SIZE, SIZE);
  const ctx = canvas.getContext("2d");

  ctx.save();
  ctx.translate(0, floatY);
  drawCosmicDisc(
    ctx,
    t,
    tau,
    ["#fdf2f8", "#f472b6", "#c084fc", "#7e22ce"],
    "rgba(251, 207, 232, 0.55)",
    ["#3b0764", "#1f0a3c", "#100720"],
    "rgba(244, 114, 182, 0.9)",
    "rgba(192, 132, 252, 0.85)",
    () => {
      ctx.save();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 4.5;
      ctx.shadowColor = "#f472b6";
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.roundRect(38, 42, 52, 44, 9);
      ctx.stroke();

      // Sun / Moon dot
      ctx.fillStyle = "#fbcfe8";
      ctx.beginPath();
      ctx.arc(53, 55, 5.5, 0, Math.PI * 2);
      ctx.fill();

      // Mountain silhouette
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.moveTo(43, 82);
      ctx.lineTo(59, 64);
      ctx.lineTo(70, 74);
      ctx.lineTo(78, 66);
      ctx.lineTo(86, 82);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    },
  );
  ctx.restore();

  const sp1 = Math.max(0, Math.sin(tau));
  const sp2 = Math.max(0, Math.sin(tau + Math.PI));
  drawSparkle(ctx, 108, 22, 9 * sp1, sp1, "#fbcfe8");
  drawSparkle(ctx, 18, 102, 8 * sp2, sp2, "#e9d5ff");
  return canvas;
}

// 2. Share ke Teman — Nitro-Pink Cosmic Duo/Share
function renderShareFrame(i: number): Canvas {
  const t = i / FRAMES;
  const tau = t * Math.PI * 2;
  const floatY = Math.sin(tau) * 2.0;

  const canvas = createCanvas(SIZE, SIZE);
  const ctx = canvas.getContext("2d");

  ctx.save();
  ctx.translate(0, floatY);
  drawCosmicDisc(
    ctx,
    t,
    tau,
    ["#fce7f3", "#f472b6", "#38bdf8", "#6d28d9"],
    "rgba(251, 207, 232, 0.55)",
    ["#3b0764", "#181340", "#0c0720"],
    "rgba(244, 114, 182, 0.9)",
    "rgba(56, 189, 248, 0.85)",
    () => {
      ctx.save();
      ctx.shadowColor = "#f472b6";
      ctx.shadowBlur = 10;

      // Secondary person (right)
      ctx.fillStyle = "#fbcfe8";
      ctx.beginPath();
      ctx.arc(77, 52, 9.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(77, 84, 17, Math.PI, Math.PI * 2);
      ctx.fill();

      // Primary person (left)
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(54, 50, 11.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(54, 86, 20, Math.PI, Math.PI * 2);
      ctx.fill();

      // Little plus/sparkle badge at top right
      drawSparkle(ctx, 84, 38, 7.5, 1, "#fef08a");
      ctx.restore();
    },
  );
  ctx.restore();

  const sp1 = Math.max(0, Math.sin(tau));
  const sp2 = Math.max(0, Math.sin(tau + Math.PI));
  drawSparkle(ctx, 108, 22, 9 * sp1, sp1, "#fbcfe8");
  drawSparkle(ctx, 18, 102, 8 * sp2, sp2, "#bae6fd");
  return canvas;
}

// 3. Cek Status — Cosmic Violet-Pink Info/Badge
function renderStatusFrame(i: number): Canvas {
  const t = i / FRAMES;
  const tau = t * Math.PI * 2;
  const floatY = Math.sin(tau) * 2.0;

  const canvas = createCanvas(SIZE, SIZE);
  const ctx = canvas.getContext("2d");

  ctx.save();
  ctx.translate(0, floatY);
  drawCosmicDisc(
    ctx,
    t,
    tau,
    ["#ede9fe", "#a855f7", "#38bdf8", "#3730a3"],
    "rgba(221, 214, 254, 0.55)",
    ["#1e1b4b", "#18103a", "#0b071e"],
    "rgba(168, 85, 247, 0.9)",
    "rgba(56, 189, 248, 0.85)",
    () => {
      ctx.save();
      ctx.fillStyle = "#ffffff";
      ctx.shadowColor = "#c084fc";
      ctx.shadowBlur = 12;

      // Clean "i" info emblem
      ctx.beginPath();
      ctx.arc(64, 43, 6.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.beginPath();
      ctx.roundRect(57.5, 56, 13, 34, 6.5);
      ctx.fill();
      ctx.restore();
    },
  );
  ctx.restore();

  const sp1 = Math.max(0, Math.sin(tau));
  const sp2 = Math.max(0, Math.sin(tau + Math.PI));
  drawSparkle(ctx, 108, 22, 9 * sp1, sp1, "#e9d5ff");
  drawSparkle(ctx, 18, 102, 8 * sp2, sp2, "#bae6fd");
  return canvas;
}

// 4. Hapus Role — Cosmic Rose-Red Trash Bin
function renderDeleteFrame(i: number): Canvas {
  const t = i / FRAMES;
  const tau = t * Math.PI * 2;
  const floatY = Math.sin(tau) * 2.0;

  const canvas = createCanvas(SIZE, SIZE);
  const ctx = canvas.getContext("2d");

  ctx.save();
  ctx.translate(0, floatY);
  drawCosmicDisc(
    ctx,
    t,
    tau,
    ["#ffe4e6", "#fb7185", "#e11d48", "#881337"],
    "rgba(254, 205, 211, 0.55)",
    ["#4c0519", "#2b0716", "#130510"],
    "rgba(244, 63, 94, 0.92)",
    "rgba(251, 113, 133, 0.8)",
    () => {
      ctx.save();
      ctx.shadowColor = "#f43f5e";
      ctx.shadowBlur = 10;
      ctx.fillStyle = "#ffffff";

      // Lid handle
      ctx.beginPath();
      ctx.roundRect(55, 36, 18, 6, 3);
      ctx.fill();

      // Lid bar
      ctx.beginPath();
      ctx.roundRect(41, 43, 46, 7, 3.5);
      ctx.fill();

      // Bin body
      ctx.fillStyle = "#ffe4e6";
      ctx.beginPath();
      ctx.moveTo(46, 53);
      ctx.lineTo(82, 53);
      ctx.lineTo(78, 90);
      ctx.quadraticCurveTo(77, 94, 73, 94);
      ctx.lineTo(55, 94);
      ctx.quadraticCurveTo(51, 94, 50, 90);
      ctx.closePath();
      ctx.fill();

      // Vertical cut lines inside bin
      ctx.strokeStyle = "#881337";
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(57, 62);
      ctx.lineTo(58, 84);
      ctx.moveTo(64, 62);
      ctx.lineTo(64, 84);
      ctx.moveTo(71, 62);
      ctx.lineTo(70, 84);
      ctx.stroke();
      ctx.restore();
    },
  );
  ctx.restore();

  const sp1 = Math.max(0, Math.sin(tau));
  const sp2 = Math.max(0, Math.sin(tau + Math.PI));
  drawSparkle(ctx, 108, 22, 9 * sp1, sp1, "#fecdd3");
  drawSparkle(ctx, 18, 102, 8 * sp2, sp2, "#fda4af");
  return canvas;
}

async function encodeGif(
  renderFn: (i: number) => Canvas,
  outPath: string,
): Promise<number> {
  const gif = GIFEncoder();

  for (let i = 0; i < FRAMES; i++) {
    const canvas = renderFn(i);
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
  await writeFile(outPath, bytes);
  return bytes.length;
}

async function main(): Promise<void> {
  const outDir = path.resolve(process.cwd(), "assets", "emojis");
  await mkdir(outDir, { recursive: true });

  const jobs: ReadonlyArray<{ name: string; fn: (i: number) => Canvas }> = [
    { name: "booster_icon_galaxy.gif", fn: renderIconFrame },
    { name: "booster_share_galaxy.gif", fn: renderShareFrame },
    { name: "booster_status_galaxy.gif", fn: renderStatusFrame },
    { name: "booster_delete_galaxy.gif", fn: renderDeleteFrame },
  ];

  for (const job of jobs) {
    const size = await encodeGif(job.fn, path.join(outDir, job.name));
    console.log(`${job.name}: ${(size / 1024).toFixed(1)} KB`);
  }
}

void main();
