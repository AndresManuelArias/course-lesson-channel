# F0-T3 — Riesgos nativos (Prisma engine / Electron Node ABI / Baileys)

Fecha: 2026-12-23  
Agente: `backend` (análisis read-only)  
Estado: Completado

## 1) Versiones actuales (evidencia)

| Componente | Versión / dato | Evidencia |
|---|---|---|
| App | `holy-course-bible@0.1.0` | `package.json` |
| Node local | `v24.22.1` (npm `11.9.2` en máquina) / target de runtime a definir para desktop | `node -v` |
| Next.js | `16.5.3` (`engines.node >=20.9.0`) | `package.json`, lock |
| React | `19.3.1` | `package.json` |
| Prisma CLI / Client | `6.19.2` (`engines.node >=18.18`) | `package.json` |
| Prisma engines | `6.19.2` | `node_modules/@prisma/engines/package.json` |
| Baileys | `@whiskeysockets/baileys@7.2.4` (`engines.node >=20.0.0`) | `package.json` |
| DB | SQLite (`provider="sqlite"`, `url=env("DATABASE_URL")`) | `src/db/schema.prisma` |
| Electron | **No instalado / no declarado** | `package.json` |
| Build | `output: "standalone"`, `serverExternalPackages:["@whiskeysockets/baileys"]` | `next.config.ts` |

## 2) Prisma (SQLite) — engine/binary target (riesgo ALTO en empaquetado)

### Estado real
- `src/db/schema.prisma`: `generator client { provider = "prisma-client-js" }` sin `binaryTargets`, sin `engineType`, sin `output`; datasource SQLite.
- Cliente local generado (`node_modules/.prisma/client/`) contiene engine Linux Node-API (`libquery_engine-debian-openssl-3.0.x.so.node`). No hay engine Windows.
- Único nativo runtime propio crítico: query engine de Prisma (no hay `better-sqlite3`).

### Implicaciones
- Prisma 6 usa engine library (Node-API) nativa por plataforma/OS/arch/libc (`.so.node` Linux, `.dll.node` Windows). SQLite va embebido en el engine.
- **Sin `binaryTargets`**: `prisma generate` produce solo el target nativo → cross-packaging falla (Linux build no incluye engine Windows y viceversa).
- `scripts/package-windows-standalone.mjs` copia standalone/static/public pero **no valida/copia explícitamente** `.prisma/client` ni engines; Next standalone trace puede omitir el engine.
- F3 requiere migraciones al iniciar desktop: ejecutar `prisma migrate deploy` exige CLI+engines o runner SQL controlado (no definido).
- `DATABASE_URL` default `file:./dev.db` (relativo) es frágil en desktop; debe ser ruta absoluta bajo `userData`.

### Riesgo concreto
Paquete Windows arranca pero falla al primer acceso DB con “Query engine library not found/not compatible” por engine faltante o no incluido.

## 3) Electron + Node ABI (riesgo MEDIO; controlable)

### Contexto
- Desktop debe ejecutar `server.js` standalone sin Node instalado por el usuario.
- Opciones: (A) bundlear Node dedicado para el server y Electron solo como shell UI; (B) ejecutar server con binario Electron vía `ELECTRON_RUN_AS_NODE=1`.

### Evaluación
- El addon nativo runtime relevante es **Prisma query engine (Node-API)**: ABI-estable entre versiones de Node (no V8 ABI frágil) → reduce riesgo ABI clásico.
- Riesgos reales restantes:
  1. Engine de plataforma equivocado (Windows/Linux/openssl/libc) — más probable que ABI puro.
  2. Engine ausente en paquete (trace/copia incompleta).
  3. Node embebida de Electron incompatible (evitar eligiendo Electron con Node >=20.9).
  4. Mismatch libc/openssl en Linux (target `debian-openssl-3.0.x`) — validar en smoke Linux.
  5. Si se agrega nativo no-N-API futuro (`better-sqlite3` etc.), ABI de Electron pasa a crítico.

### Estrategia recomendada
- **Pinear** versión exacta de Electron estable cuyo Node embebido sea `>=20.9` (alineado a Next/Baileys). Documentar pareja Electron/Node.
- **Preferencia MVP (B):** `ELECTRON_RUN_AS_NODE=1` para correr `server.js` (sin Node extra), por N-API-only actual. Validar con smoke test real.
- **Alternativa conservadora (A):** bundlear Node 20/22 dedicado para server (más robusto ante nativos futuros; mayor tamaño).
- En ambos casos: host `127.0.0.1`, ruta absoluta a `server.js`, env controlada, no depender de Node/npm del sistema.
- Gate: smoke test Linux empaquetado + VM Windows limpia (carga engine, DB CRUD, Baileys, cron).

