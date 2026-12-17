@startuml
left to right direction
skinparam packageStyle rectangle
skinparam monochrome false
skinparam shadowing false

title Casos de Uso - Plataforma de Cursos Diarios por WhatsApp

actor "Administrador" as Admin
actor "Alumno" as Student
actor "Planificador / Cron" as Cron
actor "Proveedor WhatsApp\n(Simulador Local / API Oficial)" as WA

rectangle "Sistema de Cursos Diarios (Next.js + ORM)" {

  package "Gestión de Contenido y Matrícula" {
    usecase "UC-01: Crear y configurar\ncurso" as UC01
    usecase "UC-02: Agregar y ordenar\nlección diaria\n(Audio / Video / Enlace)" as UC02
    usecase "UC-03: Registrar usuario e\ninscribir a un curso" as UC03
    usecase "UC-04: Consultar entregas,\nlecturas y progreso" as UC04
  }

  package "Entrega Diaria y Seguimiento de Lectura" {
    usecase "UC-05: Ejecutar envío diario\nprogramado" as UC05
    usecase "UC-06: Validar lectura de\nlección previa" as UC06
    usecase "UC-07: Enviar lección por\nWhatsApp y registrar envío" as UC07
    usecase "UC-08: Registrar lectura\nde lección" as UC08
    usecase "UC-09: Completar curso al\nleer última lección" as UC09
    usecase "UC-10: Simular lectura en\nentorno local" as UC10
  }
}

' Relaciones del Administrador
Admin --> UC01
Admin --> UC02
Admin --> UC03
Admin --> UC04
Admin --> UC10

' Relaciones del Alumno
Student --> UC08 : "lee lección / abre recurso"

' Relaciones del Planificador / Cron
Cron --> UC05

' Relaciones con Proveedor WhatsApp
UC07 --> WA
WA --> UC08 : "notifica evento read / webhook"

' Inclusiones y extensiones de negocio
UC05 ..> UC06 : "<<include>>"
UC05 ..> UC07 : "<<include>>"
UC08 ..> UC09 : "<<extend>>\n[es última lección]"
UC10 ..> UC08 : "<<include>>"

@enduml