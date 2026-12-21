import { describe, expect, it } from "vitest";

import type { AppConfig } from "@/infrastructure/config";
import { createContainer, createWhatsAppPort } from "./container";
import { BaileysAdapter } from "@/adapters/whatsapp/baileys-adapter";
import { LocalSimulatorAdapter } from "@/adapters/whatsapp/local-simulator-adapter";
import { MetaCloudAdapter } from "@/adapters/whatsapp/meta-cloud-adapter";
import type {
  ClockPort,
  CourseRepositoryPort,
  EnrollmentRepositoryPort,
  IdGeneratorPort,
  LessonDeliveryRepositoryPort,
  LessonRepositoryPort,
  UserRepositoryPort,
  WhatsAppPort,
} from "@/application/ports/out";

function baseConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    nodeEnv: "test",
    db: { url: "file:./test.db" },
    whatsapp: {
      provider: "local",
      meta: {
        accessToken: "",
        phoneNumberId: "",
        apiVersion: "v20.0",
        verifyToken: "",
        appSecret: "",
      },
      baileys: { authDir: ".data/test-whatsapp-auth" },
    },
    cron: { secret: "test-secret" },
    ...overrides,
  } as AppConfig;
}

describe("createWhatsAppPort", () => {
  it("selects LocalSimulatorAdapter when provider is local", () => {
    const port = createWhatsAppPort(baseConfig());
    expect(port).toBeInstanceOf(LocalSimulatorAdapter);
  });

  it("selects MetaCloudAdapter when provider is meta and config is present", () => {
    const port = createWhatsAppPort(
      baseConfig({
        whatsapp: {
          provider: "meta",
          meta: {
            accessToken: "token",
            phoneNumberId: "123456",
            apiVersion: "v20.0",
            verifyToken: "verify",
            appSecret: "",
          },
          baileys: { authDir: ".data/test-whatsapp-auth" },
        },
      }),
    );

    expect(port).toBeInstanceOf(MetaCloudAdapter);
  });

  it("selects BaileysAdapter when provider is baileys", () => {
    const port = createWhatsAppPort(
      baseConfig({
        whatsapp: {
          provider: "baileys",
          meta: {
            accessToken: "",
            phoneNumberId: "",
            apiVersion: "v20.0",
            verifyToken: "",
            appSecret: "",
          },
          baileys: { authDir: ".data/test-whatsapp-auth" },
        },
      }),
    );

    expect(port).toBeInstanceOf(BaileysAdapter);
  });

  it("fails clearly when meta provider is selected without required credentials", () => {
    expect(() =>
      createWhatsAppPort(
        baseConfig({
          whatsapp: {
            provider: "meta",
            meta: {
              accessToken: "",
              phoneNumberId: "",
              apiVersion: "v20.0",
              verifyToken: "",
              appSecret: "",
            },
            baileys: { authDir: ".data/test-whatsapp-auth" },
          },
        }),
      ),
    ).toThrow(/WHATSAPP_PROVIDER=meta/);
  });
});

describe("createContainer", () => {
  it("wires use cases with injected dependencies (no real DB/network)", () => {
    const clock: ClockPort = { now: () => new Date("2026-01-01T00:00:00.000Z") };
    const ids: IdGeneratorPort = { generate: () => "id-1" };
    const whatsapp: WhatsAppPort = {
      sendLessonMessage: async () => ({ providerMessageId: "sim-1" }),
    };

    // Minimal stub repos; they are not called by this wiring smoke test.
    const noop = () => {
      throw new Error("not used");
    };
    const courseRepository = {
      findById: noop,
      list: noop,
      create: noop,
      update: noop,
    } as unknown as CourseRepositoryPort;
    const lessonRepository = {
      findById: noop,
      listByCourseId: noop,
      findByCourseAndOrder: noop,
      findMaxOrderIndexByCourseId: noop,
      create: noop,
    } as unknown as LessonRepositoryPort;
    const userRepository = {
      findById: noop,
      findByWhatsappPhone: noop,
      list: noop,
      create: noop,
    } as unknown as UserRepositoryPort;
    const enrollmentRepository = {
      findById: noop,
      findByUserAndCourse: noop,
      list: noop,
      listByUserId: noop,
      listByCourseId: noop,
      listActive: noop,
      create: noop,
      update: noop,
      deleteById: noop,
    } as unknown as EnrollmentRepositoryPort;
    const lessonDeliveryRepository = {
      findById: noop,
      findByEnrollmentAndLesson: noop,
      findByEnrollmentLessonAndScheduledDate: noop,
      findByProviderMessageId: noop,
      listByEnrollmentId: noop,
      listByUserId: noop,
      create: noop,
      update: noop,
      claimForSend: noop,
      markViewedIfNull: noop,
    } as unknown as LessonDeliveryRepositoryPort;

    const container = createContainer({
      config: baseConfig(),
      clock,
      ids,
      whatsapp,
      courseRepository,
      lessonRepository,
      userRepository,
      enrollmentRepository,
      lessonDeliveryRepository,
    });

    expect(container.config.whatsapp.provider).toBe("local");
    expect(container.useCases.createCourse).toBeDefined();
    expect(container.useCases.updateCourse).toBeDefined();
    expect(container.useCases.listCourses).toBeDefined();
    expect(container.useCases.createLesson).toBeDefined();
    expect(container.useCases.listLessonsByCourse).toBeDefined();
    expect(container.useCases.registerUser).toBeDefined();
    expect(container.useCases.enrollUserInCourse).toBeDefined();
    expect(container.useCases.unenrollUserFromCourse).toBeDefined();
    expect(container.useCases.listDeliveries).toBeDefined();
    expect(container.useCases.runDailyLessonsCron).toBeDefined();
    expect(container.useCases.markDeliveryRead).toBeDefined();
  });

  it("swaps WhatsApp provider by config when wiring container (local/meta/baileys)", () => {
    // Prisma client is not exercised by this wiring assertion; repos only store the ref.
    const fakePrisma = {} as never;

    const local = createContainer({
      config: baseConfig({ whatsapp: { ...baseConfig().whatsapp, provider: "local" } }),
      prismaClient: fakePrisma,
    });
    expect(local.config.whatsapp.provider).toBe("local");
    expect(local.whatsappChannel).toBeNull();

    const meta = createContainer({
      config: baseConfig({
        whatsapp: {
          provider: "meta",
          meta: {
            accessToken: "token",
            phoneNumberId: "123456",
            apiVersion: "v20.0",
            verifyToken: "verify",
            appSecret: "",
          },
          baileys: { authDir: ".data/test-whatsapp-auth" },
        },
      }),
      prismaClient: fakePrisma,
    });
    expect(meta.config.whatsapp.provider).toBe("meta");
    expect(meta.whatsappChannel).toBeNull();

    const baileys = createContainer({
      config: baseConfig({
        whatsapp: {
          provider: "baileys",
          meta: {
            accessToken: "",
            phoneNumberId: "",
            apiVersion: "v20.0",
            verifyToken: "",
            appSecret: "",
          },
          baileys: { authDir: ".data/test-whatsapp-auth" },
        },
      }),
      prismaClient: fakePrisma,
    });
    expect(baileys.config.whatsapp.provider).toBe("baileys");
    expect(baileys.whatsappChannel).toBeInstanceOf(BaileysAdapter);
  });
});
