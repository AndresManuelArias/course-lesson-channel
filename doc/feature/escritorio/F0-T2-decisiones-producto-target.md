# F0-T2 — Decisiones de producto/target (desktop)

Fecha: 2026-12-23  
Agente: `arquitecto`  
Estado: Propuesto (requiere aprobación)

## 1) Cierre de ventana vs minimizar a bandeja

### Contexto
El scheduler de lecciones corre dentro del proceso Next (`node-cron` cada minuto) y depende de que la app esté activa. Si la app se cierra, no se ejecutan envíos programados.

### Alternativas

| Alternativa | Comportamiento | Ventajas | Desventajas | Recomendación |
|---|---|---|---|---|
| A. Cerrar completamente (default seguro) | Cerrar ventana termina server child + cron + Baileys y sale. | Simple, predecible, sin procesos ocultos; evita sesiones duplicadas. | No envía lecciones programadas con app cerrada. | **Default inicial** |
| B. Minimizar a bandeja | Cerrar ventana oculta a tray; app/scheduler siguen activos. Menú tray: Abrir / Salir. | Mantiene envíos programados; UX esperada para app de fondo. | Usuario puede no notar app activa; requiere manejo de single-instance y "Salir" explícito. | Opcional (fase posterior) |
| C. Configurable (toggle) | Ajuste “Al cerrar: salir / minimizar a bandeja”, default salir. | Flexibilidad sin imponer comportamiento. | Más UI/config/QA. | **Objetivo recomendado** |

### Decisión propuesta
- **MVP:** Alternativa A (cerrar completamente) + single-instance + cierre ordenado.
- **V1.1:** Alternativa C (toggle en configuración), con default “Salir completamente” y opción “Minimizar a bandeja”.
- **Regla:** el instalador/primer inicio debe informar que los envíos automáticos requieren la app en ejecución.

**Pendiente de aprobación del usuario:** elegir A, B o C.

## 2) Target Windows

| Decisión | Propuesta | Motivo |
|---|---|---|
| Arquitectura | **Windows x64 (win-x64) obligatorio**; arm64 opcional solo si hay demanda. | Mayor compatibilidad de usuarios/VMs; Prisma/Baileys/Electron deben validarse por ABI. |
| Versión mínima | Windows 10 64-bit (o la mínima soportada por la versión de Electron elegida). | Alinear con soporte de Electron/Chromium. |
| Distribución | Instalador **NSIS (.exe)** por electron-builder. | Requisito del usuario (instalador .exe) y flujo estándar. |
| Artefactos | `Setup.exe` (NSIS) + opcional portable zip para diagnóstico. | Instalación normal + soporte técnico. |

**Pendiente:** confirmar si se necesita Windows 7/8 (no recomendado) o solo Windows 10/11.

## 3) Política de actualización y firma

### Actualización
| Alternativa | Ventajas | Desventajas | Recomendación |
|---|---|---|---|
| Manual (descargar nuevo instalador) | Simple, sin infraestructura de update. | Usuario debe actualizar manualmente. | **MVP** |
| Auto-update (electron-updater) | Mejor adopción de fixes. | Requiere firma, feed (GitHub Releases/S3), QA de actualización. | Fase posterior |

### Firma de código (Windows)
| Alternativa | Ventajas | Desventajas | Recomendación |
|---|---|---|---|
| Sin firma | Cero costo inicial. | SmartScreen/antivirus puede bloquear; menor confianza. | Solo pruebas internas |
| Firma OV/EV | Reduce advertencias SmartScreen, confianza de instalación. | Costo/gestión de certificado. | **Recomendado para distribución real** |

### Decisión propuesta
- **MVP/pruebas internas:** update manual + instalador sin firma (documentar advertencia SmartScreen).
- **Distribución real:** firma de código + update manual inicialmente; evaluar auto-update cuando haya canal estable.
- **Datos:** update no debe tocar `userData` (DB/uploads/auth). Migraciones DB se ejecutan al iniciar nueva versión.

**Pendiente:** ¿habrá certificado de firma y canal de releases (GitHub Releases)?

## 4) Validación cruzada Linux (impacto en decisiones)
- Generar también paquete Linux (AppImage/deb) para smoke test predictivo: arranque, rutas, DB, uploads, cron, Baileys.
- No sustituye QA Windows (NSIS, Prisma engine Windows, rutas/permisos/SmartScreen).

## 5) Resumen de decisiones para aprobar
1. Cierre: **A (MVP) / C (objetivo)**.
2. Target: **Windows 10/11 x64, NSIS**.
3. Update: **manual MVP**.
4. Firma: **sin firma para pruebas internas; firma para distribución real**.

## 6) Aprobación
- Aprobación del usuario: **2026-12-23** (“apruebo la solucion…”).
- Condición de trabajo: se permiten ajustes durante la implementación según hallazgos técnicos, priorizando que el usuario pueda ejecutar el programa.
