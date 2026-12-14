// Driving a running game from outside: stills, clips, a benchmark and a text probe. All of it
// goes through the one global the engine installs (window.__kiln by default), so the same
// commands work on every game built with it.

import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { launch } from './browser.mjs';
import { note } from './out.mjs';

const BOOT_TIMEOUT = 180000;

/** Opens the game and waits until it is ready or has failed. Never hangs on a broken build. */
export async function openGame(options) {
  const G = options.global ?? '__kiln';
  const session = await launch(options);
  const { page } = session;
  const pageErrors = [];
  const consoleErrors = [];
  const failedRequests = [];
  page.on('pageerror', (e) => pageErrors.push(String(e?.stack || e).slice(0, 600)));
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 400));
  });
  page.on('requestfailed', (r) => failedRequests.push(`${r.url()} ${r.failure()?.errorText ?? ''}`.trim()));
  page.on('response', (r) => {
    if (r.status() >= 400) failedRequests.push(`${r.url()} HTTP ${r.status()}`);
  });
  const started = Date.now();
  let phase = 'unreachable';
  let detail = '';
  try {
    await page.goto(options.url, { waitUntil: 'load', timeout: options.timeout ?? BOOT_TIMEOUT });
    await page.waitForFunction((g) => !!window[g] && (window[g].ready === true || window[g].phase === 'failed'), G, { timeout: options.timeout ?? BOOT_TIMEOUT, polling: 100 });
    phase = await page.evaluate((g) => window[g].phase, G);
  } catch (e) {
    detail = String(e?.message || e).split('\n')[0];
    try {
      phase = await page.evaluate((g) => (window[g] ? window[g].phase : 'no-global'), G);
    } catch {
      // the page is gone
    }
  }
  const info = await page
    .evaluate((g) => {
      const k = window[g];
      return { errors: k ? k.errors.slice(0, 20) : [], warnings: k ? k.warnings.slice(0, 20) : [], faults: (window.__kilnFaults || []).slice(0, 20), version: k ? k.version : null, flags: k ? k.flags : null };
    }, G)
    .catch(() => ({ errors: [], warnings: [], faults: [], version: null, flags: null }));
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const api = {
    // Headless Vulkan builds can clear a WebGPU swap-chain image as soon as
    // it is presented. A later CDP screenshot then contains only the page
    // background and DOM. The harness can synchronously snapshot the exact
    // drawing buffer *in the render task*. Enable that only for captures,
    // never a benchmark or normal gameplay.
    enableReadback: () => ev((g) => {
      const k = window[g];
      const canvas = Array.from(document.querySelectorAll('canvas'))
        .filter(c => c.clientWidth > 0 && c.clientHeight > 0)
        .sort((a, b) => b.width * b.height - a.width * a.height)[0];
      if (!canvas || k.state().render?.backend !== 'webgpu') return false;
      k.grab = true;
      const mirror = document.createElement('img');
      mirror.setAttribute('aria-hidden', 'true');
      mirror.dataset.kilnCapture = 'true';
      mirror.style.cssText = 'position:fixed;pointer-events:none;margin:0;padding:0;border:0;max-width:none;max-height:none;display:none';
      canvas.after(mirror);
      // Keep the original canvas in layout and retain all DOM layers above
      // it. No hand-drawn substitute, resampling in JS or offline compositing.
      k.presentReadback = async () => {
        if (!k.lastFrame?.startsWith('data:image/png;')) throw new Error('WebGPU capture failed: missing drawing-buffer readback');
        const rect = canvas.getBoundingClientRect();
        const css = getComputedStyle(canvas);
        Object.assign(mirror.style, {
          left: rect.left + 'px', top: rect.top + 'px',
          width: rect.width + 'px', height: rect.height + 'px',
          zIndex: css.zIndex, visibility: css.visibility,
          opacity: css.opacity, imageRendering: css.imageRendering,
          display: 'block',
        });
        mirror.src = k.lastFrame;
        await mirror.decode();
      };
      return true;
    }, G),
    presentReadback: () => ev((g) => window[g].presentReadback?.(), G),
    call: (name, args = []) => ev(([g, n, a]) => window[g].call(n, ...a), [G, name, args]),
    view: (v) => ev(([g, p, t, f]) => window[g].view(p, t, f), [G, v ? v[0] : null, v ? v[1] : undefined, v ? v[2] : undefined]),
    input: (values, frames) => ev(([g, v, f]) => window[g].input(v, f), [G, values, frames ?? null]).catch((e) => Promise.reject(new Error(String(e.message).split('\n')[0]))),
    play: (events) => ev(([g, e]) => window[g].play(e), [G, events]),
    advance: (ms) => ev(([g, m]) => window[g].advance(m), [G, ms]),
    snap: (n) => ev(([g, m]) => window[g].snap(m), [G, n]),
    settle: (n) => ev(([g, m]) => window[g].settle(m), [G, n]),
    resume: () => ev((g) => window[g].resume(), G),
    resetStats: () => ev((g) => window[g].resetStats && window[g].resetStats(), G),
    state: () => ev((g) => window[g].state(), G),
    text: () => ev((g) => window[g].text(), G),
    commands: () => ev((g) => window[g].commands(), G),
    errors: () => ev((g) => window[g].errors.slice(), G),
  };
  return {
    ...session,
    api,
    ok: phase === 'ready',
    phase,
    detail,
    bootMs: Date.now() - started,
    info,
    pageErrors,
    consoleErrors,
    failedRequests,
    async close() {
      await session.browser.close().catch(() => {});
    },
  };
}

