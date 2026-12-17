import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { createCanvas, type SKRSContext2D } from "@napi-rs/canvas";
import gifenc from "gifenc";

const { applyPalette, GIFEncoder, quantize } = gifenc;

const SIZE = 128;
const FRAMES = 24;
const DELAY_MS = 55; // ~1.32s seamless loop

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

function fillCosmicNebula(
  ctx: SKRSContext2D,
  tau: number,
  variant: "blue" | "purple" = "blue",
): void {
  const base = ctx.createLinearGradient(12, 12, 116, 116);
  if (variant === "blue") {
    base.addColorStop(0, "#1c1854");
    base.addColorStop(0.5, "#111036");
    base.addColorStop(1, "#090a22");
  } else {
    base.addColorStop(0, "#2c1354");
    base.addColorStop(0.5, "#180c38");
    base.addColorStop(1, "#0b0820");
  }
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, SIZE, SIZE);

  const n1x = 46 + Math.cos(tau) * 14;
  const n1y = 46 + Math.sin(tau) * 12;
  const neb1 = ctx.createRadialGradient(n1x, n1y, 3, n1x, n1y, 46);
  neb1.addColorStop(
    0,
    variant === "blue"
      ? "rgba(56, 189, 248, 0.78)"
      : "rgba(217, 70, 239, 0.8)",
  );
  neb1.addColorStop(0.55, "rgba(124, 58, 237, 0.35)");
  neb1.addColorStop(1, "rgba(124, 58, 237, 0)");
  ctx.fillStyle = neb1;
  ctx.fillRect(0, 0, SIZE, SIZE);

  const n2x = 84 + Math.cos(tau + 2.3) * 14;
  const n2y = 82 + Math.sin(tau + 2.3) * 12;
  const neb2 = ctx.createRadialGradient(n2x, n2y, 3, n2x, n2y, 44);
  neb2.addColorStop(
    0,
    variant === "blue"
      ? "rgba(168, 85, 247, 0.74)"
      : "rgba(96, 165, 250, 0.72)",
  );
  neb2.addColorStop(0.55, "rgba(79, 70, 229, 0.28)");
  neb2.addColorStop(1, "rgba(79, 70, 229, 0)");
  ctx.fillStyle = neb2;
  ctx.fillRect(0, 0, SIZE, SIZE);
}

