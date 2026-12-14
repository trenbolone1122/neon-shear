import fs from 'node:fs';
import path from 'node:path';

/** Every file under `dir`, as paths relative to it with forward slashes. */
export function walk(dir, options = {}) {
  const skip = new Set(options.skip ?? ['node_modules', '.git']);
  const out = [];
  const visit = (abs, rel) => {
    let entries;
    try {
      entries = fs.readdirSync(abs, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (skip.has(e.name)) continue;
      const a = path.join(abs, e.name);
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) visit(a, r);
      else if (e.isFile()) out.push(r);
    }
  };
  visit(dir, '');
  return out.sort();
}

export function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    if (fallback !== undefined) return fallback;
    throw new Error(`${file}: ${e.code === 'ENOENT' ? 'not found' : 'not valid JSON (' + e.message + ')'}`);
  }
}

export function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
}

/** Finds the game: the nearest folder at or above `start` with a kiln.config.json or package.json. */
export function findRoot(start = process.cwd()) {
  let dir = path.resolve(start);
  for (;;) {
    if (fs.existsSync(path.join(dir, 'kiln.config.json')) || fs.existsSync(path.join(dir, 'package.json'))) return dir;
    const up = path.dirname(dir);
    if (up === dir) return path.resolve(start);
    dir = up;
  }
}

const DEFAULTS = {
  outDir: 'dist',
  /** Files above this many bytes are split into parts for hosts with a per-file limit. */
  splitAbove: 9 * 1024 * 1024,
  partBytes: 8 * 1024 * 1024,
  limits: { fileBytes: 10 * 1024 * 1024, totalBytes: 400 * 1024 * 1024, entryJsBytes: 4 * 1024 * 1024 },
  shots: 'shots/smoke.json',
  port: 8080,
  pod: { host: '', dir: '~/kiln-work', slots: 2 },
};

export function loadConfig(root) {
  const user = readJson(path.join(root, 'kiln.config.json'), {});
  return { ...DEFAULTS, ...user, limits: { ...DEFAULTS.limits, ...(user.limits ?? {}) }, pod: { ...DEFAULTS.pod, ...(user.pod ?? {}) } };
}
