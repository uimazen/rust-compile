import fs from 'node:fs';
import zlib from 'node:zlib';
const w = 512, h = 512, rows = Buffer.alloc((w * 4 + 1) * h);
let p = 0;
for (let y = 0; y < h; y++) {
  rows[p++] = 0;
  for (let x = 0; x < w; x++) {
    const dx = Math.abs(x - 255.5), dy = Math.abs(y - 255.5);
    const inBox = dx <= 220 && dy <= 220 && !(dx > 156 && dy > 156 && (dx - 156) ** 2 + (dy - 156) ** 2 > 64 ** 2);
    if (!inBox) { p += 4; continue; }
    const ny = (y - 140) / 240, nx = dx / 140;
    const onV = ny >= 0 && ny <= 1 && Math.abs(nx - (1 - ny) * 0.85) < 0.16;
    rows[p++] = onV ? 56 : 11; rows[p++] = onV ? 189 : 13; rows[p++] = onV ? 248 : 18; rows[p++] = 255;
  }
}
const t = new Uint32Array(256);
for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
const crc = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = t[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const ch = (tag, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length, 0); const tb = Buffer.from(tag, 'ascii'); const cb = Buffer.alloc(4); cb.writeUInt32BE(crc(Buffer.concat([tb, d])), 0); return Buffer.concat([l, tb, d, cb]); };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
fs.writeFileSync('app-icon.png', Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), ch('IHDR', ihdr), ch('IDAT', zlib.deflateSync(rows)), ch('IEND', Buffer.alloc(0))]));
