import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { createCanvas, type SKRSContext2D } from "@napi-rs/canvas";
import gifenc from "gifenc";

const { applyPalette, GIFEncoder, quantize } = gifenc;

const SIZE = 128;
const FRAMES = 24;
const DELAY_MS = 55; // ~1.32s seamless loop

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

function drawSheen(ctx: SKRSContext2D, t: number, strength = 0.88): void {
  const sweepX = -70 + t * 260;
  ctx.save();
  ctx.translate(sweepX, 64);
  ctx.rotate(-0.44);
  const sheen = ctx.createLinearGradient(-20, 0, 20, 0);
  sheen.addColorStop(0, "rgba(255, 255, 255, 0)");
  sheen.addColorStop(0.44, `rgba(224, 242, 254, ${0.42 * strength})`);
  sheen.addColorStop(0.5, `rgba(255, 255, 255, ${strength})`);
  sheen.addColorStop(0.56, `rgba(233, 213, 255, ${0.42 * strength})`);
  sheen.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = sheen;
  ctx.fillRect(-24, -120, 48, 240);
  ctx.restore();
}

function fillCosmicNebula(
  ctx: SKRSContext2D,
  tau: number,
  c1: string,
  c2: string,
): void {
  const base = ctx.createLinearGradient(12, 12, 116, 116);
  base.addColorStop(0, "#1c154a");
  base.addColorStop(0.5, "#100d2e");
  base.addColorStop(1, "#08081c");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, SIZE, SIZE);

  const n1x = 46 + Math.cos(tau) * 14;
  const n1y = 46 + Math.sin(tau) * 12;
  const neb1 = ctx.createRadialGradient(n1x, n1y, 3, n1x, n1y, 46);
  neb1.addColorStop(0, c1);
  neb1.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = neb1;
  ctx.fillRect(0, 0, SIZE, SIZE);

  const n2x = 84 + Math.cos(tau + 2.3) * 14;
  const n2y = 82 + Math.sin(tau + 2.3) * 12;
  const neb2 = ctx.createRadialGradient(n2x, n2y, 3, n2x, n2y, 44);
  neb2.addColorStop(0, c2);
  neb2.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = neb2;
  ctx.fillRect(0, 0, SIZE, SIZE);
}

// 1. Support: Rotating Celestial Gear + Starlight Core
function renderSupportFrame(ctx: SKRSContext2D, i: number): void {
  const t = i / FRAMES;
  const tau = t * Math.PI * 2;
  const pulse = 0.5 + 0.5 * Math.sin(tau);
  ctx.clearRect(0, 0, SIZE, SIZE);

  const cx = 64;
  const cy = 64;
  const teeth = 8;
  const rotation = (tau / teeth); // 1 tooth step = seamless continuous spin!

  function traceGear(rOuter: number, rInner: number): void {
    ctx.beginPath();
    for (let k = 0; k < teeth; k++) {
      const a0 = rotation + (k * Math.PI * 2) / teeth;
      const step = (Math.PI * 2) / teeth;
      const p1 = a0 - step * 0.24;
      const p2 = a0 - step * 0.14;
      const p3 = a0 + step * 0.14;
      const p4 = a0 + step * 0.24;
      if (k === 0) {
        ctx.moveTo(cx + Math.cos(p1) * rInner, cy + Math.sin(p1) * rInner);
      } else {
        ctx.lineTo(cx + Math.cos(p1) * rInner, cy + Math.sin(p1) * rInner);
      }
      ctx.lineTo(cx + Math.cos(p2) * rOuter, cy + Math.sin(p2) * rOuter);
      ctx.lineTo(cx + Math.cos(p3) * rOuter, cy + Math.sin(p3) * rOuter);
      ctx.lineTo(cx + Math.cos(p4) * rInner, cy + Math.sin(p4) * rInner);
    }
    ctx.closePath();
  }

  // Metallic cosmic gear body
  ctx.save();
  traceGear(52, 38);
  ctx.clip();
  const rim = ctx.createLinearGradient(14, 14, 114, 114);
  rim.addColorStop(0, "#f5f8ff");
  rim.addColorStop(0.32, "#7dd3fc");
  rim.addColorStop(0.68, "#818cf8");
  rim.addColorStop(1, "#4f46e5");
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, SIZE, SIZE);
  drawSheen(ctx, t, 0.92);
  ctx.restore();

  // Inner galaxy chamber
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, 31, 0, Math.PI * 2);
  ctx.clip();
  fillCosmicNebula(ctx, tau, "rgba(56, 189, 248, 0.8)", "rgba(168, 85, 247, 0.72)");
  ctx.beginPath();
  ctx.arc(cx, cy, 31, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(8, 7, 24, 0.75)";
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.restore();

  // Pulsing cyan-starlight hub + wrench spark
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, 14 + pulse * 1.6, 0, Math.PI * 2);
  const hub = ctx.createRadialGradient(cx - 3, cy - 3, 2, cx, cy, 16);
  hub.addColorStop(0, "#ffffff");
  hub.addColorStop(0.55, "#bae6fd");
  hub.addColorStop(1, "#6366f1");
  ctx.fillStyle = hub;
  ctx.fill();
  ctx.restore();

  drawFourPointSparkle(ctx, cx, cy, 9 + pulse * 2.5, 0.95, "#ffffff");
}

