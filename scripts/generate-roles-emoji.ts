import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { createCanvas, type SKRSContext2D } from "@napi-rs/canvas";
import gifenc from "gifenc";

const { applyPalette, GIFEncoder, quantize } = gifenc;

const SIZE = 128;
const FRAMES = 24;
const DELAY_MS = 50; // 20 fps, 1.2s seamless loop

/**
 * Classic theater mask silhouette centered around (0, 0), ~68px wide × 76px tall.
 */
function traceMaskPath(ctx: SKRSContext2D, scale = 1): void {
  const s = (v: number) => v * scale;

  ctx.beginPath();
  // Gently arched top brow
  ctx.moveTo(s(0), s(-34));
  ctx.bezierCurveTo(s(17), s(-34), s(31), s(-30), s(33), s(-21));
  // Right temple & cheek curving gracefully down to rounded chin
  ctx.bezierCurveTo(s(35), s(-4), s(30), s(18), s(18), s(30));
  ctx.bezierCurveTo(s(11), s(37), s(5), s(40), s(0), s(40));
  // Left chin & cheek back up to left temple
  ctx.bezierCurveTo(s(-5), s(40), s(-11), s(37), s(-18), s(30));
  ctx.bezierCurveTo(s(-30), s(18), s(-35), s(-4), s(-33), s(-21));
  ctx.bezierCurveTo(s(-31), s(-30), s(-17), s(-34), s(0), s(-34));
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

interface MaskStar {
  x: number;
  y: number;
  r: number;
  phase: number;
  color: string;
}

const BACK_MASK_STARS: ReadonlyArray<MaskStar> = [
  { x: -18, y: -20, r: 1.5, phase: 0.1, color: "#ffffff" },
  { x: 16, y: -22, r: 1.6, phase: 0.45, color: "#f5d0fe" },
  { x: -20, y: 12, r: 1.3, phase: 0.72, color: "#c7d2fe" },
  { x: 4, y: -24, r: 1.2, phase: 0.28, color: "#bae6fd" },
];

const FRONT_MASK_STARS: ReadonlyArray<MaskStar> = [
  { x: -19, y: -19, r: 1.6, phase: 0.2, color: "#ffffff" },
  { x: 18, y: -20, r: 1.5, phase: 0.58, color: "#bae6fd" },
  { x: -18, y: 14, r: 1.4, phase: 0.85, color: "#e9d5ff" },
  { x: 17, y: 14, r: 1.5, phase: 0.36, color: "#ffffff" },
  { x: 0, y: -24, r: 1.3, phase: 0.66, color: "#e0f2fe" },
  { x: 0, y: 28, r: 1.4, phase: 0.08, color: "#f5d0fe" },
];

function drawGalaxyMask(
  ctx: SKRSContext2D,
  options: {
    cx: number;
    cy: number;
    rotation: number;
    scale: number;
    variant: "back" | "front";
    t: number;
    tau: number;
    pulse: number;
  },
): void {
  const { cx, cy, rotation, scale, variant, t, tau, pulse } = options;
  const isFront = variant === "front";

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotation);
  ctx.scale(scale, scale);

  // Subtle dark cosmic separation outline for front mask overlapping back mask
  if (isFront) {
    ctx.save();
    traceMaskPath(ctx, 1.08);
    ctx.fillStyle = "rgba(8, 7, 24, 0.92)";
    ctx.fill();
    ctx.restore();
  }

  // 1. OUTER METALLIC COSMIC BEVEL RIM
  ctx.save();
  traceMaskPath(ctx, 1.0);
  ctx.clip();

  const rimGrad = ctx.createLinearGradient(-34, -34, 34, 40);
  if (isFront) {
    rimGrad.addColorStop(0, "#f5f8ff");
    rimGrad.addColorStop(0.28, "#a5b4fc");
    rimGrad.addColorStop(0.6, "#818cf8");
    rimGrad.addColorStop(1, "#6d28d9");
  } else {
    rimGrad.addColorStop(0, "#f5d0fe");
    rimGrad.addColorStop(0.32, "#c084fc");
    rimGrad.addColorStop(0.68, "#7e22ce");
    rimGrad.addColorStop(1, "#4c1d95");
  }
  ctx.fillStyle = rimGrad;
  ctx.fillRect(-44, -44, 88, 92);

  // Sweeping starlight diagonal sheen across the rim
  const phaseOffset = isFront ? 0 : 0.35;
  const sweepT = (t + phaseOffset) % 1;
  const sweepX = -70 + sweepT * 165;
  ctx.save();
  ctx.translate(sweepX, 0);
  ctx.rotate(-0.42);
  const sheen = ctx.createLinearGradient(-14, 0, 14, 0);
  sheen.addColorStop(0, "rgba(255, 255, 255, 0)");
  sheen.addColorStop(0.45, "rgba(224, 242, 254, 0.5)");
  sheen.addColorStop(0.5, "rgba(255, 255, 255, 0.95)");
  sheen.addColorStop(0.55, "rgba(245, 208, 254, 0.5)");
  sheen.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = sheen;
  ctx.fillRect(-16, -60, 32, 120);
  ctx.restore();

  traceMaskPath(ctx, 1.0);
  ctx.strokeStyle = "rgba(20, 14, 52, 0.65)";
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.restore();

  // 2. INNER DEEP GALAXY NEBULA FACE
  ctx.save();
  traceMaskPath(ctx, 0.84);
  ctx.clip();

  const spaceBase = ctx.createLinearGradient(-28, -28, 28, 34);
  if (isFront) {
    spaceBase.addColorStop(0, "#19154a");
    spaceBase.addColorStop(0.5, "#100d30");
    spaceBase.addColorStop(1, "#09081f");
  } else {
    spaceBase.addColorStop(0, "#241145");
    spaceBase.addColorStop(0.5, "#150b30");
    spaceBase.addColorStop(1, "#0a071d");
  }
  ctx.fillStyle = spaceBase;
  ctx.fillRect(-38, -38, 76, 84);

  // Swirling violet / magenta / cyan nebula clouds
  const n1x = -10 + Math.cos(tau + (isFront ? 0 : 1.5)) * 11;
  const n1y = -8 + Math.sin(tau + (isFront ? 0 : 1.5)) * 9;
  const neb1 = ctx.createRadialGradient(n1x, n1y, 2, n1x, n1y, 34);
  neb1.addColorStop(
    0,
    isFront ? "rgba(168, 85, 247, 0.78)" : "rgba(217, 70, 239, 0.78)",
  );
  neb1.addColorStop(0.55, "rgba(126, 34, 206, 0.35)");
  neb1.addColorStop(1, "rgba(126, 34, 206, 0)");
  ctx.fillStyle = neb1;
  ctx.fillRect(-38, -38, 76, 84);

  const n2x = 12 + Math.cos(tau + 2.4) * 10;
  const n2y = 12 + Math.sin(tau + 2.4) * 9;
  const neb2 = ctx.createRadialGradient(n2x, n2y, 2, n2x, n2y, 32);
  neb2.addColorStop(
    0,
    isFront ? "rgba(56, 189, 248, 0.72)" : "rgba(129, 140, 248, 0.62)",
  );
  neb2.addColorStop(0.55, "rgba(59, 130, 246, 0.25)");
  neb2.addColorStop(1, "rgba(59, 130, 246, 0)");
  ctx.fillStyle = neb2;
  ctx.fillRect(-38, -38, 76, 84);

  // Twinkling stars inside the mask
  const stars = isFront ? FRONT_MASK_STARS : BACK_MASK_STARS;
  for (const st of stars) {
    const tw =
      0.3 + 0.7 * (0.5 + 0.5 * Math.sin(tau + st.phase * Math.PI * 2));
    ctx.save();
    ctx.globalAlpha = tw;
    ctx.fillStyle = st.color;
    ctx.beginPath();
    ctx.arc(st.x, st.y, st.r * (0.75 + 0.3 * tw), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Inset shadow along the rim seam
  traceMaskPath(ctx, 0.84);
  ctx.strokeStyle = "rgba(6, 5, 22, 0.75)";
  ctx.lineWidth = 4;
  ctx.stroke();

  // 3. LUMINOUS STARLIGHT EYES & EXPRESSION
  const glowIntensity = 0.78 + pulse * 0.22;
  ctx.save();
  ctx.fillStyle = isFront ? "#f8fbff" : "#fae8ff";
  ctx.shadowColor = isFront
    ? `rgba(147, 197, 253, ${glowIntensity})`
    : `rgba(232, 121, 249, ${glowIntensity})`;
  ctx.shadowBlur = 7 + pulse * 5;

  if (isFront) {
    // Joyful arched eyes (smiling comedy mask, crisp & readable at 20x20!)
    for (const dir of [-1, 1]) {
      ctx.save();
      ctx.translate(dir * 12, -7);
      ctx.rotate(dir * 0.14);
      ctx.beginPath();
      ctx.ellipse(0, 0, 7.2, 4.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Cheerful wide crescent smile
    ctx.beginPath();
    ctx.moveTo(-14, 9);
    ctx.quadraticCurveTo(0, 15, 14, 9);
    ctx.quadraticCurveTo(11, 25, 0, 25);
    ctx.quadraticCurveTo(-11, 25, -14, 9);
    ctx.closePath();
    ctx.fill();
  } else {
    // Dramatic tilted eyes (tragedy mask)
    for (const dir of [-1, 1]) {
      ctx.save();
      ctx.translate(dir * 12, -5);
      ctx.rotate(dir * -0.22);
      ctx.beginPath();
      ctx.ellipse(0, 0, 6.8, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Curved dramatic mouth
    ctx.beginPath();
    ctx.moveTo(-12, 20);
    ctx.quadraticCurveTo(0, 8, 12, 20);
    ctx.quadraticCurveTo(0, 15, -12, 20);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  ctx.restore();

  // Subtle inner rim highlight
  ctx.save();
  traceMaskPath(ctx, 0.84);
  ctx.strokeStyle = isFront
    ? "rgba(224, 231, 255, 0.35)"
    : "rgba(245, 208, 254, 0.3)";
  ctx.lineWidth = 1.1;
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

function renderFrame(frameIndex: number): ReturnType<typeof createCanvas> {
  const t = frameIndex / FRAMES;
  const tau = t * Math.PI * 2;
  const pulse = 0.5 + 0.5 * Math.sin(tau);

  const canvas = createCanvas(SIZE, SIZE);
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, SIZE, SIZE);

  // Subtle gentle float/sway in zero-gravity space
  const floatBackY = Math.sin(tau) * 1.4;
  const floatFrontY = Math.sin(tau + Math.PI * 0.7) * 1.4;

  // Back mask (upper-left, tilted counter-clockwise, matches uploaded icon!)
  drawGalaxyMask(ctx, {
    cx: 48,
    cy: 49 + floatBackY,
    rotation: -0.29,
    scale: 0.94,
    variant: "back",
    t,
    tau,
    pulse,
  });

  // Front mask (lower-right, tilted clockwise, overlapping cleanly)
  drawGalaxyMask(ctx, {
    cx: 80,
    cy: 77 + floatFrontY,
    rotation: 0.25,
    scale: 0.96,
    variant: "front",
    t,
    tau,
    pulse,
  });

  // Two crisp alternating 4-point cosmic sparkles outside the masks
  const sp1 = Math.max(0, Math.sin(tau));
  const sp2 = Math.max(0, Math.sin(tau + Math.PI));
  drawFourPointSparkle(ctx, 102, 26, 8.0 * sp1, sp1, "#e0f2fe");
  drawFourPointSparkle(ctx, 25, 96, 7.2 * sp2, sp2, "#f5d0fe");

  // Crisp 1-bit alpha cleanup for clean GIF edges on Discord dark UI
  const imgData = ctx.getImageData(0, 0, SIZE, SIZE);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3]!;
    if (a < 140) {
      d[i] = 0;
      d[i + 1] = 0;
      d[i + 2] = 0;
      d[i + 3] = 0;
    } else {
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);

  return canvas;
}

async function main(): Promise<void> {
  const outGifPath = path.resolve("assets", "emojis", "roles_galaxy.gif");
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

    // Actual Discord button-size preview (20x20) underneath
    sctx.fillStyle = "#383a40";
    sctx.fillRect(x + 12, SIZE + 20, 104, 28);
    sctx.drawImage(frame, x + 19, SIZE + 24, 20, 20);
    sctx.fillStyle = "#f2f3f5";
    sctx.font = "600 13px 'Segoe UI', sans-serif";
    sctx.fillText("Take Role", x + 44, SIZE + 39);
  });

  await writeFile(
    path.join(scratchDir, "roles-emoji-frames.png"),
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
