// A report on the machine: what the CLI can and cannot do here, and why.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { defaultGpuMode, findChrome, loadPlaywright } from './browser.mjs';
import { engineInfo } from './scaffold.mjs';
import { slotStatus } from './slots.mjs';

function tool(cmd, args = ['--version']) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', timeout: 8000 });
  if (r.error || r.status !== 0) return null;
  return (r.stdout || r.stderr).trim().split('\n')[0].slice(0, 120);
}

export function doctor(root, config) {
  const checks = [];
  const add = (name, ok, detail, needed = '') => checks.push({ name, ok, detail, ...(needed && !ok ? { neededFor: needed } : {}) });
  const major = Number(process.versions.node.split('.')[0]);
  add('node', major >= 20, `v${process.versions.node}`, 'everything (version 20 or newer)');
  const engine = engineInfo();
  add('engine', true, `${engine.name} ${engine.version} at ${engine.root}`);
  const has = (name) => fs.existsSync(path.join(root, 'node_modules', name, 'package.json'));
  const version = (name) => {
    try {
      return JSON.parse(fs.readFileSync(path.join(root, 'node_modules', name, 'package.json'), 'utf8')).version;
    } catch {
      return null;
    }
  };
  add('game', fs.existsSync(path.join(root, 'package.json')), fs.existsSync(path.join(root, 'package.json')) ? root : 'no package.json here', 'dev, build, check');
  add('dependencies', has('vite') && has('three'), has('vite') && has('three') ? `vite ${version('vite')}, three ${version('three')}` : 'run npm install', 'dev, build');
  const three = version('three');
  if (three) add('three version', /^0\.187\./.test(three), three, 'the render layer, which is written against 0.187');
  add('typescript', has('typescript'), version('typescript') ?? 'not installed', 'check');
  const chrome = findChrome(config?.chrome);
  add('chrome', !!chrome, chrome ?? 'not found; set KILN_CHROME', 'shoot, record, bench, probe');
  const pw = loadPlaywright(root);
  add('playwright-core', !!pw, pw ? pw.from : 'not installed', 'shoot, record, bench, probe');
  const ff = tool('ffmpeg', ['-version']);
  add('ffmpeg', !!ff, ff ?? 'not installed; record writes frames instead of video', 'record (video output)');
  const gpu = tool('nvidia-smi', ['--query-gpu=name,memory.total,memory.used', '--format=csv,noheader']);
  add('gpu', !!gpu, gpu ?? 'no NVIDIA GPU found; captures use software rendering and frame times mean nothing', 'bench, realistic captures');
  add('rsync', !!tool('rsync'), tool('rsync') ?? 'not installed', 'pod');
  add('ssh', !!tool('ssh', ['-V']), tool('ssh', ['-V']) ?? 'not installed', 'pod');
  let freeGb = null;
  try {
    const s = fs.statfsSync(root);
    freeGb = +((s.bavail * s.bsize) / 1073741824).toFixed(1);
  } catch {
    // statfs is not available everywhere
  }
  if (freeGb !== null) add('disk', freeGb >= 2, `${freeGb} GB free`, 'builds and captures');
  return {
    ok: checks.filter((c) => ['node', 'game', 'dependencies'].includes(c.name)).every((c) => c.ok),
    platform: `${os.platform()} ${os.arch()}, ${os.cpus().length} cores, ${(os.totalmem() / 1073741824).toFixed(1)} GB memory`,
    gpuMode: defaultGpuMode(),
    pod: config?.pod?.host || process.env.KILN_POD ? 'configured' : 'not configured',
    slots: slotStatus(config?.pod?.slots),
    checks,
  };
}
