/**
 * GET /api/openapi
 * Minimal OpenAPI 3.0 spec for local testing (Swagger UI).
 * Kept as static JSON so no extra dependencies are required.
 */
export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const origin = `${url.protocol}//${url.host}`;

  const spec = {
    openapi: "3.0.3",
    info: {
      title: "Holy Course Bible - Local API",
      version: "1.0.0",
      description:
        "Minimal OpenAPI spec for local/manual testing. Primary simulator endpoint: POST /api/simulator/read (marks a lesson delivery as read). " +
        "Simulator safety guard: allowed when WHATSAPP_PROVIDER=local; when provider is not local it requires Authorization: Bearer <CRON_SECRET> or x-simulator-secret/x-cron-secret header.",
    },
    servers: [{ url: origin, description: "Current server" }],
    tags: [
      { name: "Simulator", description: "Local simulator/testing endpoints" },
      { name: "Cron", description: "Scheduled delivery trigger" },
      { name: "WhatsApp Webhook", description: "Meta webhook + read events" },
      { name: "Courses", description: "Course management" },
    ],
    components: {
      securitySchemes: {
        bearerSecret: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "CRON_SECRET",
          description:
            "Shared secret (CRON_SECRET). Required for cron endpoint. For simulator endpoint, required only when WHATSAPP_PROVIDER is not local.",
        },
        cronSecretHeader: {
          type: "apiKey",
          in: "header",
          name: "x-cron-secret",
          description: "Alternative secret header (CRON_SECRET).",
        },
        simulatorSecretHeader: {
          type: "apiKey",
          in: "header",
          name: "x-simulator-secret",
          description:
            "Alternative simulator secret header (same value as CRON_SECRET).",
        },
      },
      schemas: {
        ErrorResponse: {
          type: "object",
          properties: {
            error: { type: "string" },
          },
          required: ["error"],
        },
        MarkDeliveryReadResult: {
          type: "object",
          properties: {
            ok: { type: "boolean" },
            outcome: {
              type: "string",
              enum: ["MARKED_READ", "ALREADY_READ", "DELIVERY_NOT_FOUND"],
            },
            deliveryId: { type: "string" },
            changed: { type: "boolean" },
            completed: { type: "boolean" },
            transitionedToCompleted: { type: "boolean" },
            enrollmentId: { type: "string", nullable: true },
            lessonId: { type: "string", nullable: true },
            viewedAt: { type: "string", format: "date-time", nullable: true },
            enrollmentStatus: {
              type: "string",
              nullable: true,
              enum: ["ACTIVE", "COMPLETED", null],
            },
          },
          required: [
            "ok",
            "outcome",
            "deliveryId",
            "changed",
            "completed",
            "transitionedToCompleted",
          ],
        },
        SimulatorReadRequest: {
          type: "object",
          properties: {
            deliveryId: {
              type: "string",
              description: "Lesson delivery ID to mark as read",
              example: "delivery_123",
            },
          },
          required: ["deliveryId"],
        },
        CronRunResult: {
          type: "object",
          description: "RunDailyLessonsCron summary (shape may include per-enrollment results).",
          properties: {
            scheduledForDate: { type: "string", example: "2026-12-21" },
            processed: { type: "integer" },
            sent: { type: "integer" },
            skipped: { type: "integer" },
            completed: { type: "integer" },
            failed: { type: "integer" },
            results: { type: "array", items: { type: "object", additionalProperties: true } },
          },
        },
        WhatsAppEventResult: {
          type: "object",
          properties: {
            ok: { type: "boolean" },
            received: { type: "integer" },
            processed: { type: "integer" },
            marked: { type: "integer" },
            alreadyRead: { type: "integer" },
            notFound: { type: "integer" },
          },
        },
        CreateCourseRequest: {
          type: "object",
          properties: {
            title: { type: "string", example: "Curso de la Biblia" },
            description: { type: "string", example: "Lecciones diarias" },
            send_time_local: { type: "string", example: "07:00", description: "HH:mm (hora local del curso)" },
            is_published: { type: "boolean", example: false },
          },
          required: ["title", "send_time_local"],
        },
        Course: {
          type: "object",
          properties: {
            id: { type: "string" },
            title: { type: "string" },
            description: { type: "string" },
            send_time_local: { type: "string" },
            is_published: { type: "boolean" },
            created_at: { type: "string", format: "date-time" },
            updated_at: { type: "string", format: "date-time" },
          },
        },
        CreateLessonRequest: {
          type: "object",
          properties: {
            order_index: { type: "integer", example: 1 },
            title: { type: "string", example: "Lección 1" },
            content_type: { type: "string", enum: ["audio","video","image","document","link"], example: "audio" },
            media_url: { type: "string", nullable: true },
            external_url: { type: "string", nullable: true },
            caption: { type: "string", nullable: true },
          },
          required: ["order_index", "title", "content_type"],
        },
        Lesson: {
          type: "object",
          properties: {
            id: { type: "string" },
            course_id: { type: "string" },
            order_index: { type: "integer" },
            title: { type: "string" },
            content_type: { type: "string" },
            media_url: { type: "string", nullable: true },
            external_url: { type: "string", nullable: true },
            caption: { type: "string", nullable: true },
            created_at: { type: "string", format: "date-time" },
          },
        },
      },
    },
    paths: {
      "/api/courses": {
        get: {
          tags: ["Courses"],
          summary: "Listar cursos",
          description: "Lista cursos usando ListCoursesUseCase. En dev/desktop local no requiere secreto; en otros entornos requiere CRON_SECRET/admin secret.",
          security: [{ bearerSecret: [] }, { cronSecretHeader: [] }],
          responses: {
            "200": {
              description: "Lista de cursos",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: { courses: { type: "array", items: { $ref: "#/components/schemas/Course" } } },
                    required: ["courses"],
                  },
                },
              },
            },
            "401": { description: "No autorizado", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          },
        },
        post: {
          tags: ["Courses"],
          summary: "Crear curso",
          description: "Crea un curso usando el caso de uso existente (arquitectura hexagonal). En dev/desktop local no requiere secreto; en otros entornos requiere CRON_SECRET/admin secret.",
          security: [{ bearerSecret: [] }, { cronSecretHeader: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/CreateCourseRequest" },
              },
            },
          },
          responses: {
            "201": {
              description: "Curso creado",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: { course: { $ref: "#/components/schemas/Course" } },
                    required: ["course"],
                  },
                },
              },
            },
            "400": { description: "Request inválido", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
            "401": { description: "No autorizado", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          },
        },
      },
      "/api/courses/{courseId}/lessons": {
        post: {
          tags: ["Courses"],
          summary: "Agregar lección a un curso",
          description: "Crea una lección en el curso usando CreateLessonUseCase. En dev/desktop local no requiere secreto; en otros entornos requiere CRON_SECRET/admin secret.",
          security: [{ bearerSecret: [] }, { cronSecretHeader: [] }],
          parameters: [
            { name: "courseId", in: "path", required: true, schema: { type: "string" } }
          ],
          requestBody: {
            required: true,
            content: {
              "multipart/form-data": {
                schema: {
                  type: "object",
                  properties: {
                    order_index: { type: "integer", example: 1 },
                    title: { type: "string", example: "Lección 1" },
                    content_type: { type: "string", enum: ["audio","video","image","document","link"] },
                    caption: { type: "string" },
                    external_url: { type: "string" },
                    media_url: { type: "string" },
                    file: { type: "string", format: "binary", description: "Archivo de la lección (audio/video/image/document)" }
                  },
                  required: ["order_index", "title", "content_type"]
                }
              },
              "application/json": {
                schema: { $ref: "#/components/schemas/CreateLessonRequest" },
              },
            },
          },
          responses: {
            "201": {
              description: "Lección creada",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: { lesson: { $ref: "#/components/schemas/Lesson" } },
                    required: ["lesson"],
                  },
                },
              },
            },
            "400": { description: "Request inválido", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
            "401": { description: "No autorizado", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
            "404": { description: "Curso no encontrado", content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } } },
          },
        },
      },
      "/api/simulator/read": {
        post: {
          tags: ["Simulator"],
          summary: "Mark a delivery as read (local simulator)",
          description:
            "Marks a lesson delivery as read using the MarkDeliveryRead use case (idempotent). " +
            "Use this for local end-to-end testing of the read-gate (HU-10). " +
            "Security: allowed when WHATSAPP_PROVIDER=local; otherwise requires CRON_SECRET via Bearer/x-simulator-secret/x-cron-secret.",
          parameters: [
            {
              name: "deliveryId",
              in: "query",
              required: false,
              schema: { type: "string" },
              description:
                "Delivery ID (alternative to JSON body). If query param is present it is used; otherwise JSON body.deliveryId is used.",
            },
          ],
          requestBody: {
            required: false,
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/SimulatorReadRequest" },
                examples: {
                  markRead: {
                    summary: "Mark delivery as read",
                    value: { deliveryId: "delivery_123" },
                  },
                },
              },
            },
          },
          responses: {
            "200": {
              description: "Delivery marked as read (or already read)",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/MarkDeliveryReadResult" },
                },
              },
            },
            "400": {
              description: "Invalid request (missing deliveryId / invalid JSON)",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
            "401": {
              description: "Unauthorized (non-local provider without valid secret)",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
            "404": {
              description: "Delivery not found",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/MarkDeliveryReadResult" },
                },
              },
            },
            "500": {
              description: "Internal server error",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
          },
        },
      },
      "/api/cron/daily-lessons": {
        get: {
          tags: ["Cron"],
          summary: "Run daily lessons cron (GET)",
          description:
            "Triggers RunDailyLessonsCron. Protected by CRON_SECRET. scheduledForDate defaults to current UTC date (YYYY-MM-DD).",
          security: [{ bearerSecret: [] }, { cronSecretHeader: [] }],
          parameters: [
            {
              name: "date",
              in: "query",
              required: false,
              schema: { type: "string", example: "2026-12-21" },
              description: "Scheduled date (YYYY-MM-DD). Alias: scheduledForDate.",
            },
            {
              name: "scheduledForDate",
              in: "query",
              required: false,
              schema: { type: "string", example: "2026-12-21" },
              description: "Scheduled date (YYYY-MM-DD). Alias of date.",
            },
          ],
          responses: {
            "200": {
              description: "Cron run summary",
              content: {
                "application/json": { schema: { $ref: "#/components/schemas/CronRunResult" } },
              },
            },
            "400": {
              description: "Invalid date",
              content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
            },
            "401": {
              description: "Unauthorized",
              content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
            },
            "500": {
              description: "Internal server error",
              content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
            },
          },
        },
        post: {
          tags: ["Cron"],
          summary: "Run daily lessons cron (POST)",
          description:
            "Triggers RunDailyLessonsCron. Protected by CRON_SECRET. Accepts optional JSON body with scheduledForDate/date.",
          security: [{ bearerSecret: [] }, { cronSecretHeader: [] }],
          requestBody: {
            required: false,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    scheduledForDate: { type: "string", example: "2026-12-21" },
                    date: { type: "string", example: "2026-12-21" },
                  },
                },
              },
            },
          },
          responses: {
            "200": {
              description: "Cron run summary",
              content: {
                "application/json": { schema: { $ref: "#/components/schemas/CronRunResult" } },
              },
            },
            "400": {
              description: "Invalid body/date",
              content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
            },
            "401": {
              description: "Unauthorized",
              content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
            },
            "500": {
              description: "Internal server error",
              content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
            },
          },
        },
      },
      "/api/whatsapp/events": {
        get: {
          tags: ["WhatsApp Webhook"],
          summary: "Meta webhook verification / health",
          description:
            "Meta WhatsApp webhook verification (hub.mode/hub.verify_token/hub.challenge). Returns 200 ok when no hub params.",
          parameters: [
            { name: "hub.mode", in: "query", required: false, schema: { type: "string" } },
            { name: "hub.verify_token", in: "query", required: false, schema: { type: "string" } },
            { name: "hub.challenge", in: "query", required: false, schema: { type: "string" } },
          ],
          responses: {
            "200": { description: "Challenge (text/plain) or ok JSON" },
            "403": {
              description: "Forbidden (invalid verification token)",
              content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
            },
            "500": {
              description: "Internal server error",
              content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
            },
          },
        },
        post: {
          tags: ["WhatsApp Webhook"],
          summary: "Receive read events (Meta webhook / local simulator payload)",
          description:
            "Normalizes read events and marks deliveries as read (idempotent). Supports local payloads ({deliveryId}) and Meta status webhooks (statuses[].status='read'). " +
            "When WHATSAPP_META_APP_SECRET is configured, Meta-shaped payloads or signed requests require valid x-hub-signature-256. " +
            "Local/non-Meta payloads require WHATSAPP_PROVIDER=local or a valid shared secret (Authorization: Bearer <CRON_SECRET> / x-simulator-secret / x-cron-secret); unauthorized local payloads are rejected.",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: { type: "object", additionalProperties: true },
                examples: {
                  localDeliveryId: {
                    summary: "Local simulator payload",
                    value: { deliveryId: "delivery_123" },
                  },
                  localProviderMessageId: {
                    summary: "Local payload by provider message id",
                    value: { providerMessageId: "wamid.ABC123" },
                  },
                  metaRead: {
                    summary: "Meta status webhook (read)",
                    value: {
                      object: "whatsapp_business_account",
                      entry: [
                        {
                          changes: [
                            {
                              value: {
                                statuses: [{ id: "wamid.ABC123", status: "read" }],
                              },
                            },
                          ],
                        },
                      ],
                    },
                  },
                },
              },
            },
          },
          responses: {
            "200": {
              description: "Accepted (including duplicates/no-op)",
              content: {
                "application/json": { schema: { $ref: "#/components/schemas/WhatsAppEventResult" } },
              },
            },
            "400": {
              description: "Invalid JSON",
              content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
            },
            "401": {
              description: "Invalid Meta signature or unauthorized local payload",
              content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
            },
            "500": {
              description: "Internal server error",
              content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
            },
          },
        },
      },
    },
  };

  return Response.json(spec, {
    status: 200,
    headers: {
      "cache-control": "no-store",
    },
  });
}
