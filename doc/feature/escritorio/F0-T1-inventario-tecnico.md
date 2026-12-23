# F0-T1 — Inventario técnico real (desktop packaging)

Fecha: 2026-12-23  
Agentes: `arquitecto` + `backend` (solo lectura)  
Estado: Completado

## 1) Next.js / build / standalone
- `next.config.ts`: `output: "standalone"`, `serverExternalPackages: ["@whiskeysockets/baileys"]`, `cacheComponents: true`, `experimental.serverActions.bodySizeLimit: "50mb"`, turbopack rule para CSS.
- Scripts (`package.json`): `dev/build/start/lint/test/typecheck`, `package:windows` = `npm run build && node scripts/package-windows-standalone.mjs`, `whatsapp:login`, `db:*` (`--schema=src/db/schema.prisma`).
- Build local genera `.next/standalone/` (incluye `server.js` y `.env` dentro de standalone) y `.next/static/`.

## 2) Empaquetado Windows actual (no Electron)
- `scripts/package-windows-standalone.mjs`:
  - requiere `.next/standalone` y `.next/static`;
  - copia standalone + static + `public` a `dist/windows-standalone/`;
  - crea `public/uploads/lessons`;
  - copia `.env.example` y `src/db/schema.prisma` + `src/db/migrations` a `dist/.../db/`;
  - genera `start.cmd` (`PORT=3000`, `NODE_ENV=production`, `HOSTNAME=0.0.0.0`, `node server.js`) y `README-WINDOWS.txt`.
- Limitaciones: no bundla Node, no instalador NSIS, no migraciones automáticas, no `userData`, no single-instance/healthcheck/cierre ordenado.

## 3) Config/env
- `src/infrastructure/config/env.ts` (server-only, singleton): requiere `DATABASE_URL`, `CRON_SECRET`; `WHATSAPP_PROVIDER=local|meta|baileys` (default local); `WHATSAPP_BAILEYS_AUTH_DIR` default `.data/whatsapp-baileys-auth`; valida Meta vars cuando `provider=meta`.
- `.env.example` documenta DB/provider/cron/baileys/meta/`APP_BASE_URL`.
- Falta en contrato central: `APP_BASE_URL`, `PORT`, `HOST`, `DISABLE_INTERNAL_CRON`, dirs de datos/uploads/logs, modo desktop.

## 4) Prisma / SQLite / migraciones
- `src/db/schema.prisma`: SQLite, `url = env("DATABASE_URL")`, modelos User/Course/Lesson/Enrollment/LessonDelivery + constraints únicos (idempotencia).
- Migración actual: `src/db/migrations/20261220225458_init/migration.sql` (+ lock sqlite).
- `src/db/client.ts`: `new PrismaClient()` singleton (global en no-prod); no override de datasource/ruta runtime.
- DB local: `file:./dev.db` (existe `src/db/dev.db`). No hay bootstrap de migraciones en runtime.

## 5) Baileys / WhatsApp
- `src/adapters/whatsapp/baileys-adapter.ts`: auth multi-file en `resolve(config.authDir)` (`mkdir 0700`), socket Baileys con reconnect, QR/status en memoria, `connect/disconnect/startConnect`, read receipts -> handler.
- Envío media local: lee desde `process.cwd()/public/uploads/lessons/<basename>` (anti path traversal) cuando URL es `/uploads/lessons/*`.
- API admin: `src/app/api/whatsapp/baileys/{status,connect,test-send}/route.ts` (auth por secreto fuera dev; dev permite).
- Script login: `scripts/whatsapp-login.ts`.

## 6) Cron / scheduler / endpoint
- `src/instrumentation.ts`: inicia scheduler solo en `NEXT_RUNTIME=nodejs`.
- `src/infrastructure/scheduler/daily-lessons.scheduler.ts`: `node-cron * * * * *`, guard global, deshabilitado en test; POST a `${APP_BASE_URL|http://127.0.0.1:${PORT||3000}}/api/cron/daily-lessons` con `{dueNow:true,catchUp:true}` y Bearer `CRON_SECRET`; lee env directo.
- `src/app/api/cron/daily-lessons/route.ts`: auth por secreto (timing-safe), valida input, ejecuta `runDailyLessonsCron.execute({scheduledForDate,dueNow,catchUp})`.
- No hay stop del scheduler ni hook de shutdown.

## 7) Uploads / archivos
- Escritura: `src/app/(admin)/courses/[courseId]/lessons/actions.ts` guarda en `process.cwd()/public/uploads/lessons` y retorna `/uploads/lessons/<file>`.
- Lectura: no hay API de media; depende de static serving de `public/`.
- Reemplazo/eliminación de lección no borra archivo viejo.

## 8) Composición / límites (arquitectura)
- Composition root único: `src/infrastructure/container.ts` (`getContainer/createContainer` singleton). Único lugar que cablea adaptadores Prisma/WhatsApp y use cases.
- UI/API/actions consumen `getContainer().useCases...` (dirección hexagonal respetada).
- `container` registra read-receipt handler para Baileys (side-effect de lifecycle en proceso).
- Singletons en memoria: env, container, Prisma client.

## 9) Riesgos/gaps para desktop (priorizados)
1. **Alto — Rutas hardcodeadas a `cwd/public`**: uploads y lectura local Baileys romperán en paquete/dir read-only.
2. **Alto — DB no portable/migración no automática**: SQLite fijo por env relativo; sin bootstrap de migraciones en arranque.
3. **Alto — Scheduler acoplado a env/HTTP local sin lifecycle**: puerto dinámico/stop/disable no resueltos.
4. **Alto — Sin shutdown ordenado**: cron/Baileys/Prisma sin hook de cierre.
5. **Medio — Packaging no desktop**: falta Electron/instalador/Node embebido/Prisma engine Windows.
6. **Medio — Secreto en artefacto**: `.next/standalone/.env` puede terminar en dist.
7. **Medio — Media local vs Meta**: URLs locales no públicas.
8. **Bajo — Config desktop incompleta**: faltan knobs de runtime/rutas.

## 10) Implicación para F1+
- F1 debe aislar rutas de datos (DB/uploads/auth/logs) con defaults web-safe.
- F2 debe introducir Electron main/preload con lifecycle y puerto controlado.
- F3 debe mover DB a userData + migración segura al inicio.
- F4 debe endurecer scheduler/Baileys/endpoints locales.
- F5 debe empaquetar con electron-builder (Linux predictivo, luego Windows).
