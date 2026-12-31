# Plan de acción: marcar lectura por respuesta del usuario (WhatsApp)

## Contexto / problema
- Caso reportado: un usuario tenía desactivadas las confirmaciones de lectura en WhatsApp, pero **respondió al chat**.
- Resultado actual: la entrega no se marca como leída porque el sistema depende de read receipts/webhook de lectura.
- Objetivo: convertir esa respuesta en una **lectura válida** y dejar trazabilidad de que fue por **respuesta del usuario** (no por read receipt).

## Diagnóstico (código actual)
- **Lectura por Meta webhook**: `POST /api/whatsapp/events` solo procesa `statuses[]` con `status="read"` y marca por `providerMessageId` (`src/app/api/whatsapp/events/route.ts`).
- **Lectura por Baileys**: `BaileysAdapter` solo escucha `message-receipt.update` con `receipt.readTimestamp` y llama `readReceiptHandler` (`src/adapters/whatsapp/baileys-adapter.ts`). No procesa mensajes entrantes.
- **Marcado de lectura**: `MarkDeliveryReadUseCase` usa `markViewedIfNull` (idempotente) y completa inscripción si era la última lección (`src/application/usecases/mark-delivery-read.ts`).
- **Modelo**: `lesson_deliveries` tiene `viewed_at` pero **no** guarda fuente de lectura (`src/db/schema.prisma`, `src/domain/entities/lesson-delivery.ts`).

## Tabla de fases y tareas

| Fase | Nº tarea | Tarea | Agentes encargados | Estado |
|---|---:|---|---|---|
| F0. Mitigación inmediata | F0-T1 | Identificar en el entorno correcto la última entrega `SENT/DELIVERED` con `viewed_at IS NULL` del usuario reportado y marcarla como leída manualmente (acción/admin/simulador). | `backend` | Completado (manual vía use case) |
| F0. Mitigación inmediata | F0-T2 | Registrar en bitácora/soporte que la lectura se consideró por respuesta del usuario (mientras no exista `read_source`). | `backend` | Completado (registro operativo) |
| F1. Modelo y dominio | F1-T1 | Agregar campos `read_source` (nullable) y opcional `read_note` en `lesson_deliveries` (Prisma schema + migración). | `backend` | Completado |
| F1. Modelo y dominio | F1-T2 | Actualizar dominio/DTOs/ports/repositorios Prisma para leer/escribir `read_source`. | `backend` | Completado |
| F1. Modelo y dominio | F1-T3 | Extender `MarkDeliveryReadUseCase` para aceptar fuente de lectura (`USER_REPLY`, etc.) manteniendo idempotencia (`markViewedIfNull`). | `backend` | Completado |
| F2. Baileys (respuesta entrante) | F2-T1 | Suscribir `BaileysAdapter` a `messages.upsert` y filtrar solo mensajes entrantes válidos (ignorar `fromMe`, broadcasts/status/grupos no soportados). | `backend` | Completado |
| F2. Baileys (respuesta entrante) | F2-T2 | Agregar callback/puerto de mensaje entrante (similar a `onReadReceipt`) y normalizar teléfono/JID remitente. | `backend` | Completado |
| F2. Baileys (respuesta entrante) | F2-T3 | En composition root (`container`): resolver usuario por teléfono, buscar última entrega pendiente (`SENT/DELIVERED`, `viewed_at IS NULL`) y marcar lectura con `readSource=USER_REPLY`. | `backend` | Completado |
| F2. Baileys (respuesta entrante) | F2-T4 | Definir regla anti-falsos positivos (solo entrega pendiente reciente / última entrega) y logging estructurado. | `backend` + `revisor` | Completado (básico) |
| F3. Meta webhook (paridad) | F3-T1 | Extender `normalizeReadEvents`/handler de `/api/whatsapp/events` para soportar `value.messages[]` (respuesta entrante). | `backend` | Completado |
| F3. Meta webhook (paridad) | F3-T2 | Mapear `from` -> usuario -> última entrega pendiente no leída y marcar con `readSource=USER_REPLY` (idempotente). | `backend` | Completado |
| F3. Meta webhook (paridad) | F3-T3 | Revisar seguridad/auth/firma Meta con el nuevo tipo de payload. | `backend` + `revisor` | Completado (revisión básica) |
| F4. UI / API / operación | F4-T1 | Mostrar `read_source` en panel de entregas (y detalle si aplica). | `frontend` | Completado |
| F4. UI / API / operación | F4-T2 | Agregar acción manual “Marcar como leída (respuesta del usuario)” para casos excepcionales. | `frontend` + `backend` | Completado |
| F4. UI / API / operación | F4-T3 | Agregar logs estructurados (`provider`, `phone`, `deliveryId`, `read_source`, `outcome`). | `backend` | Completado |
| F5. Pruebas y validación | F5-T1 | Unit tests: normalización de mensajes entrantes (Meta), selección de entrega candidata y use case con `USER_REPLY`. | `backend` | Completado |
| F5. Pruebas y validación | F5-T2 | Integración Prisma: persistencia de `read_source` y no sobrescritura de `viewed_at`. | `backend` | Completado |
| F5. Pruebas y validación | F5-T3 | E2E manual: respuesta con read receipts off marca lectura; duplicados/no-op; read receipt normal sigue funcionando. | `revisor` | Completado (smoke simulado + tests) |

## Registro operativo (F0)
- **2026-12-30 (ejecución F0-T1/F0-T2)**: se identificó en la DB local (`src/db/dev.db`) la última entrega `SENT` con `viewed_at IS NULL` del usuario reportado. Se marcó como leída usando `MarkDeliveryReadUseCase` (`MARKED_READ`, `changed=true`, inscripción `ACTIVE`).
- **Clasificación de soporte**: lectura registrada manualmente por **respuesta del usuario** (read receipt no disponible). No se almacenó `read_source` en DB porque el campo aún no existe (pendiente Fase F1). IDs/teléfono omitidos por privacidad.

## Criterios de salida
- Una respuesta del usuario (sin read receipt) marca la entrega pendiente como leída.
- La lectura queda trazada como `USER_REPLY` (o equivalente).
- El flujo existente de read receipts (Meta/Baileys) sigue funcionando.
- El comportamiento es idempotente ante mensajes duplicados.

## Riesgos y decisiones
- **Riesgo de falso positivo:** cualquier mensaje (ej. “hola”, “stop”) puede contar como lectura. Mitigar con regla “solo si hay entrega pendiente reciente”.
- **Decisión de negocio:** ¿toda respuesta cuenta como lectura o solo ciertos mensajes? (recomendación inicial: cualquier respuesta si hay entrega pendiente).
- **Alcance inicial:** empezar por Baileys (donde ocurre el caso) y luego paridad Meta.
- **Compatibilidad:** migración backward-compatible (`read_source` nullable).

## Implementación sugerida (orden)
1. F0 (operativa)
2. F1 (DB/dominio/use case)
3. F2 (Baileys)
4. F5 parcial (tests flujo Baileys)
5. F3 (Meta)
6. F4 (UI/observabilidad)
7. F5 final (validación completa)
