const { execSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

function ensureDir(p) { fs.mkdirSync(p, { recursive: true }); }
function exists(p) { try { fs.lstatSync(p); return true; } catch { return false; } }

function copyMissing(fromDir, toDir) {
  if (!fs.existsSync(fromDir)) return;
  for (const name of fs.readdirSync(fromDir)) {
    const src = path.join(fromDir, name);
    const dst = path.join(toDir, name);
    if (name.startsWith('@')) {
      ensureDir(dst);
      for (const sub of fs.readdirSync(src)) {
        const s2 = path.join(src, sub);
        const d2 = path.join(dst, sub);
        if (!exists(d2)) {
          fs.cpSync(s2, d2, { recursive: true, dereference: true });
          console.log('[afterPack] restored', `${name}/${sub}`);
        }
      }
    } else {
      if (!exists(dst)) {
        fs.cpSync(src, dst, { recursive: true, dereference: true });
        console.log('[afterPack] restored', name);
      }
    }
  }
}

exports.default = async function afterPack(context) {
  const src = path.join(context.packager.projectDir, '.next', 'standalone-pack');
  const dest = path.join(context.appOutDir, 'resources', 'app-server');
  fs.rmSync(dest, { recursive: true, force: true });
  ensureDir(path.dirname(dest));
  execSync(`cp -rL "${src}" "${dest}"`, { stdio: 'inherit' });

  const top = path.join(dest, 'node_modules');
  const pnpmStore = path.join(top, '.pnpm', 'node_modules');
  // Restore hoisted deps that pnpm keeps under .pnpm/node_modules.
  copyMissing(pnpmStore, top);

  console.log('[afterPack] copied standalone-pack to', dest);
};
