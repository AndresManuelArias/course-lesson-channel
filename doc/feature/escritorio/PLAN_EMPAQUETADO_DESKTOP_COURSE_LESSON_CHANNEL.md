# Especificación para OpenCode: empaquetado de Course Lesson Channel como aplicación de escritorio para Windows

## 1. Objetivo

Analizar y diseñar la conversión del proyecto existente **Course Lesson Channel** en una aplicación de escritorio para Windows, distribuida mediante un instalador (`.exe`), sin exigir al usuario final instalar Node.js, npm, pnpm, SQLite ni herramientas de desarrollo.

Repositorio:
- https://github.com/AndresManuelArias/course-lesson-channel

La solución debe conservar la aplicación web actual y sus funcionalidades. La versión de escritorio debe añadirse como una modalidad de distribución independiente, no como una migración que reemplace Next.js.

**Alcance de esta tarea:** realizar una inspección técnica del repositorio y producir un plan de desarrollo detallado. No implementar cambios todavía.

## 2. Instrucciones obligatorias para el agente

1. Inspeccionar el repositorio real y su estado actual antes de proponer cambios.
2. No asumir que las rutas, scripts, dependencias o configuraciones descritas en este documento siguen exactamente iguales: verificarlas en el código.
3. No modificar, crear, eliminar ni renombrar archivos del proyecto durante esta fase.
4. No instalar dependencias ni ejecutar comandos que alteren lockfiles, configuración o datos.
5. No reemplazar Next.js, Prisma, SQLite, Baileys ni la arquitectura de dominio existente sin justificar técnicamente una necesidad real.
6. Mantener la versión web actual funcional y con su flujo de desarrollo y compilación independiente.
7. Identificar los cambios mínimos necesarios para incorporar una distribución desktop.
8. Entregar un plan por fases, con archivos afectados, riesgos, pruebas y criterios de aceptación.
9. Si falta información para decidir, registrar la pregunta y presentar alternativas con ventajas y desventajas; no inventar decisiones.
10. No iniciar la implementación hasta recibir aprobación explícita del usuario.

## 3. Contexto técnico conocido que debe verificarse

El análisis previo del repositorio identificó los siguientes elementos. Verificar cada uno:

- Next.js 16, App Router y TypeScript.
- Route Handlers bajo `src/app/api`.
- Configuración `output: "standalone"` en `next.config.ts`.
- Prisma con SQLite como base de datos.
- Integración de WhatsApp mediante Baileys, además de otros proveedores o simuladores.
- `node-cron` para tareas programadas.
- Inicialización del scheduler desde `src/instrumentation.ts`.
- Script `package:windows` que ejecuta un build y `scripts/package-windows-standalone.mjs`.
- Uso de directorios locales para autenticación de Baileys y archivos adjuntos.

No considerar este inventario como sustituto de la inspección actual.

## 4. Resultado funcional esperado

La aplicación de escritorio debe permitir que un usuario:

1. Descargue e instale un único instalador de Windows.
2. Ejecute la aplicación desde un acceso directo.
3. Utilice la interfaz React/Next.js existente.
4. Utilice los endpoints existentes de `src/app/api`.
5. Configure y conecte su propia cuenta de WhatsApp mediante el mecanismo QR de Baileys, cuando corresponda.
6. Mantenga sus datos, sesiones, archivos y configuración entre reinicios y actualizaciones.
7. Utilice el scheduler mientras la aplicación esté activa.
8. Desinstale la aplicación sin dejar procesos activos.

El usuario final **no debe instalar**:
- Node.js.
- npm o pnpm.
- SQLite como servidor o aplicación independiente.
- Prisma CLI.
- Herramientas de compilación.
- Dependencias de desarrollo.

La aplicación sí necesitará conexión a Internet para WhatsApp y otros servicios externos que el producto requiera. No prometer funcionamiento totalmente offline de los servicios externos.

## 5. Arquitectura objetivo a evaluar

Evaluar como opción principal **Electron + Next.js standalone**, preservando Next.js como servidor local.

### Responsabilidades propuestas

**Electron Main Process**
- Crear y administrar la ventana de escritorio.
- Iniciar el servidor Next.js local como proceso hijo o mediante una estrategia equivalente validada.
- Esperar a que el servidor esté disponible antes de cargar la interfaz.
- Administrar el cierre ordenado de la aplicación y del servidor.
- Gestionar la bandeja del sistema si se aprueba ese comportamiento.
- Resolver el directorio de datos persistentes mediante `app.getPath("userData")`.
- Evitar exponer APIs privilegiadas innecesarias al renderer.

**Next.js**
- Conservar páginas, componentes, estilos y lógica de interfaz.
- Conservar los Route Handlers existentes en `src/app/api`.
- Ejecutarse en runtime Node.js local.
- Mantener compatibilidad con `output: "standalone"` si el análisis confirma que es adecuado.

**Servicios de aplicación**
- Mantener Baileys y sus conexiones bajo un gestor de ciclo de vida controlado.
- Mantener Prisma/SQLite.
- Mantener el scheduler, evitando inicializaciones duplicadas.
- Separar datos mutables del usuario de los archivos empaquetados de la aplicación.

