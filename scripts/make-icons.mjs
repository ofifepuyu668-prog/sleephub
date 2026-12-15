// Генерирует PNG-иконки приложения (луна на ночном фоне) без внешних зависимостей.
// Запуск: npm run icons  -> public/icon-192.png, icon-512.png, apple-touch-icon.png, favicon.svg
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
mkdirSync(outDir, { recursive: true });

const BG = [0x14, 0x1a, 0x33];
const BG2 = [0x1f, 0x27, 0x47];
const MOON = [0xff, 0xd9, 0x8a];
const STAR = [0xe8, 0xe9, 0xf3];

const CRC_TABLE = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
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

// Цвет точки в нормированных координатах (0..1). Иконка полностью залита фоном (подходит как maskable).
function shade(x, y) {
  // мягкий вертикальный градиент фона
  const t = y;
  let col = BG.map((v, i) => v + (BG2[i] - v) * t * 0.8);
  // звёзды
  const stars = [
    [0.24, 0.26, 0.012], [0.33, 0.7, 0.009], [0.72, 0.22, 0.01], [0.78, 0.74, 0.008], [0.2, 0.52, 0.007],
  ];
  for (const [sx, sy, r] of stars) {
    if ((x - sx) ** 2 + (y - sy) ** 2 < r * r) col = STAR;
  }
  // полумесяц: большой круг минус смещённый круг (в safe-зоне 80 %)
  const inMoon = (x - 0.5) ** 2 + (y - 0.5) ** 2 < 0.25 ** 2;
  const inCut = (x - 0.6) ** 2 + (y - 0.42) ** 2 < 0.21 ** 2;
  if (inMoon && !inCut) col = MOON;
  return col;
}

function render(size) {
  const ss = 4; // суперсэмплинг для сглаживания
  const buf = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const acc = [0, 0, 0];
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const c = shade((px + (sx + 0.5) / ss) / size, (py + (sy + 0.5) / ss) / size);
          acc[0] += c[0]; acc[1] += c[1]; acc[2] += c[2];
        }
      }
      const o = (py * size + px) * 4;
      buf[o] = Math.round(acc[0] / (ss * ss));
      buf[o + 1] = Math.round(acc[1] / (ss * ss));
      buf[o + 2] = Math.round(acc[2] / (ss * ss));
      buf[o + 3] = 255;
    }
  }
  return png(size, buf);
}

for (const [name, size] of [['icon-192.png', 192], ['icon-512.png', 512], ['apple-touch-icon.png', 180]]) {
  writeFileSync(join(outDir, name), render(size));
  console.log('ok', name);
}

writeFileSync(
  join(outDir, 'favicon.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#141a33"/><mask id="m"><rect width="64" height="64" fill="#fff"/><circle cx="38.4" cy="26.9" r="13.4" fill="#000"/></mask><circle cx="32" cy="32" r="16" fill="#ffd98a" mask="url(#m)"/></svg>\n`,
);
console.log('ok favicon.svg');
