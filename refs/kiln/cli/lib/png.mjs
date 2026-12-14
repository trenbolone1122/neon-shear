// A small PNG reader and writer on Node's zlib. Enough for screenshots: 8 and 16 bits per
// channel, every colour type, no interlacing. Images are plain { width, height, data } with
// RGBA bytes, rows from the top.

import fs from 'node:fs';
import zlib from 'node:zlib';

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const paeth = (a, b, c) => {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};

export function createImage(width, height, fill) {
  const data = new Uint8Array(width * height * 4);
  if (fill) {
    for (let i = 0; i < width * height; i++) {
      data[i * 4] = fill[0];
      data[i * 4 + 1] = fill[1];
      data[i * 4 + 2] = fill[2];
      data[i * 4 + 3] = fill[3] ?? 255;
    }
  }
  return { width, height, data };
}

/** Decodes a PNG buffer to RGBA. Throws with a plain reason on anything it cannot read. */
export function decodePng(buf) {
  if (buf.length < 8 || !buf.subarray(0, 8).equals(SIGNATURE)) throw new Error('not a PNG file');
  let pos = 8;
  let width = 0;
  let height = 0;
  let depth = 0;
  let type = 0;
  let palette = null;
  let trns = null;
  const idat = [];
  while (pos + 8 <= buf.length) {
    const len = buf.readUInt32BE(pos);
    const name = buf.toString('latin1', pos + 4, pos + 8);
    const body = buf.subarray(pos + 8, pos + 8 + len);
    pos += 12 + len;
    if (name === 'IHDR') {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      depth = body[8];
      type = body[9];
      if (body[12] !== 0) throw new Error('interlaced PNG files are not supported');
    } else if (name === 'PLTE') palette = body;
    else if (name === 'tRNS') trns = body;
    else if (name === 'IDAT') idat.push(body);
    else if (name === 'IEND') break;
  }
  if (!width || !height) throw new Error('PNG has no header');
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type];
  if (!channels) throw new Error(`unknown PNG colour type ${type}`);
  if (depth !== 8 && depth !== 16 && !(depth < 8 && (type === 0 || type === 3))) throw new Error(`unsupported PNG bit depth ${depth}`);
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const bytesPerPixel = Math.max(1, (channels * depth) >> 3);
  const stride = Math.ceil((width * channels * depth) / 8);
  if (raw.length < (stride + 1) * height) throw new Error('PNG data is truncated');
  const rows = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const src = y * (stride + 1) + 1;
    const dst = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bytesPerPixel ? rows[dst + x - bytesPerPixel] : 0;
      const b = y > 0 ? rows[dst - stride + x] : 0;
      const c = x >= bytesPerPixel && y > 0 ? rows[dst - stride + x - bytesPerPixel] : 0;
      let v = raw[src + x];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) v += paeth(a, b, c);
      else if (filter !== 0) throw new Error(`unknown PNG filter ${filter}`);
      rows[dst + x] = v & 0xff;
    }
  }
  const out = new Uint8Array(width * height * 4);
  const sample = (y, index) => {
    // One sample of `depth` bits at position `index` in row y, scaled to 0..255.
    if (depth === 8) return rows[y * stride + index];
    if (depth === 16) return rows[y * stride + index * 2];
    const bit = index * depth;
    const byte = rows[y * stride + (bit >> 3)];
    const v = (byte >> (8 - depth - (bit & 7))) & ((1 << depth) - 1);
    return type === 3 ? v : Math.round((v * 255) / ((1 << depth) - 1));
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      if (type === 6) {
        out[o] = sample(y, x * 4);
        out[o + 1] = sample(y, x * 4 + 1);
        out[o + 2] = sample(y, x * 4 + 2);
        out[o + 3] = sample(y, x * 4 + 3);
      } else if (type === 2) {
        out[o] = sample(y, x * 3);
        out[o + 1] = sample(y, x * 3 + 1);
        out[o + 2] = sample(y, x * 3 + 2);
        out[o + 3] = 255;
      } else if (type === 0) {
        out[o] = out[o + 1] = out[o + 2] = sample(y, x);
        out[o + 3] = 255;
      } else if (type === 4) {
        out[o] = out[o + 1] = out[o + 2] = sample(y, x * 2);
        out[o + 3] = sample(y, x * 2 + 1);
      } else {
        const i = sample(y, x);
        if (!palette || i * 3 + 2 >= palette.length) throw new Error('PNG palette is missing or too short');
        out[o] = palette[i * 3];
        out[o + 1] = palette[i * 3 + 1];
        out[o + 2] = palette[i * 3 + 2];
        out[o + 3] = trns && i < trns.length ? trns[i] : 255;
      }
    }
  }
  return { width, height, data: out };
}

function chunk(name, body) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length, 0);
  head.write(name, 4, 'latin1');
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0);
  return Buffer.concat([head, body, tail]);
}

