# F4-T25 — Revisión UX/consistencia con casos de uso

Fecha: 2026-12-21  
Alcance: `src/app/(admin)/courses/*`, `users/*`, `deliveries/*`, `layout/nav/sound-ui`, `globals.css`, `page.tsx` + referencia a use cases.

## Resumen
- **Sin reglas de negocio en UI:** las mutaciones delegan a server actions/use cases (`getContainer().useCases...`); UI hace presentación/validación de forma.
- Cobertura HU-01..04/HU-10 presente (cursos/lecciones, usuarios+inscripción, entregas, simulador lectura).
- Hallazgos: **4 MEDIUM, 4 LOW** (principalmente consistencia UX/seguridad operativa y completitud de HU-04).

## Hallazgos

### MEDIUM
1. **Editar curso puede revertir publicación tras toggle.** `courses/course-card.tsx` + `actions.ts`: el form de edición mantiene `is_published` en estado por defecto y `updateCourseAction` siempre lo envía; si se publica/despublica con el toggle y luego se guarda la edición abierta, se sobrescribe el estado. Fix: separar publish toggle del form de edición (no enviar `is_published` en update general) o remount/reset del form por `updated_at/is_published`.
2. **Errores internos/en inglés se muestran al usuario.** `courses/users/deliveries/lessons actions.ts` usan `friendlyError` devolviendo `error.message` crudo (ej. “Enrollment already exists…”). Fix: mapeo UI-only de mensajes conocidos a español; fallback genérico para desconocidos.
3. **Control “Simulador (dev)” muta estado real en cualquier entorno.** `deliveries/page.tsx`, `mark-read-button.tsx`, `deliveries/actions.ts` llaman `markDeliveryRead` real siempre. Fix: gate por flag/env (`NODE_ENV !== 'production'` o flag explícita) y modo solo lectura cuando esté deshabilitado.
4. **HU-04 incompleto para estado de inscripción.** `listDeliveries`/UI no exponen `current_order_index`/`last_sent_at` ni listado de inscripciones por usuario. Fix: extender read model o agregar use case de listado de enrollments y mostrar resumen de inscripción.

### LOW
5. **Menú de adjuntos accesibilidad limitada** (sin Escape/click fuera/gestión foco teclado) en formularios de lección.
6. **Timezone acepta cualquier string** (sin validación IANA en UI; use case solo no-vacío).
7. **UI no permite URL para recurso no-link** aunque el caso de uso lo soporta.
8. **Copy duplica reglas** (“ACTIVE/lección 1/no doble inscripción”) y delete de lección sin confirmación visual de éxito.

## Sin hallazgos
- Delegación a use cases desde server actions; sin imports de adapters/domain rules en app.
- Estados vacíos/carga/error/éxito presentes en pantallas principales.
- Cobertura funcional base HU-01..04 y soporte HU-10.
