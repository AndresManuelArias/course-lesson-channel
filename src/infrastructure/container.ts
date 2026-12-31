/**
 * Composition root (dependency injection).
 *
 * Hexagonal boundary:
 * - This is the ONLY place that may import concrete adapters and wire them to
 *   application ports/use cases.
 * - Driving adapters (src/app route handlers/UI) must resolve use cases from here.
 * - Domain and application layers must never import from infrastructure or adapters.
 *
 * Selects concrete adapters by environment config and exposes wired use cases.
 * No business logic lives here.
 */

import type { PrismaClient } from "@/db/client";
import { prisma } from "@/db/client";
import { getServerEnv } from "@/infrastructure/config";
import type { AppConfig } from "@/infrastructure/config";
import { SystemClock } from "@/infrastructure/system-clock";
import { CryptoIdGenerator } from "@/infrastructure/crypto-id-generator";

import { PrismaCourseRepository } from "@/adapters/persistence/prisma-course-repository";
import { PrismaEnrollmentRepository } from "@/adapters/persistence/prisma-enrollment-repository";
import { PrismaLessonDeliveryRepository } from "@/adapters/persistence/prisma-lesson-delivery-repository";
import { PrismaLessonRepository } from "@/adapters/persistence/prisma-lesson-repository";
import { PrismaUserRepository } from "@/adapters/persistence/prisma-user-repository";

import { LocalSimulatorAdapter } from "@/adapters/whatsapp/local-simulator-adapter";
import { MetaCloudAdapter } from "@/adapters/whatsapp/meta-cloud-adapter";
import { BaileysAdapter } from "@/adapters/whatsapp/baileys-adapter";

import type {
  ClockPort,
  CourseRepositoryPort,
  EnrollmentRepositoryPort,
  IdGeneratorPort,
  LessonDeliveryRepositoryPort,
  LessonRepositoryPort,
  UserRepositoryPort,
  WhatsAppChannelControlPort,
  WhatsAppPort,
} from "@/application/ports/out";
import type { LessonDelivery } from "@/domain/entities";

import { CreateCourseUseCase } from "@/application/usecases/create-course";
import { CreateLessonUseCase } from "@/application/usecases/create-lesson";
import { DeleteCourseUseCase } from "@/application/usecases/delete-course";
import { DeleteLessonUseCase } from "@/application/usecases/delete-lesson";
import { EnrollUserInCourseUseCase } from "@/application/usecases/enroll-user-in-course";
import { ListCoursesUseCase } from "@/application/usecases/list-courses";
import { ListDeliveriesUseCase } from "@/application/usecases/list-deliveries";
import { ListEnrollmentsUseCase } from "@/application/usecases/list-enrollments";
import { ListLessonsByCourseUseCase } from "@/application/usecases/list-lessons-by-course";
import { ListUsersUseCase } from "@/application/usecases/list-users";
import { MarkDeliveryReadUseCase } from "@/application/usecases/mark-delivery-read";
import { RegisterUserUseCase } from "@/application/usecases/register-user";
import { UpdateUserUseCase } from "@/application/usecases/update-user";
import { DeleteUserUseCase } from "@/application/usecases/delete-user";
import { RunDailyLessonsCronUseCase } from "@/application/usecases/run-daily-lessons-cron";
import { SendAndCompleteDeliveryUseCase } from "@/application/usecases/send-and-complete-delivery";
import { UnenrollUserFromCourseUseCase } from "@/application/usecases/unenroll-user-from-course";
import { UpdateCourseUseCase } from "@/application/usecases/update-course";
import { UpdateLessonUseCase } from "@/application/usecases/update-lesson";

