import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/server", () => ({
  connection: vi.fn(async () => undefined),
}));

import { GET, resolveLessonUploadPath } from "./route";

describe("uploads lesson file route", () => {
  const prevAppDataDir = process.env.APP_DATA_DIR;
  const prevDataDir = process.env.DATA_DIR;
  const prevUploadsDir = process.env.UPLOADS_DIR;
  let tempDir: string | null = null;

  afterEach(async () => {
    if (prevAppDataDir === undefined) delete process.env.APP_DATA_DIR;
    else process.env.APP_DATA_DIR = prevAppDataDir;
    if (prevDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = prevDataDir;
    if (prevUploadsDir === undefined) delete process.env.UPLOADS_DIR;
    else process.env.UPLOADS_DIR = prevUploadsDir;
    if (tempDir) {
      await rm(tempDir, { recursive: true, force: true });
      tempDir = null;
    }
  });

  it("resolves safe file names under configured lessons uploads dir", () => {
    process.env.APP_DATA_DIR = "/tmp/holy-course-data";
    delete process.env.DATA_DIR;
    delete process.env.UPLOADS_DIR;

    expect(resolveLessonUploadPath("lesson-1.mp3")).toBe(
      path.resolve("/tmp/holy-course-data/public/uploads/lessons/lesson-1.mp3"),
    );
  });

  it("rejects path traversal and invalid names", () => {
    process.env.APP_DATA_DIR = "/tmp/holy-course-data";
    expect(resolveLessonUploadPath("../secret.mp3")).toBeNull();
    expect(resolveLessonUploadPath("..\\secret.mp3")).toBeNull();
    expect(resolveLessonUploadPath("/etc/passwd")).toBeNull();
    expect(resolveLessonUploadPath("nested/file.mp3")).toBeNull();
    expect(resolveLessonUploadPath("")).toBeNull();
  });

  it("serves an existing uploaded lesson file with safe headers", async () => {
    tempDir = await mkdtemp(path.join(os.tmpdir(), "holy-uploads-"));
    process.env.APP_DATA_DIR = tempDir;
    delete process.env.DATA_DIR;
    delete process.env.UPLOADS_DIR;

    const lessonsDir = path.join(tempDir, "public", "uploads", "lessons");
    await mkdir(lessonsDir, { recursive: true });
    await writeFile(path.join(lessonsDir, "audio-1.mp3"), "hola-audio");

    const res = await GET(new Request("http://localhost/uploads/lessons/audio-1.mp3"), {
      params: { file: "audio-1.mp3" },
    });

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("audio/mpeg");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("cache-control")).toContain("immutable");
    await expect(res.text()).resolves.toBe("hola-audio");
  });

  it("returns 404 for missing or traversal attempts", async () => {
    tempDir = await mkdtemp(path.join(os.tmpdir(), "holy-uploads-"));
    process.env.APP_DATA_DIR = tempDir;
    delete process.env.DATA_DIR;
    delete process.env.UPLOADS_DIR;

    const missing = await GET(new Request("http://localhost/uploads/lessons/nope.mp3"), {
      params: { file: "nope.mp3" },
    });
    expect(missing.status).toBe(404);

    const traversal = await GET(new Request("http://localhost/uploads/lessons/x"), {
      params: { file: "../secret.mp3" },
    });
    expect(traversal.status).toBe(404);
  });
});
