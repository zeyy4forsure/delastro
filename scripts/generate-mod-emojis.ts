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

function drawSheen(ctx: SKRSContext2D, t: number, tint = "rgba(255,255,255,0.5)"): void {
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

function fillNebulaBackdrop(
  ctx: SKRSContext2D,
  tau: number,
  baseColors: [string, string, string],
  neb1Color: string,
  neb2Color: string,
): void {
  const base = ctx.createLinearGradient(16, 16, 112, 112);
  base.addColorStop(0, baseColors[0]);
  base.addColorStop(0.5, baseColors[1]);
  base.addColorStop(1, baseColors[2]);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, SIZE, SIZE);

  const n1x = 46 + Math.cos(tau) * 14;
  const n1y = 46 + Math.sin(tau) * 12;
  const neb1 = ctx.createRadialGradient(n1x, n1y, 3, n1x, n1y, 46);
  neb1.addColorStop(0, neb1Color);
  neb1.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = neb1;
  ctx.fillRect(0, 0, SIZE, SIZE);

  const n2x = 82 + Math.cos(tau + 2.3) * 14;
  const n2y = 84 + Math.sin(tau + 2.3) * 12;
  const neb2 = ctx.createRadialGradient(n2x, n2y, 3, n2x, n2y, 44);
  neb2.addColorStop(0, neb2Color);
  neb2.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = neb2;
  ctx.fillRect(0, 0, SIZE, SIZE);
}

function drawRoundedRect(
  ctx: SKRSContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function traceShield(ctx: SKRSContext2D, scale = 1): void {
  const cx = 64;
  const cy = 64;
  const s = (x: number, y: number): [number, number] => [
    cx + (x - cx) * scale,
    cy + (y - cy) * scale,
  ];
  ctx.beginPath();
  ctx.moveTo(...s(64, 10));
  ctx.lineTo(...s(108, 28));
  ctx.quadraticCurveTo(...s(108, 86), ...s(64, 118));
  ctx.quadraticCurveTo(...s(20, 86), ...s(20, 28));
  ctx.closePath();
}

function traceTriangle(ctx: SKRSContext2D, scale = 1): void {
  const cx = 64;
  const cy = 72;
  const s = (x: number, y: number): [number, number] => [
    cx + (x - cx) * scale,
    cy + (y - cy) * scale,
  ];
  ctx.beginPath();
  ctx.moveTo(...s(64, 14));
  ctx.quadraticCurveTo(...s(68, 14), ...s(72, 22));
  ctx.lineTo(...s(114, 102));
  ctx.quadraticCurveTo(...s(118, 112), ...s(106, 112));
  ctx.lineTo(...s(22, 112));
  ctx.quadraticCurveTo(...s(10, 112), ...s(14, 102));
  ctx.lineTo(...s(56, 22));
  ctx.quadraticCurveTo(...s(60, 14), ...s(64, 14));
  ctx.closePath();
}

function renderShieldFrame(i: number): Canvas {
  const t = i / FRAMES;
  const tau = t * Math.PI * 2;
  const floatY = Math.sin(tau) * 2.0;
  const pulse = 0.5 + 0.5 * Math.sin(tau);

  const canvas = createCanvas(SIZE, SIZE);
  const ctx = canvas.getContext("2d");

  ctx.save();
  ctx.translate(0, floatY);

  ctx.save();
  traceShield(ctx, 1.0);
  ctx.clip();
  const rim = ctx.createLinearGradient(20, 10, 108, 118);
  rim.addColorStop(0, "#e0e7ff");
  rim.addColorStop(0.4, "#818cf8");
  rim.addColorStop(0.75, "#a855f7");
  rim.addColorStop(1, "#4338ca");
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, SIZE, SIZE);
  drawSheen(ctx, t, "rgba(199, 210, 254, 0.5)");
  ctx.restore();

  ctx.save();
  traceShield(ctx, 0.84);
  ctx.clip();
  fillNebulaBackdrop(
    ctx,
    tau,
    ["#1e1b4b", "#150e38", "#0b0720"],
    "rgba(99, 102, 241, 0.9)",
    "rgba(192, 132, 252, 0.85)",
  );
  drawSparkle(ctx, 64, 62, 22 + pulse * 3, 1, "#ffffff");
  drawSheen(ctx, t, "rgba(199, 210, 254, 0.45)");
  ctx.restore();

  ctx.restore();

  const sp1 = Math.max(0, Math.sin(tau));
  const sp2 = Math.max(0, Math.sin(tau + Math.PI));
  drawSparkle(ctx, 106, 20, 9 * sp1, sp1, "#e0e7ff");
  drawSparkle(ctx, 20, 96, 8 * sp2, sp2, "#c4b5fd");
  return canvas;
}