// Expectations -----------------------------------------------------------------------------

export function getPath(obj, dotted) {
  let v = obj;
  for (const k of dotted.split('.')) {
    if (v === null || v === undefined) return undefined;
    v = v[k];
  }
  return v;
}

const OPS = {
  '==': (a, b) => a === b,
  '!=': (a, b) => a !== b,
  '>': (a, b) => a > b,
  '>=': (a, b) => a >= b,
  '<': (a, b) => a < b,
  '<=': (a, b) => a <= b,
  between: (a, b, c) => a >= b && a <= c,
  near: (a, b, c = 1e-3) => Math.abs(a - b) <= c,
  includes: (a, b) => (typeof a === 'string' || Array.isArray(a)) && a.includes(b),
  type: (a, b) => typeof a === b,
};

/** Checks `expect` against a state. Returns a list of failures in plain words. */
export function checkExpect(state, expect = {}) {
  const failures = [];
  for (const [key, rule] of Object.entries(expect)) {
    const actual = getPath(state, key);
    const [op, ...args] = Array.isArray(rule) ? rule : ['==', rule];
    const fn = OPS[op];
    if (!fn) {
      failures.push(`${key}: unknown comparison "${op}" (have ${Object.keys(OPS).join(', ')})`);
      continue;
    }
    if (!fn(actual, ...args)) failures.push(`${key} is ${JSON.stringify(actual)}, expected ${op} ${args.map((a) => JSON.stringify(a)).join(' and ')}`);
  }
  return failures;
}

export function validateShotList(list) {
  const problems = [];
  if (!list || typeof list !== 'object') return ['the shot list must be a JSON object'];
  const names = new Set();
  for (const kind of ['shots', 'clips']) {
    if (list[kind] !== undefined && !Array.isArray(list[kind])) problems.push(`"${kind}" must be an array`);
    for (const [i, s] of (Array.isArray(list[kind]) ? list[kind] : []).entries()) {
      const where = `${kind}[${i}]`;
      if (!s || typeof s.name !== 'string' || !/^[A-Za-z0-9._-]+$/.test(s.name)) problems.push(`${where}: "name" must be letters, digits, dot, dash or underscore`);
      else if (names.has(s.name)) problems.push(`${where}: the name "${s.name}" is used twice`);
      else names.add(s.name);
      if (s.view !== undefined && s.view !== null && !(Array.isArray(s.view) && Array.isArray(s.view[0]) && s.view[0].length === 3 && Array.isArray(s.view[1]) && s.view[1].length === 3)) problems.push(`${where}: "view" must be [[x,y,z],[x,y,z],fov?]`);
      if (s.calls !== undefined && !(Array.isArray(s.calls) && s.calls.every((c) => Array.isArray(c) && typeof c[0] === 'string'))) problems.push(`${where}: "calls" must be a list of [name, ...arguments]`);
      if (kind === 'clips' && !(s.frames > 0)) problems.push(`${where}: "frames" must be a positive number`);
    }
  }
  if (!list.shots?.length && !list.clips?.length) problems.push('the list has neither shots nor clips');
  return problems;
}

