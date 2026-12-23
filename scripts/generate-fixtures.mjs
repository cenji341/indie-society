#!/usr/bin/env node
/**
 * Generates original, purely geometric PNG fixtures for automated tests
 * (poster 2:3, stills 16:9, avatar). No external or AI-generated artwork.
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "e2e", "fixtures");
fs.mkdirSync(outDir, { recursive: true });

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePng(width, height, pixel) {
  const stride = width * 3 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0;
    for (let x = 0; x < width; x++) {
      const [r, g, b] = pixel(x, y);
      const idx = y * stride + 1 + x * 3;
      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const mix = (a, b, t) => Math.round(a + (b - a) * t);
const inRect = (x, y, x0, y0, x1, y1) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
const inCircle = (x, y, cx, cy, r) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r;

function posterPixel(x, y) {
  // Dark cinema poster: film strip edge, grid, red sun, title bars.
  let r = 18, g = 18, b = 24;
  if (x % 60 === 0 || y % 60 === 0) { r += 10; g += 10; b += 13; }
  if (x < 56) {
    const hole = ((y % 52) < 22 && x > 16 && x < 40);
    r = hole ? 8 : 32; g = hole ? 8 : 32; b = hole ? 10 : 38;
  }
  if (inCircle(x, y, 390, 290, 118)) { r = 214; g = 74; b = 67; }
  if (inCircle(x, y, 390, 290, 72)) { r = 244; g = 241; b = 234; }
  if (inCircle(x, y, 390, 290, 44)) { r = 18; g = 18; b = 24; }
  if (inRect(x, y, 92, 620, 470, 652)) { r = 244; g = 241; b = 234; }
  if (inRect(x, y, 92, 676, 350, 696)) { r = 165; g = 163; b = 160; }
  if (inRect(x, y, 92, 712, 260, 726)) { r = 110; g = 108; b = 114; }
  if (inRect(x, y, 92, 820, 180, 826)) { r = 214; g = 74; b = 67; }
  if (inRect(x, y, 0, 889, 600, 900)) { r = 214; g = 74; b = 67; }
  return [r, g, b];
}

function makeStill(variant) {
  return (x, y) => {
    const horizon = 430 + variant * 30;
    let r, g, b;
    if (y < horizon) {
      const t = y / horizon;
      r = mix(12, 34 + variant * 8, t);
      g = mix(16, 44 + variant * 6, t);
      b = mix(28, 62 - variant * 10, t);
    } else {
      const t = (y - horizon) / (720 - horizon);
      r = mix(22, 8, t);
      g = mix(22, 8, t);
      b = mix(28, 12, t);
    }
    const sunX = variant === 0 ? 880 : 360;
    const sunY = horizon - 120;
    if (inCircle(x, y, sunX, sunY, 96)) { r = variant === 0 ? 235 : 200; g = variant === 0 ? 96 : 170; b = 82; }
    // Abstract figure silhouette.
    const figX = variant === 0 ? 360 : 820;
    if (inRect(x, y, figX - 26, horizon - 130, figX + 26, horizon)) { r = 10; g = 10; b = 14; }
    if (inCircle(x, y, figX, horizon - 152, 30)) { r = 10; g = 10; b = 14; }
    // Horizon line.
    if (y === horizon || y === horizon + 1) { r = 214; g = 74; b = 67; }
    // Letterbox bars.
    if (y < 44 || y >= 676) { r = 6; g = 6; b = 8; }
    return [r, g, b];
  };
}

function avatarPixel(x, y) {
  const cx = 200, cy = 200;
  let r = 34, g = 34, b = 42;
  if (inCircle(x, y, cx, cy - 36, 62)) { r = 244; g = 241; b = 234; }
  if (inCircle(x, y, cx, 320, 128)) { r = 214; g = 74; b = 67; }
  if (inCircle(x, y, cx, cy, 200)) {
    // outer vignette kept as is
  } else {
    r = 11; g = 11; b = 13;
  }
  return [r, g, b];
}

fs.writeFileSync(path.join(outDir, "poster.png"), encodePng(600, 900, posterPixel));
fs.writeFileSync(path.join(outDir, "still-1.png"), encodePng(1280, 720, makeStill(0)));
fs.writeFileSync(path.join(outDir, "still-2.png"), encodePng(1280, 720, makeStill(1)));
fs.writeFileSync(path.join(outDir, "avatar.png"), encodePng(400, 400, avatarPixel));

for (const file of ["poster.png", "still-1.png", "still-2.png", "avatar.png"]) {
  console.log(file, fs.statSync(path.join(outDir, file)).size, "bytes");
}