function renderWarnFrame(i: number): Canvas {
  const t = i / FRAMES;
  const tau = t * Math.PI * 2;
  const floatY = Math.sin(tau) * 2.0;
  const pulse = 0.5 + 0.5 * Math.sin(tau);

  const canvas = createCanvas(SIZE, SIZE);
  const ctx = canvas.getContext("2d");

  ctx.save();
  ctx.translate(0, floatY);

  ctx.save();
  traceTriangle(ctx, 1.0);
  ctx.clip();
  const rim = ctx.createLinearGradient(18, 16, 110, 112);
  rim.addColorStop(0, "#fef9c3");
  rim.addColorStop(0.35, "#fbbf24");
  rim.addColorStop(0.75, "#f59e0b");
  rim.addColorStop(1, "#b45309");
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, SIZE, SIZE);
  drawSheen(ctx, t, "rgba(254, 240, 138, 0.55)");
  ctx.restore();

  ctx.save();
  traceTriangle(ctx, 0.82);
  ctx.clip();
  fillNebulaBackdrop(
    ctx,
    tau,
    ["#3b1c08", "#23100b", "#120919"],
    "rgba(251, 191, 36, 0.88)",
    "rgba(249, 115, 22, 0.78)",
  );

  // Exclamation mark
  ctx.fillStyle = "#fffbeb";
  ctx.shadowColor = "#fbbf24";
  ctx.shadowBlur = 10 + pulse * 6;
  drawRoundedRect(ctx, 58, 42, 12, 34, 6);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(64, 90, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;

  drawSheen(ctx, t, "rgba(254, 240, 138, 0.45)");
  ctx.restore();

  ctx.restore();

  const sp1 = Math.max(0, Math.sin(tau));
  const sp2 = Math.max(0, Math.sin(tau + Math.PI));
  drawSparkle(ctx, 102, 26, 9 * sp1, sp1, "#fef08a");
  drawSparkle(ctx, 22, 34, 8 * sp2, sp2, "#fde68a");
  return canvas;
}

function renderTimeoutFrame(i: number): Canvas {
  const t = i / FRAMES;
  const tau = t * Math.PI * 2;
  const floatY = Math.sin(tau) * 2.0;

  const canvas = createCanvas(SIZE, SIZE);
  const ctx = canvas.getContext("2d");

  ctx.save();
  ctx.translate(0, floatY);

  // Outer cosmic circle badge
  ctx.save();
  ctx.beginPath();
  ctx.arc(64, 64, 54, 0, Math.PI * 2);
  ctx.clip();
  const rim = ctx.createLinearGradient(10, 10, 118, 118);
  rim.addColorStop(0, "#ffedd5");
  rim.addColorStop(0.35, "#fb923c");
  rim.addColorStop(0.75, "#c084fc");
  rim.addColorStop(1, "#7c2d12");
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, SIZE, SIZE);
  drawSheen(ctx, t, "rgba(254, 215, 170, 0.5)");
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.arc(64, 64, 45, 0, Math.PI * 2);
  ctx.clip();
  fillNebulaBackdrop(
    ctx,
    tau,
    ["#35120a", "#1f0e2e", "#0c071b"],
    "rgba(249, 115, 22, 0.88)",
    "rgba(168, 85, 247, 0.8)",
  );

  // Hourglass icon
  ctx.strokeStyle = "#ffedd5";
  ctx.fillStyle = "#fed7aa";
  ctx.lineWidth = 5;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // Top & bottom caps
  ctx.beginPath();
  ctx.moveTo(42, 34);
  ctx.lineTo(86, 34);
  ctx.moveTo(42, 94);
  ctx.lineTo(86, 94);
  ctx.stroke();

  // Glass outline
  ctx.beginPath();
  ctx.moveTo(46, 36);
  ctx.lineTo(82, 36);
  ctx.lineTo(64, 64);
  ctx.lineTo(82, 92);
  ctx.lineTo(46, 92);
  ctx.lineTo(64, 64);
  ctx.closePath();
  ctx.strokeStyle = "rgba(255, 237, 213, 0.9)";
  ctx.lineWidth = 3.5;
  ctx.stroke();

  // Animated flowing sand level
  const sandProg = (t * 1.0) % 1;
  ctx.fillStyle = "#fb923c";
  // Bottom pile grows
  ctx.beginPath();
  const pileH = 6 + sandProg * 14;
  ctx.moveTo(50, 90);
  ctx.lineTo(78, 90);
  ctx.lineTo(64, 90 - pileH);
  ctx.closePath();
  ctx.fill();

  // Falling starlight stream
  ctx.strokeStyle = "#fde68a";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(64, 64);
  ctx.lineTo(64, 88);
  ctx.stroke();

  drawSheen(ctx, t, "rgba(254, 215, 170, 0.4)");
  ctx.restore();

  ctx.restore();

  const sp1 = Math.max(0, Math.sin(tau));
  const sp2 = Math.max(0, Math.sin(tau + Math.PI));
  drawSparkle(ctx, 108, 22, 9 * sp1, sp1, "#fed7aa");
  drawSparkle(ctx, 18, 102, 8 * sp2, sp2, "#e9d5ff");
  return canvas;
}

