# Plan de solución — Holy Course Bible

## 1. Objetivo
Plataforma en **Next.js (App Router + TypeScript)** para enviar lecciones diarias de cursos por WhatsApp, con avance controlado por **lectura previa** (read-gate), seguimiento en panel admin y soporte de proveedor intercambiable (**simulador local / Meta WhatsApp Cloud API**).

## 2. Alcance (basado en documentación)
- HU-01 a HU-10 (`doc/historia_usuario.md`).
- Arquitectura hexagonal (`doc/tree.md`, `doc/uml/paquete_diagrama.md`).
- Reglas de cron/lectura (`doc/pseudocódigo.md`).
- Modelo de datos (`doc/data_base/data_base.planuml`).

## 3. Diseño de solución

### 3.1 Arquitectura y componentes
Basada en la hexagonal definida en la documentación:

- **Domain (`src/domain/`)**: entidades (`User`, `Course`, `Lesson`, `Enrollment`, `LessonDelivery`) y reglas puras (secuencia diaria, read-gate, completado, idempotencia). Sin dependencias de framework/ORM/SDK.
- **Application (`src/application/`)**:
  - `ports/in/`: interfaces de casos de uso.
  - `ports/out/`: `CourseRepo`, `LessonRepo`, `UserRepo`, `EnrollmentRepo`, `LessonDeliveryRepo`, `WhatsAppPort`, `ClockPort` (recomendado para testabilidad).
  - `usecases/`: `CreateCourse`, `UpdateCourse`, `CreateLesson`, `ListLessons`, `RegisterUser`, `EnrollUserInCourse`, `ListDeliveries`, `RunDailyLessonsCron`, `MarkDeliveryRead`, `SimulateDeliveryRead` (dev).
- **Adapters (`src/adapters/`)**:
  - `persistence/`: repositorios Prisma/Drizzle.
  - `whatsapp/`: `LocalSimulatorAdapter`, `MetaCloudAdapter` (mismo contrato).
  - `media/`: resolución/validación de URL de audio/video/enlace.
- **Infrastructure (`src/infrastructure/`)**: `container.ts` (DI por env), config, logger, DB client.
- **Driving (`src/app/`)**:
  - Admin: `(admin)/courses`, `(admin)/users`, `(admin)/deliveries`.
  - API: `api/cron/daily-lessons`, `api/whatsapp/events` (+ endpoint simulador local).
- **DB (`src/db/`)**: esquema/migraciones según `doc/data_base/data_base.planuml`.

### 3.2 Flujos clave

#### Cron diario (`RunDailyLessonsCron`)
Por cada inscripción ACTIVE elegible hoy:
1. Obtener lección objetivo (`target_order = enrollment.current_order_index`).
   - Si no existe lección: marcar inscripción `COMPLETED` y continuar.
2. Si `target_order > 1`: buscar entrega de la lección anterior.
   - Si no existe o `viewed_at` es NULL: **saltar** (read-gate, no enviar siguiente).
3. Verificar idempotencia: si ya existe entrega para (inscripción, lección, fecha programada) en estado `SENT/DELIVERED`: saltar.
4. Enviar por `WhatsAppPort`; crear/actualizar `lesson_delivery` (`status=SENT`, `sent_at=now()`, `provider_message_id`) y actualizar `enrollment.last_sent_at`.

#### Evento de lectura (`MarkDeliveryRead` / webhook / simulador)
1. Marcar `delivery.viewed_at = now()` solo si era null (idempotente).
2. Si la lección es la última del curso: marcar inscripción `COMPLETED`.

### 3.3 Reglas de negocio no negociables
- **Read-gate**: no se envía la siguiente lección hasta que la anterior tenga `viewed_at`.
- **Idempotencia**: el cron y los eventos de lectura deben ser seguros ante reintentos/duplicados.
- **Completado**: al leer la última lección (o al no existir lección objetivo según regla definida) la inscripción pasa a `COMPLETED`.
- **Proveedor desacoplado**: simulador y Meta actualizan los mismos campos (`provider_message_id`, `sent_at`, `viewed_at`).

## 4. Fases, tareas y agente responsable

