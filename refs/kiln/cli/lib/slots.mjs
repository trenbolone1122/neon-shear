// Capture slots. A machine with one GPU can run only so many browsers at once before every
// capture slows down and frame times become meaningless. Several agents share such a machine,
// so anything that starts a browser first takes one of N slots and gives it back when done.
//
// A slot is a folder: creating a folder either succeeds or fails as one step, on every
// file system, which is all a lock needs. The folder holds the owner's process id, so a slot
// left behind by a crashed process is noticed and reclaimed.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

export const SLOT_DIR = process.env.KILN_SLOT_DIR || path.join(os.tmpdir(), 'kiln-slots');

export function slotCount(configured) {
  const env = Number(process.env.KILN_SLOTS);
  if (Number.isInteger(env) && env > 0) return env;
  try {
    const n = Number(fs.readFileSync(path.join(SLOT_DIR, 'count'), 'utf8').trim());
    if (Number.isInteger(n) && n > 0) return n;
  } catch {
    // no count file
  }
  return configured > 0 ? configured : 2;
}

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
}

function ownerOf(dir) {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, 'owner.json'), 'utf8'));
  } catch {
    return null;
  }
}

function tryTake(i, label) {
  const dir = path.join(SLOT_DIR, `slot-${i}`);
  try {
    fs.mkdirSync(dir);
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
    const owner = ownerOf(dir);
    // A slot without an owner file is either being written right now or was left by a crash.
    // Only reclaim it when it is clearly stale.
    const age = Date.now() - (fs.statSync(dir, { throwIfNoEntry: false })?.mtimeMs ?? Date.now());
    const stale = owner ? !alive(owner.pid) : age > 10000;
    if (!stale) return null;
    try {
      fs.rmSync(dir, { recursive: true, force: true });
      fs.mkdirSync(dir);
    } catch {
      return null; // someone else reclaimed it first
    }
  }
  fs.writeFileSync(path.join(dir, 'owner.json'), JSON.stringify({ pid: process.pid, label, since: new Date().toISOString() }));
  return dir;
}

/** Takes a slot, waiting up to `waitMs`. Returns a release function, or null when none came free. */
export async function acquireSlot(options = {}) {
  const count = slotCount(options.count);
  const waitMs = options.waitMs ?? 20 * 60 * 1000;
  const label = options.label ?? process.argv.slice(2, 4).join(' ');
  fs.mkdirSync(SLOT_DIR, { recursive: true });
  const deadline = Date.now() + waitMs;
  let told = false;
  for (;;) {
    for (let i = 0; i < count; i++) {
      const dir = tryTake(i, label);
      if (dir) {
        let released = false;
        const release = () => {
          if (released) return;
          released = true;
          fs.rmSync(dir, { recursive: true, force: true });
        };
        process.once('exit', release);
        return { index: i, count, release };
      }
    }
    if (Date.now() >= deadline) return null;
    if (!told) {
      options.onWait?.(count);
      told = true;
    }
    await new Promise((r) => setTimeout(r, 400 + Math.random() * 400));
  }
}

export function slotStatus(configured) {
  const count = slotCount(configured);
  const slots = [];
  for (let i = 0; i < count; i++) {
    const dir = path.join(SLOT_DIR, `slot-${i}`);
    const owner = fs.existsSync(dir) ? ownerOf(dir) : null;
    slots.push(owner ? { index: i, busy: alive(owner.pid), pid: owner.pid, label: owner.label, since: owner.since } : { index: i, busy: fs.existsSync(dir) });
  }
  return { dir: SLOT_DIR, count, free: slots.filter((s) => !s.busy).length, slots };
}

/** Runs a command while holding a slot. Resolves with the command's exit code, or 75 when no slot came free. */
export async function runInSlot(command, args, options = {}) {
  const slot = await acquireSlot(options);
  if (!slot) return 75;
  try {
    return await new Promise((resolve) => {
      const child = spawn(command, args, { stdio: 'inherit' });
      const forward = (sig) => child.kill(sig);
      process.on('SIGINT', forward);
      process.on('SIGTERM', forward);
      child.on('error', (e) => {
        process.stderr.write(`${command}: ${e.message}\n`);
        resolve(127);
      });
      child.on('close', (code, signal) => resolve(code ?? (signal ? 128 : 1)));
    });
  } finally {
    slot.release();
  }
}
