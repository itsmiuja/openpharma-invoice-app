// تولید آیکن‌های PNG بدون وابستگی (آیکن بارکد روی زمینه‌ی سبز)
import { deflateSync } from "node:zlib";
import { writeFileSync } from "node:fs";

function crc32(buf) {
  let c, crc = ~0;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return ~crc >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, maskable) {
  const px = Buffer.alloc(size * size * 4);
  const bg = [15, 118, 110, 255], fg = [255, 255, 255, 255];
  const pad = maskable ? 0.22 : 0.16;
  const x0 = size * pad, x1 = size * (1 - pad), y0 = size * (pad + 0.04), y1 = size * (1 - pad - 0.04);
  const bars = [2, 1, 3, 1, 1, 2, 1, 3, 2, 1, 2];
  const total = bars.reduce((a, b) => a + b + 0, 0) * 2 - 1;
  const unit = (x1 - x0) / (bars.reduce((a, b) => a + b, 0) * 2);
  const ranges = []; let x = x0;
  for (const b of bars) { ranges.push([x, x + b * unit]); x += b * unit * 2; }
  void total;
  const r = maskable ? 0 : size * 0.2;
  for (let y = 0; y < size; y++) for (let xx = 0; xx < size; xx++) {
    const i = (y * size + xx) * 4;
    // گوشه‌های گرد (برای آیکن غیرmaskable)
    const cx = Math.min(xx, size - 1 - xx), cy = Math.min(y, size - 1 - y);
    let inside = true;
    if (r && cx < r && cy < r) inside = (r - cx) ** 2 + (r - cy) ** 2 <= r * r;
    let col = inside ? bg : [0, 0, 0, 0];
    if (inside && y >= y0 && y <= y1 && ranges.some(([a, b]) => xx >= a && xx <= b)) col = fg;
    px[i] = col[0]; px[i + 1] = col[1]; px[i + 2] = col[2]; px[i + 3] = col[3];
  }
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) { raw[y * (size * 4 + 1)] = 0; px.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
writeFileSync("public/icons/icon-192.png", png(192, false));
writeFileSync("public/icons/icon-512.png", png(512, false));
writeFileSync("public/icons/icon-maskable-512.png", png(512, true));
console.log("icons generated");