| Fase                                 | Tarea                                                                                                                                                                              | Entregable                                         | Agente                                                | HU/Regla            | Estado                      |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | ----------------------------------------------------- | ------------------- | --------------------------- |
| **F0. Fundación**                    | 1. Inicializar Next.js + TS + lint/test (Vitest/Jest) + estructura `src/` hexagonal.                                                                                               | Proyecto base ejecutable y estructura de carpetas. | `backend`                                             | Base técnica        | Completado                  |
|                                      | 2. Definir variables de entorno y contrato de config (`WHATSAPP_PROVIDER`, DB, cron secret).                                                                                       | `.env.example`, config tipada.                     | `backend`                                             | HU-09               | Completado                  |
|                                      | 3. Validar diseño/estructura contra arquitectura hexagonal.                                                                                                                        | Ajustes de límites de capas.                       | `arquitecto` (ejecutada con `backend` por indicación) | Arquitectura        | Completado                  |
| **F1. Dominio y aplicación**         | 4. Modelar entidades y tipos de estado (enums/value objects).                                                                                                                      | Entidades puras en `domain/entities`.              | `backend`                                             | Modelo              | Completado                  |
|                                      | 5. Implementar reglas puras: elegibilidad, read-gate, completado, idempotencia.                                                                                                    | Reglas en `domain/rules` con tests unitarios.      | `backend`                                             | HU-06/07/08         | Completado                  |
|                                      | 6. Definir puertos `in/out` y casos de uso CRUD/listado.                                                                                                                           | Interfaces + use cases en `application/`.          | `backend`                                             | HU-01..04           | Completado                  |
|                                      | 7. Implementar `RunDailyLessonsCron` y `MarkDeliveryRead` según pseudocódigo.                                                                                                      | Use cases con tests de comportamiento.             | `backend`                                             | HU-05..08           | Completado                  |
|                                      | 8. Revisión de pureza de dominio y dirección de dependencias.                                                                                                                      | Reporte de hallazgos/correcciones.                 | `arquitecto` + `revisor`                              | Arquitectura        | Completado (hallazgos)      |
| **F2. Persistencia e integraciones** | 9. Definir esquema ORM y migraciones (users, courses, lessons, enrollments, lesson_deliveries).                                                                                    | Esquema + migración inicial (SQLite dev).          | `backend`                                             | Modelo              | Completado                  |
|                                      | 10. Agregar restricciones: `users.whatsapp_phone` único, `lessons(course_id,order_index)` único, idempotencia de entrega (única por `enrollment_id,lesson_id,scheduled_for_date`). | Constraints/índices en DB.                         | `backend`                                             | HU-02/08            | Completado (incluido en T9) |
|                                      | 11. Implementar repositorios Prisma/Drizzle.                                                                                                                                       | Repos concretos + tests de integración.            | `backend`                                             | HU-01..04           | Completado                  |
|                                      | 12. Implementar `LocalSimulatorAdapter` y `MetaCloudAdapter` tras `WhatsAppPort`.                                                                                                  | Adapters intercambiables por config.               | `backend`                                             | HU-09/10            | Completado                  |
|                                      | 13. Implementar `container.ts` (DI) y selección de provider/DB.                                                                                                                    | Composición funcional por env.                     | `backend`                                             | HU-09               | Completado                  |
|                                      | 14. Revisión de adapters (sin fuga de reglas de negocio).                                                                                                                          | Hallazgos/correcciones.                            | `revisor`                                             | Arquitectura/reglas | Completado (hallazgos)      |
| **F3. API, cron y webhooks**         | 15. Crear route handler `api/cron/daily-lessons` (protegido por secreto).                                                                                                          | Endpoint que invoca `RunDailyLessonsCron`.         | `backend`                                             | HU-05/06/08         | Completado                  |
|                                      | 16. Crear `api/whatsapp/events` para webhook/lectura.                                                                                                                              | Normaliza evento y llama `MarkDeliveryRead`.       | `backend`                                             | HU-06/07/09         | Completado                  |
|                                      | 17. Crear endpoint/acción de simulador local para marcar lectura.                                                                                                                  | Flujo de prueba local end-to-end.                  | `backend`                                             | HU-10               | Completado                  |
|                                      | 18. Manejo de errores/reintentos/logging (sin duplicar envíos).                                                                                                                    | Respuestas idempotentes y trazabilidad.            | `backend`                                             | HU-08               | Completado                  |
|                                      | 19. Revisión de handlers delgados y manejo de duplicados.                                                                                                                          | Reporte de QA técnico.                             | `revisor`                                             | HU-08/09            | Completado (hallazgos)      |
| **F4. Panel admin (Next.js)**        | 20. UI de cursos: listar/crear/editar/publicar.                                                                                                                                    | `app/(admin)/courses`.                             | `frontend`                                            | HU-01               | Completado                  |
|                                      | 21. UI de lecciones por curso: crear/ordenar/listar (audio/video/enlace).                                                                                                          | Gestión de secuencia `order_index`.                | `frontend`                                            | HU-02               | Completado                  |
|                                      | 22. UI de usuarios e inscripción a curso (inicio en lección 1, ACTIVE).                                                                                                            | `app/(admin)/users`.                               | `frontend`                                            | HU-03               | Completado                  |
|                                      | 23. UI de entregas/seguimiento: enviado, leído, fechas, estado de inscripción.                                                                                                     | `app/(admin)/deliveries`.                          | `frontend`                                            | HU-04               | Completado                  |
|                                      | 24. Acción dev “marcar como leído” en panel/simulador.                                                                                                                             | Prueba de bloqueo/avance/cierre.                   | `frontend` + `backend`                                | HU-10               | Completado                  |
|                                      | 25. Revisión UX/consistencia con casos de uso (sin reglas en UI).                                                                                                                  | Ajustes.                                           | `revisor`                                             | HU-01..04           | Completado (hallazgos)      |
| **F5. QA, hardening y cierre**       | 26. Pruebas unitarias (reglas/dominio) y de caso de uso (cron/read).                                                                                                               | Cobertura de reglas críticas.                      | `backend`                                             | HU-06/07/08         | Completado                  |
|                                      | 27. Pruebas de integración (DB/repos/idempotencia) y E2E local (simulador).                                                                                                        | Flujo completo validado.                           | `backend` + `frontend`                                | HU-05..10           | Completado (backend)        |
|                                      | 28. Verificación de swap de proveedor por config (simulador/Meta).                                                                                                                 | Evidencia de configuración.                        | `backend`                                             | HU-09               | Completado (incluye Baileys)|
|                                      | 29. Revisión final de criterios de aceptación HU-01..HU-10.                                                                                                                        | Checklist de aceptación aprobado.                  | `revisor`                                             | HU-01..10           | Completado (con hallazgos)  |
|                                      | 30. Documentación técnica de ejecución/despliegue (env, migraciones, cron).                                                                                                        | README/runbook de desarrollo.                      | `backend`                                             | Operación           | Pendiente                   |

