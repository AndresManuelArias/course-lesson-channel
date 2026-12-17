@startuml
skinparam packageStyle rectangle
skinparam monochrome false
skinparam shadowing false
skinparam linetype ortho

title Arquitectura Hexagonal - Cursos Diarios por WhatsApp (Next.js + ORM)

package "Adapters: Driving (Entrada)" as driving {
  package "ui.admin\n(Next.js App Router / React / TS)" as ui_admin {
  }
  package "http.api\n(Next.js Route Handlers / Cron / Webhooks)" as http_api {
  }
}

package "Application\n(Casos de Uso y Puertos)" as application {
  package "ports.in\n(Interfaces de Casos de Uso)" as ports_in {
  }
  package "usecases\n(Programar/Enviar Clase, Validar Lectura,\nCompletar Curso, Gestionar Catálogo)" as usecases {
  }
  package "ports.out\n(WhatsAppPort, LessonDeliveryRepo,\nEnrollmentRepo, CourseRepo, UserRepo)" as ports_out {
  }
}

package "Domain\n(Núcleo de Negocio - Sin Frameworks)" as domain {
  package "entities\n(User, Course, Lesson,\nEnrollment, LessonDelivery)" as entities {
  }
  package "rules\n(Secuencia Diaria, Gate de Lectura,\nCierre de Curso, Idempotencia)" as rules {
  }
}

package "Adapters: Driven (Salida)" as driven {
  package "persistence.orm\n(Prisma / Drizzle -> SQLite / PostgreSQL)" as persistence_orm {
  }
  package "messaging.whatsapp\n(Simulador Local -> WhatsApp Cloud API)" as messaging_whatsapp {
  }
  package "media.storage\n(Almacenamiento Audio / Video / Enlaces)" as media_storage {
  }
}

' Dependencias de entrada hacia puertos/casos de uso
ui_admin ..> ports_in : "<<use>>"
http_api ..> ports_in : "<<use>>"
ports_in <|.. usecases

' Dependencias de aplicación hacia dominio y puertos de salida
usecases ..> entities : "<<use>>"
usecases ..> rules : "<<use>>"
usecases ..> ports_out : "<<use>>"
rules ..> entities : "<<use>>"

' Dependencias de adaptadores de salida implementando puertos de aplicación
ports_out <|.. persistence_orm
ports_out <|.. messaging_whatsapp
ports_out <|.. media_storage

note bottom of domain
  El núcleo (Domain) no depende de Next.js,
  ORM, SQLite/PostgreSQL ni WhatsApp.
end note

@enduml