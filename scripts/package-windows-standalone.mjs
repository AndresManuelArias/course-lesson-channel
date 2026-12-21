import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const standaloneDir = path.join(root, '.next', 'standalone');
const staticSrc = path.join(root, '.next', 'static');
const staticDest = path.join(standaloneDir, '.next', 'static');
const publicSrc = path.join(root, 'public');
const publicDest = path.join(standaloneDir, 'public');
const distDir = path.join(root, 'dist', 'windows-standalone');

function copyDir(src, dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(src, dest, { recursive: true, force: true });
}

if (!fs.existsSync(standaloneDir)) {
  console.error('Missing .next/standalone. Run `npm run build` first.');
  process.exit(1);
}
if (!fs.existsSync(staticSrc)) {
  console.error('Missing .next/static. Run `npm run build` first.');
  process.exit(1);
}

fs.rmSync(distDir, { recursive: true, force: true });
copyDir(standaloneDir, distDir);
copyDir(staticSrc, path.join(distDir, '.next', 'static'));
if (fs.existsSync(publicSrc)) copyDir(publicSrc, path.join(distDir, 'public'));

// Ensure uploads dir exists in packaged app
fs.mkdirSync(path.join(distDir, 'public', 'uploads', 'lessons'), { recursive: true });

// Copy .env.example as reference (do not copy real .env)
const envExample = path.join(root, '.env.example');
if (fs.existsSync(envExample)) fs.copyFileSync(envExample, path.join(distDir, '.env.example'));

// Copy prisma schema/migrations for operational reference
const schema = path.join(root, 'src', 'db', 'schema.prisma');
const migrations = path.join(root, 'src', 'db', 'migrations');
if (fs.existsSync(schema)) {
  fs.mkdirSync(path.join(distDir, 'db'), { recursive: true });
  fs.copyFileSync(schema, path.join(distDir, 'db', 'schema.prisma'));
}
if (fs.existsSync(migrations)) copyDir(migrations, path.join(distDir, 'db', 'migrations'));

const startCmd = `@echo off
setlocal
cd /d %~dp0
if "%PORT%"=="" set PORT=3000
if "%NODE_ENV%"=="" set NODE_ENV=production
if "%HOSTNAME%"=="" set HOSTNAME=0.0.0.0
echo Starting Holy Course Bible on http://127.0.0.1:%PORT%
node server.js
`;
fs.writeFileSync(path.join(distDir, 'start.cmd'), startCmd, 'utf8');

const readme = `# Windows standalone package

1. Install Node.js 20+ on Windows (or place a portable node.exe in this folder).
2. Copy your .env into this folder (based on .env.example).
3. Ensure DATABASE_URL points to a writable SQLite path (e.g. file:./dev.db).
4. Run migrations from project source (recommended) or copy a prepared dev.db.
5. Start the app:
   - double click start.cmd
   - or: set PORT=3000 && node server.js

The app must keep running for the internal node-cron scheduler to work.
For production-like Windows service use NSSM.
`;
fs.writeFileSync(path.join(distDir, 'README-WINDOWS.txt'), readme, 'utf8');

console.log('Windows standalone package created at:', distDir);
