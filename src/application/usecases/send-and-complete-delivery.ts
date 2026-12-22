import { LessonDeliveryStatus } from "@/domain/entities";
import type { Enrollment, LessonDelivery } from "@/domain/entities";
import type { UseCase } from "@/application/ports/in";
import type {
  ClockPort,
  EnrollmentRepositoryPort,
  LessonDeliveryRepositoryPort,
  LessonRepositoryPort,
  UserRepositoryPort,
  WhatsAppPort,
} from "@/application/ports/out";
import { MarkDeliveryReadUseCase } from "./mark-delivery-read";

export interface SendAndCompleteDeliveryInput {
  deliveryId: string;
}

export interface SendAndCompleteDeliveryResult {
  delivery: LessonDelivery;
  enrollment: Enrollment | null;
  sentNow: boolean;
  markedRead: boolean;
  completed: boolean;
}

export class SendAndCompleteDeliveryUseCase
  implements UseCase<SendAndCompleteDeliveryInput, SendAndCompleteDeliveryResult>
{
  private readonly markRead: MarkDeliveryReadUseCase;

  constructor(
    private readonly deliveries: LessonDeliveryRepositoryPort,
    private readonly lessons: LessonRepositoryPort,
    private readonly enrollments: EnrollmentRepositoryPort,
    private readonly users: UserRepositoryPort,
    private readonly whatsapp: WhatsAppPort,
    private readonly clock: ClockPort,
  ) {
    this.markRead = new MarkDeliveryReadUseCase(deliveries, lessons, enrollments, clock);
  }

  async execute(input: SendAndCompleteDeliveryInput): Promise<SendAndCompleteDeliveryResult> {
    const delivery = await this.deliveries.findById(input.deliveryId);
    if (!delivery) throw new Error(`LessonDelivery not found: ${input.deliveryId}`);

    const lesson = await this.lessons.findById(delivery.lesson_id);
    if (!lesson) throw new Error(`Lesson not found: ${delivery.lesson_id}`);

    const user = await this.users.findById(delivery.user_id);
    if (!user) throw new Error(`User not found: ${delivery.user_id}`);

    let currentDelivery = delivery;
    let sentNow = false;

    const alreadySent =
      currentDelivery.status === LessonDeliveryStatus.SENT ||
      currentDelivery.status === LessonDeliveryStatus.DELIVERED;

    if (!alreadySent) {
      const sendResult = await this.whatsapp.sendLessonMessage({
        toPhone: user.whatsapp_phone,
        lessonTitle: lesson.title,
        contentType: lesson.content_type,
        mediaUrl: lesson.media_url,
        externalUrl: lesson.external_url,
        caption: lesson.caption,
      });

      const updated = await this.deliveries.update(currentDelivery.id, {
        status: LessonDeliveryStatus.SENT,
        sent_at: this.clock.now(),
        provider_message_id: sendResult.providerMessageId,
        error_message: null,
      });
      currentDelivery = updated ?? currentDelivery;
      sentNow = true;
    }

    const readResult = await this.markRead.execute({ deliveryId: currentDelivery.id });
    if (readResult.outcome === "DELIVERY_NOT_FOUND" || !readResult.delivery) {
      throw new Error(`LessonDelivery not found: ${input.deliveryId}`);
    }

    return {
      delivery: readResult.delivery,
      enrollment: readResult.enrollment,
      sentNow,
      markedRead: readResult.changed,
      completed: readResult.completed,
    };
  }
}
