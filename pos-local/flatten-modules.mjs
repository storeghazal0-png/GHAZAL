// Converts the pnpm-style node_modules of `.next/standalone` into a plain,
// symlink-free tree that survives zipping and runs from any folder.
//
// On Windows + pnpm, Next's standalone output keeps top-level symlinks that
// point back into the source checkout, and each package's dependencies are
// sibling links inside `.pnpm/<entry>/node_modules`. We rebuild Node's normal
// resolution layout: one version of each package at the top level (the one the
// app itself links to), other versions nested under the package needing them.

import fs from 'node:fs';
import path from 'node:path';

const ENTRY_RE = /[\\/]\.pnpm[\\/]([^\\/]+)[\\/]node_modules[\\/]/;

function listPackages(nmDir) {
  const out = [];
  if (!fs.existsSync(nmDir)) return out;
  for (const name of fs.readdirSync(nmDir)) {
    const p = path.join(nmDir, name);
    if (name.startsWith('@')) {
      for (const sub of fs.readdirSync(p)) out.push({ name: `${name}/${sub}`, p: path.join(p, sub) });
    } else {
      out.push({ name, p });
    }
  }
  return out;
}

function entryMainName(entry) {
  const at = entry.indexOf('@', 1);
  return (at > 0 ? entry.slice(0, at) : entry).replace('+', '/');
}

function linkEntry(p) {
  try {
    const real = fs.realpathSync(p);
    const m = real.match(ENTRY_RE);
    return m ? m[1] : null;
  } catch { return null; }
}

/**
 * Next creates `.next/node_modules/<pkg>-<hash>` aliases (symlinks into the
 * source checkout) for serverExternalPackages. Copying them would load a
 * second instance of e.g. `pg`, which breaks `instanceof` checks (Prisma's
 * adapter then ignores the configured Pool and dials localhost:5432).
 * Replace each alias with a forwarding module to the single flat copy.
 */
export function shimNextExternalAliases(aliasDir, log = () => {}) {
  if (!fs.existsSync(aliasDir)) return;
  const aliases = [];
  for (const name of fs.readdirSync(aliasDir)) {
    if (name.startsWith('@')) {
      for (const sub of fs.readdirSync(path.join(aliasDir, name))) aliases.push(`${name}/${sub}`);
    } else aliases.push(name);
  }
  for (const alias of aliases) {
    const m = alias.match(/^(.*)-[0-9a-f]{16}$/);
    if (!m) continue;
    const target = m[1];
    const dir = path.join(aliasDir, alias);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({
      name: alias, version: '0.0.0',
      main: './index.js',
      exports: { '.': { import: './index.mjs', require: './index.js' }, './*': './*' },
    }, null, 2));
    fs.writeFileSync(path.join(dir, 'index.js'), `module.exports = require(${JSON.stringify(target)});\n`);
    fs.writeFileSync(path.join(dir, 'index.mjs'),
      `import * as m from ${JSON.stringify(target)};\nexport * from ${JSON.stringify(target)};\nexport default (m.default ?? m);\n`);
    log(`  alias ${alias} -> ${target}`);
  }
}

export function flattenStandaloneModules(standaloneNm, destNm, log = () => {}) {
  const store = path.join(standaloneNm, '.pnpm');
  const entries = fs.existsSync(store) ? fs.readdirSync(store) : [];

  // entry -> { main, mainDir, deps: [{ name, entry|null, dir }] }
  const info = new Map();
  for (const entry of entries) {
    const nm = path.join(store, entry, 'node_modules');
    const main = entryMainName(entry);
    const rec = { main, mainDir: null, deps: [] };
    for (const { name, p } of listPackages(nm)) {
      const isLink = fs.lstatSync(p).isSymbolicLink();
      if (name === main && !isLink) { rec.mainDir = p; continue; }
      if (isLink) rec.deps.push({ name, entry: linkEntry(p), dir: null });
      else rec.deps.push({ name, entry: null, dir: p });
    }
    info.set(entry, rec);
  }

  const dirOf = (dep) => {
    if (dep.dir) return dep.dir;
    const target = dep.entry && info.get(dep.entry);
    if (target?.mainDir && target.main === dep.name) return target.mainDir;
    return null;
  };

  // Top-level winners: what the app links to directly, then first seen.
  const winner = new Map(); // name -> entry key
  for (const { name, p } of listPackages(standaloneNm)) {
    if (name === '.pnpm') continue;
    const e = linkEntry(p);
    if (e) winner.set(name, e);
  }
  for (const [entry, rec] of info) if (rec.mainDir && !winner.has(rec.main)) winner.set(rec.main, entry);

  fs.mkdirSync(destNm, { recursive: true });
  const copyDir = (src, dest) => {
    if (fs.existsSync(dest)) return false;
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.cpSync(src, dest, { recursive: true, dereference: true });
    return true;
  };

  // Place a package and, recursively, any dependency whose version differs
  // from what normal resolution would find above it.
  const place = (entry, destPkgDir, visible, depth) => {
    const rec = info.get(entry);
    if (!rec?.mainDir) return;
    copyDir(rec.mainDir, destPkgDir);
    if (depth > 6) return;
    for (const dep of rec.deps) {
      const src = dirOf(dep);
      if (!src) continue;
      if (dep.name === '.prisma') { copyDir(src, path.join(destNm, '.prisma')); continue; }
      const want = dep.entry || `${entry}::${dep.name}`;
      if (visible.get(dep.name) === want) continue;
      if (!visible.has(dep.name) && depth === 0 && !winner.has(dep.name)) {
        // not provided anywhere at the top: hoist it
        copyDir(src, path.join(destNm, dep.name));
        winner.set(dep.name, want);
        continue;
      }
      const nestedDir = path.join(destPkgDir, 'node_modules', dep.name);
      log(`  nested ${dep.name} (${want}) under ${path.relative(destNm, destPkgDir)}`);
      const nextVisible = new Map(visible).set(dep.name, want);
      if (dep.entry && info.get(dep.entry)?.mainDir) place(dep.entry, nestedDir, nextVisible, depth + 1);
      else copyDir(src, nestedDir);
    }
  };

  const visibleTop = new Map(winner);
  for (const [name, entry] of winner) {
    if (!info.get(entry)?.mainDir) continue;
    place(entry, path.join(destNm, name), visibleTop, 0);
  }
  log(`  flattened ${winner.size} packages into ${destNm}`);
}
