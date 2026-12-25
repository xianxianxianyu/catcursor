import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { build } from 'esbuild';

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkgRoot = resolve(__dirname, '..');
const distDir = resolve(pkgRoot, 'dist');
const iconsDir = resolve(distDir, 'icons');

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function renderCatIconPng(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const cx = size * 0.5;
  const cy = size * 0.56;
  const headR = size * 0.3;

  const setPixel = (x, y, r, g, b, a) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const idx = (y * size + x) * 4;
    rgba[idx] = r;
    rgba[idx + 1] = g;
    rgba[idx + 2] = b;
    rgba[idx + 3] = a;
  };

  const inTriangle = (px, py, ax, ay, bx, by, tx, ty) => {
    const d1 = (px - bx) * (ay - by) - (ax - bx) * (py - by);
    const d2 = (px - tx) * (by - ty) - (bx - tx) * (py - ty);
    const d3 = (px - ax) * (ty - ay) - (tx - ax) * (py - ay);
    const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
    const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
    return !(hasNeg && hasPos);
  };

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.hypot(dx, dy);

      const inLeftEar = inTriangle(
        x,
        y,
        cx - headR * 0.92,
        cy - headR * 0.2,
        cx - headR * 0.25,
        cy - headR * 0.85,
        cx - headR * 0.82,
        cy - headR * 1.48,
      );
      const inRightEar = inTriangle(
        x,
        y,
        cx + headR * 0.92,
        cy - headR * 0.2,
        cx + headR * 0.25,
        cy - headR * 0.85,
        cx + headR * 0.82,
        cy - headR * 1.48,
      );

      // Sticker outline padding
      const inStickerBg =
        dist <= headR * 1.24 ||
        inTriangle(
          x,
          y,
          cx - headR * 1.12,
          cy - headR * 0.1,
          cx - headR * 0.12,
          cy - headR * 1.0,
          cx - headR * 0.95,
          cy - headR * 1.72,
        ) ||
        inTriangle(
          x,
          y,
          cx + headR * 1.12,
          cy - headR * 0.1,
          cx + headR * 0.12,
          cy - headR * 1.0,
          cx + headR * 0.95,
          cy - headR * 1.72,
        );

      if (inStickerBg) {
        setPixel(x, y, 246, 246, 243, 255); // #F6F6F3 crisp sticker edge
      }

      if (dist <= headR || inLeftEar || inRightEar) {
        setPixel(x, y, 30, 31, 38, 255); // #1E1F26 ink-black cat
      }

      // Amber eyes
      const eyeL = Math.hypot(x - (cx - headR * 0.38), y - (cy - headR * 0.05));
      const eyeR = Math.hypot(x - (cx + headR * 0.38), y - (cy - headR * 0.05));
      const eyeRad = Math.max(1.2, headR * 0.2);
      if (eyeL <= eyeRad || eyeR <= eyeRad) {
        setPixel(x, y, 247, 183, 51, 255); // #F7B733 amber
      }
      if (eyeL <= eyeRad * 0.48 || eyeR <= eyeRad * 0.48) {
        setPixel(x, y, 18, 19, 24, 255); // pupil
      }

      // Pink nose
      const noseDist = Math.hypot(x - cx, y - (cy + headR * 0.22));
      if (noseDist <= Math.max(0.9, headR * 0.12)) {
        setPixel(x, y, 240, 155, 176, 255);
      }
    }
  }

  const stride = size * 4 + 1;
  const raw = Buffer.alloc(stride * size);
  for (let y = 0; y < size; y += 1) {
    raw[y * stride] = 0; // filter None
    rgba.copy(raw, y * stride + 1, y * size * 4, (y + 1) * size * 4);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

rmSync(distDir, { recursive: true, force: true });
mkdirSync(iconsDir, { recursive: true });

await build({
  entryPoints: [resolve(pkgRoot, 'src/content.ts'), resolve(pkgRoot, 'src/popup.ts')],
  outdir: distDir,
  bundle: true,
  format: 'iife',
  target: ['chrome114', 'edge114'],
  minify: true,
  sourcemap: false,
});

cpSync(resolve(pkgRoot, 'public/manifest.json'), resolve(distDir, 'manifest.json'));
cpSync(resolve(pkgRoot, 'public/popup.html'), resolve(distDir, 'popup.html'));
cpSync(resolve(pkgRoot, 'public/popup.css'), resolve(distDir, 'popup.css'));

for (const size of [16, 48, 128]) {
  writeFileSync(resolve(iconsDir, `icon${size}.png`), renderCatIconPng(size));
}

console.log('Built @catcursor/extension to packages/extension/dist');
