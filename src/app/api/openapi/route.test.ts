import { describe, expect, it } from "vitest";

describe("GET /api/openapi", () => {
  it("returns an OpenAPI spec including the simulator endpoint", async () => {
    const { GET } = await import("./route");

    const res = await GET(new Request("http://localhost/api/openapi"));
    expect(res.status).toBe(200);

    const body = (await res.json()) as {
      openapi: string;
      paths: Record<string, unknown>;
      info: { title: string };
    };

    expect(body.openapi).toMatch(/^3\./);
    expect(body.info.title).toMatch(/Holy Course Bible/);
    expect(body.paths["/api/simulator/read"]).toBeTruthy();
    expect(body.paths["/api/cron/daily-lessons"]).toBeTruthy();
    expect(body.paths["/api/whatsapp/events"]).toBeTruthy();
  });
});
