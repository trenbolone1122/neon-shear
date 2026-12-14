// Looking at many pictures at once, and telling two pictures apart.
//
// A contact sheet puts a set of stills into one labelled image, so a whole shot list can be
// judged in one look. A diff compares a still with an earlier one, reports how much changed
// and where, and draws the change, which turns "did my edit alter the picture" into a number.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createImage, drawText, fillRect, paste, readPng, resize, textWidth, writePng } from './png.mjs';

/** PNG files from a list of files and folders. Folders give their PNG files in name order. */
export function collectPngs(inputs) {
  const out = [];
  for (const input of inputs) {
    const p = path.resolve(input);
    if (!fs.existsSync(p)) throw new Error(`${input} does not exist`);
    if (fs.statSync(p).isDirectory()) {
      for (const name of fs.readdirSync(p).sort()) if (name.toLowerCase().endsWith('.png')) out.push(path.join(p, name));
    } else out.push(p);
  }
  return out;
}

const BG = [18, 18, 20];
const BAR = [34, 34, 38];
const INK = [235, 235, 235];
const DIM = [150, 150, 158];

function fitLabel(text, width, scale) {
  let t = text;
  while (t.length > 1 && textWidth(t, scale) > width) t = t.slice(0, -1);
  return t;
}

/**
 * Builds a contact sheet. `cell` is the width of each picture; the height follows the first
 * picture's shape. Returns the image and the layout.
 */
export function makeSheet(files, options = {}) {
  if (!files.length) throw new Error('no PNG files to put on a sheet');
  const images = files.map((f) => readPng(f));
  const cols = Math.max(1, Math.min(files.length, options.cols ?? Math.ceil(Math.sqrt(files.length))));
  const rows = Math.ceil(files.length / cols);
  const cellW = Math.max(32, options.cell ?? 480);
  const cellH = Math.max(18, Math.round((cellW * images[0].height) / images[0].width));
  const gap = 6;
  const scale = cellW >= 240 ? 2 : 1;
  const bar = 7 * scale + 8;
  const head = options.title ? 7 * 3 + 16 : 0;
  const width = gap + cols * (cellW + gap);
  const height = head + gap + rows * (cellH + bar + gap);
  const sheet = createImage(width, height, BG);
  if (options.title) drawText(sheet, fitLabel(options.title, width - 2 * gap, 3), gap, 8, INK, 3);
  const labels = options.labels ?? files.map((f) => path.basename(f).replace(/\.png$/i, ''));
  images.forEach((img, i) => {
    const x = gap + (i % cols) * (cellW + gap);
    const y = head + gap + Math.floor(i / cols) * (cellH + bar + gap);
    // Fit inside the cell, keeping the picture's shape.
    const k = Math.min(cellW / img.width, cellH / img.height);
    const w = Math.max(1, Math.round(img.width * k));
    const h = Math.max(1, Math.round(img.height * k));
    fillRect(sheet, x, y, cellW, cellH, [0, 0, 0]);
    paste(sheet, resize(img, w, h), x + ((cellW - w) >> 1), y + ((cellH - h) >> 1));
    fillRect(sheet, x, y + cellH, cellW, bar, BAR);
    drawText(sheet, fitLabel(labels[i], cellW - 8, scale), x + 4, y + cellH + 4, INK, scale);
  });
  return { image: sheet, cols, rows, cell: [cellW, cellH], count: files.length };
}

/**
 * Compares two pictures of the same size. A pixel counts as changed when any channel differs
 * by more than `threshold` (0..255); small values of 4 to 12 ignore the noise two runs on a
 * GPU can differ by.
 */
export function comparePixels(a, b, threshold = 8) {
  if (a.width !== b.width || a.height !== b.height) {
    return { sameSize: false, sizes: [`${a.width}x${a.height}`, `${b.width}x${b.height}`], changedPercent: 100, changedPixels: a.width * a.height, meanDelta: null, maxDelta: null, box: null };
  }
  let changed = 0;
  let sum = 0;
  let max = 0;
  let x0 = a.width;
  let y0 = a.height;
  let x1 = -1;
  let y1 = -1;
  const mask = new Uint8Array(a.width * a.height);
  for (let i = 0, p = 0; i < a.data.length; i += 4, p++) {
    const d = Math.max(Math.abs(a.data[i] - b.data[i]), Math.abs(a.data[i + 1] - b.data[i + 1]), Math.abs(a.data[i + 2] - b.data[i + 2]));
    sum += d;
    if (d > max) max = d;
    if (d > threshold) {
      changed++;
      mask[p] = Math.min(255, d);
      const x = p % a.width;
      const y = (p / a.width) | 0;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  const total = a.width * a.height;
  return {
    sameSize: true,
    sizes: [`${a.width}x${a.height}`],
    changedPixels: changed,
    changedPercent: Math.round((changed / total) * 1e6) / 1e4,
    meanDelta: Math.round((sum / total) * 1000) / 1000,
    maxDelta: max,
    box: changed ? { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 } : null,
    mask,
  };
}

/** Before, after and a map of the change, side by side. */
export function makeDiffImage(a, b, result, options = {}) {
  const panelW = Math.min(a.width, options.panel ?? 640);
  const k = panelW / a.width;
  const panelH = Math.max(1, Math.round(a.height * k));
  const gap = 6;
  const bar = 22;
  const out = createImage(gap + 3 * (panelW + gap), bar + panelH + gap, BG);
  // The change map: the new picture in dim grey, changed pixels in a strong colour.
  const map = createImage(a.width, a.height);
  for (let p = 0, i = 0; p < result.mask.length; p++, i += 4) {
    const grey = Math.round((b.data[i] * 0.3 + b.data[i + 1] * 0.59 + b.data[i + 2] * 0.11) * 0.35);
    if (result.mask[p]) {
      const s = 0.5 + 0.5 * (result.mask[p] / 255);
      map.data[i] = Math.round(255 * s);
      map.data[i + 1] = Math.round(40 * s);
      map.data[i + 2] = Math.round(200 * s);
    } else map.data[i] = map.data[i + 1] = map.data[i + 2] = grey;
    map.data[i + 3] = 255;
  }
  const panels = [
    [a, options.labels?.[0] ?? 'before'],
    [b, options.labels?.[1] ?? 'after'],
    [map, `changed ${result.changedPercent}%`],
  ];
  panels.forEach(([img, label], i) => {
    const x = gap + i * (panelW + gap);
    drawText(out, fitLabel(label, panelW, 2), x, 4, i === 2 ? INK : DIM, 2);
    // Shrinking by averaging would wash out thin changes; the map keeps its strongest pixel.
    paste(out, i === 2 ? resizeMax(img, panelW, panelH) : resize(img, panelW, panelH), x, bar);
  });
  return out;
}

/** Shrinks keeping, for every output pixel, the brightest source pixel in red. Keeps thin lines visible. */
function resizeMax(image, width, height) {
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
      let best = (y0 * image.width + x0) * 4;
      for (let yy = y0; yy < y1; yy++) {
        for (let xx = x0; xx < x1; xx++) {
          const i = (yy * image.width + xx) * 4;
          if (image.data[i] > image.data[best]) best = i;
        }
      }
      const o = (y * width + x) * 4;
      out.data[o] = image.data[best];
      out.data[o + 1] = image.data[best + 1];
      out.data[o + 2] = image.data[best + 2];
      out.data[o + 3] = 255;
    }
  }
  return out;
}