## 5. Decisiones abiertas (confirmar antes de F2/F3)
- ORM: **Prisma** o **Drizzle** (ambos válidos; SQLite dev → PostgreSQL prod).
- Disparador de cron: Vercel Cron / cron externo llamando `api/cron/daily-lessons` con secret.
- Definición exacta de “elegible hoy”: por `send_time_local` + `timezone` del usuario/curso.
- Política de reintento ante fallo de envío (estado `FAILED` y reintento idempotente).
- Auth del panel admin (mínimo básico inicialmente o integración posterior).

## 6. Criterio de salida (DoD)
- Todas las HU-01..HU-10 cumplen criterios de aceptación.
- Reglas críticas cubiertas por tests: read-gate, idempotencia cron, idempotencia lectura, completado.
- Cambio de proveedor WhatsApp por configuración, sin modificar casos de uso.
- Sin violaciones de dependencia hexagonal (validado por `arquitecto`/`revisor`).

## 7. Agentes OpenCode involucrados
- `arquitecto` (`.opencode/agents/arquitecto.md`): guardián de arquitectura hexagonal y límites de capas.
- `backend` (`.opencode/agents/backend.md`): dominio, casos de uso, persistencia, adapters, cron/webhooks.
- `frontend` (`.opencode/agents/frontend.md`): panel admin Next.js.
- `revisor` (`.opencode/agents/revisor.md`): revisión read-only de arquitectura y reglas de negocio.
