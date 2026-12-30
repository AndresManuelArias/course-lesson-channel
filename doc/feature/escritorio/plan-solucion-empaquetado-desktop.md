# Plan de solución — Empaquetado desktop (Course Lesson Channel)

## Objetivo
Empaquetar la app actual (Next.js + Prisma/SQLite + Baileys + node-cron) como aplicación de escritorio Windows instalable (`.exe`), sin que el usuario final instale Node/npm/Prisma/SQLite. La versión web se mantiene funcional.

## Estrategia recomendada
- **Electron + Next.js standalone** (reusar web/API completa; no reescribir).
- Main Electron arranca `server.js` (standalone) en `127.0.0.1` con puerto dinámico, healthcheck, single-instance y cierre ordenado.
- Datos persistentes fuera del paquete en `userData` (`database/`, `whatsapp-auth/`, `uploads/`, `logs/`).
- Validación cruzada: compilar/probar paquete Linux primero para predecir fallos comunes antes del build Windows.

## Tabla de fases y tareas

| Fase                              | Tarea                               | Qué se debe hacer                                                                                                                   | Agente involucrado       | Estado de la tarea                                     |
| --------------------------------- | ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------ | ------------------------------------------------------ |
| F0. Descubrimiento                | F0-T1 Inventario técnico real       | Confirmar rutas/scripts/config actuales (Next standalone, Prisma/SQLite, Baileys, cron, uploads, env, scripts de empaquetado).      | `arquitecto` + `backend` | Completado                                             |
| F0. Descubrimiento                | F0-T2 Decisiones de producto/target | Definir cierre vs minimizar a bandeja, target Windows x64, y política de update/firma.                                              | `arquitecto`             | Aprobado                                               |
| F0. Descubrimiento                | F0-T3 Riesgos nativos               | Validar compatibilidad Prisma engine/Electron Node ABI y dependencias nativas (Baileys).                                            | `backend`                | Completado                                             |
| F1. Rutas persistentes (web-safe) | F1-T4 Módulo de rutas/config        | Crear resolución central de rutas (`DATA_DIR`, DB, uploads, Baileys auth, logs) con defaults compatibles web.                       | `backend`                | Completado                                             |
| F1. Rutas persistentes (web-safe) | F1-T5 DB fuera de public/cwd        | Ajustar Prisma/config para soportar DB en `userData` en desktop y mantener `file:./dev.db` en web/dev.                              | `backend`                | Completado                                             |
| F1. Rutas persistentes (web-safe) | F1-T6 Uploads fuera de `public/`    | Guardar uploads en directorio configurable y servirlos por endpoint seguro de lectura (evitar `public/uploads` en desktop).         | `backend`                | Completado                                             |
| F1. Rutas persistentes (web-safe) | F1-T7 Config env                    | Extender `env.ts`/`.env.example` para vars desktop opcionales (`PORT/HOST/APP_BASE_URL/DISABLE_INTERNAL_CRON`/dirs) sin romper web. | `backend`                | Completado                                             |
| F2. Bootstrap Electron            | F2-T8 Estructura desktop            | Crear carpeta `desktop/` (main/preload/config) aislada del código web.                                                              | `backend`                | Completado                                             |
| F2. Bootstrap Electron            | F2-T9 Main process                  | Implementar ventana, single-instance, arranque de `server.js` standalone en `127.0.0.1`, healthcheck y carga de URL local.          | `backend`                | Completado (probado en Linux)                          |
| F2. Bootstrap Electron            | F2-T10 Preload seguro               | Exponer API mínima con `contextIsolation:true`, `nodeIntegration:false`, sandbox; sin fs/ipc crudo al renderer.                     | `backend`                | Completado (mínimo)                                    |
| F2. Bootstrap Electron            | F2-T11 Cierre ordenado              | Manejar quit/suspensión: detener server child, cerrar Baileys/conexiones y liberar recursos.                                        | `backend`                | Completado                                             |
| F3. Datos y migraciones           | F3-T12 Migraciones en arranque      | Ejecutar migraciones Prisma de forma segura al iniciar desktop contra DB en `userData`.                                             | `backend`                | Completado                                             |
| F3. Persistencia                  | F3-T13 Backup/recuperación          | Crear backup básico de DB antes de migrar y manejo de errores de DB ausente/bloqueada/corrupta.                                     | `backend`                | Completado                                             |
| F4. Scheduler y Baileys           | F4-T14 Scheduler desktop-safe       | Asegurar que scheduler use puerto real/base URL local, no duplique ticks y respete modo web/desktop.                                | `backend`                | Completado                                             |
| F4. Scheduler y Baileys           | F4-T15 Baileys en userData          | Configurar auth dir en `userData`, reconexión/cierre limpio y evitar sesiones duplicadas.                                           | `backend`                | Completado                                             |
| F4. Scheduler y Baileys           | F4-T16 Endpoints locales protegidos | Revisar protección de cron/simulator/baileys endpoints en modo desktop local (token local/origen).                                  | `backend` + `revisor`    | Completado                                             |
| F5. Empaquetado                   | F5-T17 Scripts de build desktop     | Agregar scripts `desktop:prepare/dev/build` y reutilizar preparación de standalone (`static/public`).                               | `backend`                | Completado                                             |
| F5. Empaquetado                   | F5-T18 Config electron-builder      | Configurar electron-builder (NSIS Windows + Linux AppImage/deb) incluyendo standalone, Prisma engines, schema/migrations, assets.   | `backend`                | Completado (config base)                               |
| F5. Empaquetado                   | F5-T19 Build Linux (predictivo)     | Generar paquete Linux y ejecutar smoke test para predecir fallos comunes antes de Windows.                                          | `backend`                | Completado (smoke Linux OK)                            |
| F6. QA                            | F6-T20 Smoke test Linux             | Validar en Linux: arranque, DB/uploads persistentes, QR Baileys, envío, cron catch-up, reinicio.                                    | `backend` + `revisor`    | Completado (smoke técnico; envío real WhatsApp pendiente) |
| F6. QA                            | F6-T21 Build Windows                | Generar instalador NSIS en Windows/CI Windows con binarios Prisma correctos.                                                        | `backend`                | Bloqueado en este Linux (sin Wine; config lista)        |
| F6. QA                            | F6-T22 QA Windows limpio            | Probar en VM Windows sin Node/npm/SQLite: instalar, usar, persistir, reiniciar, desinstalar.                                        | `revisor`                | Bloqueado (requiere VM/máquina Windows limpia)        |
| F7. Documentación                 | F7-T23 Runbook desktop              | Documentar comandos, variables, rutas `userData`, troubleshooting y diferencias web vs desktop.                                     | `backend`                | Completado                                             |
| F7. Documentación                 | F7-T24 Revisión final               | Revisar seguridad, no-regresión web y criterios de aceptación.                                                                      | `revisor`                | Pendiente                                              |