## 4) Baileys — dependencias nativas/runtime (nativo BAJO, runtime MEDIO)

### Nativas
- Baileys 7.2.4 y deps (`baileys-core`, `libsignal`, `ws`, etc.) son JS puros en esta instalación; no se observan `.node` ni `binding.gyp`.
- Peers opcionales no requeridos por código propio: `audio-decode`, `better-sqlite3`, `jimp`, `link-preview-js`, `sharp` (sharp existe por ecosistema Next, no por Baileys).

### Riesgos runtime/packaging
- **Auth dir relativo/cwd-dependiente** (`resolve(config.authDir)`, default `.data/whatsapp-baileys-auth`) → debe moverse a `userData/whatsapp-auth`.
- **Media local acoplada a `process.cwd()/public/uploads/lessons`** en adapter (`getLocalLessonMediaPath`) → rompe F1-T6 y desktop; debe usar ruta configurable compartida.
- **Ciclo de vida**: socket WS + `reconnect:true`; `disconnect()` existe pero debe integrarse a quit/single-instance para evitar locks/sesiones duplicadas.
- **Operabilidad**: QR/logs por consola; la UI ya tiene panel QR/estado (positivo), pero faltan logs de archivo.
- **Red**: conexión saliente WhatsApp Web; server local debe mantenerse en `127.0.0.1`.

## 5) Mitigaciones recomendadas (repo)

1. **Prisma/schema (bloqueante F1/F5)**
   - Agregar `binaryTargets` en `src/db/schema.prisma` (mínimo `native`, `windows`, y target Linux de paquete p.ej. `debian-openssl-3.0.x`; ajustar según distro/CI).
   - Regenerar cliente y verificar engines `.dll.node`/`.so.node` presentes.
   - Mantener `prisma-client-js`; no cambiar `engineType` sin prueba.
   - En desktop usar `DATABASE_URL` absoluta `file:` bajo `userData/database/app.db`.

2. **Packaging Prisma/standalone (F5)**
   - Copiar/verificar explícitamente `.next/standalone`, `.next/static`, `public`, `node_modules/.prisma/client` (incl. `.node`), engines Prisma requeridas, schema+migrations.
   - Agregar check post-package que falle si falta engine del target.
   - No confiar solo en tracing de Next; smoke test con consulta Prisma real.

3. **Migraciones en desktop (F3)**
   - Definir una estrategia: (a) bundlear Prisma CLI+engines y ejecutar `migrate deploy` con DB absoluta; o (b) aplicar SQL de migrations con runner controlado. No requerir CLI del usuario.
   - Backup DB antes de migrar; manejar DB ausente/bloqueada/corrupta.

4. **Electron/Node (F2/F5)**
   - Pinear Electron estable (Node >=20.9). Registrar pareja en runbook.
   - Elegir A/B (MVP recomendado B) y documentar.
   - Forzar `127.0.0.1`; no usar `HOSTNAME=0.0.0.0` en desktop.
   - Smoke test: cargar engine Prisma, abrir DB, CRUD, Baileys status/connect, cron tick.

5. **Baileys/paths (F1/F4)**
   - Default auth dir a `userData/whatsapp-auth` en desktop (compat web).
   - Reemplazar `process.cwd()/public/uploads/lessons` por ruta configurable compartida.
   - Conectar `disconnect()`/cleanup al cierre de Electron; single-instance.
   - Mantener `serverExternalPackages` para Baileys; verificar deps incluidas en standalone.

6. **Gate de validación**
   - Linux package smoke test (F5-T19/F6-T20) antes de Windows: engine Linux, rutas, migración, Baileys, cron.
   - Windows VM limpia (F6-T22): engine Windows, permisos/rutas, NSIS, sin Node/npm/SQLite instalados.

## 6) Conclusión
- **Bloqueador principal:** distribución correcta del engine Prisma para Windows/Linux + migración en arranque + inclusión en standalone.
- **Baileys:** sin bloqueador nativo; riesgos son de rutas/ciclo de vida.
- **Electron ABI:** riesgo controlable (Prisma N-API). Decisión clave: pinear Electron/Node y validar empaquetado con smoke tests.
- **Ajuste permitido:** cambios durante implementación son válidos si priorizan que el usuario pueda ejecutar el programa (según aprobación F0-T2).