async function prepare(game, item) {
  for (const [name, ...args] of item.calls ?? []) await game.api.call(name, args);
  if (item.view !== undefined) await game.api.view(item.view);
  if (item.input) await game.api.input(item.input);
  if (item.script) await game.api.play(item.script);
}

/** Takes every still in the list. Returns a report; images are written to `outDir`. */
export async function runShots(list, options) {
  fs.mkdirSync(options.outDir, { recursive: true });
  const width = options.width ?? list.width ?? 1280;
  const height = options.height ?? list.height ?? 720;
  const url = options.url + (list.query ?? '');
  const game = await openGame({ ...options, url, width, height });
  const report = { ok: true, url, width, height, gpu: game.gpu, bootMs: game.bootMs, phase: game.phase, shots: [], failures: [] };
  const fail = (m) => {
    report.ok = false;
    report.failures.push(m);
  };
  try {
    if (!game.ok) {
      fail(`the game did not become ready (phase: ${game.phase}${game.detail ? ', ' + game.detail : ''})`);
      for (const e of [...game.info.errors, ...game.info.faults.map((f) => f.message), ...game.pageErrors].slice(0, 5)) fail(`error: ${String(e).split('\n')[0]}`);
      await game.page.screenshot({ path: path.join(options.outDir, '_failed-boot.png') }).catch(() => {});
      return report;
    }
    const only = options.only ? new Set(options.only) : null;
    // Take time away from the display clock before the first shot, so nothing moves between shots.
    const readback = await game.api.enableReadback();
    report.capture = readback ? 'webgpu-drawing-buffer-and-dom' : 'compositor';
    await game.api.advance(0);
    for (const shot of list.shots ?? []) {
      if (only && !only.has(shot.name)) continue;
      const t0 = Date.now();
      const entry = { name: shot.name, file: `${shot.name}.png`, ok: true, failures: [] };
      try {
        await prepare(game, shot);
        if (shot.advance) await game.api.advance(shot.advance);
        // Extra draws let temporal effects settle on a still image.
        await game.api.snap(shot.snap ?? 2);
        if (shot.wait) await game.page.waitForTimeout(shot.wait);
        if (readback) await game.api.presentReadback();
        await game.page.screenshot({ path: path.join(options.outDir, entry.file) });
        entry.state = await game.api.state();
        if (options.text) entry.text = await game.api.text();
        entry.failures = checkExpect(entry.state, shot.expect);
        if (shot.input) await game.api.input(Object.fromEntries(Object.keys(shot.input).map((k) => [k, 0])), 1);
      } catch (e) {
        entry.failures.push(String(e?.message || e).split('\n')[0]);
      }
      entry.ms = Date.now() - t0;
      entry.ok = entry.failures.length === 0;
      for (const f of entry.failures) fail(`${shot.name}: ${f}`);
      report.shots.push(entry);
      note(`  ${entry.ok ? 'ok  ' : 'FAIL'} ${shot.name} (${entry.ms} ms)`);
    }
    const errors = await game.api.errors();
    const req = { maxErrors: 0, ...(list.require ?? {}) };
    report.errors = [...errors, ...game.pageErrors].map((e) => String(e).split('\n')[0]);
    report.failedRequests = game.failedRequests.slice(0, 20);
    if (report.errors.length > req.maxErrors) fail(`${report.errors.length} errors were recorded, ${req.maxErrors} allowed: ${report.errors[0]}`);
    const last = report.shots[report.shots.length - 1]?.state ?? (await game.api.state());
    const backend = last?.render?.backend;
    report.backend = backend ?? null;
    if (req.backend && backend !== req.backend) fail(`the renderer backend is ${backend}, the list requires ${req.backend}`);
    for (const f of checkExpect(last, req.state)) fail(`require: ${f}`);
    if (game.failedRequests.length && req.allowFailedRequests !== true) fail(`${game.failedRequests.length} requests failed: ${game.failedRequests[0]}`);
  } finally {
    await game.close();
  }
  return report;
}

