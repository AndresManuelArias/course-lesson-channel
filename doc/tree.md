src/
├── app/                          # Adaptadores de entrada (Next.js App Router)
│   ├── (admin)/                  # Panel web: cursos, lecciones, usuarios, entregas
│   │   ├── courses/
│   │   ├── users/
│   │   └── deliveries/
│   └── api/                      # Route Handlers (HTTP, disparador de cron, webhooks/simulador)
│       ├── cron/daily-lessons/
│       └── whatsapp/events/
├── domain/                       # Núcleo hexagonal (entidades y reglas de negocio puras)
│   ├── entities/                 # User, Course, Lesson, Enrollment, LessonDelivery
│   └── rules/                    # Validación de lectura previa, avance y cierre de curso
├── application/                  # Orquestación y contratos (puertos)
│   ├── ports/
│   │   ├── in/                   # Contratos de casos de uso
│   │   └── out/                  # WhatsAppPort y repositorios (Enrollment, LessonDelivery, etc.)
│   └── usecases/                 # RunDailyLessonsCron, MarkDeliveryRead, CreateCourse, etc.
├── adapters/                     # Adaptadores de salida (implementaciones técnicas)
│   ├── persistence/              # Repositorios con Prisma o Drizzle (SQLite -> PostgreSQL)
│   ├── whatsapp/                 # LocalSimulatorAdapter y MetaCloudAdapter
│   └── media/                    # Resolución/subida de URLs o medios (audio/video/enlace)
├── infrastructure/               # Composición y configuración (DI, env, logger, DB client)
│   ├── container.ts              # Inyección según WHATSAPP_PROVIDER y conexión ORM
│   └── config/
└── db/                           # Esquema y migraciones del ORM (SQLite / PostgreSQL)