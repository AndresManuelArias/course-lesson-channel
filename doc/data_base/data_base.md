@startuml
skinparam linetype ortho
skinparam monochrome false
skinparam shadowing false

entity "users" as users {
  * id : VARCHAR <<PK>>
  --
  * name : VARCHAR
  * whatsapp_phone : VARCHAR <<UNIQUE>>
  * timezone : VARCHAR
  * opted_in : BOOLEAN
  * is_active : BOOLEAN
  * created_at : TIMESTAMP
}

entity "courses" as courses {
  * id : VARCHAR <<PK>>
  --
  * title : VARCHAR
  * description : TEXT
  * send_time_local : VARCHAR
  * is_published : BOOLEAN
  * created_at : TIMESTAMP
  * updated_at : TIMESTAMP
}

entity "lessons" as lessons {
  * id : VARCHAR <<PK>>
  --
  * course_id : VARCHAR <<FK>>
  * order_index : INT
  * title : VARCHAR
  * content_type : VARCHAR
  * media_url : TEXT
  * external_url : TEXT
  * caption : TEXT
  * created_at : TIMESTAMP
}

entity "enrollments" as enrollments {
  * id : VARCHAR <<PK>>
  --
  * user_id : VARCHAR <<FK>>
  * course_id : VARCHAR <<FK>>
  * current_order_index : INT
  * status : VARCHAR
  * last_sent_at : TIMESTAMP
  * created_at : TIMESTAMP
}

entity "lesson_deliveries" as lesson_deliveries {
  * id : VARCHAR <<PK>>
  --
  * user_id : VARCHAR <<FK>>
  * enrollment_id : VARCHAR <<FK>>
  * lesson_id : VARCHAR <<FK>>
  * scheduled_for_date : DATE
  * status : VARCHAR
  * sent_at : TIMESTAMP
  * viewed_at : TIMESTAMP
  * provider_message_id : VARCHAR
  * error_message : TEXT
  * created_at : TIMESTAMP
}

courses ||--o{ lessons : "contiene (order_index)"
users ||--o{ enrollments : "inscribe"
courses ||--o{ enrollments : "recibe alumnos"
users ||--o{ lesson_deliveries : "cursa / recibe"
enrollments ||--o{ lesson_deliveries : "genera entregas"
lessons ||--o{ lesson_deliveries : "lección diaria"

@enduml