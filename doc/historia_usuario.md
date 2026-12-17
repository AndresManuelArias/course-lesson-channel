Aquí tienes las **historias de usuario** organizadas por rol para construir el sistema en Next.js con el modelo de cursos, lecciones diarias, inscripciones, entregas (`lesson_deliveries`) y el cron con lectura previa.

---

### 1. Administrador / Creador de cursos

* **HU-01 — Crear y configurar un curso:** Como administrador, quiero crear un curso con título, descripción, hora de envío y estado de publicación en el panel de Next.js para tener cursos listos para asignar a alumnos.
* *Criterios de aceptación:* El curso se guarda en la base de datos mediante el ORM y puede listarse o editarse sin perder su configuración.


* **HU-02 — Agregar y ordenar lecciones diarias:** Como administrador, quiero crear lecciones secuenciales (`order_index`) dentro de un curso en formato de **audio**, **video** o **enlace** (con su título, recurso/URL y texto acompañante) para definir el recorrido diario del curso.
* *Criterios de aceptación:* Cada lección queda asociada al curso con un orden único dentro del mismo y puede consultarse en su secuencia correcta.


* **HU-03 — Registrar usuarios e inscribirlos a un curso:** Como administrador, quiero registrar un usuario (nombre, número de WhatsApp, zona horaria y estado activo/autorizado) y asociarlo a un curso para que inicie su progreso diario.
* *Criterios de aceptación:* Se crea la inscripción (`enrollment`) en estado activo comenzando en la primera lección (`current_order_index = 1`).


* **HU-04 — Consultar estado de entregas y lecturas:** Como administrador, quiero ver qué lección ha sido enviada a cada usuario, cuándo fue enviada (`sent_at`), si fue leída (`viewed_at`) y si el curso está completado para dar seguimiento y diagnosticar bloqueos.
* *Criterios de aceptación:* El panel muestra por usuario/inscripción el historial de `lesson_deliveries` con su estado, fechas y el estado actual del curso (`ACTIVE` o `COMPLETED`).



---

### 2. Alumno / Usuario inscrito

* **HU-05 — Recibir la primera lección al iniciar:** Como alumno inscrito y activo, quiero recibir la primera lección de mi curso por WhatsApp en el primer envío programado para comenzar el programa.
* *Criterios de aceptación:* El sistema envía la lección con `order_index = 1`, crea el registro de entrega con `status = 'SENT'` y guarda `sent_at`.


* **HU-06 — Avanzar a la siguiente lección solo tras leer la anterior:** Como alumno, quiero recibir la siguiente clase en el siguiente ciclo diario únicamente si ya leí la lección anterior para avanzar paso a paso.
* *Criterios de aceptación:* Si la lección previa no tiene marca de lectura (`viewed_at`), el cron no envía la siguiente lección; una vez registrada la lectura, es elegible para recibir la siguiente en el siguiente ciclo correspondiente.


* **HU-07 — Completar el curso al leer la última lección:** Como alumno, quiero que mi curso se marque como completado cuando lea la última lección enviada para cerrar mi avance sin recibir más entregas de ese curso.
* *Criterios de aceptación:* Al registrarse `viewed_at` en la entrega de la última lección del curso, la inscripción cambia a `COMPLETED` y deja de generar nuevos envíos de ese curso.



---

### 3. Sistema / Cron y proveedor de WhatsApp (Simulador $\rightarrow$ API oficial)

* **HU-08 — Ejecutar el cron de forma idempotente:** Como sistema programado, quiero ejecutar el proceso diario evitando envíos duplicados de la misma lección en la misma fecha ante reintentos o ejecuciones repetidas.
* *Criterios de aceptación:* La restricción por entrega/lección/fecha y la verificación de estado impiden enviar dos veces la misma clase el mismo día.


* **HU-09 — Cambiar entre simulador local y API oficial de WhatsApp:** Como desarrollador, quiero desacoplar el envío y la recepción de eventos de lectura tras una interfaz configurable para usar el simulador local hoy y migrar a la API oficial de WhatsApp en el futuro sin reescribir el cron.
* *Criterios de aceptación:* El proveedor se selecciona por configuración y ambos actualizan los mismos campos de estado, `provider_message_id`, `sent_at` y `viewed_at` en `lesson_deliveries`.


* **HU-10 — Simular lectura en entorno local:** Como desarrollador en pruebas, quiero poder marcar una entrega como leída (`viewed_at`) desde el simulador o el panel de Next.js para probar tanto el bloqueo por falta de lectura como el avance y cierre del curso.
* *Criterios de aceptación:* Marcar una entrega como leída actualiza `viewed_at` y, si corresponde a la última lección, dispara el estado `COMPLETED` de la inscripción.



¿Quieres que bajemos alguna de estas historias a **casos de prueba** o a los **endpoints / funciones** exactas del cron en Next.js?