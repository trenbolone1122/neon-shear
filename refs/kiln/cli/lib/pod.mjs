// Working on a remote GPU machine (a "pod") over ssh. Nothing here knows a host name: the host
// is whatever the game's kiln.config.json or the KILN_POD variable says, in the form ssh
// accepts (an alias from the ssh config, or user@host).
//
// Layout on the pod: <dir>/<agent>/<game>/ holds one agent's copy of one game, so several
// agents can work on the same machine without touching each other's files.

import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { note } from './out.mjs';

export function agentName(flag) {
  const raw = flag || process.env.KILN_AGENT || `${os.userInfo().username}-${os.hostname()}`;
  return raw.toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'agent';
}

export function podTarget(config, flags, root) {
  const host = flags.host || process.env.KILN_POD || config.pod.host;
  if (!host) throw new Error('no pod is configured. Set "pod": { "host": "<ssh alias or user@host>" } in kiln.config.json, or the KILN_POD variable');
  if (!/^[A-Za-z0-9._@:-]+$/.test(host)) throw new Error(`"${host}" is not a usable ssh host`);
  const base = (flags.dir || config.pod.dir || '~/kiln-work').replace(/\/+$/, '');
  const game = path.basename(root).replace(/[^A-Za-z0-9._-]+/g, '-');
  const agent = agentName(flags.agent);
  return { host, base, agent, game, dir: `${base}/${agent}/${game}`, slots: config.pod.slots, minFreeGb: config.pod.minFreeGb ?? 5 };
}

const q = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
/** Quotes a remote path but leaves a leading ~ for the remote shell to expand. */
const qp = (p) => (p.startsWith('~/') ? `~/${q(p.slice(2))}` : q(p));

function run(cmd, args, options = {}) {
  if (options.dry) {
    return { status: 0, stdout: '', dry: [cmd, ...args].join(' ') };
  }
  const r = spawnSync(cmd, args, { encoding: 'utf8', stdio: options.inherit ? ['ignore', 'inherit', 'inherit'] : ['ignore', 'pipe', 'pipe'], timeout: options.timeout ?? 30 * 60 * 1000, maxBuffer: 64 * 1024 * 1024 });
  if (r.error) throw new Error(`${cmd}: ${r.error.code === 'ENOENT' ? 'not installed' : r.error.message}`);
  return { status: r.status ?? 1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

export function ssh(target, script, options = {}) {
  return run('ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15', target.host, script], options);
}

/** Free space check before anything is copied: a full disk fails in confusing ways later. */
export function diskGuard(target, options = {}) {
  const r = ssh(target, `mkdir -p ${qp(target.base)} && df -Pk ${qp(target.base)} | tail -1`, options);
  if (options.dry) return { dry: r.dry };
  if (r.status !== 0) throw new Error(`cannot reach the pod: ${(r.stderr || r.stdout).trim().split('\n').pop()}`);
  const freeKb = Number(r.stdout.trim().split(/\s+/)[3]);
  const freeGb = +(freeKb / 1048576).toFixed(1);
  if (!(freeGb >= target.minFreeGb)) throw new Error(`the pod has ${freeGb} GB free under ${target.base}; at least ${target.minFreeGb} GB is required. Remove old work folders first`);
  return { freeGb };
}

const EXCLUDES = ['node_modules', 'dist', 'out', '.git', '.DS_Store', '*.log'];

export function sync(target, root, options = {}) {
  const steps = [];
  const guard = diskGuard(target, options);
  steps.push(guard);
  const mk = ssh(target, `mkdir -p ${qp(target.dir)}`, options);
  if (!options.dry && mk.status !== 0) throw new Error(`cannot create ${target.dir} on the pod: ${mk.stderr.trim()}`);
  const args = ['-az', '--delete', ...EXCLUDES.flatMap((e) => ['--exclude', e]), ...(options.exclude ?? []).flatMap((e) => ['--exclude', e]), '-e', 'ssh -o BatchMode=yes -o ConnectTimeout=15', `${root.replace(/\/+$/, '')}/`, `${target.host}:${target.dir}/`];
  const r = run('rsync', args, options);
  if (!options.dry && r.status !== 0) throw new Error(`rsync failed: ${r.stderr.trim().split('\n').pop()}`);
  steps.push(options.dry ? { dry: r.dry } : { synced: target.dir });
  return { ok: true, host: target.host, dir: target.dir, steps };
}

/** Runs a command in the game's folder on the pod, streaming its output. */
export function remote(target, command, options = {}) {
  const env = [`KILN_AGENT=${q(target.agent)}`, ...(target.slots ? [`KILN_SLOTS=${Number(target.slots)}`] : [])].join(' ');
  const script = `cd ${qp(target.dir)} && ${env} ${command}`;
  if (!options.dry) note(`pod: ${command}`);
  return ssh(target, script, { ...options, inherit: options.inherit ?? !options.capture });
}

export function fetch(target, remotePath, localDir, options = {}) {
  const src = remotePath.startsWith('/') || remotePath.startsWith('~') ? remotePath : `${target.dir}/${remotePath}`;
  const r = run('rsync', ['-az', '-e', 'ssh -o BatchMode=yes -o ConnectTimeout=15', `${target.host}:${src.replace(/\/+$/, '')}/`, `${localDir.replace(/\/+$/, '')}/`], options);
  if (!options.dry && r.status !== 0) throw new Error(`rsync failed: ${r.stderr.trim().split('\n').pop()}`);
  return options.dry ? { dry: r.dry } : { fetched: localDir };
}

export const sh = { q, qp };
