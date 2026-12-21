/**
 * GET /api-docs
 * Minimal Swagger UI (CDN) for local/manual API testing.
 * No extra npm dependency required.
 */
export async function GET(): Promise<Response> {
  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Holy Course Bible - API Docs</title>
    <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" />
    <style>
      body { margin: 0; background: #fafafa; }
      .topbar { display: none; }
      .notice { font-family: system-ui, -apple-system, sans-serif; padding: 12px 16px; background: #111827; color: #e5e7eb; font-size: 14px; line-height: 1.4; }
      .notice code { background: #374151; padding: 2px 6px; border-radius: 4px; }
      .notice a { color: #93c5fd; }
    </style>
  </head>
  <body>
    <div class="notice">
      <strong>Local API docs / tester.</strong>
      Use <code>POST /api/simulator/read</code> with a <code>deliveryId</code> to mark a lesson as read (end-to-end local test).
      OpenAPI JSON: <a href="/api/openapi">/api/openapi</a>.
      <br />
      Simulator guard: works without secret when <code>WHATSAPP_PROVIDER=local</code>. If not local, set Authorize/Bearer to <code>CRON_SECRET</code>.
    </div>
    <div id="swagger-ui"></div>
    <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
    <script>
      window.onload = () => {
        window.ui = SwaggerUIBundle({
          url: '/api/openapi',
          dom_id: '#swagger-ui',
          deepLinking: true,
          presets: [SwaggerUIBundle.presets.apis],
          layout: 'BaseLayout',
          tryItOutEnabled: true,
          displayRequestDuration: true,
        });
      };
    </script>
  </body>
</html>`;

  return new Response(html, {
    status: 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}
