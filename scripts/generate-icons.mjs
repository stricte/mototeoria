import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function renderIconPng(size, maskable = false) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const cx = size / 2;
  const cy = size / 2;
  const pad = maskable ? size * 0.14 : size * 0.06;
  const radius = maskable ? size * 0.18 : size * 0.22;

  // Draw crisp dark slate badge with amber ring and centered "A" emblem
  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0;
    for (let x = 0; x < size; x++) {
      const px = rowStart + 1 + x * 4;
      // Base background #0f172a
      let r = 15, g = 23, b = 42, a = 255;

      // Inner rounded rect check
      const rx0 = pad, ry0 = pad, rx1 = size - pad, ry1 = size - pad;
      const inBox = x >= rx0 && x <= rx1 && y >= ry0 && y <= ry1;
      if (inBox) {
        const dx = Math.max(rx0 + radius - x, 0, x - (rx1 - radius));
        const dy = Math.max(ry0 + radius - y, 0, y - (ry1 - radius));
        const dist = Math.hypot(dx, dy);
        if (dist <= radius) {
          if (dist >= radius - size * 0.03) {
            // Amber border #f59e0b
            r = 245; g = 158; b = 11;
          } else {
            // Slate-800 #1e293b
            r = 30; g = 41; b = 59;
          }
        }
      }

      // Stylized "A" letterform in center
      const nx = (x - cx) / (size * 0.28);
      const ny = (y - cy) / (size * 0.30);
      if (ny >= -0.9 && ny <= 0.85) {
        const halfWidth = ((ny + 0.9) / 1.75) * 0.85;
        const leftLeg = Math.abs(nx + halfWidth) < 0.20 && ny >= -0.9;
        const rightLeg = Math.abs(nx - halfWidth) < 0.20 && ny >= -0.9;
        const crossbar = ny >= 0.12 && ny <= 0.34 && Math.abs(nx) <= halfWidth;
        const apex = ny >= -0.9 && ny <= -0.64 && Math.abs(nx) <= 0.22;
        if (leftLeg || rightLeg || crossbar || apex) {
          r = 248; g = 250; b = 252;
        }
      }

      // Amber accent dot below A
      if (Math.hypot((x - cx) / (size * 0.06), (y - (cy + size * 0.31)) / (size * 0.06)) <= 1) {
        r = 245; g = 158; b = 11;
      }

      raw[px] = r;
      raw[px + 1] = g;
      raw[px + 2] = b;
      raw[px + 3] = a;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", compressed),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

const outDir = path.resolve("public", "icons");
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "icon-192.png"), renderIconPng(192, false));
fs.writeFileSync(path.join(outDir, "icon-512.png"), renderIconPng(512, false));
fs.writeFileSync(path.join(outDir, "icon-maskable-512.png"), renderIconPng(512, true));
console.log("Generated PNG icons in public/icons");
