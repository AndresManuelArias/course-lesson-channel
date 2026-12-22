# F1-T8 — Reporte de revisión (arquitecto + revisor)

Fecha: 2026-12-20  
Alcance: `src/domain/entities/*`, `src/domain/rules/*`, `src/application/ports/*`, `src/application/usecases/*`, `src/infrastructure/config/*`, `src/infrastructure/container.ts`, `eslint.config.mjs`, `src/app/*` scaffold.  
Referencias: `doc/pseudocódigo.md`, HU-05..08/HU-10, `doc/tree.md`, `doc/uml/paquete_diagrama.md`.

## Resumen
- **Sin violaciones bloqueantes de pureza de dominio ni de dirección de dependencias** en código de producción (dominio puro; application depende solo de domain/ports; sin imports a adapters/infra/app/framework en domain/application).
- Se detectaron **2 hallazgos HIGH** de lógica/concurrencia en casos de uso, **3 MEDIUM** y mejoras LOW de hardening/claridad.

## Hallazgos

### HIGH
1. **No se avanza `current_order_index` tras envío exitoso (progresión rota / reenvíos).**
   - Ubicación: `src/application/usecases/run-daily-lessons-cron.ts` (éxito: actualiza solo `last_sent_at`, ~líneas 234-236; target siempre `current_order_index`, ~147-153). Entidad: `src/domain/entities/enrollment.ts` (`current_order_index` apunta a la siguiente lección).
   - Por qué importa (HU-05/06/07, pseudocódigo pasos 1 y 4): tras enviar lección N, el puntero sigue en N; al siguiente día (otra `scheduled_for_date`) la idempotencia no lo bloquea y se reenvía la misma lección, impidiendo avanzar a N+1 y completar naturalmente.
   - Fix mínimo seguro: al éxito, actualizar inscripción con `{ last_sent_at: now, current_order_index: targetOrder + 1 }`. Agregar test que verifique avance a 2 tras enviar orden 1. (Hardening: si ya existe delivery SENT/DELIVERED para `targetOrder` pero el puntero sigue en `targetOrder`, self-heal al puntero +1).

2. **Idempotencia del cron es check-then-send-then-create (posible doble envío externo por concurrencia/reintento).**
   - Ubicación: `src/application/usecases/run-daily-lessons-cron.ts` (~188-268: lookup → WhatsApp send → create/update delivery). Regla de dominio correcta (`src/domain/rules/idempotency.ts`).
   - Por qué importa (HU-08): dos ejecuciones concurrentes para la misma `(enrollment, lesson, scheduledForDate)` pueden pasar el check y ambas llamar al provider, enviando duplicado. Con unique constraint DB (F2) el segundo create fallaría después del envío externo y podría registrarse como `FAILED_SEND`.
   - Fix mínimo seguro: “claim” atómico antes de enviar (insert/claim por clave de idempotencia en estado no-exitoso/in-flight o `INSERT ... ON CONFLICT DO NOTHING` / repo `claimForSend`); solo el ganador envía. Mantener unique constraint `(enrollment_id, lesson_id, scheduled_for_date)` como guarda final.

### MEDIUM
3. **Idempotencia de lectura no atómica en frontera de persistencia.**
   - Ubicación: `src/application/usecases/mark-delivery-read.ts` (~66-78). Regla pura correcta (`src/domain/rules/idempotency.ts`).
   - Por qué importa (HU-10): eventos concurrentes pueden leer `viewed_at == null` y ambos escribir timestamps distintos, sobrescribiendo el primero.
   - Fix mínimo: update atómico (`UPDATE ... WHERE id=? AND viewed_at IS NULL` / método repo) o transacción; “0 filas afectadas” => `ALREADY_READ`.

4. **Detección de “última lección” asume `order_index` contiguo.**
   - Ubicación: `src/domain/rules/completion.ts` (`orderIndex === totalLessons`) usado por `src/application/usecases/mark-delivery-read.ts` con `countByCourseId()`; creación permite enteros positivos únicos no contiguos (`create-lesson.ts`).
   - Por qué importa (HU-07): con huecos (1,2,4) la última real no se detecta y la inscripción puede quedar ACTIVE.
   - Fix mínimo: definir “última” por `max(order_index)` del curso o por ausencia de `orderIndex+1` (query repo).

5. **Cron no valida `user.is_active`/`opted_in`; ventana horaria delegada al caller.**
   - Ubicación: `src/application/usecases/run-daily-lessons-cron.ts` (~205-220 carga usuario pero solo exige existencia). `user` modela `opted_in/is_active`.
   - Por qué importa (seguridad operativa/HU): usuarios inactivos u opted-out pueden recibir mensajes; un scheduler mal cableado enviaría fuera de ventana.
   - Fix mínimo: skip antes de enviar si `!user.is_active || !user.opted_in` (outcome explícito) + test. Documentar/validar contrato de ventana timezone/`send_time_local` en handler/scheduler (F3).

