#!/usr/bin/env node
// kiln: the command line of the engine. One tool for the whole life of a game: create it, run
// it, check it, build it, look at it, measure it, and do all of that on a remote GPU machine.
//
// Written for programs as much as for people:
//   --json     every command prints one JSON object on stdout and nothing else there
//   exit code  0 done, 1 the check or command failed, 2 wrong usage, 75 busy (try again later)
//   stderr     progress and notes

import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { UsageError, num, parseArgs } from './lib/args.mjs';
import { auditBuild, checkSource, SOURCE_RULES } from './lib/audit.mjs';
import { doctor } from './lib/doctor.mjs';
import { findRoot, loadConfig, readJson, writeJson } from './lib/files.mjs';
import { EXIT, bytes, finish, isJson, note, setJson, table } from './lib/out.mjs';
import * as pod from './lib/pod.mjs';
import { createGame, engineInfo, upgradeGame } from './lib/scaffold.mjs';
import { scanDir } from './lib/secrets.mjs';
import { collectPngs, diffPaths, makeSheet, writeImage } from './lib/sheet.mjs';
import { startServer } from './lib/serve.mjs';
import { acquireSlot, runInSlot, slotStatus } from './lib/slots.mjs';
import { joinParts, splitLargeFiles, verifyManifest } from './lib/split.mjs';

const COMMANDS = {
  new: { summary: 'Create a game from the template', usage: 'kiln new <folder> [--title "Name"] [--link] [--install] [--force]' },
  dev: { summary: 'Run the game with live reload', usage: 'kiln dev [--port 5173] [--host]' },
  check: { summary: 'Type check, source rules, unit tests and shot list validation', usage: 'kiln check [--no-test] [--no-types] [--strict]' },
  build: { summary: 'Build for static hosting, split large files, audit the result', usage: 'kiln build [--out dist] [--no-audit]' },
  serve: { summary: 'Serve a build on the loopback address', usage: 'kiln serve [--dir dist] [--port 8080] [--host 127.0.0.1] [--isolate]' },
  audit: { summary: 'Audit a build: sizes, paths, split files, secrets', usage: 'kiln audit [--dir dist] [--strict]' },
  scan: { summary: 'Scan a folder for secrets and account-specific strings', usage: 'kiln scan [folder] [--strict]' },
  pack: { summary: 'Split files above the host limit into parts, or join them back', usage: 'kiln pack [--dir dist] [--join] [--verify]' },
  shoot: { summary: 'Take the stills of a shot list in a real browser', usage: 'kiln shoot [shots.json] [--url URL] [--out out/shots] [--only a,b] [--gpu vulkan|swiftshader|default] [--text]' },
  record: { summary: 'Record the clips of a shot list, one fixed step per frame', usage: 'kiln record [shots.json] [--url URL] [--out out/clips] [--only a,b] [--fps 60] [--frames-only]' },
  bench: { summary: 'Measure frame times in real time against a budget', usage: 'kiln bench [--url URL] [--seconds 15] [--min-fps 55] [--max-p99 25] [--max-hitches 0] [--query "?quality=high"]' },
  probe: { summary: 'Open the game and print what a player would see, as text', usage: 'kiln probe [--url URL] [--call name,arg ...] [--advance ms] [--query "?seed=1"] [--screenshot file.png]' },
  sheet: { summary: 'Put stills on one labelled contact sheet', usage: 'kiln sheet [files or folders] [--out out/sheet.png] [--cols N] [--cell 480] [--title "text"] [--max-kb 900]' },
  diff: { summary: 'Compare stills with earlier ones: how much changed, and where', usage: 'kiln diff <before> <after> [--out out/diff] [--threshold 8] [--max-changed 0.5]' },
  slot: { summary: 'Run a command while holding a capture slot, or show the slots', usage: 'kiln slot [--status] [--wait seconds] -- <command> [args]' },
  pod: { summary: 'Work on a remote GPU machine over ssh', usage: 'kiln pod <sync|build|run|shoot|record|bench|fetch|status> [--host H] [--agent NAME] [--dry-run] [-- args]' },
  upgrade: { summary: 'Replace the engine archive inside a game with this engine', usage: 'kiln upgrade [--install]' },
  doctor: { summary: 'Report what this machine can do', usage: 'kiln doctor' },
  rules: { summary: 'List the source rules and why each exists', usage: 'kiln rules' },
  help: { summary: 'Show this help', usage: 'kiln help [command]' },
};