function renderKickFrame(i: number): Canvas {
  const t = i / FRAMES;
  const tau = t * Math.PI * 2;
  const floatY = Math.sin(tau) * 2.0;
  const arrowSlide = Math.sin(tau) * 4.5;

  const canvas = createCanvas(SIZE, SIZE);
  const ctx = canvas.getContext("2d");

  ctx.save();
  ctx.translate(0, floatY);

  ctx.save();
  ctx.beginPath();
  ctx.arc(64, 64, 54, 0, Math.PI * 2);
  ctx.clip();
  const rim = ctx.createLinearGradient(10, 10, 118, 118);
  rim.addColorStop(0, "#ffe4e6");
  rim.addColorStop(0.35, "#fb7185");
  rim.addColorStop(0.75, "#fb923c");
  rim.addColorStop(1, "#9f1239");
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, SIZE, SIZE);
  drawSheen(ctx, t, "rgba(254, 205, 211, 0.55)");
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.arc(64, 64, 45, 0, Math.PI * 2);
  ctx.clip();
  fillNebulaBackdrop(
    ctx,
    tau,
    ["#3b0a1a", "#260c1f", "#100716"],
    "rgba(244, 63, 94, 0.9)",
    "rgba(251, 146, 60, 0.82)",
  );

  // Portal door frame on left
  ctx.strokeStyle = "#ffe4e6";
  ctx.lineWidth = 6;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(56, 38);
  ctx.lineTo(40, 38);
  ctx.lineTo(40, 90);
  ctx.lineTo(56, 90);
  ctx.stroke();

  // Animated eject arrow pointing right
  ctx.save();
  ctx.translate(arrowSlide, 0);
  ctx.strokeStyle = "#ffffff";
  ctx.shadowColor = "#fb7185";
  ctx.shadowBlur = 10;
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(54, 64);
  ctx.lineTo(88, 64);
  ctx.moveTo(74, 48);
  ctx.lineTo(90, 64);
  ctx.lineTo(74, 80);
  ctx.stroke();
  ctx.restore();

  drawSheen(ctx, t, "rgba(254, 205, 211, 0.4)");
  ctx.restore();

  ctx.restore();

  const sp1 = Math.max(0, Math.sin(tau));
  const sp2 = Math.max(0, Math.sin(tau + Math.PI));
  drawSparkle(ctx, 108, 24, 9 * sp1, sp1, "#fecdd3");
  drawSparkle(ctx, 20, 102, 8 * sp2, sp2, "#fed7aa");
  return canvas;
}

