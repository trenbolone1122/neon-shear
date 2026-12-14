// Checks on a finished build and on the game's source. Both return findings with a rule name,
// so a failure says which rule and where instead of "the build looks wrong".

import fs from 'node:fs';
import path from 'node:path';
import { walk } from './files.mjs';
import { scanDir } from './secrets.mjs';
import { MANIFEST, partPath, verifyManifest } from './split.mjs';
import { readJson } from './files.mjs';

/** Audits a build folder: what a static host will be given. */
export function auditBuild(dir, limits) {
  const findings = [];
  const add = (severity, rule, message, file) => findings.push({ severity, rule, message, ...(file ? { file } : {}) });
  if (!fs.existsSync(dir)) return { ok: false, dir, files: 0, bytes: 0, largest: [], findings: [{ severity: 'error', rule: 'build-missing', message: `${dir} does not exist: build first` }] };

  const files = walk(dir, { skip: [] });
  const manifest = readJson(path.join(dir, MANIFEST), { files: {} });
  const parts = new Set();
  for (const [file, entry] of Object.entries(manifest.files ?? {})) for (const p of entry.parts ?? []) parts.add(partPath(file, p));

  let total = 0;
  const sizes = [];
  for (const rel of files) {
    const size = fs.statSync(path.join(dir, rel)).size;
    total += size;
    sizes.push([rel, size]);
    if (size > limits.fileBytes) add('error', 'file-too-large', `${(size / 1048576).toFixed(1)} MB is above the ${(limits.fileBytes / 1048576).toFixed(0)} MB per-file limit; run "kiln pack" or lower the asset size`, rel);
    const base = path.posix.basename(rel);
    if (base === '.env' || base.startsWith('.env.') || base === '.npmrc' || base === '.netrc') add('error', 'private-file', 'this file must not be in a build', rel);
    if (rel.split('/').some((seg) => seg === '.git' || seg === 'node_modules')) add('error', 'private-file', 'a source control or dependency folder is in the build', rel);
    if (base === '.DS_Store' || base === 'Thumbs.db') add('warn', 'junk-file', 'operating system leftovers', rel);
    if (rel.endsWith('.map')) add('warn', 'source-map', 'source maps publish the source; remove them unless that is intended', rel);
  }
  if (total > limits.totalBytes) add('error', 'build-too-large', `${(total / 1048576).toFixed(0)} MB in total is above the ${(limits.totalBytes / 1048576).toFixed(0)} MB limit`);

  // The page itself.
  const indexPath = path.join(dir, 'index.html');
  if (!fs.existsSync(indexPath)) add('error', 'no-index', 'index.html is missing');
  else {
    const html = fs.readFileSync(indexPath, 'utf8');
    const refs = [...html.matchAll(/\b(?:src|href)\s*=\s*["']([^"'#?]+)(?:[?#][^"']*)?["']/gi)].map((m) => m[1]);
    for (const ref of refs) {
      if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(ref)) {
        if (/^https?:|^\/\//i.test(ref)) add('warn', 'external-url', `the page loads ${ref} from another host; it will fail offline and when that host changes`, 'index.html');
        continue;
      }
      if (ref.startsWith('/')) {
        add('error', 'absolute-url', `"${ref}" starts with a slash: it breaks when the game is served from a sub-path. Use a relative URL`, 'index.html');
        continue;
      }
      const target = path.posix.normalize(ref.replace(/^\.\//, ''));
      if (!files.includes(target)) add('error', 'missing-file', `index.html refers to ${ref}, which is not in the build`, 'index.html');
    }
    if (!/__kilnFaults/.test(html)) add('warn', 'no-fault-trap', 'index.html has no inline fault trap: errors before the bundle loads will be lost', 'index.html');
    for (const [rel, size] of sizes) {
      if (/\.m?js$/.test(rel) && refs.some((r) => path.posix.normalize(r.replace(/^\.\//, '')) === rel) && size > limits.entryJsBytes)
        add('warn', 'entry-too-large', `the entry script is ${(size / 1048576).toFixed(1)} MB; nothing is shown until it has loaded. Load large modules after the loading screen is up`, rel);
    }
  }

  // Absolute asset URLs inside scripts and styles.
  for (const [rel, size] of sizes) {
    if (!/\.(?:m?js|css)$/.test(rel) || size > 30 * 1024 * 1024) continue;
    const text = fs.readFileSync(path.join(dir, rel), 'utf8');
    const m = text.match(/["'`(]\/(?:assets|models|textures|audio|sounds|music|data|fonts|img|images)\/[A-Za-z0-9_./-]+/);
    if (m) add('error', 'absolute-url', `contains the absolute path ${m[0].slice(1)}: it breaks under a sub-path`, rel);
  }

  const mv = verifyManifest(dir);
  for (const p of mv.problems) add('error', 'split-manifest', p, MANIFEST);

  const scan = scanDir(dir, { skip: [] });
  for (const s of scan.secrets) add('error', `secret:${s.rule}`, `line ${s.line}: ${s.match}`, s.file);
  for (const s of scan.identifiers) add('warn', `identifier:${s.rule}`, `line ${s.line}: ${s.match}`, s.file);

  sizes.sort((a, b) => b[1] - a[1]);
  return {
    ok: !findings.some((f) => f.severity === 'error'),
    dir,
    files: files.length,
    bytes: total,
    splitFiles: mv.files,
    largest: sizes.slice(0, 8).map(([file, bytes]) => ({ file, bytes })),
    findings,
  };
}

// Source rules ----------------------------------------------------------------------------
//
// Each rule exists because breaking it caused a real defect: a crash in a sandboxed frame, a
// stall during play, a game that could not be replayed. A line can opt out with a comment on
// the same or the previous line:   // kiln-allow: <rule> <reason>

export const SOURCE_RULES = [
  { rule: 'storage', severity: 'error', re: /\b(?:localStorage|sessionStorage)\b/, why: 'storage throws in private windows and sandboxed frames; use ctx.store, which falls back to memory' },
  { rule: 'own-loop', severity: 'error', re: /\brequestAnimationFrame\s*\(/, why: 'the engine owns the frame loop; a second loop cannot be paused, stepped or captured. Put the work in a module phase' },
  { rule: 'absolute-url', severity: 'error', re: /["'`]\/(?:assets|models|textures|audio|sounds|music|data|fonts|img|images)\//, why: 'asset URLs must be relative so the game works under any path' },
  { rule: 'random', severity: 'warn', re: /\bMath\.random\s*\(/, why: 'unseeded randomness cannot be replayed; use ctx.rng or a fork of it' },
  { rule: 'wall-clock', severity: 'warn', re: /\b(?:Date\.now|performance\.now)\s*\(/, why: 'game logic on wall time breaks pause, slow motion and scripted runs; use ctx.loop.clock' },
  { rule: 'timers', severity: 'warn', re: /\b(?:setTimeout|setInterval)\s*\(/, why: 'browser timers keep running while the game is paused and stop in hidden tabs; use ctx.loop.timers' },
  { rule: 'raw-fetch', severity: 'warn', re: /(?<![.\w])fetch\s*\(/, why: 'ctx.assets adds retries, progress, relative paths and joins split files' },
  { rule: 'raw-worker', severity: 'warn', re: /\bnew\s+(?:Shared)?Worker\s*\(/, why: 'workers are blocked in some frames; createWorkerPool falls back to the main thread' },
  { rule: 'raw-pointer-lock', severity: 'warn', re: /\.requestPointerLock\s*\(/, why: 'pointer lock is refused in some frames; createPointerLook falls back to drag' },
  { rule: 'late-light', severity: 'warn', re: /\bnew\s+(?:THREE\.)?(?:PointLight|SpotLight|RectAreaLight)\s*\(/, why: 'adding a light after start-up rebuilds every lit shader; take lights from createLightPool' },
  { rule: 'raw-input', severity: 'warn', re: /addEventListener\s*\(\s*["'`](?:keydown|keyup|mousedown|mouseup|gamepadconnected)["'`]/, why: 'game code reads actions, not devices; raw listeners bypass rebinding, contexts and scripted input' },
  { rule: 'unbounded-dt', severity: 'warn', re: /\bclock\.getDelta\s*\(/, why: 'a second clock disagrees with the loop after a pause; use the dt the phase is given' },
];

export function checkSource(root, options = {}) {
  const dirs = options.dirs ?? ['src'];
  const findings = [];
  let files = 0;
  for (const d of dirs) {
    const base = path.join(root, d);
    if (!fs.existsSync(base)) continue;
    for (const rel of walk(base)) {
      if (!/\.(?:[cm]?[jt]sx?)$/.test(rel) || /\.d\.ts$/.test(rel) || /(?:^|\/)(?:test|tests|__tests__)\/|\.test\.[jt]s$/.test(rel)) continue;
      files++;
      const lines = fs.readFileSync(path.join(base, rel), 'utf8').split('\n');
      let inBlock = false;
      for (let i = 0; i < lines.length; i++) {
        const raw = lines[i];
        // Comments are not code. Block comments are tracked line by line, which is enough for
        // source that a formatter has touched.
        let code = raw;
        if (inBlock) {
          const end = code.indexOf('*/');
          if (end < 0) continue;
          code = code.slice(end + 2);
          inBlock = false;
        }
        code = code.replace(/\/\*.*?\*\//g, '');
        const open = code.indexOf('/*');
        if (open >= 0) {
          code = code.slice(0, open);
          inBlock = true;
        }
        code = code.replace(/(^|[^:"'`\\])\/\/.*$/, '$1');
        if (!code.trim()) continue;
        for (const r of SOURCE_RULES) {
          if (!r.re.test(code)) continue;
          const allow = new RegExp(`kiln-allow:\\s*(?:${r.rule}|all)\\b`);
          if (allow.test(raw) || (i > 0 && allow.test(lines[i - 1]))) continue;
          findings.push({ severity: r.severity, rule: r.rule, file: `${d}/${rel}`, line: i + 1, text: raw.trim().slice(0, 140), why: r.why });
        }
      }
    }
  }
  return { ok: !findings.some((f) => f.severity === 'error'), files, findings };
}