// 2. Report: Cosmic Alert Beacon / Siren Dome
function renderReportFrame(ctx: SKRSContext2D, i: number): void {
  const t = i / FRAMES;
  const tau = t * Math.PI * 2;
  const pulse = 0.5 + 0.5 * Math.sin(tau);
  ctx.clearRect(0, 0, SIZE, SIZE);

  // Pulsing alert rays around dome
  const rayAngles = [-Math.PI * 0.8, -Math.PI * 0.65, -Math.PI * 0.5, -Math.PI * 0.35, -Math.PI * 0.2];
  ctx.save();
  ctx.lineCap = "round";
  for (let k = 0; k < rayAngles.length; k++) {
    const a = rayAngles[k]!;
    const rayPulse = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(tau + k * 0.5));
    const r1 = 44;
    const r2 = 52 + rayPulse * 7;
    ctx.strokeStyle = `rgba(251, 113, 133, ${0.55 + rayPulse * 0.45})`;
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(64 + Math.cos(a) * r1, 68 + Math.sin(a) * r1);
    ctx.lineTo(64 + Math.cos(a) * r2, 68 + Math.sin(a) * r2);
    ctx.stroke();
  }
  ctx.restore();

  // Siren crystal dome outer metallic border
  ctx.save();
  ctx.beginPath();
  ctx.arc(64, 68, 36, Math.PI, 0);
  ctx.lineTo(100, 92);
  ctx.lineTo(28, 92);
  ctx.closePath();
  ctx.clip();

  const domeBorder = ctx.createLinearGradient(28, 32, 100, 92);
  domeBorder.addColorStop(0, "#ffe4e6");
  domeBorder.addColorStop(0.35, "#fb7185");
  domeBorder.addColorStop(0.75, "#e11d48");
  domeBorder.addColorStop(1, "#881337");
  ctx.fillStyle = domeBorder;
  ctx.fillRect(0, 0, SIZE, SIZE);
  drawSheen(ctx, t, 0.9);
  ctx.restore();

  // Inner glowing crimson-cosmic dome core
  ctx.save();
  ctx.beginPath();
  ctx.arc(64, 68, 29, Math.PI, 0);
  ctx.lineTo(93, 90);
  ctx.lineTo(35, 90);
  ctx.closePath();
  ctx.clip();

  fillCosmicNebula(ctx, tau, "rgba(244, 63, 94, 0.92)", "rgba(192, 38, 211, 0.72)");
  // Bright pulsing siren core
  const coreR = 16 + pulse * 10;
  const core = ctx.createRadialGradient(64, 66, 2, 64, 66, coreR);
  core.addColorStop(0, "#ffffff");
  core.addColorStop(0.45, "rgba(254, 205, 211, 0.9)");
  core.addColorStop(1, "rgba(244, 63, 94, 0)");
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(64, 66, coreR, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Sleek metallic cosmic pedestal base
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(18, 90, 92, 22, 10);
  ctx.clip();
  const baseGrad = ctx.createLinearGradient(18, 90, 110, 112);
  baseGrad.addColorStop(0, "#e2e8f0");
  baseGrad.addColorStop(0.4, "#818cf8");
  baseGrad.addColorStop(1, "#312e81");
  ctx.fillStyle = baseGrad;
  ctx.fillRect(18, 90, 92, 22);
  drawSheen(ctx, (t + 0.5) % 1, 0.7);
  ctx.restore();
}