function renderBanFrame(i: number): Canvas {
  const t = i / FRAMES;
  const tau = t * Math.PI * 2;
  const floatY = Math.sin(tau) * 2.0;
  const swing = Math.sin(tau) * 0.16;

  const canvas = createCanvas(SIZE, SIZE);
  const ctx = canvas.getContext("2d");

  ctx.save();
  ctx.translate(0, floatY);

  // Outer crimson-ruby ring
  ctx.save();
  ctx.beginPath();
  ctx.arc(64, 64, 54, 0, Math.PI * 2);
  ctx.clip();
  const rim = ctx.createLinearGradient(10, 10, 118, 118);
  rim.addColorStop(0, "#fecdd3");
  rim.addColorStop(0.35, "#ef4444");
  rim.addColorStop(0.75, "#e11d48");
  rim.addColorStop(1, "#7f1d1d");
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, SIZE, SIZE);
  drawSheen(ctx, t, "rgba(254, 202, 202, 0.55)");
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.arc(64, 64, 45, 0, Math.PI * 2);
  ctx.clip();
  fillNebulaBackdrop(
    ctx,
    tau,
    ["#3b0712", "#220612", "#0f0512"],
    "rgba(220, 38, 38, 0.94)",
    "rgba(244, 63, 94, 0.8)",
  );

  // Cosmic gavel / ban hammer swinging slightly
  ctx.save();
  ctx.translate(64, 64);
  ctx.rotate(-0.68 + swing);
  ctx.shadowColor = "#ef4444";
  ctx.shadowBlur = 10;

  // Handle
  ctx.fillStyle = "#fda4af";
  drawRoundedRect(ctx, -5, -4, 10, 38, 5);
  ctx.fill();

  // Hammer head
  const headGrad = ctx.createLinearGradient(-24, -22, 24, -2);
  headGrad.addColorStop(0, "#ffffff");
  headGrad.addColorStop(1, "#fecdd3");
  ctx.fillStyle = headGrad;
  drawRoundedRect(ctx, -24, -22, 48, 22, 6);
  ctx.fill();
  ctx.restore();

  drawSheen(ctx, t, "rgba(254, 205, 211, 0.45)");
  ctx.restore();

  ctx.restore();

  const sp1 = Math.max(0, Math.sin(tau));
  const sp2 = Math.max(0, Math.sin(tau + Math.PI));
  drawSparkle(ctx, 106, 22, 9 * sp1, sp1, "#fecaca");
  drawSparkle(ctx, 20, 102, 8 * sp2, sp2, "#fda4af");
  return canvas;
}

function renderClearFrame(i: number): Canvas {
  const t = i / FRAMES;
  const tau = t * Math.PI * 2;
  const floatY = Math.sin(tau) * 2.0;

  const canvas = createCanvas(SIZE, SIZE);
  const ctx = canvas.getContext("2d");

  ctx.save();
  ctx.translate(0, floatY);

  ctx.save();
  ctx.beginPath();
  ctx.arc(64, 64, 54, 0, Math.PI * 2);
  ctx.clip();
  const rim = ctx.createLinearGradient(10, 10, 118, 118);
  rim.addColorStop(0, "#d1fae5");
  rim.addColorStop(0.35, "#34d399");
  rim.addColorStop(0.75, "#38bdf8");
  rim.addColorStop(1, "#047857");
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, SIZE, SIZE);
  drawSheen(ctx, t, "rgba(167, 243, 208, 0.55)");
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.arc(64, 64, 45, 0, Math.PI * 2);
  ctx.clip();
  fillNebulaBackdrop(
    ctx,
    tau,
    ["#062e26", "#092136", "#070f21"],
    "rgba(52, 211, 153, 0.9)",
    "rgba(56, 189, 248, 0.85)",
  );

  // Luminous checkmark
  ctx.strokeStyle = "#ffffff";
  ctx.shadowColor = "#34d399";
  ctx.shadowBlur = 12;
  ctx.lineWidth = 9;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(40, 65);
  ctx.lineTo(57, 82);
  ctx.lineTo(89, 47);
  ctx.stroke();

  drawSheen(ctx, t, "rgba(167, 243, 208, 0.45)");
  ctx.restore();

  ctx.restore();

  const sp1 = Math.max(0, Math.sin(tau));
  const sp2 = Math.max(0, Math.sin(tau + Math.PI));
  drawSparkle(ctx, 108, 22, 9 * sp1, sp1, "#a7f3d0");
  drawSparkle(ctx, 18, 102, 8 * sp2, sp2, "#bae6fd");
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

    // Bersihkan alpha rendah agar transparansi GIF tajam tanpa halo gelap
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
    { name: "mod_shield_galaxy.gif", fn: renderShieldFrame },
    { name: "mod_warn_galaxy.gif", fn: renderWarnFrame },
    { name: "mod_timeout_galaxy.gif", fn: renderTimeoutFrame },
    { name: "mod_kick_galaxy.gif", fn: renderKickFrame },
    { name: "mod_ban_galaxy.gif", fn: renderBanFrame },
    { name: "mod_clear_galaxy.gif", fn: renderClearFrame },
  ];

  for (const job of jobs) {
    const size = await encodeGif(job.fn, path.join(outDir, job.name));
    console.log(`${job.name}: ${(size / 1024).toFixed(1)} KB`);
  }
}

void main();