/** Encodes RGBA pixels as a PNG. Drops the alpha channel when every pixel is opaque. */
export function encodePng(image, level = 6) {
  const { width, height, data } = image;
  let opaque = true;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] !== 255) {
      opaque = false;
      break;
    }
  }
  const ch = opaque ? 3 : 4;
  const stride = width * ch;
  const rows = Buffer.alloc(stride * height);
  if (opaque) {
    for (let i = 0, o = 0; i < width * height; i++) {
      rows[o++] = data[i * 4];
      rows[o++] = data[i * 4 + 1];
      rows[o++] = data[i * 4 + 2];
    }
  } else Buffer.from(data.buffer, data.byteOffset, data.byteLength).copy(rows);
  // Each row gets whichever of the five filters leaves the smallest numbers, which is what
  // lets the compressor do well on smooth pictures.
  const raw = Buffer.alloc((stride + 1) * height);
  const trial = [0, 1, 2, 3, 4].map(() => Buffer.alloc(stride));
  for (let y = 0; y < height; y++) {
    const row = y * stride;
    const sums = [0, 0, 0, 0, 0];
    for (let x = 0; x < stride; x++) {
      const v = rows[row + x];
      const a = x >= ch ? rows[row + x - ch] : 0;
      const b = y > 0 ? rows[row - stride + x] : 0;
      const c = x >= ch && y > 0 ? rows[row - stride + x - ch] : 0;
      const f = [v, (v - a) & 0xff, (v - b) & 0xff, (v - ((a + b) >> 1)) & 0xff, (v - paeth(a, b, c)) & 0xff];
      for (let k = 0; k < 5; k++) {
        trial[k][x] = f[k];
        sums[k] += f[k] < 128 ? f[k] : 256 - f[k];
      }
    }
    let best = 0;
    for (let k = 1; k < 5; k++) if (sums[k] < sums[best]) best = k;
    raw[y * (stride + 1)] = best;
    trial[best].copy(raw, y * (stride + 1) + 1);
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head[8] = 8;
  head[9] = opaque ? 2 : 6;
  return Buffer.concat([SIGNATURE, chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw, { level })), chunk('IEND', Buffer.alloc(0))]);
}

export function readPng(file) {
  try {
    return decodePng(fs.readFileSync(file));
  } catch (e) {
    throw new Error(`${file}: ${e.message}`);
  }
}

export function writePng(file, image) {
  fs.writeFileSync(file, encodePng(image));
}

/** Resizes to exactly width by height: averages when shrinking, repeats pixels when growing. */
export function resize(image, width, height) {
  if (width === image.width && height === image.height) return image;
  const out = createImage(width, height);
  const sx = image.width / width;
  const sy = image.height / height;
  for (let y = 0; y < height; y++) {
    const y0 = Math.min(image.height - 1, Math.floor(y * sy));
    const y1 = Math.max(y0 + 1, Math.min(image.height, Math.floor((y + 1) * sy)));
    for (let x = 0; x < width; x++) {
      const x0 = Math.min(image.width - 1, Math.floor(x * sx));
      const x1 = Math.max(x0 + 1, Math.min(image.width, Math.floor((x + 1) * sx)));
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let yy = y0; yy < y1; yy++) {
        for (let xx = x0; xx < x1; xx++) {
          const i = (yy * image.width + xx) * 4;
          r += image.data[i];
          g += image.data[i + 1];
          b += image.data[i + 2];
          a += image.data[i + 3];
        }
      }
      const n = (y1 - y0) * (x1 - x0);
      const o = (y * width + x) * 4;
      out.data[o] = Math.round(r / n);
      out.data[o + 1] = Math.round(g / n);
      out.data[o + 2] = Math.round(b / n);
      out.data[o + 3] = Math.round(a / n);
    }
  }
  return out;
}

/** Copies `src` into `dst` at (x, y), clipped to `dst`. */
export function paste(dst, src, x, y) {
  for (let sy = 0; sy < src.height; sy++) {
    const dy = y + sy;
    if (dy < 0 || dy >= dst.height) continue;
    for (let sx = 0; sx < src.width; sx++) {
      const dx = x + sx;
      if (dx < 0 || dx >= dst.width) continue;
      const s = (sy * src.width + sx) * 4;
      const d = (dy * dst.width + dx) * 4;
      dst.data[d] = src.data[s];
      dst.data[d + 1] = src.data[s + 1];
      dst.data[d + 2] = src.data[s + 2];
      dst.data[d + 3] = 255;
    }
  }
}

export function fillRect(dst, x, y, w, h, color) {
  for (let yy = Math.max(0, y); yy < Math.min(dst.height, y + h); yy++) {
    for (let xx = Math.max(0, x); xx < Math.min(dst.width, x + w); xx++) {
      const d = (yy * dst.width + xx) * 4;
      dst.data[d] = color[0];
      dst.data[d + 1] = color[1];
      dst.data[d + 2] = color[2];
      dst.data[d + 3] = 255;
    }
  }
}