/**
 * Compares two files, or every same-named PNG in two folders. Returns one entry per picture
 * and, when `out` is given, writes a diff image for each picture that changed.
 */
export function diffPaths(before, after, options = {}) {
  const threshold = options.threshold ?? 8;
  const a = path.resolve(before);
  const b = path.resolve(after);
  for (const p of [a, b]) if (!fs.existsSync(p)) throw new Error(`${p} does not exist`);
  const dirMode = fs.statSync(a).isDirectory();
  if (dirMode !== fs.statSync(b).isDirectory()) throw new Error('compare two files or two folders, not one of each');
  const pairs = [];
  const missing = [];
  if (dirMode) {
    const names = (d) => fs.readdirSync(d).filter((n) => n.toLowerCase().endsWith('.png')).sort();
    const na = names(a);
    const nb = new Set(names(b));
    for (const n of na) {
      if (nb.has(n)) pairs.push([n, path.join(a, n), path.join(b, n)]);
      else missing.push({ name: n, missingIn: 'after' });
    }
    const sa = new Set(na);
    for (const n of nb) if (!sa.has(n)) missing.push({ name: n, missingIn: 'before' });
  } else pairs.push([path.basename(b), a, b]);
  const results = [];
  for (const [name, fa, fb] of pairs) {
    const ia = readPng(fa);
    const ib = readPng(fb);
    const r = comparePixels(ia, ib, threshold);
    const entry = { name, sameSize: r.sameSize, sizes: r.sizes, changedPercent: r.changedPercent, changedPixels: r.changedPixels, meanDelta: r.meanDelta, maxDelta: r.maxDelta, box: r.box };
    if (options.out && r.sameSize && r.changedPixels > 0) {
      const file = dirMode ? path.join(options.out, name) : options.out;
      fs.mkdirSync(path.dirname(file), { recursive: true });
      writePng(file, makeDiffImage(ia, ib, r));
      entry.image = file;
    }
    results.push(entry);
  }
  return { results, missing, threshold };
}

/**
 * Converts a PNG to a JPEG with ffmpeg, lowering the quality step by step until the file is
 * under `maxKb` (when given). Returns the size and the quality used, or null without ffmpeg.
 */
export function toJpeg(pngFile, jpgFile, maxKb) {
  const probe = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' });
  if (probe.error || probe.status !== 0) return null;
  let last = null;
  // ffmpeg's scale: 2 is the best quality, 31 the smallest file.
  for (const q of [2, 4, 6, 9, 13, 18, 24, 31]) {
    const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', pngFile, '-q:v', String(q), '-frames:v', '1', '-update', '1', jpgFile], { stdio: ['ignore', 'ignore', 'pipe'] });
    if (r.status !== 0) throw new Error(`ffmpeg failed: ${String(r.stderr).trim().split('\n').pop()}`);
    last = { bytes: fs.statSync(jpgFile).size, quality: q };
    if (!maxKb || last.bytes <= maxKb * 1024) break;
  }
  return { ...last, withinBudget: !maxKb || last.bytes <= maxKb * 1024 };
}

/** Writes an image as PNG, or as JPEG when the name ends in .jpg. */
export function writeImage(file, image, maxKb) {
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  if (!/\.jpe?g$/i.test(file)) {
    writePng(file, image);
    return { file, bytes: fs.statSync(file).size, format: 'png' };
  }
  const tmp = path.join(os.tmpdir(), `kiln-sheet-${process.pid}-${Date.now()}.png`);
  writePng(tmp, image);
  try {
    const j = toJpeg(tmp, file, maxKb);
    if (!j) throw new Error('writing a .jpg needs ffmpeg on the path; use a .png name instead');
    return { file, format: 'jpeg', ...j };
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}
