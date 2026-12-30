# Holy Course Bible

Aplicación Next.js para entregar lecciones diarias de cursos por WhatsApp. Soporta modo local (simulador), Meta WhatsApp Cloud API y Baileys (dispositivo vinculado).

## Stack y estructura

- **Next.js 16** (App Router) + TypeScript.
- **Persistencia:** Prisma + SQLite en desarrollo (`src/db/schema.prisma`, `src/db/dev.db`, migraciones en `src/db/migrations/`).
- **Config/env:** contrato validado en `src/infrastructure/config/env.ts` (server-only). Plantilla: `.env.example`.
- **Arquitectura:** dominio/casos de uso desacoplados de framework; handlers HTTP delgados.

## Requisitos

- Node.js + pnpm.
- SQLite (opcional para inspección manual con `sqlite3`).

## Inicio rápido (usuario final)

Usa estos scripts para instalar y ejecutar la app sin hacerlo manualmente.

### Linux/macOS

```bash
chmod +x setup.sh start-app.sh
./setup.sh      # 1) instala NVM/Node/pnpm (si faltan), dependencias, .env y DB
./start-app.sh  # 2) inicia la app y abre el navegador
```

### Windows (PowerShell/CMD)

```powershell
.\setup.cmd     # 1) instala Node/pnpm (si faltan), dependencias, .env y DB
.\start-app.cmd # 2) inicia la app y abre el navegador
```

> Orden recomendado: primero `setup`, luego `start-app`.

## Setup local (manual)

```bash
pnpm install
cp .env.example .env
pnpm run db:generate
pnpm run db:migrate
pnpm run dev
```

