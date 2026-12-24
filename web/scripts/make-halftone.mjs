/**
 * Deterministic Bayer 8x8 ordered-dither halftone generator.
 * Outputs transparent-background WebP textures under web/public/textures/ (< 120 KB each).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, "../public/textures");
fs.mkdirSync(OUT_DIR, { recursive: true });

// Standard 8x8 Bayer threshold matrix normalized to [0, 1).
const BAYER_8 = [
  [0, 32, 8, 40, 2, 34, 10, 42],
  [48, 16, 56, 24, 50, 18, 58, 26],
  [12, 44, 4, 36, 14, 46, 6, 38],
  [60, 28, 52, 20, 62, 30, 54, 22],
  [3, 35, 11, 43, 1, 33, 9, 41],
  [51, 19, 59, 27, 49, 17, 57, 25],
  [15, 47, 7, 39, 13, 45, 5, 37],
  [63, 31, 55, 23, 61, 29, 53, 21],
];

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function renderDithered(width, height, cellSize, intensityFn) {
  const buf = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    const cy = Math.floor(y / cellSize);
    const localY = y % cellSize;
    const bayerRow = BAYER_8[cy % 8];
    for (let x = 0; x < width; x++) {
      const cx = Math.floor(x / cellSize);
      const localX = x % cellSize;
      // Leave 1px gap between 2x2 dots on 3px grid for crisp dot-matrix look.
      const isDotPixel = localX < cellSize - 1 && localY < cellSize - 1;
      const density = intensityFn(x / width, y / height);
      const threshold = (bayerRow[cx % 8] + 0.5) / 64;
      const on = isDotPixel && density > threshold;
      const idx = (y * width + x) * 4;
      if (on) {
        buf[idx] = 245;
        buf[idx + 1] = 245;
        buf[idx + 2] = 246;
        // Soft alpha scaled gently by density, capped low for readability.
        buf[idx + 3] = Math.round(clamp01(density) * 115);
      } else {
        buf[idx] = 0;
        buf[idx + 1] = 0;
        buf[idx + 2] = 0;
        buf[idx + 3] = 0;
      }
    }
  }
  return buf;
}

async function generatePlume() {
  const width = 960;
  const height = 720;
  const buf = renderDithered(width, height, 4, (nx, ny) => {
    // Sweeping upper-right plume curving downward toward center-right.
    const dx = (nx - 0.78) / 0.55;
    const dy = (ny - 0.22) / 0.62;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const ridge = Math.exp(-Math.pow((nx - 0.85 + ny * 0.35) / 0.34, 2));
    return clamp01((1 - dist) * 0.85 * ridge + Math.max(0, 1 - dist * 1.15) * 0.35);
  });
  const outPath = path.join(OUT_DIR, "halftone-plume.webp");
  await sharp(buf, { raw: { width, height, channels: 4 } })
    .webp({ lossless: false, quality: 82, alphaQuality: 90, effort: 4 })
    .toFile(outPath);
  const sizeKb = (fs.statSync(outPath).size / 1024).toFixed(1);
  console.log(`Generated ${path.relative(process.cwd(), outPath)} (${sizeKb} KB)`);
}

async function generateArc() {
  const width = 1280;
  const height = 420;
  const buf = renderDithered(width, height, 4, (nx, ny) => {
    // Lower curved "smile" arc spanning horizontally across the lower hero / closing CTA.
    const cx = (nx - 0.5) * 1.9;
    const arcY = 0.72 - 0.42 * (1 - cx * cx);
    const bandDist = Math.abs(ny - arcY) / 0.24;
    const edgeFade = Math.max(0, 1 - Math.pow(Math.abs(nx - 0.5) * 2.05, 2.2));
    return clamp01(Math.exp(-bandDist * bandDist * 1.8) * edgeFade * 0.9);
  });
  const outPath = path.join(OUT_DIR, "halftone-arc.webp");
  await sharp(buf, { raw: { width, height, channels: 4 } })
    .webp({ lossless: false, quality: 82, alphaQuality: 90, effort: 4 })
    .toFile(outPath);
  const sizeKb = (fs.statSync(outPath).size / 1024).toFixed(1);
  console.log(`Generated ${path.relative(process.cwd(), outPath)} (${sizeKb} KB)`);
}

await generatePlume();
await generateArc();
