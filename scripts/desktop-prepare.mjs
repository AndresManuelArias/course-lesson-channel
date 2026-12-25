import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const args = new Set(process.argv.slice(2));
const forceBuild = args.has("--build") || args.has("--force-build");
const skipBuild = args.has("--skip-build");

const standalone = path.join(root, ".next", "standalone");
const staticSrc = path.join(root, ".next", "static");
const staticDst = path.join(standalone, ".next", "static");
const publicSrc = path.join(root, "public");
const publicDst = path.join(standalone, "public");

if (forceBuild) {
  console.log("[desktop:prepare] Build forzado de Next...");
  const pm = process.env.npm_execpath?.includes("pnpm") ? "pnpm" : (existsSync(path.join(root,"pnpm-lock.yaml")) ? "pnpm" : "npm");
  const r = spawnSync(pm, ["run", "build"], { cwd: root, stdio: "inherit", shell: true });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

if ((!existsSync(standalone) || !existsSync(staticSrc)) && !skipBuild) {
  console.log("[desktop:prepare] Building Next standalone...");
  const pm = process.env.npm_execpath?.includes("pnpm") ? "pnpm" : (existsSync(path.join(root,"pnpm-lock.yaml")) ? "pnpm" : "npm");
  const r = spawnSync(pm, ["run", "build"], { cwd: root, stdio: "inherit", shell: true });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

if (!existsSync(standalone)) throw new Error("Missing .next/standalone after build");
if (!existsSync(staticSrc)) throw new Error("Missing .next/static after build");

mkdirSync(path.join(standalone, ".next"), { recursive: true });
rmSync(staticDst, { recursive: true, force: true });
cpSync(staticSrc, staticDst, { recursive: true, force: true });
if (existsSync(publicSrc)) {
  rmSync(publicDst, { recursive: true, force: true });
  cpSync(publicSrc, publicDst, { recursive: true, force: true });
}
mkdirSync(path.join(publicDst, "uploads", "lessons"), { recursive: true });

function ensurePrismaClient(base) {
  const topPrisma = path.join(base, "node_modules", ".prisma", "client");
  if (existsSync(path.join(topPrisma, "default.js"))) return;
  const pnpmDir = path.join(base, "node_modules", ".pnpm");
  if (!existsSync(pnpmDir)) return;
  // find generated .prisma/client inside pnpm store
  const stack = [pnpmDir];
  while (stack.length) {
    const dir = stack.pop();
    for (const ent of (readdirSync(dir, { withFileTypes: true }))) {
      const p = path.join(dir, ent.name);
      if (!ent.isDirectory()) continue;
      if (p.endsWith(path.join("node_modules", ".prisma", "client")) && existsSync(path.join(p, "default.js"))) {
        mkdirSync(path.dirname(topPrisma), { recursive: true });
        cpSync(p, topPrisma, { recursive: true, dereference: true });
        console.log("[desktop:prepare] Prisma client copiado a top-level node_modules/.prisma/client");
        return;
      }
      if (ent.name === "node_modules" || dir.includes(".pnpm")) stack.push(p);
    }
  }
}

// Need fs for readdirSync in ensurePrismaClient? we imported only specific fns
ensurePrismaClient(standalone);

// Staging copy for electron-builder (dereference pnpm symlinks).
const packSrc = standalone;
const packDst = path.join(root, ".next", "standalone-pack");
rmSync(packDst, { recursive: true, force: true });
cpSync(packSrc, packDst, { recursive: true, force: true, dereference: true });
console.log("[desktop:prepare] Standalone pack listo para empaquetado.");

console.log("[desktop:prepare] Standalone listo para desktop.");
