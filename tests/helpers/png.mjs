// A small PNG encoder and decoder (8-bit RGB and RGBA, no interlace) using node:zlib. Test images are generated, never stored.
import { deflateSync, inflateSync, crc32 } from 'node:zlib';

function chunk(type, data) {
  const t = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data])) >>> 0);
  return Buffer.concat([len, t, data, crc]);
}
/** rgba: Uint8Array of width*height*4. */
export function encodePng(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    Buffer.from(rgba.buffer, rgba.byteOffset + y * width * 4, width * 4).copy(raw, y * (width * 4 + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
export function decodePng(buf) {
  let pos = 8; let w = 0; let h = 0; let ct = 6; const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos); const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); ct = data[9]; if (data[8] !== 8 || data[12] !== 0) throw new Error('unsupported PNG'); }
    if (type === 'IDAT') idat.push(data);
    pos += 12 + len;
  }
  const bpp = ct === 6 ? 4 : 3;
  const raw = inflateSync(Buffer.concat(idat));
  const stride = w * bpp;
  const out = new Uint8ClampedArray(w * h * 4);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    const line = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? line[i - bpp] : 0; const b = prev[i]; const c = i >= bpp ? prev[i - bpp] : 0;
      let add = 0;
      if (f === 1) add = a; else if (f === 2) add = b; else if (f === 3) add = (a + b) >> 1;
      else if (f === 4) { const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c); add = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      line[i] = (line[i] + add) & 255;
    }
    for (let x = 0; x < w; x++) {
      out[(y * w + x) * 4] = line[x * bpp]; out[(y * w + x) * 4 + 1] = line[x * bpp + 1]; out[(y * w + x) * 4 + 2] = line[x * bpp + 2];
      out[(y * w + x) * 4 + 3] = bpp === 4 ? line[x * bpp + 3] : 255;
    }
    prev = line;
  }
  return { width: w, height: h, rgba: out };
}
/** Nearest-neighbour downscale so the longest side is at most `max`. */
export function downscale(img, max = 96) {
  const s = Math.min(1, max / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * s)); const h = Math.max(1, Math.round(img.height * s));
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const sx = Math.min(img.width - 1, Math.floor((x + 0.5) / s)); const sy = Math.min(img.height - 1, Math.floor((y + 0.5) / s));
    out.set(img.rgba.subarray((sy * img.width + sx) * 4, (sy * img.width + sx) * 4 + 4), (y * w + x) * 4);
  }
  return { width: w, height: h, rgba: out };
}
/** Canvas helper: fill(rgb) and rect(x,y,w,h,rgb). */
export function canvas(w, h, bg = [255, 255, 255]) {
  const rgba = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) { rgba[i * 4] = bg[0]; rgba[i * 4 + 1] = bg[1]; rgba[i * 4 + 2] = bg[2]; rgba[i * 4 + 3] = 255; }
  return {
    w, h, rgba,
    rect(x, y, rw, rh, c) {
      for (let j = y; j < y + rh; j++) for (let i = x; i < x + rw; i++) { const o = (j * w + i) * 4; rgba[o] = c[0]; rgba[o + 1] = c[1]; rgba[o + 2] = c[2]; rgba[o + 3] = 255; }
      return this;
    },
    png() { return encodePng(w, h, rgba); }
  };
}
// Ready-made test images.
export const navyShirtPng = () => canvas(300, 300).rect(80, 60, 140, 170, [24, 38, 104]).rect(40, 60, 40, 60, [24, 38, 104]).rect(220, 60, 40, 60, [24, 38, 104]).png();
export const redChairPng = () => canvas(300, 300).rect(90, 40, 120, 90, [196, 28, 40]).rect(90, 130, 120, 40, [196, 28, 40]).rect(95, 170, 12, 100, [196, 28, 40]).rect(193, 170, 12, 100, [196, 28, 40]).png();
export const multiColourPng = () => canvas(300, 300).rect(60, 60, 60, 180, [200, 30, 40]).rect(120, 60, 60, 180, [40, 140, 60]).rect(180, 60, 60, 180, [35, 65, 160]).png();
export const whiteOnWhitePng = () => canvas(300, 300).rect(80, 80, 140, 140, [250, 250, 250]).png();
export const busyBackgroundPng = () => { const c = canvas(300, 300, [120, 90, 60]); for (let i = 0; i < 300; i += 20) c.rect(i, 0, 10, 300, [60 + (i % 90), 120, 90]); return c.rect(100, 100, 100, 100, [30, 30, 140]).png(); };
export const skinPng = () => canvas(300, 300).rect(60, 60, 180, 180, [224, 172, 140]).png();
