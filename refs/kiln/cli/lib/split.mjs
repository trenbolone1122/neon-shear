// Splitting large files for hosts that refuse files above a size limit, and joining them back.
//
// The manifest, chunks.json at the root of the build, is what the runtime asset loader reads:
//
//   { "files": { "models/ship.glb": { "bytes": 31457280, "parts": ["ship.glb.p0", "ship.glb.p1"] } } }
//
// Part names without a slash are relative to the folder of the file they belong to.
// The example is a legacy manifest. Current files insert a 96-bit SHA-256
// content tag immediately before .pN without changing the manifest schema.

import fs from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { readJson, walk, writeJson } from './files.mjs';

export const MANIFEST = 'chunks.json';
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex').slice(0, 24);
const tagged = /\.([a-f0-9]{24})\.p\d+$/;

/**
 * Splits every file under `dir` larger than `splitAbove` into parts of `partBytes`, removes the
 * original and records it in the manifest. Safe to run again: files that are already parts are
 * left alone and the manifest is merged.
 */
export function splitLargeFiles(dir, options = {}) {
  const splitAbove = options.splitAbove ?? 9 * 1024 * 1024;
  const partBytes = options.partBytes ?? 8 * 1024 * 1024;
  if (!(partBytes > 0) || partBytes > splitAbove) throw new Error(`split: part size ${partBytes} must be positive and not above the limit ${splitAbove}`);
  const manifestPath = path.join(dir, MANIFEST);
  const manifest = readJson(manifestPath, { files: {} });
  manifest.files ??= {};
  const isPart = new Set();
  for (const [file, entry] of Object.entries(manifest.files)) for (const p of entry.parts) isPart.add(partPath(file, p));
  const split = [];
  for (const rel of walk(dir)) {
    if (rel === MANIFEST || isPart.has(rel)) continue;
    const abs = path.join(dir, rel);
    const size = fs.statSync(abs).size;
    if (size <= splitAbove) continue;
    // HTML and the entry scripts cannot be split: the browser loads them itself.
    if (/\.(html|js|mjs|css|wasm)$/i.test(rel) && !options.splitCode) {
      split.push({ file: rel, bytes: size, parts: 0, skipped: 'loaded by the browser directly, cannot be split' });
      continue;
    }
    const fd = fs.openSync(abs, 'r');
    const parts = [];
    try {
      const buf = Buffer.allocUnsafe(Math.min(partBytes, size));
      for (let offset = 0, i = 0; offset < size; i++) {
        const n = fs.readSync(fd, buf, 0, Math.min(partBytes, size - offset), offset);
        if (!n) throw new Error(`split: unexpected end of ${rel} at ${offset}`);
        const payload = buf.subarray(0, n);
        const name = `${path.basename(rel)}.${digest(payload)}.p${i}`;
        fs.writeFileSync(path.join(path.dirname(abs), name), payload);
        parts.push(name);
        offset += n;
      }
    } finally {
      fs.closeSync(fd);
    }
    fs.unlinkSync(abs);
    manifest.files[rel] = { bytes: size, parts };
    split.push({ file: rel, bytes: size, parts: parts.length });
  }
  // With `writeEmpty` the manifest exists even when nothing was split, so the loader's lookup
  // is answered instead of logging a missing file on every page load.
  if (Object.keys(manifest.files).length || options.writeEmpty) writeJson(manifestPath, manifest);
  return { split, manifest };
}

export function partPath(file, part) {
  if (part.includes('/')) return part.replace(/^\.?\//, '');
  const dir = path.posix.dirname(file);
  return dir === '.' ? part : `${dir}/${part}`;
}

/** Check presence, total bytes and the content tag of every modern part. */
export function verifyManifest(dir) {
  const manifestPath = path.join(dir, MANIFEST);
  if (!fs.existsSync(manifestPath)) return { files: 0, problems: [] };
  const problems = [];
  let manifest;
  try {
    manifest = readJson(manifestPath);
  } catch (e) {
    return { files: 0, problems: [String(e.message)] };
  }
  const files = Object.entries(manifest.files ?? {});
  for (const [file, entry] of files) {
    if (!Array.isArray(entry.parts) || !entry.parts.length || typeof entry.bytes !== 'number') {
      problems.push(`${file}: malformed entry`);
      continue;
    }
    let total = 0;
    for (const p of entry.parts) {
      const abs = path.join(dir, partPath(file, p));
      if (!fs.existsSync(abs)) problems.push(`${file}: part ${p} is missing`);
      else {
        total += fs.statSync(abs).size;
        const tag = tagged.exec(p)?.[1];
        if (tag && digest(fs.readFileSync(abs)) !== tag)
          problems.push(`${file}: part ${p} does not match its content tag`);
      }
    }
    if (total !== entry.bytes) problems.push(`${file}: parts add up to ${total} bytes, manifest says ${entry.bytes}`);
    if (fs.existsSync(path.join(dir, file))) problems.push(`${file}: the whole file is still present next to its parts`);
  }
  return { files: files.length, problems };
}

/** Rebuilds the original files from their parts (for inspection or a host without a limit). */
export function joinParts(dir, options = {}) {
  const manifestPath = path.join(dir, MANIFEST);
  const manifest = readJson(manifestPath, { files: {} });
  const joined = [];
  for (const [file, entry] of Object.entries(manifest.files ?? {})) {
    const out = path.join(dir, file);
    const fd = fs.openSync(out, 'w');
    let total = 0;
    try {
      for (const p of entry.parts) {
        const data = fs.readFileSync(path.join(dir, partPath(file, p)));
        fs.writeSync(fd, data);
        total += data.length;
      }
    } finally {
      fs.closeSync(fd);
    }
    if (total !== entry.bytes) throw new Error(`${file}: joined ${total} bytes, expected ${entry.bytes}`);
    if (!options.keepParts) for (const p of entry.parts) fs.unlinkSync(path.join(dir, partPath(file, p)));
    joined.push({ file, bytes: total });
  }
  if (!options.keepParts && fs.existsSync(manifestPath)) fs.unlinkSync(manifestPath);
  return { joined };
}
