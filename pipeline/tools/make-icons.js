// Draws the Wall logo mark as PNG app icons (no dependencies).
// The mark: a black rounded tile with cream bricks stacked as a staircase
// rising to the right, topped by one violet brick ("your first job").
// Usage: node pipeline/tools/make-icons.js  ->  icon-192.png, icon-512.png, apple-touch-icon.png
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// Shapes in a 100x100 design space: [x, y, w, h, radius, rgb]
export const BLACK = [20, 24, 56]; // deep-space tile
export const CREAM = [230, 232, 242]; // silver bricks
export const ACCENT = [139, 92, 246]; // violet, the job on top
export const MARK = [
  // bottom row: 3 bricks
  [16, 64, 21, 13, 3, CREAM], [40, 64, 21, 13, 3, CREAM], [64, 64, 21, 13, 3, CREAM],
  // middle row: 2 bricks, offset right
  [40, 47, 21, 13, 3, CREAM], [64, 47, 21, 13, 3, CREAM],
  // top: the violet brick, the job on top
  [64, 26, 21, 17, 3, ACCENT],
];

function inRoundRect(px, py, x, y, w, h, r) {
  if (px < x || py < y || px > x + w || py > y + h) return false;
  const cx = Math.min(Math.max(px, x + r), x + w - r);
  const cy = Math.min(Math.max(py, y + r), y + h - r);
  return (px - cx) ** 2 + (py - cy) ** 2 <= r * r;
}

function render(size, { tileRadius = 22, inset = 0 } = {}) {
  const ss = 4; // supersampling per axis
  const px = Buffer.alloc(size * size * 4);
  const scale = (100 - 2 * inset) / size;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const u = inset + (x + (sx + 0.5) / ss) * scale;
          const v = inset + (y + (sy + 0.5) / ss) * scale;
          let color = null;
          if (inRoundRect(u, v, 0, 0, 100, 100, tileRadius)) color = BLACK;
          for (const [bx, by, bw, bh, br, c] of MARK) if (inRoundRect(u, v, bx, by, bw, bh, br)) color = c;
          if (color) { r += color[0]; g += color[1]; b += color[2]; a += 255; }
        }
      }
      const n = ss * ss;
      const i = (y * size + x) * 4;
      const cov = a / 255;
      px[i] = cov ? Math.round(r / cov) : 0;
      px[i + 1] = cov ? Math.round(g / cov) : 0;
      px[i + 2] = cov ? Math.round(b / cov) : 0;
      px[i + 3] = Math.round(a / n);
    }
  }
  return px;
}

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

function png(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  writeFileSync(path.join(ROOT, 'icon-192.png'), png(192, render(192)));
  // 512 is also the "maskable" icon: full-bleed square so launchers can crop it.
  writeFileSync(path.join(ROOT, 'icon-512.png'), png(512, render(512, { tileRadius: 0 })));
  writeFileSync(path.join(ROOT, 'apple-touch-icon.png'), png(180, render(180, { tileRadius: 0 })));
  console.log('wrote icon-192.png, icon-512.png, apple-touch-icon.png');
}
