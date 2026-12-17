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

// 1. Region: Cosmic Ringed Globe / Planet with Orbiting Star
function renderRegionFrame(ctx: SKRSContext2D, i: number): void {
  const t = i / FRAMES;
  const tau = t * Math.PI * 2;
  ctx.clearRect(0, 0, SIZE, SIZE);

  const cx = 64;
  const cy = 64;
  const r = 39;

  // Back tilted planetary ring
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.36);
  ctx.beginPath();
  ctx.ellipse(0, 0, 58, 18, 0, Math.PI, Math.PI * 2);
  ctx.strokeStyle = "#a5b4fc";
  ctx.lineWidth = 6.5;
  ctx.stroke();
  ctx.restore();

  // Planet outer metallic rim
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  const rim = ctx.createLinearGradient(24, 24, 104, 104);
  rim.addColorStop(0, "#f0f9ff");
  rim.addColorStop(0.4, "#38bdf8");
  rim.addColorStop(0.8, "#6366f1");
  rim.addColorStop(1, "#4c1d95");
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, SIZE, SIZE);
  drawSheen(ctx, t, 0.85);
  ctx.restore();

  // Inner galaxy globe with latitude/longitude starlight arcs
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r - 6, 0, Math.PI * 2);
  ctx.clip();
  fillCosmicNebula(ctx, tau, "rgba(56, 189, 248, 0.85)", "rgba(139, 92, 246, 0.78)");

  // Subtle glowing meridian & equator curves (shifting horizontally = spinning globe!)
  ctx.strokeStyle = "rgba(224, 242, 254, 0.45)";
  ctx.lineWidth = 2.4;
  const spinX = Math.sin(tau) * 14;
  ctx.beginPath();
  ctx.ellipse(cx + spinX * 0.4, cy, 16, r - 6, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(cx, cy, r - 6, 14, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Front tilted planetary ring
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.36);
  ctx.beginPath();
  ctx.ellipse(0, 0, 58, 18, 0, 0, Math.PI);
  const ringGrad = ctx.createLinearGradient(-58, 0, 58, 0);
  ringGrad.addColorStop(0, "#bae6fd");
  ringGrad.addColorStop(0.5, "#ffffff");
  ringGrad.addColorStop(1, "#c4b5fd");
  ctx.strokeStyle = ringGrad;
  ctx.lineWidth = 6.5;
  ctx.stroke();
  ctx.restore();

  // Orbiting star along the ring
  const localX = Math.cos(tau) * 58;
  const localY = Math.sin(tau) * 18;
  const rot = -0.36;
  const wx = cx + localX * Math.cos(rot) - localY * Math.sin(rot);
  const wy = cy + localX * Math.sin(rot) + localY * Math.cos(rot);
  if (Math.sin(tau) >= 0) {
    drawFourPointSparkle(ctx, wx, wy, 9.5, 1, "#ffffff");
  }
}

// 2. Age: Celestial Star Crest / Age Badge
function renderAgeFrame(ctx: SKRSContext2D, i: number): void {
  const t = i / FRAMES;
  const tau = t * Math.PI * 2;
  const pulse = 0.5 + 0.5 * Math.sin(tau);
  ctx.clearRect(0, 0, SIZE, SIZE);

  const cx = 64;
  const cy = 64;

  // Rounded hexagon cosmic badge
  function traceHex(rad: number): void {
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const a = -Math.PI / 2 + (k * Math.PI) / 3;
      const x = cx + Math.cos(a) * rad;
      const y = cy + Math.sin(a) * rad;
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  ctx.save();
  traceHex(54);
  ctx.clip();
  const rim = ctx.createLinearGradient(14, 10, 114, 118);
  rim.addColorStop(0, "#f8fbff");
  rim.addColorStop(0.35, "#c4b5fd");
  rim.addColorStop(0.7, "#818cf8");
  rim.addColorStop(1, "#4338ca");
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, SIZE, SIZE);
  drawSheen(ctx, t, 0.92);
  ctx.restore();

  ctx.save();
  traceHex(43);
  ctx.clip();
  fillCosmicNebula(ctx, tau, "rgba(168, 85, 247, 0.82)", "rgba(56, 189, 248, 0.72)");

  // Crisp glowing "18" / Age emblem with subtle cosmic pulse + star
  ctx.save();
  const sc = 1 + pulse * 0.04;
  ctx.translate(cx, cy + 5);
  ctx.scale(sc, sc);
  ctx.font = "900 42px 'Montserrat', 'Segoe UI', 'Arial', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#ffffff";
  ctx.shadowColor = "rgba(196, 181, 253, 0.95)";
  ctx.shadowBlur = 10 + pulse * 5;
  ctx.fillText("18", -2, 0);
  ctx.restore();

  drawFourPointSparkle(ctx, 87, 39, 9 + pulse * 3, 1, "#fde68a");
  ctx.restore();
}