// 3. Donasi: Celestial Starlight Diamond Gem
function renderDonasiFrame(ctx: SKRSContext2D, i: number): void {
  const t = i / FRAMES;
  const tau = t * Math.PI * 2;
  const pulse = 0.5 + 0.5 * Math.sin(tau);
  ctx.clearRect(0, 0, SIZE, SIZE);

  const floatY = Math.sin(tau) * 2.2;
  ctx.save();
  ctx.translate(0, floatY);

  function traceGem(scale = 1): void {
    const cx = 64;
    const cy = 62;
    const s = (x: number, y: number): [number, number] => [
      cx + (x - cx) * scale,
      cy + (y - cy) * scale,
    ];
    ctx.beginPath();
    ctx.moveTo(...s(34, 24));
    ctx.lineTo(...s(94, 24));
    ctx.lineTo(...s(114, 52));
    ctx.lineTo(...s(64, 110));
    ctx.lineTo(...s(14, 52));
    ctx.closePath();
  }

  // Outer starlight-gold-lavender metallic bezel
  ctx.save();
  traceGem(1.0);
  ctx.clip();
  const bezel = ctx.createLinearGradient(14, 24, 114, 110);
  bezel.addColorStop(0, "#fffbeb");
  bezel.addColorStop(0.3, "#fde68a");
  bezel.addColorStop(0.65, "#c4b5fd");
  bezel.addColorStop(1, "#6366f1");
  ctx.fillStyle = bezel;
  ctx.fillRect(0, 0, SIZE, SIZE);
  drawSheen(ctx, t, 0.95);
  ctx.restore();

  // Inner galaxy prism facets
  ctx.save();
  traceGem(0.84);
  ctx.clip();
  fillCosmicNebula(ctx, tau, "rgba(251, 191, 36, 0.75)", "rgba(168, 85, 247, 0.85)");

  // Top crown highlight facet
  ctx.fillStyle = "rgba(255, 251, 235, 0.35)";
  ctx.beginPath();
  ctx.moveTo(40, 30);
  ctx.lineTo(88, 30);
  ctx.lineTo(80, 54);
  ctx.lineTo(48, 54);
  ctx.closePath();
  ctx.fill();

  // Center luminous facet
  ctx.fillStyle = `rgba(254, 243, 199, ${0.28 + pulse * 0.22})`;
  ctx.beginPath();
  ctx.moveTo(48, 54);
  ctx.lineTo(80, 54);
  ctx.lineTo(64, 100);
  ctx.closePath();
  ctx.fill();

  // Facet crisp lines
  ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(22, 54);
  ctx.lineTo(106, 54);
  ctx.moveTo(40, 30);
  ctx.lineTo(48, 54);
  ctx.lineTo(64, 100);
  ctx.moveTo(88, 30);
  ctx.lineTo(80, 54);
  ctx.lineTo(64, 100);
  ctx.stroke();

  drawSheen(ctx, t, 0.75);
  ctx.restore();

  ctx.restore();

  // Sparkling stars on crown
  const sp1 = Math.max(0, Math.sin(tau));
  const sp2 = Math.max(0, Math.sin(tau + Math.PI));
  drawFourPointSparkle(ctx, 98, 22, 9 * sp1, sp1, "#fef3c7");
  drawFourPointSparkle(ctx, 26, 86, 7.5 * sp2, sp2, "#e0f2fe");
}