function drawSheenOverlay(
  ctx: SKRSContext2D,
  t: number,
  strength = 0.85,
): void {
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

function tracePersonSilhouette(
  ctx: SKRSContext2D,
  cx: number,
  headCy: number,
  headR: number,
  shoulderW: number,
  bottomY: number,
  neckGap: number,
): void {
  // Head circle
  ctx.beginPath();
  ctx.arc(cx, headCy, headR, 0, Math.PI * 2);
  ctx.closePath();

  // Shoulders bust
  const topY = headCy + headR + neckGap;
  const rBottom = Math.min(18, shoulderW * 0.25);
  ctx.moveTo(cx - shoulderW, bottomY - rBottom);
  ctx.bezierCurveTo(
    cx - shoulderW,
    topY + 4,
    cx - shoulderW * 0.55,
    topY,
    cx,
    topY,
  );
  ctx.bezierCurveTo(
    cx + shoulderW * 0.55,
    topY,
    cx + shoulderW,
    topY + 4,
    cx + shoulderW,
    bottomY - rBottom,
  );
  ctx.quadraticCurveTo(cx + shoulderW, bottomY, cx + shoulderW - rBottom, bottomY);
  ctx.lineTo(cx - shoulderW + rBottom, bottomY);
  ctx.quadraticCurveTo(cx - shoulderW, bottomY, cx - shoulderW, bottomY - rBottom);
  ctx.closePath();
}

function drawCosmicPerson(
  ctx: SKRSContext2D,
  opts: {
    cx: number;
    headCy: number;
    headR: number;
    shoulderW: number;
    bottomY: number;
    neckGap: number;
    variant: "blue" | "purple";
    t: number;
    tau: number;
    outline?: boolean;
  },
): void {
  const { cx, headCy, headR, shoulderW, bottomY, neckGap, variant, t, tau } = opts;

  if (opts.outline) {
    ctx.save();
    tracePersonSilhouette(
      ctx,
      cx,
      headCy,
      headR + 5,
      shoulderW + 5,
      bottomY + 4,
      Math.max(1, neckGap - 4),
    );
    ctx.fillStyle = "rgba(8, 8, 24, 0.94)";
    ctx.fill();
    ctx.restore();
  }

  // Outer metallic starlight rim
  ctx.save();
  tracePersonSilhouette(ctx, cx, headCy, headR, shoulderW, bottomY, neckGap);
  ctx.clip();

  const rim = ctx.createLinearGradient(
    cx - shoulderW,
    headCy - headR,
    cx + shoulderW,
    bottomY,
  );
  if (variant === "blue") {
    rim.addColorStop(0, "#f5f8ff");
    rim.addColorStop(0.35, "#93c5fd");
    rim.addColorStop(0.7, "#818cf8");
    rim.addColorStop(1, "#6d28d9");
  } else {
    rim.addColorStop(0, "#fae8ff");
    rim.addColorStop(0.35, "#d8b4fe");
    rim.addColorStop(0.7, "#a855f7");
    rim.addColorStop(1, "#5b21b6");
  }
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, SIZE, SIZE);
  drawSheenOverlay(ctx, t, 0.9);
  ctx.restore();

  // Inner nebula body
  const inset = 6.5;
  ctx.save();
  tracePersonSilhouette(
    ctx,
    cx,
    headCy,
    headR - inset,
    shoulderW - inset,
    bottomY - inset,
    neckGap + inset * 1.4,
  );
  ctx.clip();
  fillCosmicNebula(ctx, tau + (variant === "purple" ? 1.5 : 0), variant);

  // Subtle stars inside bust & head
  const stars = [
    { x: cx - 7, y: headCy - 5, r: 1.8, p: 0.1 },
    { x: cx + 9, y: headCy + 4, r: 1.5, p: 0.5 },
    { x: cx - shoulderW * 0.42, y: bottomY - 22, r: 1.8, p: 0.3 },
    { x: cx + shoulderW * 0.36, y: bottomY - 18, r: 2.0, p: 0.72 },
    { x: cx + 2, y: bottomY - 30, r: 1.6, p: 0.88 },
  ];
  for (const s of stars) {
    const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(tau + s.p * Math.PI * 2));
    ctx.save();
    ctx.globalAlpha = tw;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

// 1. Single User Galaxy Icon
function renderUserFrame(ctx: SKRSContext2D, i: number): void {
  const t = i / FRAMES;
  const tau = t * Math.PI * 2;
  ctx.clearRect(0, 0, SIZE, SIZE);

  drawCosmicPerson(ctx, {
    cx: 64,
    headCy: 39,
    headR: 25,
    shoulderW: 44,
    bottomY: 114,
    neckGap: 7,
    variant: "blue",
    t,
    tau,
  });

  const sp = Math.max(0, Math.sin(tau));
  drawFourPointSparkle(ctx, 100, 26, 8.5 * sp, sp, "#e0f2fe");
}

// 2. Members Group Galaxy Icon
function renderMembersFrame(ctx: SKRSContext2D, i: number): void {
  const t = i / FRAMES;
  const tau = t * Math.PI * 2;
  ctx.clearRect(0, 0, SIZE, SIZE);

  // Back member (upper-right, purple nebula)
  drawCosmicPerson(ctx, {
    cx: 81,
    headCy: 36,
    headR: 21,
    shoulderW: 36,
    bottomY: 100,
    neckGap: 6,
    variant: "purple",
    t: (t + 0.3) % 1,
    tau,
  });

  // Front member (lower-left, blue-indigo nebula with clean separation)
  drawCosmicPerson(ctx, {
    cx: 50,
    headCy: 48,
    headR: 23,
    shoulderW: 39,
    bottomY: 114,
    neckGap: 6,
    variant: "blue",
    t,
    tau,
    outline: true,
  });

  const sp = Math.max(0, Math.sin(tau + 0.6));
  drawFourPointSparkle(ctx, 108, 22, 7.5 * sp, sp, "#f5d0fe");
}

// 3. Calendar Galaxy Icon
function renderCalendarFrame(ctx: SKRSContext2D, i: number): void {
  const t = i / FRAMES;
  const tau = t * Math.PI * 2;
  const pulse = 0.5 + 0.5 * Math.sin(tau);
  ctx.clearRect(0, 0, SIZE, SIZE);

  const bx = 14;
  const by = 24;
  const bw = 100;
  const bh = 92;

  // Outer metallic calendar frame
  ctx.save();
  drawRoundedRectPath(ctx, bx, by, bw, bh, 20);
  ctx.clip();

  const frameGrad = ctx.createLinearGradient(bx, by, bx + bw, by + bh);
  frameGrad.addColorStop(0, "#f5f8ff");
  frameGrad.addColorStop(0.35, "#a5b4fc");
  frameGrad.addColorStop(0.7, "#818cf8");
  frameGrad.addColorStop(1, "#5b21b6");
  ctx.fillStyle = frameGrad;
  ctx.fillRect(0, 0, SIZE, SIZE);
  drawSheenOverlay(ctx, t, 0.9);
  ctx.restore();

  // Inner space face
  ctx.save();
  drawRoundedRectPath(ctx, bx + 7, by + 7, bw - 14, bh - 14, 14);
  ctx.clip();
  fillCosmicNebula(ctx, tau, "blue");

  // Top vibrant galaxy header band
  const headerGrad = ctx.createLinearGradient(bx, by, bx + bw, by + 32);
  headerGrad.addColorStop(0, "#6366f1");
  headerGrad.addColorStop(0.5, "#8b5cf6");
  headerGrad.addColorStop(1, "#38bdf8");
  ctx.fillStyle = headerGrad;
  ctx.fillRect(bx, by, bw, 32);
  drawSheenOverlay(ctx, t, 0.55);

  // Crisp glowing date grid dots + glowing center cosmic star
  const gridCols = [40, 64, 88];
  const gridRows = [69, 91];
  for (let r = 0; r < gridRows.length; r++) {
    for (let c = 0; c < gridCols.length; c++) {
      // Center-top highlight dot becomes a pulsing star
      if (r === 0 && c === 1) {
        drawFourPointSparkle(
          ctx,
          gridCols[c]!,
          gridRows[r]!,
          11 + pulse * 3,
          1,
          "#ffffff",
        );
      } else {
        const tw = 0.55 + 0.45 * Math.sin(tau + (r * 3 + c) * 0.9);
        ctx.save();
        ctx.globalAlpha = tw;
        ctx.fillStyle = (r + c) % 2 === 0 ? "#e0f2fe" : "#ddd6fe";
        drawRoundedRectPath(
          ctx,
          gridCols[c]! - 6,
          gridRows[r]! - 5,
          12,
          10,
          3.5,
        );
        ctx.fill();
        ctx.restore();
      }
    }
  }
  ctx.restore();

  // Two metallic binder rings on top
  for (const rx of [40, 88]) {
    ctx.save();
    drawRoundedRectPath(ctx, rx - 7, 10, 14, 26, 7);
    const pinGrad = ctx.createLinearGradient(rx - 7, 10, rx + 7, 36);
    pinGrad.addColorStop(0, "#ffffff");
    pinGrad.addColorStop(0.5, "#c7d2fe");
    pinGrad.addColorStop(1, "#6366f1");
    ctx.fillStyle = pinGrad;
    ctx.fill();
    ctx.strokeStyle = "rgba(18, 14, 48, 0.7)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }
}

// 4. Clock Galaxy Icon (smoothly animated celestial clock hands!)
function renderClockFrame(ctx: SKRSContext2D, i: number): void {
  const t = i / FRAMES;
  const tau = t * Math.PI * 2;
  const pulse = 0.5 + 0.5 * Math.sin(tau);
  ctx.clearRect(0, 0, SIZE, SIZE);

  const cx = 64;
  const cy = 64;
  const outerR = 52;
  const innerR = 42;

  // Outer metallic starlight bezel
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
  ctx.clip();

  const bezel = ctx.createLinearGradient(12, 12, 116, 116);
  bezel.addColorStop(0, "#f8fbff");
  bezel.addColorStop(0.32, "#a5b4fc");
  bezel.addColorStop(0.68, "#818cf8");
  bezel.addColorStop(1, "#4f46e5");
  ctx.fillStyle = bezel;
  ctx.fillRect(0, 0, SIZE, SIZE);
  drawSheenOverlay(ctx, t, 0.92);
  ctx.restore();

  // Deep galaxy clock dial
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
  ctx.clip();
  fillCosmicNebula(ctx, tau, "blue");

  // 4 cardinal glowing star markers (12, 3, 6, 9)
  const ticks = [
    { x: cx, y: cy - 31 },
    { x: cx + 31, y: cy },
    { x: cx, y: cy + 31 },
    { x: cx - 31, y: cy },
  ];
  for (let k = 0; k < ticks.length; k++) {
    const tk = ticks[k]!;
    const tw = 0.65 + 0.35 * Math.sin(tau + k * 1.57);
    ctx.save();
    ctx.globalAlpha = tw;
    ctx.fillStyle = "#e0f2fe";
    ctx.beginPath();
    ctx.arc(tk.x, tk.y, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Smoothly sweeping minute hand (1 full rotation per loop) + subtle hour hand
  const minuteAngle = -Math.PI / 2 + tau;
  const hourAngle = -Math.PI / 2 + Math.PI / 4 + Math.sin(tau) * 0.08;

  ctx.save();
  ctx.lineCap = "round";
  ctx.shadowColor = "rgba(147, 197, 253, 0.9)";
  ctx.shadowBlur = 8;

  // Hour hand
  ctx.strokeStyle = "#c7d2fe";
  ctx.lineWidth = 6.5;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(hourAngle) * 20, cy + Math.sin(hourAngle) * 20);
  ctx.stroke();

  // Minute hand (luminous white-cyan)
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(minuteAngle) * 29, cy + Math.sin(minuteAngle) * 29);
  ctx.stroke();

  // Glowing center pivot star
  ctx.fillStyle = "#a5f3fc";
  ctx.beginPath();
  ctx.arc(cx, cy, 5.2 + pulse * 0.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(cx, cy, 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Inset shadow rim
  ctx.beginPath();
  ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(6, 5, 22, 0.72)";
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.restore();
}

function finalizeGifAlpha(ctx: SKRSContext2D): void {
  const imgData = ctx.getImageData(0, 0, SIZE, SIZE);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3]! < 140) {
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
    { name: "info_user_galaxy", label: "Username   @zezeyyaaa", fn: renderUserFrame },
    { name: "info_members_galaxy", label: "Member ke   #51", fn: renderMembersFrame },
    { name: "info_calendar_galaxy", label: "Bergabung   December 15, 2026", fn: renderCalendarFrame },
    { name: "info_clock_galaxy", label: "Akun dibuat   2 months ago", fn: renderClockFrame },
  ];

  const built = [];
  for (const spec of specs) {
    const res = await buildEmojiGif(spec.name, spec.fn);
    built.push({ ...spec, ...res });
    console.log(
      `Generated ${res.path}: ${res.bytes} bytes (${(res.bytes / 1024).toFixed(1)} KB, ${FRAMES} frames)`,
    );
  }

  // Build 4-row preview sheet + realistic Discord inline info block at bottom
  const sheet = createCanvas(SIZE * 4 + 50, SIZE * 4 + 170);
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

  // Realistic Discord inline text preview block
  const blockY = 16 + built.length * (SIZE + 10);
  sctx.fillStyle = "#313338";
  sctx.fillRect(10, blockY, sheet.width - 20, 120);
  built.forEach((entry, idx) => {
    const lineY = blockY + 28 + idx * 25;
    sctx.drawImage(entry.previews[1]!, 22, lineY - 15, 19, 19);
    sctx.fillStyle = "#f2f3f5";
    sctx.font = "700 14px 'Segoe UI', sans-serif";
    sctx.fillText(entry.label, 48, lineY);
  });

  await writeFile(
    path.join(scratchDir, "info-emojis-preview.png"),
    sheet.toBuffer("image/png"),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