// A 5 by 7 pixel typeface for labels: capitals, digits and the punctuation file names use.
const GLYPHS = {
  A: '.###./#...#/#...#/#####/#...#/#...#/#...#',
  B: '####./#...#/#...#/####./#...#/#...#/####.',
  C: '.###./#...#/#..../#..../#..../#...#/.###.',
  D: '####./#...#/#...#/#...#/#...#/#...#/####.',
  E: '#####/#..../#..../####./#..../#..../#####',
  F: '#####/#..../#..../####./#..../#..../#....',
  G: '.###./#...#/#..../#.###/#...#/#...#/.###.',
  H: '#...#/#...#/#...#/#####/#...#/#...#/#...#',
  I: '.###./..#../..#../..#../..#../..#../.###.',
  J: '..###/...#./...#./...#./...#./#..#./.##..',
  K: '#...#/#..#./#.#../##.../#.#../#..#./#...#',
  L: '#..../#..../#..../#..../#..../#..../#####',
  M: '#...#/##.##/#.#.#/#.#.#/#...#/#...#/#...#',
  N: '#...#/##..#/#.#.#/#..##/#...#/#...#/#...#',
  O: '.###./#...#/#...#/#...#/#...#/#...#/.###.',
  P: '####./#...#/#...#/####./#..../#..../#....',
  Q: '.###./#...#/#...#/#...#/#.#.#/#..#./.##.#',
  R: '####./#...#/#...#/####./#.#../#..#./#...#',
  S: '.####/#..../#..../.###./....#/....#/####.',
  T: '#####/..#../..#../..#../..#../..#../..#..',
  U: '#...#/#...#/#...#/#...#/#...#/#...#/.###.',
  V: '#...#/#...#/#...#/#...#/#...#/.#.#./..#..',
  W: '#...#/#...#/#...#/#.#.#/#.#.#/##.##/#...#',
  X: '#...#/#...#/.#.#./..#../.#.#./#...#/#...#',
  Y: '#...#/#...#/.#.#./..#../..#../..#../..#..',
  Z: '#####/....#/...#./..#../.#.../#..../#####',
  0: '.###./#...#/#..##/#.#.#/##..#/#...#/.###.',
  1: '..#../.##../..#../..#../..#../..#../.###.',
  2: '.###./#...#/....#/...#./..#../.#.../#####',
  3: '####./....#/....#/.###./....#/....#/####.',
  4: '...#./..##./.#.#./#..#./#####/...#./...#.',
  5: '#####/#..../####./....#/....#/#...#/.###.',
  6: '.###./#..../#..../####./#...#/#...#/.###.',
  7: '#####/....#/...#./..#../.#.../.#.../.#...',
  8: '.###./#...#/#...#/.###./#...#/#...#/.###.',
  9: '.###./#...#/#...#/.####/....#/....#/.###.',
  ' ': '...../...../...../...../...../...../.....',
  '-': '...../...../...../#####/...../...../.....',
  _: '...../...../...../...../...../...../#####',
  '.': '...../...../...../...../...../..#../..#..',
  ',': '...../...../...../...../..#../..#../.#...',
  ':': '...../..#../..#../...../..#../..#../.....',
  '/': '....#/....#/...#./..#../.#.../#..../#....',
  '%': '##..#/##.#./...#./..#../.#.../.#.##/#..##',
  '(': '...#./..#../.#.../.#.../.#.../..#../...#.',
  ')': '.#.../..#../...#./...#./...#./..#../.#...',
  '+': '...../..#../..#../#####/..#../..#../.....',
  '=': '...../...../#####/...../#####/...../.....',
  '#': '.#.#./.#.#./#####/.#.#./#####/.#.#./.#.#.',
  '>': '#..../.#.../..#../...#./..#../.#.../#....',
  '<': '....#/...#./..#../.#.../..#../...#./....#',
  '?': '.###./#...#/....#/...#./..#../...../..#..',
};

/** Width in pixels of `text` at `scale`. */
export function textWidth(text, scale = 2) {
  return text.length * 6 * scale - (text.length ? scale : 0);
}

/** Draws a line of text with its top-left corner at (x, y). Letters are shown as capitals. */
export function drawText(dst, text, x, y, color = [255, 255, 255], scale = 2) {
  let cx = x;
  for (const ch of String(text)) {
    const rows = (GLYPHS[ch.toUpperCase()] ?? GLYPHS['?']).split('/');
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 5; c++) if (rows[r][c] === '#') fillRect(dst, cx + c * scale, y + r * scale, scale, scale, color);
    }
    cx += 6 * scale;
  }
}