const BOOLS = ['json', 'help', 'link', 'install', 'force', 'host-all', 'test', 'types', 'strict', 'audit', 'isolate', 'join', 'verify', 'text', 'frames-only', 'status', 'dry-run', 'slot', 'headed', 'keep-parts', 'split-code'];

function nodeBin(root, pkg, rel) {
  const file = path.join(root, 'node_modules', pkg, rel);
  if (!fs.existsSync(file)) throw new Error(`${pkg} is not installed in ${root}: run npm install`);
  return file;
}

function runNode(root, script, args, options = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [script, ...args], { cwd: root, stdio: options.capture ? ['ignore', 'pipe', 'pipe'] : ['inherit', isJson() ? process.stderr : 'inherit', 'inherit'], env: { ...process.env, ...(options.env ?? {}) } });
    let out = '';
    if (options.capture) {
      child.stdout.on('data', (d) => (out += d));
      child.stderr.on('data', (d) => (out += d));
    }
    child.on('close', (code) => resolve({ code: code ?? 1, out }));
  });
}

/** A URL to capture: the one given, or a temporary server over the build. */
async function withGame(root, config, flags, fn) {
  if (flags.url) return fn(String(flags.url));
  const dir = path.resolve(root, flags.dir ?? config.outDir);
  if (!fs.existsSync(path.join(dir, 'index.html'))) throw new Error(`${path.relative(process.cwd(), dir) || dir} has no index.html: run "kiln build" first, or pass --url`);
  const server = await startServer({ dir, port: 0 });
  try {
    return await fn(server.url);
  } finally {
    await server.close();
  }
}

async function withSlot(config, flags, fn) {
  if (flags.slot === false) return fn();
  const slot = await acquireSlot({ count: config.pod.slots, waitMs: num(flags.wait, 1200) * 1000, onWait: (n) => note(`all ${n} capture slots are busy, waiting`) });
  if (!slot) return { ok: false, busy: true, failures: ['no capture slot came free in time'] };
  try {
    return await fn();
  } finally {
    slot.release();
  }
}

function captureOptions(root, flags) {
  return {
    root,
    chrome: flags.chrome,
    gpu: flags.gpu,
    headed: !!flags.headed,
    global: flags.global,
    timeout: flags.timeout ? num(flags.timeout) * 1000 : undefined,
    width: flags.width ? num(flags.width) : undefined,
    height: flags.height ? num(flags.height) : undefined,
    only: flags.only ? String(flags.only).split(',') : undefined,
  };
}

function parseCalls(list) {
  return [].concat(list ?? []).map((c) => {
    const [name, ...args] = String(c).split(',');
    return [name, ...args.map((a) => (a !== '' && !Number.isNaN(Number(a)) ? Number(a) : a === 'true' ? true : a === 'false' ? false : a))];
  });
}

function findingsText(findings) {
  if (!findings.length) return '';
  return findings.map((f) => `  ${f.severity === 'error' ? 'error' : 'warn '} ${f.rule}${f.file ? `  ${f.file}${f.line ? ':' + f.line : ''}` : ''}\n        ${f.message ?? f.text}${f.why ? `\n        ${f.why}` : ''}`).join('\n');
}

