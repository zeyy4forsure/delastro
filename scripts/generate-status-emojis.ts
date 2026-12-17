import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { createCanvas, type SKRSContext2D } from "@napi-rs/canvas";
import gifenc from "gifenc";

const { applyPalette, GIFEncoder, quantize } = gifenc;

const SIZE = 128;
const FRAMES = 20;
const DELAY_MS = 60; // 1.2s seamless pulse loop

interface StatusOrbTheme {
  name: string;
  coreHighlight: string;
  coreMid: string;
  coreEdge: string;
  haloColor: [number, number, number];
  ringColor: [number, number, number];
}

const THEMES: ReadonlyArray<StatusOrbTheme> = [
  {
    name: "status_join",
    coreHighlight: "#ecfdf5",
    coreMid: "#22e57a",
    coreEdge: "#059648",
    haloColor: [34, 229, 122],
    ringColor: [110, 255, 175],
  },
  {
    name: "status_leave",
    coreHighlight: "#fff1f2",
    coreMid: "#f42c38",
    coreEdge: "#99111b",
    haloColor: [244, 44, 56],
    ringColor: [255, 125, 138],
  },
];

function drawOrbFrame(
  ctx: SKRSContext2D,
  theme: StatusOrbTheme,
  frameIndex: number,
): void {
  const t = frameIndex / FRAMES;
  const tau = t * Math.PI * 2;
  const pulse = 0.5 + 0.5 * Math.sin(tau);

  const cx = SIZE / 2;
  const cy = SIZE / 2;
  const [hr, hg, hb] = theme.haloColor;
  const [rr, rg, rb] = theme.ringColor;

  ctx.clearRect(0, 0, SIZE, SIZE);

  // 1. Expanding radar pulse ring (fades cleanly as it expands)
  const rippleProgress = t;
  const rippleRadius = 30 + rippleProgress * 26;
  const rippleAlpha = Math.sin(rippleProgress * Math.PI) * 0.75;
  if (rippleAlpha > 0.08) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, rippleRadius, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(${rr}, ${rg}, ${rb}, ${rippleAlpha})`;
    ctx.lineWidth = 4.5 * (1 - rippleProgress * 0.45);
    ctx.stroke();
    ctx.restore();
  }

  // 2. Soft breathing outer glow aura
  const auraR = 44 + pulse * 8;
  const aura = ctx.createRadialGradient(cx, cy, 18, cx, cy, auraR);
  aura.addColorStop(0, `rgba(${hr}, ${hg}, ${hb}, ${0.72 + pulse * 0.18})`);
  aura.addColorStop(0.55, `rgba(${hr}, ${hg}, ${hb}, ${0.28 + pulse * 0.14})`);
  aura.addColorStop(1, `rgba(${hr}, ${hg}, ${hb}, 0)`);
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(cx, cy, auraR, 0, Math.PI * 2);
  ctx.fill();

  // 3. Main glowing orb sphere (subtle breathing scale)
  const orbR = 30 + pulse * 2.4;
  const orbGrad = ctx.createRadialGradient(
    cx - orbR * 0.28,
    cy - orbR * 0.28,
    orbR * 0.1,
    cx,
    cy,
    orbR,
  );
  orbGrad.addColorStop(0, theme.coreHighlight);
  orbGrad.addColorStop(0.32, theme.coreMid);
  orbGrad.addColorStop(0.82, theme.coreEdge);
  orbGrad.addColorStop(1, `rgba(${hr}, ${hg}, ${hb}, 0.85)`);

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, orbR, 0, Math.PI * 2);
  ctx.fillStyle = orbGrad;
  ctx.fill();

  // Subtle glossy specular highlight near upper-left
  ctx.beginPath();
  ctx.ellipse(
    cx - orbR * 0.3,
    cy - orbR * 0.32,
    orbR * 0.28,
    orbR * 0.17,
    -0.55,
    0,
    Math.PI * 2,
  );
  ctx.fillStyle = `rgba(255, 255, 255, ${0.55 + pulse * 0.2})`;
  ctx.fill();
  ctx.restore();

  // 4. Crisp GIF 1-bit alpha cleanup blended against dark Discord tone so glow stays clean
  const imgData = ctx.getImageData(0, 0, SIZE, SIZE);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3]!;
    if (a < 55) {
      d[i] = 0;
      d[i + 1] = 0;
      d[i + 2] = 0;
      d[i + 3] = 0;
    } else {
      // Blend semi-transparent glow pixels cleanly onto Discord dark surface (#2b2d31)
      const alpha = a / 255;
      d[i] = Math.round(d[i]! * alpha + 43 * (1 - alpha));
      d[i + 1] = Math.round(d[i + 1]! * alpha + 45 * (1 - alpha));
      d[i + 2] = Math.round(d[i + 2]! * alpha + 49 * (1 - alpha));
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);
}

async function generateStatusGif(
  theme: StatusOrbTheme,
): Promise<{ path: string; bytes: number; preview: ReturnType<typeof createCanvas>[] }> {
  const outPath = path.resolve("assets", "emojis", `${theme.name}.gif`);
  await mkdir(path.dirname(outPath), { recursive: true });

  const gif = GIFEncoder();
  const preview: ReturnType<typeof createCanvas>[] = [];

  for (let i = 0; i < FRAMES; i++) {
    const canvas = createCanvas(SIZE, SIZE);
    const ctx = canvas.getContext("2d");
    drawOrbFrame(ctx, theme, i);

    if (i === 0 || i === 5 || i === 10 || i === 15) {
      preview.push(canvas);
    }

    const { data } = ctx.getImageData(0, 0, SIZE, SIZE);
    const palette = quantize(data, 64, {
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
  return { path: outPath, bytes: bytes.length, preview };
}

async function main(): Promise<void> {
  const scratchDir =
    "C:/Users/Admin/.gemini/antigravity/brain/aaa75de5-7565-41a2-8ad4-c4df8a68f53e/scratch";
  await mkdir(scratchDir, { recursive: true });

  const results = [];
  for (const theme of THEMES) {
    const res = await generateStatusGif(theme);
    results.push({ theme, ...res });
    console.log(
      `Generated ${res.path}: ${res.bytes} bytes (${(res.bytes / 1024).toFixed(1)} KB, ${FRAMES} frames)`,
    );
  }

  // Preview sheet on Discord dark background
  const sheet = createCanvas(SIZE * 4 + 50, SIZE * 2 + 80);
  const sctx = sheet.getContext("2d");
  sctx.fillStyle = "#2b2d31";
  sctx.fillRect(0, 0, sheet.width, sheet.height);

  results.forEach((entry, rowIdx) => {
    const y = 12 + rowIdx * (SIZE + 36);
    entry.preview.forEach((frame, colIdx) => {
      const x = 10 + colIdx * (SIZE + 10);
      sctx.drawImage(frame, x, y);
    });
    // Inline text preview (18x18)
    const textY = y + SIZE + 16;
    sctx.drawImage(entry.preview[1]!, 14, textY - 14, 18, 18);
    sctx.fillStyle = "#f2f3f5";
    sctx.font = "700 14px 'Segoe UI', sans-serif";
    sctx.fillText(
      entry.theme.name === "status_join"
        ? "Status   Member baru bergabung"
        : "Status   Member keluar dari server",
      38,
      textY,
    );
  });

  await writeFile(
    path.join(scratchDir, "status-orbs-preview.png"),
    sheet.toBuffer("image/png"),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