// 3. Active Hours: Cosmic Sun & Crescent Moon Day-Night Emblem
function renderActiveFrame(ctx: SKRSContext2D, i: number): void {
  const t = i / FRAMES;
  const tau = t * Math.PI * 2;
  const pulse = 0.5 + 0.5 * Math.sin(tau);
  ctx.clearRect(0, 0, SIZE, SIZE);

  const cx = 64;
  const cy = 64;

  // Outer celestial medallion
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, 52, 0, Math.PI * 2);
  ctx.clip();
  const rim = ctx.createLinearGradient(12, 12, 116, 116);
  rim.addColorStop(0, "#fef3c7");
  rim.addColorStop(0.35, "#fbbf24");
  rim.addColorStop(0.65, "#818cf8");
  rim.addColorStop(1, "#4c1d95");
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, SIZE, SIZE);
  drawSheen(ctx, t, 0.88);
  ctx.restore();

  // Split Day (top-left warm cosmic sunrise) & Night (bottom-right deep galaxy)
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, 43, 0, Math.PI * 2);
  ctx.clip();

  // Night half base
  fillCosmicNebula(ctx, tau, "rgba(129, 140, 248, 0.72)", "rgba(168, 85, 247, 0.75)");

  // Diagonal warm solar half (top-left)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(128, 0);
  ctx.lineTo(0, 128);
  ctx.closePath();
  ctx.clip();
  const dayGrad = ctx.createLinearGradient(16, 16, 86, 86);
  dayGrad.addColorStop(0, "#1e3a8a");
  dayGrad.addColorStop(0.55, "#3b82f6");
  dayGrad.addColorStop(1, "#f59e0b");
  ctx.fillStyle = dayGrad;
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.restore();

  // Glowing Solar orb (upper-left)
  ctx.save();
  ctx.beginPath();
  ctx.arc(44, 44, 13 + pulse * 1.6, 0, Math.PI * 2);
  const sunGrad = ctx.createRadialGradient(42, 42, 2, 44, 44, 16);
  sunGrad.addColorStop(0, "#ffffff");
  sunGrad.addColorStop(0.55, "#fde68a");
  sunGrad.addColorStop(1, "#f59e0b");
  ctx.fillStyle = sunGrad;
  ctx.fill();
  ctx.restore();

  // Glowing Lunar Crescent (lower-right)
  ctx.save();
  ctx.fillStyle = "#f8fbff";
  ctx.beginPath();
  ctx.arc(82, 82, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#120f33";
  ctx.beginPath();
  ctx.arc(88, 76, 13.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Twinkling star next to moon
  drawFourPointSparkle(ctx, 94, 60, 7 + pulse * 2.5, 0.95, "#e0f2fe");

  // Crisp diagonal dividing starlight line
  ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(96, 32);
  ctx.lineTo(32, 96);
  ctx.stroke();

  ctx.restore();
}

// 4. Game: Cosmic Gamepad Controller
function renderGameFrame(ctx: SKRSContext2D, i: number): void {
  const t = i / FRAMES;
  const tau = t * Math.PI * 2;
  const pulse = 0.5 + 0.5 * Math.sin(tau);
  ctx.clearRect(0, 0, SIZE, SIZE);

  const floatY = Math.sin(tau) * 1.8;
  ctx.save();
  ctx.translate(0, floatY);

  function tracePad(scale = 1): void {
    const cx = 64;
    const cy = 66;
    const s = (x: number, y: number): [number, number] => [
      cx + (x - cx) * scale,
      cy + (y - cy) * scale,
    ];
    ctx.beginPath();
    ctx.moveTo(...s(36, 36));
    ctx.lineTo(...s(92, 36));
    ctx.bezierCurveTo(...s(108, 36), ...s(118, 52), ...s(116, 78));
    ctx.bezierCurveTo(...s(114, 98), ...s(102, 104), ...s(92, 94));
    ctx.lineTo(...s(80, 82));
    ctx.lineTo(...s(48, 82));
    ctx.lineTo(...s(36, 94));
    ctx.bezierCurveTo(...s(26, 104), ...s(14, 98), ...s(12, 78));
    ctx.bezierCurveTo(...s(10, 52), ...s(20, 36), ...s(36, 36));
    ctx.closePath();
  }

  // Metallic rim
  ctx.save();
  tracePad(1.0);
  ctx.clip();
  const rim = ctx.createLinearGradient(12, 36, 116, 104);
  rim.addColorStop(0, "#f5f8ff");
  rim.addColorStop(0.35, "#a5b4fc");
  rim.addColorStop(0.7, "#818cf8");
  rim.addColorStop(1, "#6d28d9");
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, SIZE, SIZE);
  drawSheen(ctx, t, 0.92);
  ctx.restore();

  // Inner galaxy controller body
  ctx.save();
  tracePad(0.84);
  ctx.clip();
  fillCosmicNebula(ctx, tau, "rgba(168, 85, 247, 0.85)", "rgba(56, 189, 248, 0.8)");
  ctx.restore();

  // Luminous D-Pad (left)
  ctx.save();
  ctx.fillStyle = "#e0f2fe";
  ctx.fillRect(36, 54, 18, 6);
  ctx.fillRect(42, 48, 6, 18);
  ctx.restore();

  // Glowing Arcade Buttons (right, pulsing neon cyan & magenta!)
  const btn1Glow = 0.65 + 0.35 * Math.sin(tau);
  const btn2Glow = 0.65 + 0.35 * Math.sin(tau + Math.PI);
  const buttons = [
    { x: 85, y: 50, color: "#38bdf8", a: btn1Glow },
    { x: 94, y: 59, color: "#f472b6", a: btn2Glow },
    { x: 85, y: 68, color: "#a78bfa", a: btn1Glow },
    { x: 76, y: 59, color: "#fde68a", a: btn2Glow },
  ];
  for (const b of buttons) {
    ctx.save();
    ctx.globalAlpha = b.a;
    ctx.fillStyle = b.color;
    ctx.beginPath();
    ctx.arc(b.x, b.y, 4.4 + pulse * 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();

  const sp = Math.max(0, Math.sin(tau));
  drawFourPointSparkle(ctx, 102, 24, 8 * sp, sp, "#e0f2fe");
}

// 5. Notification Ping: Swinging Cosmic Bell with Sound Ripples
function renderPingFrame(ctx: SKRSContext2D, i: number): void {
  const t = i / FRAMES;
  const tau = t * Math.PI * 2;
  const swing = Math.sin(tau) * 0.16;
  const ringPulse = Math.abs(Math.sin(tau));
  ctx.clearRect(0, 0, SIZE, SIZE);

  // Pulsing sound waves on both sides
  ctx.save();
  ctx.lineCap = "round";
  for (const dir of [-1, 1]) {
    ctx.strokeStyle = `rgba(186, 230, 253, ${0.45 + ringPulse * 0.55})`;
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(
      64 + dir * 32,
      58,
      14 + ringPulse * 4,
      dir === 1 ? -0.75 : Math.PI - 0.75,
      dir === 1 ? 0.75 : Math.PI + 0.75,
    );
    ctx.stroke();
  }
  ctx.restore();

  ctx.save();
  ctx.translate(64, 24);
  ctx.rotate(swing);
  ctx.translate(-64, -24);

  // Bell clapper at bottom
  ctx.beginPath();
  ctx.arc(64, 102, 11, 0, Math.PI * 2);
  ctx.fillStyle = "#fde68a";
  ctx.fill();

  function traceBell(scale = 1): void {
    const cx = 64;
    const cy = 62;
    const s = (x: number, y: number): [number, number] => [
      cx + (x - cx) * scale,
      cy + (y - cy) * scale,
    ];
    ctx.beginPath();
    ctx.moveTo(...s(64, 22));
    ctx.bezierCurveTo(...s(88, 22), ...s(94, 46), ...s(96, 68));
    ctx.quadraticCurveTo(...s(98, 84), ...s(108, 92));
    ctx.lineTo(...s(20, 92));
    ctx.quadraticCurveTo(...s(30, 84), ...s(32, 68));
    ctx.bezierCurveTo(...s(34, 46), ...s(40, 22), ...s(64, 22));
    ctx.closePath();
  }

  // Outer starlight-gold-lavender bell metallic frame
  ctx.save();
  traceBell(1.0);
  ctx.clip();
  const rim = ctx.createLinearGradient(20, 22, 108, 92);
  rim.addColorStop(0, "#fffbeb");
  rim.addColorStop(0.32, "#fde68a");
  rim.addColorStop(0.68, "#a5b4fc");
  rim.addColorStop(1, "#6366f1");
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, SIZE, SIZE);
  drawSheen(ctx, t, 0.92);
  ctx.restore();

  // Inner galaxy bell body
  ctx.save();
  traceBell(0.82);
  ctx.clip();
  fillCosmicNebula(ctx, tau, "rgba(251, 191, 36, 0.78)", "rgba(139, 92, 246, 0.82)");
  drawFourPointSparkle(ctx, 64, 58, 12 + ringPulse * 3, 0.95, "#ffffff");
  ctx.restore();

  // Top crown loop
  ctx.beginPath();
  ctx.arc(64, 19, 7, 0, Math.PI * 2);
  ctx.fillStyle = "#fde68a";
  ctx.fill();

  ctx.restore();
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
    { name: "role_region_galaxy", label: "Region / Domisili (10) — Pilih wilayah asalmu", fn: renderRegionFrame },
    { name: "role_age_galaxy", label: "Umur / Age (2) — Pilih Minor (-18) atau Adult (18+)", fn: renderAgeFrame },
    { name: "role_active_galaxy", label: "Jam Aktif (3) — Daytime, Midnight, atau Anytime 24/7", fn: renderActiveFrame },
    { name: "role_game_galaxy", label: "Minat Game — Bisa pilih lebih dari 1 game favorit", fn: renderGameFrame },
    { name: "role_ping_galaxy", label: "Notification Ping — Pilih info yang ingin diterima", fn: renderPingFrame },
  ];

  const built = [];
  for (const spec of specs) {
    const res = await buildEmojiGif(spec.name, spec.fn);
    built.push({ ...spec, ...res });
    console.log(
      `Generated ${res.path}: ${res.bytes} bytes (${(res.bytes / 1024).toFixed(1)} KB, ${FRAMES} frames)`,
    );
  }

  const sheet = createCanvas(SIZE * 4 + 50, SIZE * 5 + 195);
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
  sctx.fillRect(10, blockY, sheet.width - 20, 145);
  built.forEach((entry, idx) => {
    const lineY = blockY + 28 + idx * 25;
    sctx.drawImage(entry.previews[1]!, 22, lineY - 15, 19, 19);
    sctx.fillStyle = "#f2f3f5";
    sctx.font = "600 13.5px 'Segoe UI', sans-serif";
    sctx.fillText(entry.label, 48, lineY);
  });

  await writeFile(
    path.join(scratchDir, "role-emojis-preview.png"),
    sheet.toBuffer("image/png"),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