// 4. Partnership: Twin Interlocking Cosmic Orbital Rings + Star Nexus
function renderPartnerFrame(ctx: SKRSContext2D, i: number): void {
  const t = i / FRAMES;
  const tau = t * Math.PI * 2;
  const pulse = 0.5 + 0.5 * Math.sin(tau);
  ctx.clearRect(0, 0, SIZE, SIZE);

  // Left cosmic ring (cyan-indigo)
  const leftCx = 46;
  const rightCx = 82;
  const cy = 64;
  const r = 30;

  // Back glow
  const glow = ctx.createRadialGradient(64, cy, 4, 64, cy, 46);
  glow.addColorStop(0, `rgba(196, 181, 253, ${0.42 + pulse * 0.25})`);
  glow.addColorStop(1, "rgba(129, 140, 248, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(64, cy, 46, 0, Math.PI * 2);
  ctx.fill();

  // Left thick galaxy ring
  ctx.save();
  ctx.beginPath();
  ctx.arc(leftCx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = "#38bdf8";
  ctx.lineWidth = 14;
  ctx.stroke();
  const lGrad = ctx.createLinearGradient(leftCx - r, cy - r, leftCx + r, cy + r);
  lGrad.addColorStop(0, "#f0f9ff");
  lGrad.addColorStop(0.5, "#38bdf8");
  lGrad.addColorStop(1, "#4f46e5");
  ctx.strokeStyle = lGrad;
  ctx.lineWidth = 11;
  ctx.stroke();
  ctx.restore();

  // Right thick galaxy ring (violet-magenta)
  ctx.save();
  ctx.beginPath();
  ctx.arc(rightCx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(8, 7, 24, 0.85)";
  ctx.lineWidth = 16;
  ctx.stroke();
  const rGrad = ctx.createLinearGradient(rightCx - r, cy - r, rightCx + r, cy + r);
  rGrad.addColorStop(0, "#fae8ff");
  rGrad.addColorStop(0.5, "#c084fc");
  rGrad.addColorStop(1, "#6d28d9");
  ctx.strokeStyle = rGrad;
  ctx.lineWidth = 11;
  ctx.stroke();
  ctx.restore();

  // Re-draw top arc of left ring so they visibly interlock!
  ctx.save();
  ctx.beginPath();
  ctx.arc(leftCx, cy, r, -Math.PI * 0.45, Math.PI * 0.08);
  ctx.strokeStyle = "rgba(8, 7, 24, 0.85)";
  ctx.lineWidth = 16;
  ctx.stroke();
  const lTop = ctx.createLinearGradient(leftCx, cy - r, leftCx + r, cy);
  lTop.addColorStop(0, "#f0f9ff");
  lTop.addColorStop(1, "#38bdf8");
  ctx.strokeStyle = lTop;
  ctx.lineWidth = 11;
  ctx.stroke();
  ctx.restore();

  // Orbiting light spark on left ring + right ring
  const p1x = leftCx + Math.cos(tau) * r;
  const p1y = cy + Math.sin(tau) * r;
  const p2x = rightCx + Math.cos(-tau + Math.PI) * r;
  const p2y = cy + Math.sin(-tau + Math.PI) * r;
  drawFourPointSparkle(ctx, p1x, p1y, 8, 1, "#ffffff");
  drawFourPointSparkle(ctx, p2x, p2y, 8, 1, "#f5d0fe");

  // Center unity star
  drawFourPointSparkle(ctx, 64, cy, 12 + pulse * 4, 0.95, "#ffffff");
}

// 5. Ask: Cosmic Question Badge
function renderAskFrame(ctx: SKRSContext2D, i: number): void {
  const t = i / FRAMES;
  const tau = t * Math.PI * 2;
  const pulse = 0.5 + 0.5 * Math.sin(tau);
  ctx.clearRect(0, 0, SIZE, SIZE);

  const cx = 64;
  const cy = 64;

  // Outer metallic badge
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, 52, 0, Math.PI * 2);
  ctx.clip();
  const rim = ctx.createLinearGradient(12, 12, 116, 116);
  rim.addColorStop(0, "#f8fbff");
  rim.addColorStop(0.35, "#93c5fd");
  rim.addColorStop(0.7, "#818cf8");
  rim.addColorStop(1, "#5b21b6");
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, SIZE, SIZE);
  drawSheen(ctx, t, 0.92);
  ctx.restore();

  // Deep space interior
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, 42, 0, Math.PI * 2);
  ctx.clip();
  fillCosmicNebula(ctx, tau, "rgba(56, 189, 248, 0.78)", "rgba(168, 85, 247, 0.76)");

  // Twinkling background stars
  const stars = [
    { x: 38, y: 40, p: 0.1 },
    { x: 92, y: 46, p: 0.45 },
    { x: 40, y: 88, p: 0.75 },
    { x: 88, y: 84, p: 0.3 },
  ];
  for (const s of stars) {
    const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(tau + s.p * Math.PI * 2));
    ctx.save();
    ctx.globalAlpha = tw;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(s.x, s.y, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Luminous pulsing "?" in center
  ctx.save();
  const scale = 1 + pulse * 0.05;
  ctx.translate(cx, cy + 4);
  ctx.scale(scale, scale);
  ctx.font = "900 66px 'Montserrat', 'Segoe UI', 'Arial', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#ffffff";
  ctx.shadowColor = "rgba(186, 230, 253, 0.95)";
  ctx.shadowBlur = 10 + pulse * 6;
  ctx.fillText("?", 0, 0);
  ctx.restore();

  ctx.beginPath();
  ctx.arc(cx, cy, 42, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(8, 7, 24, 0.72)";
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.restore();
}

// 6. Verif Girls: Celestial Pink-Lavender Verified Star Badge
function renderVerifGirlsFrame(ctx: SKRSContext2D, i: number): void {
  const t = i / FRAMES;
  const tau = t * Math.PI * 2;
  const pulse = 0.5 + 0.5 * Math.sin(tau);
  ctx.clearRect(0, 0, SIZE, SIZE);

  const cx = 64;
  const cy = 64;
  const lobes = 10;

  function traceRosette(rOuter: number, rInner: number): void {
    ctx.beginPath();
    for (let k = 0; k < lobes * 2; k++) {
      const a = -Math.PI / 2 + (k * Math.PI) / lobes;
      const r = k % 2 === 0 ? rOuter : rInner;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  // Outer metallic rose-pink-lavender rosette badge
  ctx.save();
  traceRosette(53, 44);
  ctx.clip();
  const rim = ctx.createLinearGradient(12, 12, 116, 116);
  rim.addColorStop(0, "#fff1f7");
  rim.addColorStop(0.35, "#f9a8d4");
  rim.addColorStop(0.7, "#ec4899");
  rim.addColorStop(1, "#9333ea");
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, SIZE, SIZE);
  drawSheen(ctx, t, 0.94);
  ctx.restore();

  // Inner galaxy nebula face
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, 38, 0, Math.PI * 2);
  ctx.clip();
  fillCosmicNebula(
    ctx,
    tau,
    "rgba(244, 114, 182, 0.88)",
    "rgba(168, 85, 247, 0.82)",
  );

  // Subtle inset rim
  ctx.beginPath();
  ctx.arc(cx, cy, 38, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(18, 8, 32, 0.7)";
  ctx.lineWidth = 4;
  ctx.stroke();

  // Luminous pulsing checkmark in center
  ctx.save();
  const scale = 1 + pulse * 0.05;
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 10;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.shadowColor = "rgba(251, 207, 232, 0.95)";
  ctx.shadowBlur = 10 + pulse * 5;
  ctx.beginPath();
  ctx.moveTo(-18, 2);
  ctx.lineTo(-5, 16);
  ctx.lineTo(20, -14);
  ctx.stroke();
  ctx.restore();
  ctx.restore();

  // Twinkling cosmic sparkles on corners
  const sp1 = Math.max(0, Math.sin(tau));
  const sp2 = Math.max(0, Math.sin(tau + Math.PI));
  drawFourPointSparkle(ctx, 102, 24, 9 * sp1, sp1, "#fce7f3");
  drawFourPointSparkle(ctx, 24, 100, 7.5 * sp2, sp2, "#f5d0fe");
}

function finalizeGifAlpha(ctx: SKRSContext2D): void {
  const imgData = ctx.getImageData(0, 0, SIZE, SIZE);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3]! < 130) {
      d[i] = 0;
      d[i + 1] = 0;
      d[i + 2] = 0;
      d[i + 3] = 0;
    } else {
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);
}

async function buildEmojiGif(
  name: string,
  renderer: (ctx: SKRSContext2D, frame: number) => void,
): Promise<{ path: string; bytes: number; previews: ReturnType<typeof createCanvas>[] }> {
  const outPath = path.resolve("assets", "emojis", `${name}.gif`);
  await mkdir(path.dirname(outPath), { recursive: true });

  const gif = GIFEncoder();
  const previews: ReturnType<typeof createCanvas>[] = [];

  for (let i = 0; i < FRAMES; i++) {
    const canvas = createCanvas(SIZE, SIZE);
    const ctx = canvas.getContext("2d");
    renderer(ctx, i);
    finalizeGifAlpha(ctx);

    if (i === 0 || i === 6 || i === 12 || i === 18) {
      previews.push(canvas);
    }

    const { data } = ctx.getImageData(0, 0, SIZE, SIZE);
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
  const bytes = Buffer.from(gif.bytes());
  await writeFile(outPath, bytes);
  return { path: outPath, bytes: bytes.length, previews };
}

async function main(): Promise<void> {
  const scratchDir =
    "C:/Users/Admin/.gemini/antigravity/brain/aaa75de5-7565-41a2-8ad4-c4df8a68f53e/scratch";
  await mkdir(scratchDir, { recursive: true });

  const specs = [
    { name: "ticket_support_galaxy", label: "Support — Bantuan kendala teknis, akses, & role", fn: renderSupportFrame },
    { name: "ticket_report_galaxy", label: "Report — Laporkan pelanggaran aturan secara rahasia", fn: renderReportFrame },
    { name: "ticket_donasi_galaxy", label: "Donasi — Info dukungan server & klaim benefit", fn: renderDonasiFrame },
    { name: "ticket_partner_galaxy", label: "Partnership — Kolaborasi event & kemitraan server", fn: renderPartnerFrame },
    { name: "ticket_ask_galaxy", label: "Ask — Pertanyaan umum & info seputar Delastro", fn: renderAskFrame },
    { name: "ticket_verif_girls_galaxy", label: "Verif Girls — Verifikasi privat khusus member perempuan", fn: renderVerifGirlsFrame },
  ];

  const built = [];
  for (const spec of specs) {
    const res = await buildEmojiGif(spec.name, spec.fn);
    built.push({ ...spec, ...res });
    console.log(
      `Generated ${res.path}: ${res.bytes} bytes (${(res.bytes / 1024).toFixed(1)} KB, ${FRAMES} frames)`,
    );
  }

  const sheet = createCanvas(SIZE * 4 + 50, SIZE * 6 + 220);
  const sctx = sheet.getContext("2d");
  sctx.fillStyle = "#2b2d31";
  sctx.fillRect(0, 0, sheet.width, sheet.height);

  built.forEach((entry, r) => {
    const y = 10 + r * (SIZE + 10);
    entry.previews.forEach((frame, c) => {
      const x = 10 + c * (SIZE + 10);
      sctx.fillStyle = "#313338";
      sctx.fillRect(x, y, SIZE, SIZE);
      sctx.drawImage(frame, x, y);
    });
  });

  const blockY = 16 + built.length * (SIZE + 10);
  sctx.fillStyle = "#313338";
  sctx.fillRect(10, blockY, sheet.width - 20, 170);
  built.forEach((entry, idx) => {
    const lineY = blockY + 28 + idx * 25;
    sctx.drawImage(entry.previews[1]!, 22, lineY - 15, 19, 19);
    sctx.fillStyle = "#f2f3f5";
    sctx.font = "600 13.5px 'Segoe UI', sans-serif";
    sctx.fillText(entry.label, 48, lineY);
  });

  await writeFile(
    path.join(scratchDir, "ticket-emojis-preview.png"),
    sheet.toBuffer("image/png"),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