La app queda en [http://localhost:3000](http://localhost:3000).

### Reinstalar dependencias (pnpm)

Si `node_modules` quedó dañado (por ejemplo por un fallo de disco), reinstala con:

```bash
rm -rf node_modules
pnpm install --allow-build=@prisma/client --allow-build=@prisma/engines --allow-build=@whiskeysockets/baileys --allow-build=esbuild --allow-build=prisma --allow-build=protobufjs --allow-build=electron
```

Si pnpm ya instaló pero bloqueó scripts de build, ejecuta también:

```bash
pnpm exec prisma generate --schema=src/db/schema.prisma
node node_modules/electron/install.js
```

## Variables de entorno

Definir en `.env` (local) o en la plataforma de despliegue. No commitear secretos.

| Variable | Requerida | Descripción |
|---|---|---|
| `DATABASE_URL` | sí | Conexión ORM. Dev SQLite: `file:./dev.db`. En prod usar PostgreSQL. |
| `WHATSAPP_PROVIDER` | sí | `local` (simulador), `meta` (Cloud API) o `baileys` (dispositivo vinculado). Default: `local`. |
| `CRON_SECRET` | sí | Secreto compartido para proteger el cron y endpoints administrativos/simulador en entornos no locales. |
| `APP_BASE_URL` | no | Base URL usada por el scheduler interno para llamar al cron. Default local: `http://127.0.0.1:$PORT` (o `:3000`). |
| `WHATSAPP_BAILEYS_AUTH_DIR` | solo `baileys` | Directorio de sesión Baileys. Default: `.data/whatsapp-baileys-auth`. Mantener en storage persistente; no commitear. |
| `WHATSAPP_META_ACCESS_TOKEN` | solo `meta` | Token de WhatsApp Cloud API. |
| `WHATSAPP_META_PHONE_NUMBER_ID` | solo `meta` | Phone number ID de Meta. |
| `WHATSAPP_META_API_VERSION` | solo `meta` | Versión Graph API (default `v20.0`). |
| `WHATSAPP_META_VERIFY_TOKEN` | solo `meta` | Token para verificación del webhook (GET challenge). |
| `WHATSAPP_META_APP_SECRET` | recomendado `meta` | Secreto para validar firma `X-Hub-Signature-256` del webhook. |

## Base de datos y migraciones

- Schema Prisma: `src/db/schema.prisma`.
- DB local (SQLite): `src/db/dev.db`.

Comandos:

```bash
pnpm run db:generate          # genera Prisma Client
pnpm run db:migrate           # crea/aplica migración en desarrollo
pnpm run db:migrate:deploy    # aplica migraciones existentes (deploy/prod)
pnpm run db:studio            # abre Prisma Studio
```

Inspección manual con SQLite:

```bash
sqlite3 src/db/dev.db
# .tables
# SELECT * FROM users;
```

## Ejecución y verificación

```bash
pnpm run dev          # servidor de desarrollo
pnpm run build        # build de producción
pnpm run start        # sirve build de producción
pnpm run lint         # ESLint
pnpm run test         # Vitest
pnpm run typecheck    # TypeScript (tsc --noEmit)
```

## API Docs (Swagger / OpenAPI)

- Swagger UI: [http://localhost:3000/api-docs](http://localhost:3000/api-docs)
- OpenAPI JSON: [http://localhost:3000/api/openapi](http://localhost:3000/api/openapi)

### Endpoints API (ejemplo)

- `GET /api/courses` — lista cursos (`ListCoursesUseCase`).
- `POST /api/courses` — crea un curso (`CreateCourseUseCase`). Body JSON: `{ "title": "...", "description": "...", "send_time_local": "07:00", "is_published": false }`.
- `POST /api/courses/:courseId/lessons` — agrega una lección al curso (`CreateLessonUseCase`). Acepta `multipart/form-data` (recomendado para subir archivo) o JSON.

Ejemplo con archivo (form-data):
```bash
curl -X POST http://localhost:3000/api/courses/<COURSE_ID>/lessons \
  -F "order_index=1" \
  -F "title=Lección 1" \
  -F "content_type=audio" \
  -F "caption=Intro" \
  -F "file=@/ruta/al/audio.mp3"
```

Ejemplo JSON (sin archivo / link):
```bash
curl -X POST http://localhost:3000/api/courses/<COURSE_ID>/lessons \
  -H "Content-Type: application/json" \
  -d '{"order_index":1,"title":"Lección 1","content_type":"link","external_url":"https://...","caption":"Intro"}'
```

## Cron de lecciones diarias

### Endpoint

`GET|POST /api/cron/daily-lessons` (`src/app/api/cron/daily-lessons/route.ts`).

- **Auth:** requiere `Authorization: Bearer <CRON_SECRET>` o header `x-cron-secret`.
- **Body/query:**
  - `scheduledForDate` / `date`: `YYYY-MM-DD` (día calendario UTC). Si no se envía en modo manual, usa el día UTC actual.
  - `dueNow`: `true`/`1` para procesar solo inscripciones cuyo `course.send_time_local` coincide con la hora local actual (minuto) del `user.timezone`.
- **Respuesta:** resumen `{ processed, sent, skipped, completed, failed, results[] }`.

Ejemplos manuales:

```bash
# Modo manual (fecha explícita)
curl -X POST http://localhost:3000/api/cron/daily-lessons \
  -H "Authorization: Bearer $CRON_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"scheduledForDate":"2026-12-21"}'

# Modo "due now" (evalúa timezone del usuario + send_time_local del curso)
curl -X POST http://localhost:3000/api/cron/daily-lessons \
  -H "Authorization: Bearer $CRON_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"dueNow":true}'
```

### Scheduler interno (node-cron)

- `src/instrumentation.ts` inicia el scheduler en runtime `nodejs`.
- `src/infrastructure/scheduler/daily-lessons.scheduler.ts` programa un tick **cada minuto** (`* * * * *`).
- Cada tick hace `POST ${APP_BASE_URL}/api/cron/daily-lessons` con body `{"dueNow":true}` y `Authorization: Bearer $CRON_SECRET`.
- Protecciones operativas: no se inicia en `NODE_ENV=test`; evita doble inicio con guard global; si falta `CRON_SECRET`, omite el tick con error en logs.
- Para despliegues serverless/externos, se puede invocar el endpoint por un cron externo con el mismo contrato.

### Comportamiento del caso de uso

`RunDailyLessonsCronUseCase` procesa inscripciones activas elegibles:

1. Obtiene la lección objetivo según `enrollment.current_order_index`; si no existe, marca la inscripción como `COMPLETED`.
2. **Read-gate:** si `target_order > 1`, la entrega anterior debe existir y tener `viewed_at`; si no, omite.
3. **Idempotencia:** reclama atómicamente el envío por `(enrollment, lesson, scheduled_for_date)` antes de enviar por WhatsApp; si ya fue enviado/está en vuelo, omite de forma segura.
4. Envía por `WhatsAppPort`; al confirmar persiste entrega como `SENT` (`sent_at`, `provider_message_id`) y actualiza `last_sent_at`/avance de `current_order_index`.
5. En `dueNow`, calcula fecha/hora local por usuario (`timezone`) y compara contra `course.send_time_local`; usuarios/zonas inválidas o no elegibles se omiten.

## WhatsApp: proveedores y simulación

### Local (`WHATSAPP_PROVIDER=local`)

- No realiza llamadas reales a WhatsApp.
- Útil para desarrollo/pruebas end-to-end con el mismo flujo de entregas.

### Meta Cloud API (`WHATSAPP_PROVIDER=meta`)

- Configurar variables `WHATSAPP_META_*`.
- Webhook: `GET/POST /api/whatsapp/events`.
  - `GET`: verificación de Meta (`hub.mode`, `hub.verify_token`, `hub.challenge`).
  - `POST`: recibe estados; normaliza eventos `read` y marca la entrega como leída (idempotente). Valida firma `X-Hub-Signature-256` cuando hay `WHATSAPP_META_APP_SECRET`.

### Baileys (`WHATSAPP_PROVIDER=baileys`)

- Configurar `WHATSAPP_BAILEYS_AUTH_DIR`.
- Vincular dispositivo (QR por terminal):

```bash
pnpm run whatsapp:login
```

- Luego iniciar la app (`pnpm run dev`). La sesión queda en `WHATSAPP_BAILEYS_AUTH_DIR`.
- Panel admin: [http://localhost:3000/whatsapp](http://localhost:3000/whatsapp) (estado/conexión/prueba de envío).
- Endpoints admin Baileys: `/api/whatsapp/baileys/status`, `/api/whatsapp/baileys/connect`, `/api/whatsapp/baileys/test-send`.
  - En desarrollo se permiten sin secreto para uso local.
  - Fuera de desarrollo requieren secreto (`Authorization: Bearer <CRON_SECRET>` o `x-cron-secret`/`x-admin-secret`).
- Nota operativa: Baileys usa WhatsApp Web (no API oficial Meta). Usar solo con consentimiento y una sola instancia por sesión.

## Simulador / marcado de lectura

- `POST /api/simulator/read`: marca una entrega como leída.
  - Input: `{"deliveryId":"..."}` (JSON) o `?deliveryId=...`.
  - Con `WHATSAPP_PROVIDER=local` no requiere secreto.
  - Con otros providers requiere secreto (`Authorization: Bearer <CRON_SECRET>`, `x-simulator-secret` o `x-cron-secret`).
- `POST /api/whatsapp/events` también acepta payloads locales/simulador (`deliveryId` / `providerMessageId`) y los procesa de forma idempotente (payloads locales no-Meta requieren auth cuando el provider no es `local`).

Ejemplo:

```bash
curl -X POST http://localhost:3000/api/simulator/read \
  -H "Content-Type: application/json" \
  -d '{"deliveryId":"<DELIVERY_ID>"}'
```

## Flujo E2E local (sugerido)

1. Configurar `.env` con `WHATSAPP_PROVIDER=local` y `CRON_SECRET`.
2. Levantar app: `pnpm run dev`.
3. Crear usuario, curso y lección (panel/API) e inscribir usuario.
4. Ejecutar cron manual (`dueNow` o `scheduledForDate`).
5. Confirmar entrega `SENT` y avance de inscripción.
6. Marcar lectura desde panel o `POST /api/simulator/read`.
7. Ejecutar siguiente cron para validar read-gate / siguiente lección / completado.

## Empaquetado desktop (Electron + Next standalone)

La app desktop reutiliza el runtime web (Next standalone) dentro de Electron. Datos persistentes se guardan en `userData` (`database/`, `uploads/`, `whatsapp-auth/`, `logs/`).

### Comandos

```bash
pnpm run desktop:build        # build Next + prepara standalone
pnpm run desktop:dev          # prepara y abre Electron (dev)
pnpm run desktop:start        # abre Electron (si ya está preparado)
pnpm run desktop:dist:linux   # genera paquete Linux (AppImage)
pnpm run desktop:dist:win     # genera instalador Windows NSIS (.exe)
```

### Build en Windows (instalador .exe)

Ejecutar en **PowerShell/CMD** en una máquina Windows (recomendado para release):

```powershell
# 1) Instalar dependencias (permite scripts de build requeridos)
pnpm install --allow-build=@prisma/client --allow-build=@prisma/engines --allow-build=@whiskeysockets/baileys --allow-build=esbuild --allow-build=prisma --allow-build=protobufjs --allow-build=electron

# 2) (si hace falta) generar Prisma Client
pnpm exec prisma generate --schema=src/db/schema.prisma

# 3) Generar instalador NSIS (.exe)
pnpm run desktop:dist:win
```

Salida esperada:
- Instalador en `dist-electron\` (ej. `HolyCourseBible Setup *.exe`).

Alternativa para validar sin instalador (build desempaquetado en Windows):

```powershell
pnpm run desktop:build
npx electron-builder --win dir --config electron-builder.yml
```

### Prerequisitos de build

- Node.js + pnpm.
- Dependencias instaladas (`pnpm install --allow-build=...` si aplica).
- Linux: `desktop:dist:win` (NSIS cross-build) requiere `wine` instalado; en este entorno falló con `spawn wine ENOENT`. Alternativa recomendada: generar instalador en Windows/CI Windows.
- Windows (recomendado para release final): ejecutar `pnpm run desktop:dist:win` en Windows para evitar problemas de cross-build.

### Salida

- Artefactos en `dist-electron/`.
- Linux smoke validado: `electron-builder --linux dir` + ejecución del binario (`/courses` 200).

### Datos y rutas (desktop)

El runtime desktop usa `userData` de Electron (o `APP_DATA_DIR` si se define):

- DB SQLite: `<userData>/database/app.db`
- Uploads: `<userData>/uploads/lessons/`
- Sesión Baileys: `<userData>/whatsapp-auth/`
- Logs/migraciones: logs en consola del proceso; migraciones SQL desde `src/db/migrations` (dev) o `resources/db/migrations` (empaquetado).

### Variables relevantes (desktop)

- `APP_DATA_DIR`: override del directorio de datos.
- `APP_DESKTOP_MODE=1`: habilita comportamiento local desktop (endpoints locales Baileys/simulador sin secreto externo).
- `DISABLE_INTERNAL_CRON=1`: desactiva scheduler interno.
- `HOST`/`PORT`/`APP_BASE_URL`: usados por el runtime standalone (Electron los define al lanzar).

### Troubleshooting desktop

- **No conecta WhatsApp/Baileys**: abrir `/whatsapp`, revisar estado; borrar `<userData>/whatsapp-auth/` solo si se quiere desvincular/reconectar desde cero.
- **`SKIPPED_USER_NOT_ELIGIBLE` al enviar**: el usuario debe estar `active` y `opted_in` (lección debe existir y pertenecer al curso).
- **Error ENOENT de upload/media**: el archivo no existe en uploads del `userData` actual (o ruta legacy). Re-subir la lección/media.
- **DB bloqueada/corrupta**: cerrar app; restaurar backup `app.db.bak-*` desde `<userData>/database/` si existe.
- **Build Windows falla en Linux (`spawn wine ENOENT`)**: instalar Wine o generar en Windows/CI Windows.

### Diferencias web vs desktop

- Web: configuración por `.env`/deploy; DB por `DATABASE_URL`; puede usar cron externo.
- Desktop: Electron arranca Next standalone local (`127.0.0.1` puerto dinámico), aplica migraciones SQL al inicio, usa `userData` para persistencia y modo local desktop para endpoints admin/simulador.
- Ambos comparten la misma UI/API/reglas de negocio.

## Empaquetado Windows (standalone)

La forma recomendada no es un `.exe` único (Next.js + Prisma + assets nativos). Se usa build **standalone** + Node en Windows.

### Preparar paquete

En Windows (recomendado por binarios nativos de Prisma/Node):

```bat
pnpm install --frozen-lockfile
pnpm run package:windows
```

`pnpm run package:windows` ejecuta `next build` y crea `dist/windows-standalone/` con:
- `server.js` + `.next/standalone`
- `.next/static` y `public/`
- `start.cmd`
- `.env.example`
- `db/schema.prisma` y `db/migrations/` (referencia operativa)

### Ejecutar en Windows

1. Instalar Node.js 20+ (o copiar `node.exe` portable en la carpeta).
2. Crear `.env` junto a `start.cmd` (basado en `.env.example`).
3. Configurar `DATABASE_URL` a una ruta SQLite escribible (ej. `file:./dev.db`).
4. Preparar DB/migraciones (desde proyecto fuente: `pnpm run db:migrate:deploy`, o usar una DB preparada).
5. Iniciar:

```bat
start.cmd
```

O manualmente:

```bat
set PORT=3000
set NODE_ENV=production
node server.js
```

### Recomendaciones

- Compilar/empaquetar en **Windows** para asegurar binarios Prisma correctos.
- Mantener el proceso activo: `node-cron` corre dentro del servidor; para producción en Windows usar servicio (ej. **NSSM**).
- `public/uploads/` debe existir y ser escribible.
- Configurar `APP_BASE_URL` (ej. `http://127.0.0.1:3000`) y `CRON_SECRET`.
- No incluir `.env` real ni la carpeta de sesión Baileys en paquetes compartidos.

## Desktop (Electron, Linux dev/prueba)

> Estado: bootstrap en desarrollo (F2). Permite validar el arranque desktop en Linux antes del empaquetado Windows.

### Requisitos

- Node.js 20+
- Dependencias instaladas (`pnpm install`)
- Electron instalado (devDependency). Si falta el binario: `node node_modules/electron/install.js`

### construccion 
```bash
pnpm run build
pnpm run desktop:prepare
pnpm run desktop:dev
```


### Arranque

```bash
pnpm run desktop:dev
```

`desktop:dev` hace:
1. `pnpm run desktop:prepare` (build Next standalone si falta y copia `.next/static` + `public` al standalone)
2. Lanza Electron (`desktop/main.mjs`)

### Qué hace el runtime desktop

- Arranca Next standalone local en `127.0.0.1` con puerto dinámico.
- Usa `APP_DATA_DIR` (por defecto `userData` de Electron) para datos persistentes.
- Crea/usa DB SQLite en `<userData>/database/app.db` y ejecuta `prisma migrate deploy` (modo dev, cuando existe Prisma CLI en el repo).
- Define por defecto rutas desktop: `uploads/`, `whatsapp-auth/`, `logs/`.
- Pasa `CRON_SECRET` local por defecto si no está definido (solo runtime desktop).

### Logs y datos (dev)

- Logs: `<userData>/logs/desktop-main.log`
- DB: `<userData>/database/app.db`
- Sesión Baileys: `<userData>/whatsapp-auth/`
- Uploads: `<userData>/uploads/lessons/`

En Linux (dev) `userData` de Electron suele ser `~/.config/Electron` salvo que se configure `productName/appId` de empaquetado.

### Notas

- `desktop:dev` requiere un build standalone válido (`.next/standalone`).
- Para pruebas manuales del flujo web normal sigue disponible `pnpm run dev`.
- Empaquetado Windows/Linux instalable (electron-builder, NSIS/AppImage) está pendiente (F5).