export function hasFfmpeg() {
  return spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0;
}

/**
 * Records clips one fixed step per frame: the video is smooth and identical on every run, no
 * matter how slow the machine is. Because that hides stalls, the wall time of every step is
 * measured and the slow ones are listed.
 */
export async function recordClips(list, options) {
  fs.mkdirSync(options.outDir, { recursive: true });
  const width = options.width ?? list.width ?? 1920;
  const height = options.height ?? list.height ?? 1080;
  const fps = options.fps ?? list.fps ?? 60;
  const url = options.url + (list.query ?? '');
  const ffmpeg = hasFfmpeg() && !options.framesOnly;
  const game = await openGame({ ...options, url, width, height });
  const report = { ok: true, url, width, height, fps, gpu: game.gpu, encoder: ffmpeg ? 'ffmpeg' : 'frames', clips: [], failures: [] };
  try {
    if (!game.ok) {
      report.ok = false;
      report.failures.push(`the game did not become ready (phase: ${game.phase}${game.detail ? ', ' + game.detail : ''})`);
      return report;
    }
    const readback = await game.api.enableReadback();
    report.capture = readback ? 'webgpu-drawing-buffer-and-dom' : 'compositor';
    await game.api.advance(0);
    const only = options.only ? new Set(options.only) : null;
    for (const clip of list.clips ?? []) {
      if (only && !only.has(clip.name)) continue;
      const out = path.join(options.outDir, ffmpeg ? `${clip.name}.mp4` : clip.name);
      let ff = null;
      let ffDone = null;
      if (ffmpeg) {
        ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-preset', 'medium', '-crf', String(options.crf ?? 16), '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-r', String(fps), out], { stdio: ['pipe', 'ignore', 'inherit'] });
        ffDone = new Promise((r) => ff.on('close', r));
      } else fs.mkdirSync(out, { recursive: true });
      await prepare(game, clip);
      const stepMs = [];
      const slow = [];
      for (let i = 0; i < clip.frames; i++) {
        const t0 = Date.now();
        await game.api.advance(1000 / fps);
        const ms = Date.now() - t0;
        stepMs.push(ms);
        if (ms > (options.slowMs ?? 250)) slow.push({ frame: i, ms });
        if (readback) await game.api.presentReadback();
        const buf = await game.page.screenshot({ type: 'jpeg', quality: options.quality ?? 93 });
        if (ff) {
          if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
        } else fs.writeFileSync(path.join(out, `${String(i).padStart(5, '0')}.jpg`), buf);
      }
      if (ff) {
        ff.stdin.end();
        const code = await ffDone;
        if (code !== 0) {
          report.ok = false;
          report.failures.push(`${clip.name}: ffmpeg exited with ${code}`);
        }
      }
      const sorted = [...stepMs].sort((a, b) => a - b);
      const entry = { name: clip.name, file: path.basename(out), frames: clip.frames, seconds: +(clip.frames / fps).toFixed(2), stepMsMedian: sorted[sorted.length >> 1] ?? 0, stepMsMax: sorted[sorted.length - 1] ?? 0, slowFrames: slow.slice(0, 20) };
      report.clips.push(entry);
      note(`  ${clip.name}: ${clip.frames} frames, median step ${entry.stepMsMedian} ms, worst ${entry.stepMsMax} ms${slow.length ? `, ${slow.length} slow` : ''}`);
    }
    report.errors = (await game.api.errors()).map((e) => String(e).split('\n')[0]);
    if (report.errors.length) {
      report.ok = false;
      report.failures.push(`${report.errors.length} errors were recorded: ${report.errors[0]}`);
    }
  } finally {
    await game.close();
  }
  return report;
}