### LOW / Hardening
6. **Resultado `completed` ambiguo cuando ya estaba completado.** `mark-delivery-read.ts` (~104-119): retorna `completed=true` si es última aunque no haya transición. Fix: distinguir `transitionedToCompleted` o calcular por estado previo.
7. **ESLint boundary mismatch (app).** `eslint.config.mjs` (~53-66,89-94): bloquea `@/adapters/*` y `@/domain/rules/*` en app, pero no `@/application/*` aunque el mensaje dice “Use application use cases via infrastructure container”. Alinear regla+mensaje según contrato deseado.
8. **Adapters sin guardia Next/React en ESLint.** `eslint.config.mjs` (~45-52,84-88): agregar restricción framework en adapters.
9. **Guardrails solo por alias `@/`.** No cubren escapes relativos/SDKs directos (estado actual limpio). Considerar patrones adicionales cuando se agreguen deps.
10. **Colisión de nombre `MarkDeliveryReadResult`.** Dominio (`rules/idempotency.ts`) vs use case (`usecases/mark-delivery-read.ts`) exportan el mismo nombre con shapes distintos. Renombrar output del use case.

## Áreas sin hallazgos
- Pureza de dominio / dirección de imports (grep verificado).
- ESLint enforce de capas base (dominio/application/adapters/app) presente.
- Read-gate correcto (HU-06).
- Idempotencia cron por estado SENT/DELIVERED y FAILED retryable (HU-08, regla pura).
- Idempotencia de lectura por `viewed_at` null (HU-10, regla pura).
- Completado por lección objetivo inexistente (paso 1 cron).
- Actualización de estado en envío: SENT + `sent_at` + `provider_message_id`; fallo marca FAILED sin tocar `last_sent_at`.
- CRUD/listado sin duplicación de reglas de negocio; inscripción inicia ACTIVE/`current_order_index=1`.

## Recomendación (siguiente paso)
Antes de F2/F3, aplicar correcciones HIGH 1-2 (y tests) sobre F1.7; tratar 3-5 en F2/F3 según corresponda (atomicidad repo/DB, contrato de scheduler). 

## Estado de corrección
- **HIGH 1 corregido** (`run-daily-lessons-cron.ts`): en envío exitoso se actualiza `last_sent_at` + `current_order_index = targetOrder + 1`. Se agregó self-heal: si ya existe delivery `SENT/DELIVERED` para la misma clave pero el puntero quedó stale, se avanza puntero sin reenviar.
- **HIGH 2 mitigado en capa application/port** (`lesson-delivery-repository.port.ts`, `run-daily-lessons-cron.ts`, `lesson-delivery.ts`): se introdujo `claimForSend` (claim atómico antes de enviar) y estado `PENDING` (in-flight). Solo el owner del claim llama a WhatsApp; `PENDING` existente => skip seguro; `FAILED` reclamable para retry. La atomicidad real queda para implementación DB en F2 (unique constraint + INSERT ON CONFLICT/tx).
- Verificación: `npm run lint` ✅, `npm test` ✅ (6 archivos, 45 tests), `npm run typecheck` ✅.

## Estado de corrección (MEDIUM/LOW)
- **MEDIUM 3 corregido (contrato):** `LessonDeliveryRepositoryPort.markViewedIfNull(...)` agregado; `MarkDeliveryReadUseCase` usa una sola operación atómica de puerto (sin read-then-write en caso de uso). Atomicidad real en adapter DB (F2).
- **MEDIUM 4 corregido:** detección de última lección por `findMaxOrderIndexByCourseId` (gap-safe, ej. 1,2,4 => 4 es última). Regla de dominio y use case/tests actualizados.
- **MEDIUM 5 corregido:** cron salta usuarios `!is_active || !opted_in` con outcome `SKIPPED_USER_NOT_ELIGIBLE` (antes de claim/envío). Ventana timezone/`send_time_local` documentada como responsabilidad del scheduler/handler.
- **LOW 6 corregido:** `MarkDeliveryReadUseCaseResult` distingue `completed` (estado final) vs `transitionedToCompleted`.
- **LOW 7-9 corregido:** ESLint alineado (mensaje app realista, restricción framework en adapters).
- **LOW 10 corregido:** renombrado resultado de use case a `MarkDeliveryReadUseCaseResult` (sin colisión con dominio).
- Verificación: `npm run lint` ✅, `npm test` ✅ (6 archivos, 48 tests), `npm run typecheck` ✅.
