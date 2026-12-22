# F5-T29 — Checklist final de aceptación HU-01..HU-10

Fecha: 2026-12-21  
Agente: `revisor` (read-only)  
Evidencia: inspección de código/esquema + `npm run test` (19 archivos, 163 tests) y `npm run build` OK.

## Resultado
- **HU-01..07, HU-09, HU-10:** Cumple.
- **HU-08:** Cumple (idempotencia por claim atómico + unique key + lectura idempotente) con **riesgo operativo MEDIUM**.
- **Arquitectura:** sin violaciones evidentes (dominio puro, use cases por puertos, adapters/DI/UI desacoplados).

## Checklist
| HU | Estado | Evidencia clave |
|---|---|---|
| HU-01 Cursos (crear/editar/publicar) | Cumple | `app/(admin)/courses/*`, `create-course.ts`, `update-course.ts`, schema `Course` |
| HU-02 Lecciones secuenciales | Cumple | `courses/[courseId]/lessons/*`, `create/update/list-lessons*`, unique `(course_id,order_index)` |
| HU-03 Usuario + inscripción ACTIVE lección 1 | Cumple | `app/(admin)/users/*`, `register-user.ts`, `enroll-user-in-course.ts`, unique user phone/enrollment |
| HU-04 Seguimiento entregas/lecturas | Cumple | `app/(admin)/deliveries/page.tsx`, `list-deliveries.ts`, `list-enrollments.ts` |
| HU-05 Primera lección al iniciar | Cumple | `run-daily-lessons-cron.ts` (target=current_order_index, claim+SENT+sent_at+provider_message_id+last_sent_at) |
| HU-06 Avance solo con lectura previa | Cumple | `read-gate.ts` + gate en cron; avance solo tras SENT persistido |
| HU-07 Completar al leer última lección | Cumple | `completion.ts`, `mark-delivery-read.ts` (idempotente, completa al final) |
| HU-08 Cron idempotente | Cumple (riesgo medio) | unique delivery key + `claimForSend()` + `shouldSkipDuplicateSend`; handler cron protegido |
| HU-09 Proveedor intercambiable | Cumple | `WhatsAppPort`, adapters local/meta/baileys, `env.ts` + `container.ts` swap por config |
| HU-10 Simular lectura local | Cumple | panel entregas + `markDeliveryReadAction`, `POST /api/simulator/read`, webhook eventos |

## Hallazgos (gaps/riesgos)
1. **MEDIUM (HU-08/HU-05): claim `PENDING` varado puede bloquear reintento automático.** Si falla persistir `SENT` tras envío aceptado (o falla marcar `FAILED`), el claim puede quedar `PENDING`; corridas siguientes devuelven `SKIPPED_IN_FLIGHT`. Fix mínimo seguro: recuperar PENDING stale solo sin evidencia de envío (`sent_at/provider_message_id` null + antigüedad) a estado reintentable; no reintentar cuando hubo evidencia de envío.
2. **LOW (HU-10): gate UI del simulador no alineado con política del endpoint** (UI por env/flag; endpoint exige provider local o secreto). Fix: aplicar misma política server-side.
3. **LOW (HU-08 operación): modo manual usa UTC por defecto**; `dueNow` calcula fecha local por usuario. Fix: documentar/forzar `dueNow` para scheduler y registrar fecha efectiva.

## Veredicto
Checklist aprobado con hallazgos/riesgos menores documentados (sin brechas funcionales bloqueantes en HU-01..HU-10).