### Restricciones de seguridad

- El servidor local debe escuchar únicamente en `127.0.0.1`, no en `0.0.0.0`, salvo justificación excepcional.
- Evaluar protección contra peticiones locales no autorizadas (por ejemplo, origen, token local o mecanismo equivalente). No asumir que localhost por sí solo es una frontera de seguridad suficiente.
- Configurar `contextIsolation: true` y `nodeIntegration: false`.
- Usar `preload` con una API pequeña y explícita si se necesita comunicación Electron-renderer.
- No exponer `ipcRenderer`, filesystem, shell ni APIs Node completas al frontend.
- No guardar credenciales o sesiones dentro de `Program Files`, `resources` o el paquete de aplicación.
- No registrar tokens, credenciales, claves o contenido privado de mensajes en logs.
- Revisar la política de acceso a endpoints administrativos y de cron.

## 6. Empaquetado y distribución

Evaluar `electron-builder` como primera opción, comparándolo brevemente con Electron Forge si existe una razón técnica relevante.

El instalador debe incluir:
- Electron y su runtime Node.js integrado.
- Chromium incluido por Electron.
- Build standalone de Next.js.
- Recursos estáticos requeridos (`.next/static` y `public`, según el resultado real del build).
- Dependencias de producción requeridas por el servidor.
- Baileys y sus dependencias.
- Prisma Client y el motor/binarios nativos correctos para Windows.
- Migraciones de Prisma y mecanismo seguro para aplicarlas.
- Archivos de configuración y recursos necesarios.

No incluir:
- Node.js instalado globalmente.
- npm/pnpm para el usuario.
- Prisma CLI como requisito del usuario final.
- Instaladores de SQLite.

### Compatibilidad nativa

Investigar y documentar:
- Compatibilidad de Prisma Client y sus query engines con el runtime de Electron.
- Versión de Node ABI usada por Electron.
- Si es necesario reconstruir módulos nativos para Electron.
- Arquitectura objetivo (x64 y, si aplica, arm64).
- Cómo producir builds Windows desde Linux o si se requiere Windows/CI Windows.
- Cómo validar el instalador en una máquina virtual o Windows limpio sin Node instalado.

No asumir que `output: "standalone"` incluye automáticamente todos los recursos externos o binarios nativos.

## 7. Persistencia y rutas de datos

Todos los datos modificables por el usuario deben residir fuera del directorio de instalación, usando una ubicación equivalente a:

`app.getPath("userData")`

Proponer una estructura como esta, adaptada a las necesidades reales del repositorio:

```text
%APPDATA%/<NombreAplicacion>/
├── database/
│   └── application.sqlite
├── whatsapp/
│   └── <sesion-o-auth-state>/
├── uploads/
├── config/
└── logs/
```

Verificar y proponer el tratamiento de:

- `DATABASE_URL` y ruta SQLite de Prisma.
- Archivos de autenticación de Baileys.
- Archivos adjuntos o uploads.
- Logs.
- Configuración local.
- Backups y recuperación de datos.
- Migraciones entre versiones.

No usar `public/uploads` ni directorios dentro del paquete para almacenar archivos generados durante la operación. Los archivos estáticos de solo lectura sí pueden permanecer en el paquete.

El agente debe identificar todas las rutas absolutas/relativas actuales que deban convertirse en rutas configurables.

## 8. Ciclo de vida de Baileys

Analizar cómo se crea, conserva y cierra la conexión actual.

El diseño debe garantizar:
- Una instancia controlada del gestor de WhatsApp por instalación o por sesión según el modelo actual.
- No crear una nueva conexión en cada petición HTTP.
- Persistencia de credenciales en el directorio de usuario.
- Recuperación controlada después de reiniciar la aplicación.
- Cierre ordenado al salir.
- Tratamiento de reconexiones, logout, QR expirado y errores.
- Protección de credenciales y logs.
- Evitar instancias duplicadas al reiniciar el servidor Next.js.

Documentar los límites operativos: la conexión local depende de que el equipo esté encendido, la aplicación/servicio esté ejecutándose y exista conexión a Internet. No afirmar que seguirá funcionando con el equipo apagado.

## 9. Scheduler y procesos en segundo plano

Inspeccionar `src/instrumentation.ts`, `node-cron` y el endpoint de tareas programadas.

Definir:
- Quién inicia el scheduler y en qué momento.
- Cómo se garantiza una sola instancia.
- Cómo se detiene correctamente.
- Qué sucede si el usuario cierra la ventana.
- Qué sucede si Windows suspende o apaga el equipo.
- Cómo se evita ejecutar dos veces una tarea tras una reconexión o reinicio.
- Si el scheduler debe seguir activo al cerrar la ventana y minimizar a la bandeja.

**Decisión pendiente del usuario:** confirmar si cerrar la ventana debe minimizar la aplicación a la bandeja y mantenerla activa, o si debe cerrar completamente el proceso. El plan debe presentar ambas alternativas y sus consecuencias.

