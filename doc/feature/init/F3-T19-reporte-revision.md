# F3-T19 — Reporte de QA técnico (handlers y duplicados)

Fecha: 2026-12-21  
Alcance: `src/app/api/cron/daily-lessons/*`, `src/app/api/whatsapp/events/*`, `src/app/api/simulator/read/*`, `src/app/api/openapi/route.ts`, `src/app/api-docs/route.ts`, `src/application/usecases/run-daily-lessons-cron.ts`, `src/application/usecases/mark-delivery-read.ts`, `src/infrastructure/container.ts` (y contratos/atomicidad de soporte).

## Resumen
- **Handlers delgados:** OK (parse/auth/validate/normalize -> use case -> response), sin reglas de negocio en handlers.
- **Idempotencia/duplicados (núcleo):** OK en cron (claim atómico antes de enviar, reclaim solo FAILED, self-heal) y en mark-read (markViewedIfNull atómico).
- Hallazgos: **1 HIGH, 1 MEDIUM, 2 LOW**.

## Hallazgos

### HIGH
1. **Webhook público acepta eventos de lectura mutantes sin autenticación en modo local/no-firmado.**
   - Ubicación: `src/app/api/whatsapp/events/route.ts` (gate de firma ~176-186; normalización/mutación ~32-55,188-229).
   - Por qué importa: si `WHATSAPP_META_APP_SECRET` no está configurado, o payload no-Meta sin firma, se aceptan payloads locales (`deliveryId/providerMessageId/...`) y se marca lectura, pudiendo disparar completado y afectar progresión (HU-07/08/10).
   - Fix mínimo seguro: para payloads locales/no-Meta exigir auth explícita (p.ej. solo si `provider=local` o secret compartido válido); mantener flujo Meta firmado igual. Agregar tests.

### MEDIUM
2. **Cron POST default a “hoy UTC” ante body JSON malformado/desconocido.**
   - Ubicación: `src/app/api/cron/daily-lessons/route.ts` (~58-68,83-106).
   - Por qué importa: payloads como `[]`, `"x"`, `{foo:"bar"}` pueden disparar corrida no intencionada para “hoy” (idempotencia limita duplicado, pero enmascara error de caller).
   - Fix mínimo: si POST JSON presente pero shape/campo de fecha inválido o faltante, responder 400.

### LOW
3. **Contabilidad inconsistente de `notFound/processed` en webhook events.**
   - Ubicación: `src/app/api/whatsapp/events/route.ts` (~205-228,240-249).
   - Por qué importa: métricas/respuestas ambiguas para el mismo outcome.
   - Fix mínimo: regla única (contar todos los eventos manejados como `processed`, incluyendo not-found) y ajustar tests/docs.

4. **Drift menor de contrato OpenAPI.**
   - Ubicación: `src/app/api/openapi/route.ts`, `src/app/api-docs/route.ts`.
   - Por qué importa: Swagger puede inducir expectativas de auth/errores incorrectas (seguridad condicional del simulador, 500 no documentados en algunos endpoints).
   - Fix mínimo: documentar 500 donde aplique y aclarar seguridad condicional del simulador.

## Sin hallazgos
- Handlers delgados, sin lógica de negocio.
- Cron: claim atómico antes de enviar; duplicados/in-flight seguros; reclaim solo FAILED; self-heal de puntero; no marca FAILED tras envío exitoso.
- Mark-read: `markViewedIfNull` atómico; repetidos no sobrescriben `viewed_at`.
- Completado correcto (sin lección objetivo / última lección leída) en use cases.
- Webhook dedup por request y respuestas 200 idempotentes para duplicados/not-found.
- Secret timing-safe; verificación HMAC SHA-256 Meta cuando aplica; sin fuga de secretos en respuestas/logs.

## Riesgos residuales (no defectos)
- Ambigüedad si `provider_message_id` no fuera único entre registros (asumido único).
- Caso borde: si falla envío y también falla marcar FAILED, claim puede quedar PENDING (seguro contra duplicado, requiere intervención operativa).

## Estado de corrección
- **HIGH corregido:** `api/whatsapp/events` exige auth explícita para payloads locales/no-Meta (`provider=local` o secret compartido CRON/simulator; comparación timing-safe). Flujo Meta firmado sin cambios.
- **MEDIUM corregido:** `api/cron/daily-lessons` POST JSON estricto: shape/campo de fecha inválido o faltante => `400` (ya no cae a “hoy UTC”); default UTC solo cuando no hay body JSON.
- **LOW corregido:** contabilidad webhook consistente (`processed` incluye not-found); OpenAPI documenta 500 y seguridad condicional de webhook/simulator.
- Verificación: `npm run lint` ✅, `npm test` ✅ (14 archivos, 116 tests), `npm run typecheck` ✅.