export interface AppUseCases {
  createCourse: CreateCourseUseCase;
  updateCourse: UpdateCourseUseCase;
  deleteCourse: DeleteCourseUseCase;
  listCourses: ListCoursesUseCase;
  createLesson: CreateLessonUseCase;
  updateLesson: UpdateLessonUseCase;
  deleteLesson: DeleteLessonUseCase;
  listLessonsByCourse: ListLessonsByCourseUseCase;
  listUsers: ListUsersUseCase;
  registerUser: RegisterUserUseCase;
  updateUser: UpdateUserUseCase;
  deleteUser: DeleteUserUseCase;
  enrollUserInCourse: EnrollUserInCourseUseCase;
  unenrollUserFromCourse: UnenrollUserFromCourseUseCase;
  listEnrollments: ListEnrollmentsUseCase;
  listDeliveries: ListDeliveriesUseCase;
  runDailyLessonsCron: RunDailyLessonsCronUseCase;
  sendAndCompleteDelivery: SendAndCompleteDeliveryUseCase;
  markDeliveryRead: MarkDeliveryReadUseCase;
}

/** Narrow lookup used by webhook handlers to resolve provider message ids / reply-as-read candidates. */
export interface DeliveryLookup {
  findByProviderMessageId(providerMessageId: string): Promise<LessonDelivery | null>;
  findLatestUnreadSentByUserId(userId: string): Promise<LessonDelivery | null>;
}

export interface AppContainer {
  config: AppConfig;
  useCases: AppUseCases;
  deliveryLookup: DeliveryLookup;
  /**
   * Present only when the selected WhatsApp provider exposes an interactive
   * channel control surface (currently Baileys linked-device).
   */
  whatsappChannel: WhatsAppChannelControlPort | null;
}

export interface ContainerDeps {
  prismaClient?: PrismaClient;
  config?: AppConfig;
  clock?: ClockPort;
  ids?: IdGeneratorPort;
  whatsapp?: WhatsAppPort;
  courseRepository?: CourseRepositoryPort;
  lessonRepository?: LessonRepositoryPort;
  userRepository?: UserRepositoryPort;
  enrollmentRepository?: EnrollmentRepositoryPort;
  lessonDeliveryRepository?: LessonDeliveryRepositoryPort;
}

/**
 * Selects the WhatsApp adapter based on validated config.
 * Fails clearly when provider is unknown/misconfigured.
 */
export function createWhatsAppPort(config: AppConfig): WhatsAppPort {
  switch (config.whatsapp.provider) {
    case "local":
      return new LocalSimulatorAdapter();
    case "meta": {
      const { accessToken, phoneNumberId, apiVersion } = config.whatsapp.meta;
      // config validation should guarantee these when provider=meta; guard defensively.
      if (!accessToken || !phoneNumberId) {
        throw new Error(
          "WHATSAPP_PROVIDER=meta requires WHATSAPP_META_ACCESS_TOKEN and WHATSAPP_META_PHONE_NUMBER_ID",
        );
      }
      return new MetaCloudAdapter({ accessToken, phoneNumberId, apiVersion });
    }
    case "baileys":
      return new BaileysAdapter(config.whatsapp.baileys);
    default: {
      // Exhaustiveness guard - config should never allow this.
      const neverProvider: never = config.whatsapp.provider;
      throw new Error(`Unsupported WHATSAPP_PROVIDER: ${String(neverProvider)}`);
    }
  }
}

/**
 * Builds a container by wiring concrete adapters to application use cases.
 * Pure composition: no business logic, no I/O beyond constructing clients/adapters.
 */