No implementar un scheduler adicional en Electron si el scheduler actual de Next.js puede mantenerse de forma segura.

## 10. Conservar la aplicación web

La versión web debe continuar siendo utilizable y desplegable con su configuración actual.

El agente debe proponer:
- Separación de scripts `web` y `desktop`.
- Configuración de Electron aislada en una carpeta propia (por ejemplo `desktop/`).
- Reutilización de lógica compartida sin duplicarla.
- Variables de entorno diferenciadas para web y escritorio.
- Evitar que la compilación desktop altere el comportamiento del build web.
- Mantener los comandos actuales de desarrollo, lint, test y build, salvo cambios justificados.

No convertir toda la aplicación en una aplicación Electron-only.

## 11. Pruebas obligatorias que debe contemplar el plan

### Build e instalación
- Build web actual sin regresiones.
- Build standalone.
- Build del instalador Windows.
- Instalación en Windows limpio sin Node.js, npm, pnpm ni SQLite instalados.
- Inicio desde acceso directo.
- Desinstalación.

### Aplicación
- Carga de páginas y recursos estáticos.
- Funcionamiento de los endpoints `app/api`.
- Errores de servidor y apagado ordenado.
- Reinicio de la aplicación.

### Base de datos
- Creación inicial de SQLite.
- Ejecución de migraciones.
- Lectura y escritura.
- Persistencia tras reinicio.
- Actualización sin pérdida de datos.
- Manejo de base de datos ausente, corrupta o bloqueada.

### WhatsApp
- Generación y visualización del QR.
- Vinculación.
- Envío y recepción, según las funciones existentes.
- Persistencia de sesión.
- Reconexión.
- Cierre ordenado.
- Verificación de que no se generan sesiones duplicadas.

### Scheduler
- Inicio único.
- Ejecución de una tarea de prueba.
- Comportamiento al minimizar/cerrar.
- Recuperación tras reinicio.
- Protección contra ejecuciones duplicadas.

### Seguridad
- Servidor no accesible desde la red local.
- Endpoints locales protegidos según el diseño.
- Aislamiento del renderer.
- Datos privados fuera de la carpeta de instalación.
- Ausencia de secretos en logs.

## 12. Entregables solicitados al agente

Crear un documento de planificación, sin implementar, que incluya:

1. **Diagnóstico del repositorio:** estructura real, tecnologías, scripts, rutas y puntos de entrada.
2. **Arquitectura propuesta:** diagrama y responsabilidades de Electron, Next.js y servicios.
3. **Comparación de alternativas:** Electron frente a Tauri únicamente en lo que afecte al proyecto actual. No cambiar de tecnología por preferencia personal.
4. **Inventario de archivos:** archivos existentes que habría que modificar y nuevos archivos que habría que crear, con motivo de cada cambio.
5. **Estrategia de empaquetado:** runtime, Next standalone, Prisma, SQLite, Baileys y recursos estáticos.
6. **Estrategia de persistencia:** directorios y migraciones.
7. **Estrategia de procesos:** servidor Next, Baileys y scheduler.
8. **Seguridad:** riesgos y mitigaciones.
9. **Plan por fases:** dependencias, tareas, orden recomendado y estimación relativa (pequeña/media/grande).
10. **Plan de pruebas:** casos y criterios de aceptación.
11. **Riesgos y decisiones pendientes:** especialmente comportamiento de bandeja del sistema y cierre.
12. **Comandos de build y distribución** propuestos, sin ejecutarlos.

Guardar el documento de planificación en una ubicación claramente identificada, por ejemplo:

`docs/desktop/PLAN_EMPAQUETADO_WINDOWS.md`

Si el repositorio ya tiene una convención documental, respetarla. Durante esta fase, la única modificación permitida es crear el documento de planificación si el usuario lo autoriza expresamente. Si no hay autorización para escribirlo, mostrar el contenido como respuesta sin tocar el repositorio.

## 13. Criterios de aceptación del plan

El plan se considera completo cuando:
- Se ha inspeccionado el código real, no solo el README.
- Cada recomendación está asociada a archivos o componentes existentes.
- No propone instalar Node.js ni SQLite en el equipo del usuario.
- No requiere reescribir Next.js ni la lógica de negocio.
- Mantiene la versión web.
- Explica cómo incluir y validar los binarios de Prisma/SQLite y las dependencias nativas.
- Resuelve el almacenamiento persistente fuera del paquete.
- Define el ciclo de vida de Baileys y del scheduler.
- Incluye pruebas en Windows limpio.
- Distingue claramente las decisiones confirmadas de las pendientes.
- No se ha implementado ningún cambio de código.

## 14. Instrucción final

**En esta ejecución, actúa exclusivamente como arquitecto y analista. Inspecciona el repositorio y redacta el plan. No implementes Electron, no agregues dependencias, no modifiques scripts, no cambies configuraciones y no alteres la aplicación web. Espera aprobación antes de comenzar cualquier fase de desarrollo.**