/** Lets the game run on the display clock and reports frame times against a budget. */
export async function bench(options) {
  const game = await openGame(options);
  const report = { ok: true, url: options.url, width: options.width, height: options.height, gpu: game.gpu, bootMs: game.bootMs, failures: [] };
  try {
    if (!game.ok) {
      report.ok = false;
      report.failures.push(`the game did not become ready (phase: ${game.phase}${game.detail ? ', ' + game.detail : ''})`);
      return report;
    }
    for (const [name, ...args] of options.calls ?? []) await game.api.call(name, args);
    if (options.script) await game.api.play(options.script);
    await game.api.resume();
    await game.page.waitForTimeout((options.warmSeconds ?? 3) * 1000);
    await game.api.resetStats();
    await game.page.waitForTimeout((options.seconds ?? 15) * 1000);
    const state = await game.api.state();
    report.loop = state.loop;
    report.render = state.render ?? null;
    report.seconds = options.seconds ?? 15;
    report.errors = (await game.api.errors()).map((e) => String(e).split('\n')[0]);
    if (game.gpu === 'swiftshader') report.note = 'software rendering: these frame times say nothing about a real GPU';
    const l = state.loop ?? {};
    if (options.minFps && !(l.fps >= options.minFps)) report.failures.push(`${l.fps} frames per second, the budget is at least ${options.minFps}`);
    if (options.maxP99 && !(l.frameP99Ms <= options.maxP99)) report.failures.push(`99th percentile frame ${l.frameP99Ms} ms, the budget is ${options.maxP99} ms`);
    if (options.maxHitches !== undefined && l.hitches > options.maxHitches) report.failures.push(`${l.hitches} hitches, the budget is ${options.maxHitches}`);
    if (report.errors.length) report.failures.push(`${report.errors.length} errors were recorded: ${report.errors[0]}`);
    report.ok = report.failures.length === 0;
  } finally {
    await game.close();
  }
  return report;
}

/** Opens the game, optionally runs commands and time, and returns what a player would see as text. */
export async function probe(options) {
  const game = await openGame(options);
  const report = { ok: game.ok, url: options.url, phase: game.phase, bootMs: game.bootMs, gpu: game.gpu };
  try {
    if (!game.ok) {
      report.detail = game.detail;
      report.errors = [...game.info.errors, ...game.info.faults.map((f) => f.message), ...game.pageErrors].map((e) => String(e).split('\n')[0]);
      report.failedRequests = game.failedRequests.slice(0, 10);
      return report;
    }
    report.commands = await game.api.commands();
    const results = [];
    for (const [name, ...args] of options.calls ?? []) results.push({ call: name, result: await game.api.call(name, args).catch((e) => `error: ${String(e.message).split('\n')[0]}`) });
    if (results.length) report.calls = results;
    if (options.input) await game.api.input(options.input);
    await game.api.advance(options.advance ?? 0);
    // Give FRAME nodes their own refresh before sampling per-frame counters.
    // No simulation step is consumed by this redraw.
    await game.api.snap(1);
    report.text = await game.api.text();
    report.state = await game.api.state();
    report.errors = (await game.api.errors()).map((e) => String(e).split('\n')[0]);
    report.warnings = game.info.warnings;
    if (options.screenshot) {
      fs.mkdirSync(path.dirname(options.screenshot), { recursive: true });
      const readback = await game.api.enableReadback();
      report.capture = readback ? 'webgpu-drawing-buffer-and-dom' : 'compositor';
      await game.api.snap(2);
      if (readback) await game.api.presentReadback();
      await game.page.screenshot({ path: options.screenshot });
      report.screenshot = options.screenshot;
    }
    if (report.errors.length) report.ok = false;
  } finally {
    await game.close();
  }
  return report;
}
