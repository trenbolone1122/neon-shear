// Creating a new game from the template, and updating the engine inside an existing game.
//
// A game carries its engine with it: the engine is packed into vendor/ as one archive and the
// game depends on that file. The game folder is then complete on its own, which is what
// copying it to another machine, pushing it to its own repository and building it there need.

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readJson, walk, writeJson } from './files.mjs';

export const ENGINE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export function engineInfo() {
  const pkg = readJson(path.join(ENGINE_ROOT, 'package.json'));
  return { name: pkg.name, version: pkg.version, root: ENGINE_ROOT, peer: pkg.peerDependencies ?? {} };
}

/** Packs the engine into `destDir` and returns the archive's file name. */
export function packEngine(destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  const info = engineInfo();
  // An engine that was itself installed from an archive has no sources to build; it is packed as it is.
  const hasSource = fs.existsSync(path.join(ENGINE_ROOT, 'src')) && fs.existsSync(path.join(ENGINE_ROOT, 'node_modules', 'typescript'));
  if (hasSource) execFileSync('npm', ['run', 'build', '--silent'], { cwd: ENGINE_ROOT, stdio: ['ignore', 'ignore', 'inherit'] });
  if (!fs.existsSync(path.join(ENGINE_ROOT, 'dist', 'index.js'))) throw new Error('the engine has no dist folder: run "npm install" and "npm run build" in the engine first');
  const out = execFileSync('npm', ['pack', '--silent', '--ignore-scripts', '--pack-destination', destDir], { cwd: ENGINE_ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
  const file = out.trim().split('\n').pop().trim();
  for (const old of fs.readdirSync(destDir)) if (old.startsWith(`${info.name}-`) && old.endsWith('.tgz') && old !== file) fs.unlinkSync(path.join(destDir, old));
  return file;
}

const TEXT = /\.(?:[cm]?[jt]s|json|html|md|css|txt|gitignore)$|(?:^|\/)\.gitignore$/;

export function createGame(targetDir, options = {}) {
  const dir = path.resolve(targetDir);
  const slug = path.basename(dir).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
  if (!slug) throw new Error(`"${targetDir}" does not make a usable package name`);
  const title = options.title || slug.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  if (fs.existsSync(dir) && fs.readdirSync(dir).length && !options.force) throw new Error(`${dir} exists and is not empty (pass --force to write into it)`);
  const template = path.join(ENGINE_ROOT, 'templates', options.template ?? 'game');
  if (!fs.existsSync(template)) throw new Error(`no template named "${options.template}"`);
  const info = engineInfo();
  const written = [];
  for (const rel of walk(template, { skip: ['node_modules', 'dist', 'out'] })) {
    // npm leaves .gitignore out of packages, so the template stores it under another name.
    const outRel = rel === 'gitignore' ? '.gitignore' : rel;
    const dest = path.join(dir, outRel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    if (TEXT.test(rel) || rel === 'gitignore') {
      const text = fs.readFileSync(path.join(template, rel), 'utf8').replaceAll('__GAME_SLUG__', slug).replaceAll('__GAME_TITLE__', title);
      fs.writeFileSync(dest, text);
    } else fs.copyFileSync(path.join(template, rel), dest);
    written.push(outRel);
  }
  const pkgPath = path.join(dir, 'package.json');
  const pkg = readJson(pkgPath);
  pkg.name = slug;
  let engine;
  if (options.link) engine = `file:${path.relative(dir, ENGINE_ROOT) || '.'}`;
  else engine = `file:vendor/${packEngine(path.join(dir, 'vendor'))}`;
  pkg.dependencies = { ...(pkg.dependencies ?? {}), [info.name]: engine };
  writeJson(pkgPath, pkg);
  if (options.install) execFileSync('npm', ['install', '--no-audit', '--no-fund'], { cwd: dir, stdio: ['ignore', 'ignore', 'inherit'] });
  return { ok: true, dir, name: slug, title, engine, files: written.length, installed: !!options.install, next: [`cd ${path.relative(process.cwd(), dir) || '.'}`, ...(options.install ? [] : ['npm install']), 'npx kiln dev', 'npx kiln check'] };
}

/** Replaces the engine archive inside a game with the current engine. */
export function upgradeGame(root, options = {}) {
  const info = engineInfo();
  const pkgPath = path.join(root, 'package.json');
  const pkg = readJson(pkgPath);
  const before = pkg.dependencies?.[info.name];
  if (!before) throw new Error(`${pkgPath} does not depend on ${info.name}`);
  if (!before.startsWith('file:vendor/')) return { ok: true, changed: false, engine: before, note: 'the game links to an engine folder; nothing to replace' };
  if (path.resolve(root, 'node_modules', info.name) === ENGINE_ROOT || ENGINE_ROOT.startsWith(path.resolve(root) + path.sep)) throw new Error('this kiln is the copy installed inside the game. Run the kiln of a newer engine checkout: node <engine>/cli/kiln.mjs upgrade');
  const file = packEngine(path.join(root, 'vendor'));
  pkg.dependencies[info.name] = `file:vendor/${file}`;
  writeJson(pkgPath, pkg);
  if (options.install) execFileSync('npm', ['install', '--no-audit', '--no-fund'], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
  return { ok: true, changed: true, before, engine: pkg.dependencies[info.name], version: info.version, installed: !!options.install };
}
