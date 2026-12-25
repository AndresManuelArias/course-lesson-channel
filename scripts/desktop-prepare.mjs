import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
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

console.log("[desktop:prepare] Standalone listo para desktop.");
