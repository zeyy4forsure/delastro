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

function drawCircleFrame(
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
  fillNebulaBackdrop(ctx, tau, baseColors, neb1, neb2);
  drawSymbol();
  drawSheen(ctx, t, sheenTint);
  ctx.restore();
}

function drawCrown(
  ctx: SKRSContext2D,
  fillGrad: [string, string],
  glowColor: string,
): void {
  ctx.save();
  ctx.shadowColor = glowColor;
  ctx.shadowBlur = 12;
  const g = ctx.createLinearGradient(34, 38, 94, 88);
  g.addColorStop(0, fillGrad[0]);
  g.addColorStop(1, fillGrad[1]);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(35, 84);
  ctx.lineTo(31, 49);
  ctx.lineTo(49, 63);
  ctx.lineTo(64, 40);
  ctx.lineTo(79, 63);
  ctx.lineTo(97, 49);
  ctx.lineTo(93, 84);
  ctx.closePath();
  ctx.fill();

  // Crown base band
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  ctx.beginPath();
  ctx.roundRect(35, 84, 58, 8, 4);
  ctx.fill();

  // Tip jewels
  for (const [jx, jy] of [
    [31, 46],
    [64, 37],
    [97, 46],
  ] as const) {
    ctx.beginPath();
    ctx.arc(jx, jy, 4.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// 1. Owner — Mahkota Emas Kosmik
function renderOwnerFrame(i: number): Canvas {
  const t = i / FRAMES;
  const tau = t * Math.PI * 2;
  const floatY = Math.sin(tau) * 2.0;

  const canvas = createCanvas(SIZE, SIZE);
  const ctx = canvas.getContext("2d");

  ctx.save();
  ctx.translate(0, floatY);
  drawCircleFrame(
    ctx,
    t,
    tau,
    ["#fef9c3", "#facc15", "#f59e0b", "#92400e"],
    "rgba(254, 240, 138, 0.55)",
    ["#3b2306", "#23120c", "#11091b"],
    "rgba(250, 204, 21, 0.9)",
    "rgba(245, 158, 11, 0.78)",
    () => drawCrown(ctx, ["#ffffff", "#fde047"], "#facc15"),
  );
  ctx.restore();

  const sp1 = Math.max(0, Math.sin(tau));
  const sp2 = Math.max(0, Math.sin(tau + Math.PI));
  drawSparkle(ctx, 108, 22, 9 * sp1, sp1, "#fef08a");
  drawSparkle(ctx, 18, 102, 8 * sp2, sp2, "#fde68a");
  return canvas;
}

// 2. Co-Owner — Mahkota Platinum-Violet
function renderCoOwnerFrame(i: number): Canvas {
  const t = i / FRAMES;
  const tau = t * Math.PI * 2;
  const floatY = Math.sin(tau) * 2.0;

  const canvas = createCanvas(SIZE, SIZE);
  const ctx = canvas.getContext("2d");

  ctx.save();
  ctx.translate(0, floatY);
  drawCircleFrame(
    ctx,
    t,
    tau,
    ["#f5f3ff", "#c084fc", "#f472b6", "#581c87"],
    "rgba(233, 213, 255, 0.55)",
    ["#2e1065", "#1c0d3a", "#0d071e"],
    "rgba(192, 132, 252, 0.9)",
    "rgba(244, 114, 182, 0.82)",
    () => drawCrown(ctx, ["#ffffff", "#e9d5ff"], "#c084fc"),
  );
  ctx.restore();

  const sp1 = Math.max(0, Math.sin(tau));
  const sp2 = Math.max(0, Math.sin(tau + Math.PI));
  drawSparkle(ctx, 108, 22, 9 * sp1, sp1, "#f3e8ff");
  drawSparkle(ctx, 18, 102, 8 * sp2, sp2, "#fbcfe8");
  return canvas;
}

// 3. Administrator — Cosmic System Gear
function renderAdminFrame(i: number): Canvas {
  const t = i / FRAMES;
  const tau = t * Math.PI * 2;
  const floatY = Math.sin(tau) * 2.0;

  const canvas = createCanvas(SIZE, SIZE);
  const ctx = canvas.getContext("2d");

  ctx.save();
  ctx.translate(0, floatY);
  drawCircleFrame(
    ctx,
    t,
    tau,
    ["#e0f2fe", "#38bdf8", "#6366f1", "#1e3a8a"],
    "rgba(186, 230, 253, 0.55)",
    ["#0c2448", "#131742", "#090a21"],
    "rgba(56, 189, 248, 0.9)",
    "rgba(99, 102, 241, 0.85)",
    () => {
      ctx.save();
      ctx.translate(64, 64);
      ctx.rotate(tau * 0.25);
      ctx.fillStyle = "#f0f9ff";
      ctx.shadowColor = "#38bdf8";
      ctx.shadowBlur = 12;

      const teeth = 8;
      const outerR = 30;
      const innerR = 22;
      ctx.beginPath();
      for (let k = 0; k < teeth * 2; k++) {
        const angle = (k * Math.PI) / teeth;
        const r = k % 2 === 0 ? outerR : innerR;
        const x = Math.cos(angle) * r;
        const y = Math.sin(angle) * r;
        if (k === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();

      // Center hole
      ctx.globalCompositeOperation = "destination-out";
      ctx.beginPath();
      ctx.arc(0, 0, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = "source-over";

      ctx.strokeStyle = "#7dd3fc";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    },
  );
  ctx.restore();

  const sp1 = Math.max(0, Math.sin(tau));
  const sp2 = Math.max(0, Math.sin(tau + Math.PI));
  drawSparkle(ctx, 108, 22, 9 * sp1, sp1, "#bae6fd");
  drawSparkle(ctx, 18, 102, 8 * sp2, sp2, "#c7d2fe");
  return canvas;
}

// 4. Community / Promoter — Cosmic Megaphone
function renderCommunityFrame(i: number): Canvas {
  const t = i / FRAMES;
  const tau = t * Math.PI * 2;
  const floatY = Math.sin(tau) * 2.0;
  const pulse = 0.5 + 0.5 * Math.sin(tau);

  const canvas = createCanvas(SIZE, SIZE);
  const ctx = canvas.getContext("2d");

  ctx.save();
  ctx.translate(0, floatY);
  drawCircleFrame(
    ctx,
    t,
    tau,
    ["#cffafe", "#22d3ee", "#34d399", "#0e7490"],
    "rgba(165, 243, 252, 0.55)",
    ["#083344", "#0a2a36", "#071121"],
    "rgba(34, 211, 238, 0.9)",
    "rgba(52, 211, 153, 0.85)",
    () => {
      ctx.save();
      ctx.shadowColor = "#22d3ee";
      ctx.shadowBlur = 10;
      ctx.fillStyle = "#ffffff";

      // Megaphone cone
      ctx.beginPath();
      ctx.moveTo(36, 58);
      ctx.lineTo(74, 40);
      ctx.lineTo(74, 84);
      ctx.lineTo(36, 68);
      ctx.closePath();
      ctx.fill();

      // Handle
      ctx.fillStyle = "#a5f3fc";
      ctx.beginPath();
      ctx.roundRect(42, 68, 9, 20, 4);
      ctx.fill();

      // Animated sound waves
      ctx.strokeStyle = "#ecfeff";
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      ctx.globalAlpha = 0.55 + pulse * 0.45;
      ctx.beginPath();
      ctx.arc(76, 62, 12, -0.7, 0.7);
      ctx.stroke();

      ctx.globalAlpha = 0.35 + (1 - pulse) * 0.6;
      ctx.beginPath();
      ctx.arc(76, 62, 20, -0.75, 0.75);
      ctx.stroke();
      ctx.restore();
    },
  );
  ctx.restore();

  const sp1 = Math.max(0, Math.sin(tau));
  const sp2 = Math.max(0, Math.sin(tau + Math.PI));
  drawSparkle(ctx, 108, 22, 9 * sp1, sp1, "#a5f3fc");
  drawSparkle(ctx, 18, 102, 8 * sp2, sp2, "#a7f3d0");
  return canvas;
}

// 5. Creative / Design — Cosmic Spark Pen / Star Palette
function renderCreativeFrame(i: number): Canvas {
  const t = i / FRAMES;
  const tau = t * Math.PI * 2;
  const floatY = Math.sin(tau) * 2.0;
  const pulse = 0.5 + 0.5 * Math.sin(tau);

  const canvas = createCanvas(SIZE, SIZE);
  const ctx = canvas.getContext("2d");

  ctx.save();
  ctx.translate(0, floatY);
  drawCircleFrame(
    ctx,
    t,
    tau,
    ["#fce7f3", "#f472b6", "#fbbf24", "#9d174d"],
    "rgba(251, 207, 232, 0.55)",
    ["#4a044e", "#2b0c3b", "#13071f"],
    "rgba(244, 114, 182, 0.92)",
    "rgba(251, 191, 36, 0.8)",
    () => {
      ctx.save();
      ctx.translate(64, 64);
      ctx.rotate(-0.72);
      ctx.shadowColor = "#f472b6";
      ctx.shadowBlur = 10;

      // Stylus / Brush body
      const bodyGrad = ctx.createLinearGradient(-8, -28, 8, 22);
      bodyGrad.addColorStop(0, "#ffffff");
      bodyGrad.addColorStop(1, "#fbcfe8");
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.roundRect(-7, -26, 14, 42, 6);
      ctx.fill();

      // Golden ferrule ring
      ctx.fillStyle = "#fde047";
      ctx.fillRect(-7, 10, 14, 6);

      // Brush tip
      ctx.fillStyle = "#f472b6";
      ctx.beginPath();
      ctx.moveTo(-7, 16);
      ctx.lineTo(7, 16);
      ctx.lineTo(0, 32);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Twinkling starlight near tip
      drawSparkle(ctx, 84, 44, 10 + pulse * 3, 1, "#fef08a");
    },
  );
  ctx.restore();

  const sp1 = Math.max(0, Math.sin(tau));
  const sp2 = Math.max(0, Math.sin(tau + Math.PI));
  drawSparkle(ctx, 108, 22, 9 * sp1, sp1, "#fbcfe8");
  drawSparkle(ctx, 18, 102, 8 * sp2, sp2, "#fde68a");
  return canvas;
}

// 6. Developer — Cosmic Code Brackets </>
function renderDevFrame(i: number): Canvas {
  const t = i / FRAMES;
  const tau = t * Math.PI * 2;
  const floatY = Math.sin(tau) * 2.0;
  const pulse = 0.5 + 0.5 * Math.sin(tau);

  const canvas = createCanvas(SIZE, SIZE);
  const ctx = canvas.getContext("2d");

  ctx.save();
  ctx.translate(0, floatY);
  drawCircleFrame(
    ctx,
    t,
    tau,
    ["#ccfbf1", "#2dd4bf", "#818cf8", "#312e81"],
    "rgba(153, 246, 228, 0.55)",
    ["#0c2a3a", "#161442", "#09071d"],
    "rgba(45, 212, 191, 0.92)",
    "rgba(129, 140, 248, 0.88)",
    () => {
      ctx.save();
      ctx.strokeStyle = "#ffffff";
      ctx.shadowColor = "#2dd4bf";
      ctx.shadowBlur = 10 + pulse * 4;
      ctx.lineWidth = 7;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      // Left bracket <
      ctx.beginPath();
      ctx.moveTo(49, 48);
      ctx.lineTo(35, 64);
      ctx.lineTo(49, 80);
      ctx.stroke();

      // Right bracket >
      ctx.beginPath();
      ctx.moveTo(79, 48);
      ctx.lineTo(93, 64);
      ctx.lineTo(79, 80);
      ctx.stroke();

      // Center slash /
      ctx.strokeStyle = "#99f6e4";
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(69, 44);
      ctx.lineTo(59, 84);
      ctx.stroke();
      ctx.restore();
    },
  );
  ctx.restore();

  const sp1 = Math.max(0, Math.sin(tau));
  const sp2 = Math.max(0, Math.sin(tau + Math.PI));
  drawSparkle(ctx, 108, 22, 9 * sp1, sp1, "#99f6e4");
  drawSparkle(ctx, 18, 102, 8 * sp2, sp2, "#c7d2fe");
  return canvas;
}

// 7. Founder — Golden Cosmic Saturn Planet (Delastro Signature)
function renderFounderFrame(i: number): Canvas {
  const t = i / FRAMES;
  const tau = t * Math.PI * 2;
  const floatY = Math.sin(tau) * 2.0;
  const pulse = 0.5 + 0.5 * Math.sin(tau);

  const canvas = createCanvas(SIZE, SIZE);
  const ctx = canvas.getContext("2d");

  ctx.save();
  ctx.translate(0, floatY);
  drawCircleFrame(
    ctx,
    t,
    tau,
    ["#fef9c3", "#facc15", "#e879f9", "#581c87"],
    "rgba(254, 240, 138, 0.58)",
    ["#2b0d42", "#1c0a2e", "#0b0518"],
    "rgba(250, 204, 21, 0.88)",
    "rgba(192, 132, 252, 0.85)",
    () => {
      ctx.save();
      ctx.translate(64, 64);

      // Back half of golden Saturn ring
      ctx.save();
      ctx.rotate(-0.42);
      ctx.beginPath();
      ctx.ellipse(0, 0, 38, 12, 0, Math.PI, Math.PI * 2);
      ctx.strokeStyle = "#fde047";
      ctx.lineWidth = 4.5;
      ctx.shadowColor = "#facc15";
      ctx.shadowBlur = 10;
      ctx.stroke();
      ctx.restore();

      // Golden-lavender planet sphere
      const sphere = ctx.createRadialGradient(-7, -8, 3, 0, 0, 22);
      sphere.addColorStop(0, "#ffffff");
      sphere.addColorStop(0.35, "#fef08a");
      sphere.addColorStop(0.75, "#f59e0b");
      sphere.addColorStop(1, "#9333ea");
      ctx.fillStyle = sphere;
      ctx.shadowColor = "#facc15";
      ctx.shadowBlur = 14 + pulse * 4;
      ctx.beginPath();
      ctx.arc(0, 0, 21, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      // Center 4-point star emblem on planet
      drawSparkle(ctx, -3, -3, 8 + pulse * 1.5, 0.95, "#ffffff");

      // Front half of golden Saturn ring
      ctx.save();
      ctx.rotate(-0.42);
      ctx.beginPath();
      ctx.ellipse(0, 0, 38, 12, 0, 0, Math.PI);
      ctx.strokeStyle = "#fef9c3";
      ctx.lineWidth = 5;
      ctx.shadowColor = "#facc15";
      ctx.shadowBlur = 12;
      ctx.stroke();

      // Tiny orbiting star along front arc
      const angle = 0.25 + (t * 0.85) % 0.85 * Math.PI * 0.7;
      const ox = Math.cos(angle) * 38;
      const oy = Math.sin(angle) * 12;
      ctx.beginPath();
      ctx.arc(ox, oy, 3.6, 0, Math.PI * 2);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.restore();

      ctx.restore();
    },
  );
  ctx.restore();

  const sp1 = Math.max(0, Math.sin(tau));
  const sp2 = Math.max(0, Math.sin(tau + Math.PI));
  drawSparkle(ctx, 108, 22, 9.5 * sp1, sp1, "#fef08a");
  drawSparkle(ctx, 18, 102, 8.5 * sp2, sp2, "#f5d0fe");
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
    { name: "staff_owner_galaxy.gif", fn: renderOwnerFrame },
    { name: "staff_coowner_galaxy.gif", fn: renderCoOwnerFrame },
    { name: "staff_admin_galaxy.gif", fn: renderAdminFrame },
    { name: "staff_community_galaxy.gif", fn: renderCommunityFrame },
    { name: "staff_creative_galaxy.gif", fn: renderCreativeFrame },
    { name: "staff_dev_galaxy.gif", fn: renderDevFrame },
    { name: "staff_founder_galaxy.gif", fn: renderFounderFrame },
  ];

  for (const job of jobs) {
    const size = await encodeGif(job.fn, path.join(outDir, job.name));
    console.log(`${job.name}: ${(size / 1024).toFixed(1)} KB`);
  }
}

void main();
