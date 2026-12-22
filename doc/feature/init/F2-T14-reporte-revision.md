# F2-T14 — Reporte de revisión de adapters

Fecha: 2026-12-21  
Alcance: `src/adapters/persistence/*`, `src/adapters/whatsapp/*`, `src/db/schema.prisma`, `src/db/migrations/*`, `src/db/client.ts`, `src/infrastructure/container.ts`, `src/infrastructure/system-clock.ts`, `src/infrastructure/crypto-id-generator.ts`, `src/infrastructure/config/env.ts`, `eslint.config.mjs` (referencia: puertos, reglas de dominio y use cases).

## Resumen
- **Sin fuga de reglas de negocio** a adapters/infra: repos hacen mapeo/persistencia; decisiones de read-gate/idempotencia/completado/elegibilidad permanecen en dominio/application. WhatsApp adapters son transporte/mapeo.
- **Límites hexagonales OK**: adapters no importan app/infra; wiring solo en `container.ts`; ESLint enforce presente.
- **Atomicidad OK** respecto a intención F1-T8: `claimForSend` usa unique key + claim condicional de `FAILED->PENDING` en tx; `markViewedIfNull` usa `updateMany` condicional (`viewed_at IS NULL`).
- Hallazgos: **1 MEDIUM, 2 LOW**.

## Hallazgos

### MEDIUM
1. **Meta WhatsApp send sin timeout (puede dejar delivery reclamado en `PENDING`).**
   - Ubicación: `src/adapters/whatsapp/meta-cloud-adapter.ts` (llamada `fetch` sin `signal`/timeout).
   - Por qué importa: el cron reclama el delivery antes de enviar (`RunDailyLessonsCronUseCase`); si la red/TLS se cuelga, el send no resuelve y el caso de uso no marca `SENT/FAILED`, dejando `PENDING` no reclamable para ese día (degrada retry safety HU-08).
   - Fix mínimo seguro: agregar timeout (`AbortSignal.timeout(...)` o constante configurable pequeña) y dejar que el `catch` del caso de uso marque `FAILED` con el error.

### LOW
2. **Stub de test del container usa nombre de método inexistente.**
   - Ubicación: `src/infrastructure/container.test.ts` define `findByEnrollmentLessonScheduledDate` (falta `And`); el puerto real es `findByEnrollmentLessonAndScheduledDate`.
   - Por qué importa: el stub se castea, TypeScript no detecta el drift y el smoke test puede pasar enmascarando mismatch de contrato.
   - Fix mínimo: renombrar la key al nombre real del puerto.

3. **Comentario stale sobre imports de Prisma.**
   - Ubicación: `src/db/client.ts` dice “only place that should import @prisma/client directly”, pero `src/adapters/persistence/prisma-errors.ts` también importa `Prisma`.
   - Por qué importa: confusión menor (no bug de boundary; persistence es capa permitida para Prisma).
   - Fix mínimo: reword del comentario (client.ts construye PrismaClient; adapters de persistence pueden importar tipos/helpers de error).

## Sin hallazgos
- Mapeo/null/status semantics en repos y adapters WhatsApp.
- Contratos de puertos implementados (incluye `markViewedIfNull` / `claimForSend` / `findMaxOrderIndexByCourseId`).
- Sin secretos hardcodeados; config Meta validada por env.
- Wiring container correcto (selección provider, deps, singleton lazy/reset).
- Schema/migración con constraints esperadas (unique phone, lesson order por curso, enrollment user+course, delivery idempotency key; estados/defaults).

## Estado de corrección
- **MEDIUM 1 corregido:** `MetaCloudAdapter` usa `AbortSignal.timeout(...)` (default 15000ms, configurable) en `fetch`; el error de timeout/abort se propaga para que el caso de uso marque `FAILED`.
- **LOW 2 corregido:** stub renombrado a `findByEnrollmentLessonAndScheduledDate` en `container.test.ts`.
- **LOW 3 corregido:** comentario de `src/db/client.ts` actualizado.
- Verificación: `npm run lint` ✅, `npm test` ✅ (10 archivos, 80 tests), `npm run typecheck` ✅.