const handlers = {
  async help({ rest }) {
    const name = rest[0];
    if (name && COMMANDS[name]) return finish({ ok: true, command: name, ...COMMANDS[name] }, (r) => `${r.summary}\n\n  ${r.usage}\n`);
    const engine = engineInfo();
    return finish({ ok: true, engine: engine.name, version: engine.version, commands: COMMANDS, exitCodes: EXIT }, (r) => `${r.engine} ${r.version}\n\n${table(Object.entries(COMMANDS).map(([k, v]) => [`  ${k}`, v.summary]))}\n\n  kiln help <command> for usage. --json on any command for machine-readable output.\n  Exit codes: 0 done, 1 failed, 2 usage, 75 busy.\n`);
  },

  async new({ rest, flags }) {
    if (!rest[0]) throw new UsageError(COMMANDS.new.usage);
    const r = createGame(rest[0], { title: flags.title, link: !!flags.link, install: !!flags.install, force: !!flags.force, template: flags.template });
    return finish(r, (x) => `Created ${x.title} in ${x.dir} (${x.files} files, engine ${x.engine})\n\nNext:\n${x.next.map((n) => '  ' + n).join('\n')}\n`);
  },

  async upgrade({ flags }) {
    const r = upgradeGame(findRoot(), { install: !!flags.install });
    return finish(r, (x) => (x.changed ? `Engine replaced: ${x.before} -> ${x.engine}${x.installed ? '' : '\nRun npm install to apply it.'}\n` : `${x.note}\n`));
  },

  async dev({ flags, passthrough }) {
    const root = findRoot();
    const args = [...(flags.port ? ['--port', String(flags.port)] : []), ...(flags.host ? ['--host', flags.host === true ? '0.0.0.0' : String(flags.host)] : []), ...passthrough];
    const { code } = await runNode(root, nodeBin(root, 'vite', 'bin/vite.js'), args);
    return code;
  },

  async check({ flags }) {
    const root = findRoot();
    const config = loadConfig(root);
    const result = { ok: true, root, steps: [] };
    const step = (name, ok, extra = {}) => {
      result.steps.push({ name, ok, ...extra });
      if (!ok) result.ok = false;
      note(`${ok ? 'ok  ' : 'FAIL'} ${name}`);
    };
    if (flags.types !== false && fs.existsSync(path.join(root, 'tsconfig.json'))) {
      const r = await runNode(root, nodeBin(root, 'typescript', 'bin/tsc'), ['-p', 'tsconfig.json', '--noEmit', '--pretty', 'false'], { capture: true });
      const lines = r.out.trim().split('\n').filter(Boolean);
      step('types', r.code === 0, r.code === 0 ? {} : { errors: lines.filter((l) => /error TS/.test(l)).length, first: lines.slice(0, 12) });
    }
    const src = checkSource(root, { dirs: config.sourceDirs ?? ['src'] });
    const srcOk = flags.strict ? src.findings.length === 0 : src.ok;
    step('rules', srcOk, { files: src.files, errors: src.findings.filter((f) => f.severity === 'error').length, warnings: src.findings.filter((f) => f.severity === 'warn').length, findings: src.findings });
    const scan = scanDir(root, { skip: ['node_modules', '.git', 'dist', 'out', 'vendor'] });
    step('secrets', scan.secrets.length === 0 && (!flags.strict || scan.identifiers.length === 0), { scanned: scan.scanned, secrets: scan.secrets, identifiers: scan.identifiers });
    const shotsPath = path.resolve(root, config.shots);
    if (fs.existsSync(shotsPath)) {
      const { validateShotList } = await import('./lib/shots.mjs');
      let problems;
      try {
        problems = validateShotList(readJson(shotsPath));
      } catch (e) {
        problems = [e.message];
      }
      step('shot list', problems.length === 0, { file: config.shots, problems });
    }
    const pkg = readJson(path.join(root, 'package.json'), {});
    if (flags.test !== false && fs.existsSync(path.join(root, 'node_modules', 'vitest'))) {
      const hasTests = fs.existsSync(path.join(root, 'test')) || fs.existsSync(path.join(root, 'tests')) || /vitest/.test(pkg.scripts?.test ?? '');
      if (hasTests) {
        const r = await runNode(root, nodeBin(root, 'vitest', 'vitest.mjs'), ['run', '--reporter=dot'], { capture: true, env: { CI: '1', NO_COLOR: '1' } });
        const tail = r.out.trim().split('\n').slice(-14);
        step('tests', r.code === 0, { summary: tail.filter((l) => /Tests|Test Files|FAIL|Error/.test(l)).slice(0, 8) });
      }
    }
    return finish(result, (r) => {
      const lines = [];
      for (const s of r.steps) {
        if (s.name === 'types' && !s.ok) lines.push(`types: ${s.errors} errors`, ...s.first.map((l) => '  ' + l));
        if (s.name === 'rules' && s.findings.length) lines.push(`rules: ${s.errors} errors, ${s.warnings} warnings in ${s.files} files`, findingsText(s.findings));
        if (s.name === 'secrets' && (s.secrets.length || s.identifiers.length)) lines.push(`secrets: ${s.secrets.length} secrets, ${s.identifiers.length} account-specific strings`, ...[...s.secrets, ...s.identifiers].slice(0, 30).map((f) => `  ${f.kind === 'secret' ? 'error' : 'note '} ${f.rule}  ${f.file}:${f.line}  ${f.match}`));
        if (s.name === 'shot list' && !s.ok) lines.push(`shot list ${s.file}:`, ...s.problems.map((p) => '  ' + p));
        if (s.name === 'tests' && !s.ok) lines.push('tests:', ...s.summary.map((l) => '  ' + l));
      }
      lines.push(r.ok ? 'check passed' : 'check FAILED');
      return lines.join('\n') + '\n';
    });
  },

  async build({ flags, passthrough }) {
    const root = findRoot();
    const config = loadConfig(root);
    const outDir = String(flags.out ?? config.outDir);
    const t0 = Date.now();
    const { code } = await runNode(root, nodeBin(root, 'vite', 'bin/vite.js'), ['build', '--outDir', outDir, '--emptyOutDir', ...passthrough]);
    if (code !== 0) return finish({ ok: false, step: 'vite build', code });
    const dir = path.resolve(root, outDir);
    const split = splitLargeFiles(dir, { splitAbove: config.splitAbove, partBytes: config.partBytes, writeEmpty: true });
    const audit = flags.audit === false ? null : auditBuild(dir, config.limits);
    const result = { ok: audit ? audit.ok : true, dir: outDir, ms: Date.now() - t0, split: split.split, audit };
    return finish(result, (r) => {
      const lines = [`built ${r.dir} in ${(r.ms / 1000).toFixed(1)} s`];
      for (const s of r.split) lines.push(s.skipped ? `  not split: ${s.file} (${bytes(s.bytes)}): ${s.skipped}` : `  split ${s.file} (${bytes(s.bytes)}) into ${s.parts} parts`);
      if (r.audit) lines.push(`  ${r.audit.files} files, ${bytes(r.audit.bytes)}`, findingsText(r.audit.findings), r.audit.ok ? 'audit passed' : 'audit FAILED');
      return lines.filter(Boolean).join('\n') + '\n';
    });
  },

  async audit({ flags, rest }) {
    const root = findRoot();
    const config = loadConfig(root);
    const dir = path.resolve(root, String(rest[0] ?? flags.dir ?? config.outDir));
    const r = auditBuild(dir, config.limits);
    if (flags.strict && r.findings.length) r.ok = false;
    return finish(r, (x) => [`${x.dir}: ${x.files} files, ${bytes(x.bytes)}${x.splitFiles ? `, ${x.splitFiles} split` : ''}`, ...x.largest.slice(0, 5).map((l) => `  ${bytes(l.bytes).padStart(10)}  ${l.file}`), findingsText(x.findings), x.ok ? 'audit passed' : 'audit FAILED'].filter(Boolean).join('\n') + '\n');
  },

  async scan({ flags, rest }) {
    const dir = path.resolve(rest[0] ?? '.');
    const s = scanDir(dir, { skip: ['node_modules', '.git'] });
    const r = { ok: s.secrets.length === 0 && (!flags.strict || s.identifiers.length === 0), dir, ...s };
    return finish(r, (x) => [`${x.dir}: ${x.scanned} text files scanned, ${x.skipped} skipped (binary or large)`, ...x.secrets.map((f) => `  secret  ${f.rule}  ${f.file}:${f.line}  ${f.match}`), ...x.identifiers.map((f) => `  note    ${f.rule}  ${f.file}:${f.line}  ${f.match}`), x.secrets.length ? `${x.secrets.length} secrets FOUND` : `no secrets found${x.identifiers.length ? `; ${x.identifiers.length} account-specific strings to review` : ''}`].join('\n') + '\n');
  },

  async pack({ flags, rest }) {
    const root = findRoot();
    const config = loadConfig(root);
    const dir = path.resolve(root, String(rest[0] ?? flags.dir ?? config.outDir));
    if (!fs.existsSync(dir)) throw new Error(`${dir} does not exist`);
    if (flags.verify) {
      const v = verifyManifest(dir);
      return finish({ ok: v.problems.length === 0, dir, ...v }, (x) => (x.problems.length ? x.problems.join('\n') : `${x.files} split files, all parts present and sizes match`) + '\n');
    }
    if (flags.join) {
      const j = joinParts(dir, { keepParts: !!flags['keep-parts'] });
      return finish({ ok: true, dir, ...j }, (x) => `joined ${x.joined.length} files\n`);
    }
    const s = splitLargeFiles(dir, { splitAbove: config.splitAbove, partBytes: config.partBytes, splitCode: !!flags['split-code'] });
    const v = verifyManifest(dir);
    return finish({ ok: v.problems.length === 0, dir, split: s.split, problems: v.problems }, (x) => (x.split.length ? x.split.map((f) => (f.skipped ? `not split: ${f.file}: ${f.skipped}` : `split ${f.file} (${bytes(f.bytes)}) into ${f.parts} parts`)).join('\n') : 'nothing above the limit') + '\n');
  },

  async serve({ flags }) {
    const root = findRoot();
    const config = loadConfig(root);
    const dir = path.resolve(root, String(flags.dir ?? config.outDir));
    if (!fs.existsSync(dir)) throw new Error(`${dir} does not exist: run "kiln build" first`);
    const server = await startServer({ dir, port: num(flags.port, config.port), host: flags.host === true ? '0.0.0.0' : flags.host, isolate: !!flags.isolate, onRequest: isJson() ? undefined : (e) => e.status >= 400 && note(`${e.status} ${e.url}`) });
    finish({ ok: true, url: server.url, dir, pid: process.pid }, (x) => `serving ${x.dir}\n  ${x.url}\n  (Ctrl+C to stop)\n`);
    await new Promise((resolve) => {
      process.on('SIGINT', resolve);
      process.on('SIGTERM', resolve);
    });
    await server.close();
    return EXIT.ok;
  },

  async shoot({ flags, rest }) {
    const root = findRoot();
    const config = loadConfig(root);
    const file = path.resolve(root, rest[0] ?? config.shots);
    const { runShots, validateShotList } = await import('./lib/shots.mjs');
    const list = readJson(file);
    const problems = validateShotList(list);
    if (problems.length) return finish({ ok: false, file, failures: problems }, (x) => x.failures.join('\n') + '\n');
    const outDir = path.resolve(root, String(flags.out ?? 'out/shots'));
    const report = await withSlot(config, flags, () => withGame(root, config, flags, (url) => runShots(list, { ...captureOptions(root, flags), url, outDir, text: !!flags.text })));
    if (report.busy) {
      finish(report, (x) => x.failures.join('\n') + '\n');
      return EXIT.busy;
    }
    report.outDir = outDir;
    writeJson(path.join(outDir, 'report.json'), report);
    return finish(report, (x) => [`${x.shots.length} shots in ${path.relative(process.cwd(), outDir) || outDir} (${x.backend ?? 'unknown backend'}, ${x.gpu}, boot ${x.bootMs} ms)`, ...x.failures.map((f) => `  FAIL ${f}`), x.ok ? 'shoot passed' : 'shoot FAILED'].join('\n') + '\n');
  },

  async record({ flags, rest }) {
    const root = findRoot();
    const config = loadConfig(root);
    const file = path.resolve(root, rest[0] ?? config.shots);
    const { recordClips, validateShotList } = await import('./lib/shots.mjs');
    const list = readJson(file);
    const problems = validateShotList(list);
    if (!list.clips?.length) problems.push('the list has no clips');
    if (problems.length) return finish({ ok: false, file, failures: problems }, (x) => x.failures.join('\n') + '\n');
    const outDir = path.resolve(root, String(flags.out ?? 'out/clips'));
    const report = await withSlot(config, flags, () => withGame(root, config, flags, (url) => recordClips(list, { ...captureOptions(root, flags), url, outDir, fps: flags.fps ? num(flags.fps) : undefined, framesOnly: !!flags['frames-only'], crf: flags.crf ? num(flags.crf) : undefined })));
    if (report.busy) {
      finish(report, (x) => x.failures.join('\n') + '\n');
      return EXIT.busy;
    }
    report.outDir = outDir;
    writeJson(path.join(outDir, 'report.json'), report);
    return finish(report, (x) => [...x.clips.map((c) => `${c.file}: ${c.seconds} s, median step ${c.stepMsMedian} ms, worst ${c.stepMsMax} ms${c.slowFrames.length ? `, ${c.slowFrames.length} slow frames (first at ${c.slowFrames[0].frame})` : ''}`), ...x.failures.map((f) => `FAIL ${f}`), x.ok ? 'record passed' : 'record FAILED'].join('\n') + '\n');
  },

  async bench({ flags }) {
    const root = findRoot();
    const config = loadConfig(root);
    const { bench } = await import('./lib/shots.mjs');
    const report = await withSlot(config, flags, () =>
      withGame(root, config, flags, (url) =>
        bench({
          ...captureOptions(root, flags),
          url: url + (flags.query ? String(flags.query) : ''),
          width: num(flags.width, 1920),
          height: num(flags.height, 1080),
          seconds: num(flags.seconds, 15),
          warmSeconds: num(flags.warm, 3),
          minFps: flags['min-fps'] ? num(flags['min-fps']) : undefined,
          maxP99: flags['max-p99'] ? num(flags['max-p99']) : undefined,
          maxHitches: flags['max-hitches'] !== undefined ? num(flags['max-hitches']) : undefined,
          calls: parseCalls(flags.call),
        }),
      ),
    );
    if (report.busy) {
      finish(report, (x) => x.failures.join('\n') + '\n');
      return EXIT.busy;
    }
    return finish(report, (x) => [x.loop ? `${x.loop.fps} fps, mean ${x.loop.frameMs} ms, p99 ${x.loop.frameP99Ms} ms, worst ${x.loop.worstFrameMs} ms, ${x.loop.hitches} hitches over ${x.seconds} s (${x.width}x${x.height}, ${x.gpu})` : '', x.note ?? '', ...x.failures.map((f) => `FAIL ${f}`), x.ok ? 'bench passed' : 'bench FAILED'].filter(Boolean).join('\n') + '\n');
  },

  async probe({ flags }) {
    const root = findRoot();
    const config = loadConfig(root);
    const { probe } = await import('./lib/shots.mjs');
    const report = await withSlot(config, flags, () =>
      withGame(root, config, flags, (url) => probe({ ...captureOptions(root, flags), url: url + (flags.query ? String(flags.query) : ''), width: num(flags.width, 1280), height: num(flags.height, 720), calls: parseCalls(flags.call), advance: num(flags.advance, 0), screenshot: flags.screenshot ? path.resolve(String(flags.screenshot)) : undefined })),
    );
    if (report.busy) {
      finish(report, (x) => x.failures.join('\n') + '\n');
      return EXIT.busy;
    }
    return finish(report, (x) => (x.ok ? `${x.text}\n\ncommands: ${x.commands.join(', ') || 'none'}\n` : `the game is not ready (phase: ${x.phase}${x.detail ? ', ' + x.detail : ''})\n${(x.errors ?? []).map((e) => '  ' + e).join('\n')}\n`));
  },

  async sheet({ flags, rest }) {
    const inputs = rest.length ? rest : [path.join(findRoot(), 'out', 'shots')];
    const files = collectPngs(inputs);
    const sheet = makeSheet(files, { cols: flags.cols ? num(flags.cols) : undefined, cell: flags.cell ? num(flags.cell) : undefined, title: typeof flags.title === 'string' ? flags.title : undefined });
    const out = path.resolve(String(flags.out ?? path.join('out', 'sheet.png')));
    const written = writeImage(out, sheet.image, flags['max-kb'] ? num(flags['max-kb']) : undefined);
    const r = { ok: written.withinBudget !== false, ...written, width: sheet.image.width, height: sheet.image.height, pictures: sheet.count, cols: sheet.cols, rows: sheet.rows };
    return finish(r, (x) => `${x.pictures} pictures in ${x.cols} by ${x.rows}, ${x.width}x${x.height}, ${bytes(x.bytes)}: ${x.file}${x.ok ? '' : '\nstill over the size budget at the lowest quality: use a smaller --cell'}\n`);
  },

  async diff({ flags, rest }) {
    if (rest.length !== 2) throw new UsageError('give a before and an after: two PNG files, or two folders of PNG files');
    const limit = flags['max-changed'] !== undefined ? num(flags['max-changed']) : null;
    const d = diffPaths(rest[0], rest[1], { threshold: num(flags.threshold, 8), out: typeof flags.out === 'string' ? path.resolve(flags.out) : undefined });
    const over = d.results.filter((x) => limit !== null && x.changedPercent > limit);
    const changed = d.results.filter((x) => x.changedPixels > 0).length;
    const r = { ok: limit === null ? true : over.length === 0 && d.missing.length === 0, compared: d.results.length, changed, threshold: d.threshold, maxChanged: limit, results: d.results, missing: d.missing };
    return finish(r, (x) =>
      [
        table([['picture', 'changed', 'mean', 'max', 'where'], ...x.results.map((e) => [e.name, e.sameSize ? `${e.changedPercent}%` : `size ${e.sizes.join(' vs ')}`, e.meanDelta ?? '-', e.maxDelta ?? '-', e.box ? `${e.box.width}x${e.box.height} at ${e.box.x},${e.box.y}` : '-'])]),
        ...x.missing.map((m) => `missing in ${m.missingIn}: ${m.name}`),
        `${x.changed} of ${x.compared} changed${x.maxChanged === null ? '' : x.ok ? `, all within ${x.maxChanged}%` : `, OVER the ${x.maxChanged}% limit`}`,
      ].join('\n') + '\n',
    );
  },

  async slot({ flags, passthrough }) {
    const config = loadConfig(findRoot());
    if (flags.status || !passthrough.length) return finish({ ok: true, ...slotStatus(config.pod.slots) }, (x) => `${x.free} of ${x.count} capture slots free (${x.dir})\n${x.slots.map((s) => `  ${s.index}: ${s.busy ? `busy, pid ${s.pid ?? '?'}, ${s.label ?? ''} since ${s.since ?? '?'}` : 'free'}`).join('\n')}\n`);
    const code = await runInSlot(passthrough[0], passthrough.slice(1), { count: config.pod.slots, waitMs: num(flags.wait, 1200) * 1000, label: passthrough.join(' ').slice(0, 80), onWait: (n) => note(`all ${n} capture slots are busy, waiting`) });
    if (code === EXIT.busy) note('no capture slot came free in time');
    return code;
  },

  async pod({ flags, rest, passthrough }) {
    const root = findRoot();
    const config = loadConfig(root);
    const sub = rest[0];
    const dry = !!flags['dry-run'];
    const target = pod.podTarget(config, flags, root);
    const kiln = 'npx --no-install kiln';
    const plan = [];
    const record = (r) => {
      if (r?.dry) plan.push(r.dry);
      for (const s of r?.steps ?? []) if (s.dry) plan.push(s.dry);
      return r;
    };
    const must = (r, what) => {
      record(r);
      if (!dry && r.status !== 0) throw new Error(`${what} failed on the pod (exit ${r.status})`);
      return r;
    };
    const prepare = () => {
      record(pod.sync(target, root, { dry }));
      must(pod.remote(target, 'npm install --no-audit --no-fund --loglevel=error', { dry }), 'npm install');
    };
    let result;
    switch (sub) {
      case 'sync':
        result = record(pod.sync(target, root, { dry }));
        break;
      case 'build':
        prepare();
        must(pod.remote(target, `${kiln} build`, { dry }), 'build');
        result = { ok: true, dir: target.dir };
        break;
      case 'run':
        if (!passthrough.length) throw new UsageError('kiln pod run -- <command> [args]');
        result = { ok: must(pod.remote(target, passthrough.map(pod.sh.q).join(' '), { dry }), 'the command').status === 0 };
        break;
      case 'shoot':
      case 'record':
      case 'bench': {
        prepare();
        must(pod.remote(target, `${kiln} build`, { dry }), 'build');
        const outName = sub === 'shoot' ? 'out/shots' : sub === 'record' ? 'out/clips' : 'out/bench';
        const extra = passthrough.map(pod.sh.q).join(' ');
        // bench has no files of its own, so its JSON is kept as one.
        const cmd = sub === 'bench' ? `mkdir -p out/bench && ${kiln} bench --json ${extra} > out/bench/report.json; code=$?; cat out/bench/report.json; exit $code` : `${kiln} ${sub} ${extra}`;
        const r = record(pod.remote(target, cmd, { dry }));
        const local = path.resolve(root, 'out', 'pod', sub);
        if (!dry) fs.mkdirSync(local, { recursive: true });
        record(pod.fetch(target, outName, local, { dry }));
        result = { ok: dry || r.status === 0, exit: r.status, fetched: path.relative(process.cwd(), local) || local, busy: r.status === EXIT.busy };
        break;
      }
      case 'fetch': {
        if (!rest[1]) throw new UsageError('kiln pod fetch <remote folder> [local folder]');
        const local = path.resolve(root, rest[2] ?? path.join('out', 'pod', path.basename(rest[1])));
        if (!dry) fs.mkdirSync(local, { recursive: true });
        result = { ok: true, ...record(pod.fetch(target, rest[1], local, { dry })) };
        break;
      }
      case 'status': {
        const guard = record(pod.diskGuard(target, { dry }));
        const r = record(pod.remote(target, `${kiln} doctor --json 2>/dev/null || echo '{"ok":false,"note":"the game is not on the pod yet: run kiln pod sync"}'`, { dry, capture: true }));
        let remoteDoctor = null;
        try {
          remoteDoctor = JSON.parse((r.stdout ?? '').trim().split('\n').pop());
        } catch {
          // not JSON
        }
        result = { ok: true, ...guard, doctor: remoteDoctor };
        break;
      }
      default:
        throw new UsageError(COMMANDS.pod.usage);
    }
    const out = { ok: true, host: dry ? '<pod>' : 'configured', agent: target.agent, dir: target.dir, ...result, ...(dry ? { dryRun: true, plan } : {}) };
    const code = finish(out, (x) => (dry ? `would run:\n${x.plan.map((p) => '  ' + p).join('\n')}\n` : `${sub}: ${x.ok ? 'done' : 'FAILED'} (${x.dir})${x.fetched ? `\nresults in ${x.fetched}` : ''}\n`));
    return out.busy ? EXIT.busy : code;
  },

  async doctor() {
    const root = findRoot();
    const r = doctor(root, loadConfig(root));
    return finish(r, (x) => `${x.platform}\ngraphics mode for captures: ${x.gpuMode}; pod: ${x.pod}; capture slots: ${x.slots.free} of ${x.slots.count} free\n\n${table(x.checks.map((c) => [c.ok ? '  ok  ' : '  --  ', c.name, c.detail + (c.neededFor ? `  (needed for: ${c.neededFor})` : '')]))}\n`);
  },

  async rules() {
    return finish({ ok: true, rules: SOURCE_RULES.map((r) => ({ rule: r.rule, severity: r.severity, why: r.why })) }, (x) => x.rules.map((r) => `${r.rule} (${r.severity})\n  ${r.why}`).join('\n') + '\n\nOpt out on one line with a comment: // kiln-allow: <rule> <reason>\n');
  },
};

async function main() {
  const argv = process.argv.slice(2);
  const name = argv[0] && !argv[0].startsWith('-') ? argv[0] : 'help';
  const parsed = parseArgs(argv[0] && !argv[0].startsWith('-') ? argv.slice(1) : argv, { bools: BOOLS, multi: ['call'] });
  setJson(parsed.flags.json);
  if (parsed.flags.help) return handlers.help({ rest: [name], flags: {} });
  const handler = handlers[name];
  if (!handler) throw new UsageError(`unknown command "${name}". Run "kiln help"`);
  return handler(parsed);
}

main().then(
  (code) => {
    process.exitCode = typeof code === 'number' ? code : EXIT.ok;
  },
  (error) => {
    const usage = error instanceof UsageError;
    const message = String(error?.message || error);
    if (isJson()) process.stdout.write(JSON.stringify({ ok: false, error: message, ...(usage ? { usage: true } : {}) }) + '\n');
    else process.stderr.write(`${usage ? 'usage: ' : 'kiln: '}${message}\n`);
    if (process.env.KILN_DEBUG && error?.stack) process.stderr.write(error.stack + '\n');
    process.exitCode = usage ? EXIT.usage : EXIT.failed;
  },
);