export function createContainer(deps: ContainerDeps = {}): AppContainer {
  const config = deps.config ?? getServerEnv();
  const db = deps.prismaClient ?? prisma;

  const clock = deps.clock ?? new SystemClock();
  const ids = deps.ids ?? new CryptoIdGenerator();

  const courses = deps.courseRepository ?? new PrismaCourseRepository(db);
  const lessons = deps.lessonRepository ?? new PrismaLessonRepository(db);
  const users = deps.userRepository ?? new PrismaUserRepository(db);
  const enrollments =
    deps.enrollmentRepository ?? new PrismaEnrollmentRepository(db);
  const deliveries =
    deps.lessonDeliveryRepository ?? new PrismaLessonDeliveryRepository(db);
  const markDeliveryRead = new MarkDeliveryReadUseCase(
    deliveries,
    lessons,
    enrollments,
    clock,
  );
  const whatsapp = deps.whatsapp ?? createWhatsAppPort(config);
  const whatsappChannel: WhatsAppChannelControlPort | null =
    whatsapp instanceof BaileysAdapter ? whatsapp : null;

  whatsapp.setReadReceiptHandler?.(async (providerMessageId) => {
    const delivery =
      await deliveries.findByProviderMessageId(providerMessageId);
    if (!delivery) {
      console.info("[whatsapp] read receipt ignored for unknown message", {
        providerMessageId,
      });
      return;
    }

    await markDeliveryRead.execute({ deliveryId: delivery.id });
  });

  const normalizePhoneDigits = (value: string): string =>
    value.replace(/[^\d]/g, "");

  whatsapp.setInboundMessageHandler?.(async (message) => {
    const inboundDigits = normalizePhoneDigits(message.phone);
    if (!inboundDigits) return;

    const allUsers = await users.list();
    const matchedUser = allUsers.find(
      (u) => normalizePhoneDigits(u.whatsapp_phone) === inboundDigits,
    );
    if (!matchedUser) {
      console.info("[whatsapp] inbound reply ignored (unknown user)", {
        phone: message.phone,
        messageId: message.messageId,
      });
      return;
    }

    const candidate = await deliveries.findLatestUnreadSentByUserId(matchedUser.id);
    if (!candidate) {
      console.info("[whatsapp] inbound reply ignored (no unread sent delivery)", {
        userId: matchedUser.id,
        phone: message.phone,
        messageId: message.messageId,
      });
      return;
    }

    const result = await markDeliveryRead.execute({
      deliveryId: candidate.id,
      readSource: "USER_REPLY",
      readNote: "Marked as read from inbound WhatsApp reply",
    });

    console.info("[whatsapp] inbound reply processed as read", {
      userId: matchedUser.id,
      phone: message.phone,
      messageId: message.messageId,
      deliveryId: candidate.id,
      outcome: result.outcome,
      changed: result.changed,
    });
  });

  const useCases: AppUseCases = {
    createCourse: new CreateCourseUseCase(courses, ids, clock),
    updateCourse: new UpdateCourseUseCase(courses, clock),
    deleteCourse: new DeleteCourseUseCase(courses),
    listCourses: new ListCoursesUseCase(courses),
    createLesson: new CreateLessonUseCase(lessons, courses, ids, clock),
    updateLesson: new UpdateLessonUseCase(lessons),
    deleteLesson: new DeleteLessonUseCase(lessons),
    listLessonsByCourse: new ListLessonsByCourseUseCase(lessons, courses),
    listUsers: new ListUsersUseCase(users),
    registerUser: new RegisterUserUseCase(users, ids, clock),
    updateUser: new UpdateUserUseCase(users),
    deleteUser: new DeleteUserUseCase(users),
    enrollUserInCourse: new EnrollUserInCourseUseCase(
      enrollments,
      users,
      courses,
      ids,
      clock,
    ),
    unenrollUserFromCourse: new UnenrollUserFromCourseUseCase(enrollments),
    listEnrollments: new ListEnrollmentsUseCase(enrollments),
    listDeliveries: new ListDeliveriesUseCase(deliveries, enrollments),
    runDailyLessonsCron: new RunDailyLessonsCronUseCase(
      enrollments,
      lessons,
      deliveries,
      users,
      whatsapp,
      clock,
      ids,
      courses,
    ),
    sendAndCompleteDelivery: new SendAndCompleteDeliveryUseCase(
      deliveries,
      lessons,
      enrollments,
      users,
      whatsapp,
      clock,
    ),
    markDeliveryRead,
  };

  return { config, useCases, deliveryLookup: deliveries, whatsappChannel };
}

let cachedContainer: AppContainer | undefined;

/**
 * Returns the lazily-created singleton container.
 * Use in route handlers/server actions to resolve use cases.
 */
export function getContainer(): AppContainer {
  if (!cachedContainer) {
    cachedContainer = createContainer();
  }
  return cachedContainer;
}

/**
 * Resets the singleton container. Intended for tests.
 */
export function resetContainer(): void {
  cachedContainer = undefined;
}
