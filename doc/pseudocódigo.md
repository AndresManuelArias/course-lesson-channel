PARA CADA inscripción activa (enrollment) elegible hoy:
  1. Obtener la lección objetivo (target_order = enrollment.current_order_index).
     Si no existe lección para target_order:
       Marcar enrollment.status = 'COMPLETED' y continuar.

  2. Si target_order > 1:
     Buscar entrega de la lección anterior (order_index = target_order - 1).
     Si NO existe o su viewed_at ES NULO:
       // Regla: si la anterior no fue leída, no se envía la siguiente
       Continuar con el siguiente alumno.

  3. Verificar si ya existe delivery para (enrollment.id, lesson.id, hoy):
     Si ya está en estado 'SENT' o 'DELIVERED':
       Continuar con el siguiente alumno.

  4. Enviar mensaje por WhatsApp con la lección actual:
     - Crear/actualizar lesson_delivery con status = 'SENT', sent_at = ahora().
     - Actualizar enrollment.last_sent_at = ahora().

EN EL WEBHOOK / EVENTO DE LECTURA DE UNA ENTREGA (delivery):
  1. Marcar delivery.viewed_at = ahora() (si aún era nulo).
  2. Si la lección de esa entrega es la última del curso:
       Marcar enrollment.status = 'COMPLETED'.