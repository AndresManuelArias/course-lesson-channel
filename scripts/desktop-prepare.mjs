import { cpSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const standalone = path.join(root, ".next", "standalone");
const staticSrc = path.join(root, ".next", "static");
const staticDst = path.join(standalone, ".next", "static");
const publicSrc = path.join(root, "public");
const publicDst = path.join(standalone, "public");

if (!existsSync(standalone) || !existsSync(staticSrc)) {
  console.log("[desktop:prepare] Building Next standalone...");
  const r = spawnSync("npm", ["run", "build"], { cwd: root, stdio: "inherit", shell: true });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

if (!existsSync(standalone)) throw new Error("Missing .next/standalone after build");
if (!existsSync(staticSrc)) throw new Error("Missing .next/static after build");

mkdirSync(path.join(standalone, ".next"), { recursive: true });
cpSync(staticSrc, staticDst, { recursive: true, force: true });
if (existsSync(publicSrc)) cpSync(publicSrc, publicDst, { recursive: true, force: true });
mkdirSync(path.join(publicDst, "uploads", "lessons"), { recursive: true });

console.log("[desktop:prepare] Standalone listo para desktop.");