## Validación cruzada en Linux (predictiva)
- **Predice bien:** arranque Electron+standalone, healthcheck, rutas de datos, migraciones SQLite, uploads, scheduler, Baileys, UI/APIs, integridad del paquete.
- **No garantiza:** engine Prisma Windows, instalador NSIS, rutas/permisos Windows, SmartScreen/firma, nativos/ABI Windows.
- **Criterio:** solo pasar a build/QA Windows si el paquete Linux pasa smoke test completo.

## Criterios de aceptación
- Usuario instala `.exe` y usa la app sin Node/npm/SQLite/Prisma CLI.
- Web mantiene scripts y funcionamiento actual.
- Datos (DB/uploads/auth) persisten fuera del paquete.
- Scheduler/Baileys funcionan con ciclo de vida controlado.
- Server local solo en `127.0.0.1`; renderer aislado.


## Estado actual (actualización)
- F0–F4 completadas (base desktop funcional en Linux dev con Electron + Next standalone).
- Implementado: rutas de datos (`APP_DATA_DIR`), DB en `userData` + migraciones SQL al arranque, uploads configurables con fallback legacy, scheduler desktop-safe, Baileys auth en `userData`, endpoints locales protegidos (`APP_DESKTOP_MODE`), shutdown ordenado.
- F5 parcial: `desktop:prepare/build/dev/start/dist*` scripts, `electron-builder.yml` (Linux AppImage + Windows NSIS), `after-pack` copia `standalone-pack` (dereference pnpm) y restaura hoisted deps; `desktop:prepare` copia `.prisma/client` a top-level para standalone.
- Validado en Linux: `pnpm run build`, `pnpm run desktop:prepare`, `pnpm run desktop:dev` + smoke HTTP `/courses` 200; paquete Linux `dir` (`electron-builder --linux dir`) smoke OK (`/courses` 200, migraciones y cron iniciaron).
- F5-T20: script/config NSIS listos (`desktop:dist:win`); intento en Linux falló por falta de `wine` (`spawn wine ENOENT`). Generar en Windows/CI Windows (o Linux con Wine) para artefacto final.
- F6-T20 smoke Linux (paquete `linux-unpacked`): arranque OK, migraciones idempotentes, DB persistente en `~/.config/holy-course-bible/database/app.db`, `/courses` 200, `/api/whatsapp/baileys/status` 200, cron scheduler inició y ejecutó tick, reinicio OK. No probado: QR real/envío WhatsApp real (requiere dispositivo/cuenta).
- F6-T21: bloqueado en este Linux (sin `wine`); ejecutar en Windows/CI Windows: `pnpm install --allow-build=... && pnpm run desktop:dist:win`.
- F7-T24 revisión final: `pnpm run typecheck` OK, `pnpm run test` OK (22 files / 186 tests), `pnpm run build` OK. Seguridad: cron protegido por `CRON_SECRET`; Baileys admin solo dev/desktop-local o secreto; simulador mantiene auth por provider. Corregida regresión menor detectada en revisión: `RunDailyLessonsCronUseCase` hacía `listByEnrollmentId()` sin fallback (mock/test podía devolver `undefined`) -> se hizo defensivo (`?? []`) y se ajustó mock.
- Pendiente externo: F6-T22 QA Windows limpio en VM/máquina Windows (instalar, usar, persistir, reiniciar, desinstalar). Checklist mínimo:
  - Instalar `.exe` NSIS en Windows sin Node/npm/SQLite.
  - Abrir app, crear usuario/curso/lección, subir media, verificar persistencia en `%APPDATA%` (DB/uploads/whatsapp-auth).
  - Conectar Baileys (QR), enviar prueba y lección a usuario activo+opted_in.
  - Validar cron/scheduler (o endpoint local) y reinicio de app (datos persisten).
  - Desinstalar y confirmar limpieza esperada (datos de usuario según política).
