// Starting a real browser for captures. The browser automation library (playwright-core) is
// optional: commands that need it say how to install it, the rest of the CLI works without.

import fs from 'node:fs';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';

const CHROME_PATHS = [
  '/opt/google/chrome/chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/snap/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
];

export function findChrome(explicit) {
  const candidates = [explicit, process.env.KILN_CHROME, ...CHROME_PATHS].filter(Boolean);
  for (const c of candidates) if (fs.existsSync(c)) return c;
  // Playwright's Linux package installs Chromium in a revisioned folder rather
  // than on PATH. Prefer the full browser: headless_shell cannot supply GPU mode.
  if (process.platform === 'linux') {
    const root = process.env.PLAYWRIGHT_BROWSERS_PATH || path.join(process.env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache'), 'ms-playwright');
    try {
      const versions = fs.readdirSync(root).filter(x => /^chromium-\d+$/.test(x));
      versions.sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
      for (const rev of versions) for (const folder of ['chrome-linux64', 'chrome-linux']) {
        const candidate = path.join(root, rev, folder, 'chrome');
        if (fs.existsSync(candidate)) return candidate;
      }
    } catch { /* no cache, or the cache is not readable */ }
  }
  return null;
}

/** Loads playwright-core from the game, from this package, or from the global modules folder. */
export function loadPlaywright(root) {
  const bases = [path.join(root, 'package.json'), import.meta.url];
  const globals = ['/opt/node/lib/node_modules', '/usr/lib/node_modules', '/usr/local/lib/node_modules'];
  try {
    globals.unshift(execFileSync('npm', ['root', '-g'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 8000 }).trim());
  } catch {
    // npm is not required
  }
  for (const g of globals) bases.push(path.join(g, 'x.js'));
  for (const base of bases) {
    for (const name of ['playwright-core', 'playwright']) {
      try {
        const req = createRequire(base);
        const mod = req(name);
        if (mod?.chromium) return { chromium: mod.chromium, from: req.resolve(name) };
      } catch {
        // try the next place
      }
    }
  }
  return null;
}

/**
 * Graphics flags by mode.
 *   vulkan       a Linux machine with a real GPU and no display: the configuration capture pods use
 *   swiftshader  software rendering, for machines without a GPU. Slow, and frame times mean nothing
 *   default      whatever the browser picks: a desktop with a display
 */
export function gpuArgs(mode) {
  if (mode === 'vulkan') return ['--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', '--use-angle=vulkan', '--use-vulkan', '--disable-vulkan-surface', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'];
  if (mode === 'swiftshader') return ['--enable-unsafe-webgpu', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
  if (mode === 'default') return ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist'];
  throw new Error(`unknown --gpu mode "${mode}" (vulkan, swiftshader, default)`);
}

export function defaultGpuMode() {
  if (process.env.KILN_GPU) return process.env.KILN_GPU;
  if (process.platform !== 'linux') return 'default';
  try {
    execFileSync('nvidia-smi', ['-L'], { stdio: 'ignore', timeout: 5000 });
    return 'vulkan';
  } catch {
    return 'swiftshader';
  }
}

export async function launch(options) {
  const pw = loadPlaywright(options.root);
  if (!pw) throw new Error('playwright-core is not installed. Install it in the game (npm i -D playwright-core) or globally; no browser download is needed when Chrome is already on the machine');
  const chrome = findChrome(options.chrome);
  if (!chrome) throw new Error('Chrome was not found. Set KILN_CHROME to the browser binary or pass --chrome <path>');
  const gpu = options.gpu ?? defaultGpuMode();
  const headed = !!options.headed;
  const args = [
    ...(headed ? [] : ['--headless=new']),
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-dev-shm-usage',
    '--hide-scrollbars',
    '--mute-audio',
    '--autoplay-policy=no-user-gesture-required',
    // Captures must not be throttled when the window is not in front.
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
    `--window-size=${options.width},${options.height}`,
    ...gpuArgs(gpu),
    ...(options.args ?? []),
  ];
  // The library's own headless flag selects the old headless mode without a GPU; the new mode
  // is asked for through the arguments instead.
  const browser = await pw.chromium.launch({ executablePath: chrome, headless: false, ignoreDefaultArgs: ['--disable-gpu', '--headless'], args });
  const context = await browser.newContext({ viewport: { width: options.width, height: options.height }, deviceScaleFactor: options.scale ?? 1 });
  const page = await context.newPage();
  return { browser, context, page, chrome, gpu, playwright: pw.from };
}
