import type { Lesson, LessonContentType } from "@/domain/entities";
import type { UseCase } from "@/application/ports/in";
import type { LessonRepositoryPort } from "@/application/ports/out";

export interface UpdateLessonInput {
  lessonId: string;
  order_index?: number;
  title?: string;
  content_type?: LessonContentType;
  media_url?: string | null;
  external_url?: string | null;
  caption?: string | null;
}

export class UpdateLessonUseCase implements UseCase<UpdateLessonInput, Lesson> {
  constructor(private readonly lessons: LessonRepositoryPort) {}

  async execute(input: UpdateLessonInput): Promise<Lesson> {
    const existing = await this.lessons.findById(input.lessonId);
    if (!existing) {
      throw new Error(`Lesson not found: ${input.lessonId}`);
    }

    if (input.title !== undefined && !input.title.trim()) {
      throw new Error("Lesson title cannot be empty");
    }

    if (input.order_index !== undefined) {
      if (!Number.isInteger(input.order_index) || input.order_index < 1) {
        throw new Error("Lesson order_index must be a positive integer");
      }
      if (input.order_index !== existing.order_index) {
        const conflict = await this.lessons.findByCourseAndOrder(
          existing.course_id,
          input.order_index,
        );
        if (conflict && conflict.id !== existing.id) {
          throw new Error(
            `Lesson order_index ${input.order_index} already exists for course ${existing.course_id}`,
          );
        }
      }
    }

    const updated = await this.lessons.update(input.lessonId, {
      ...(input.order_index !== undefined
        ? { order_index: input.order_index }
        : {}),
      ...(input.title !== undefined ? { title: input.title.trim() } : {}),
      ...(input.content_type !== undefined
        ? { content_type: input.content_type }
        : {}),
      ...(input.media_url !== undefined ? { media_url: input.media_url } : {}),
      ...(input.external_url !== undefined
        ? { external_url: input.external_url }
        : {}),
      ...(input.caption !== undefined
        ? {
            caption:
              typeof input.caption === "string"
                ? input.caption.trim()
                : input.caption,
          }
        : {}),
    });

    if (!updated) {
      throw new Error(`Lesson not found: ${input.lessonId}`);
    }

    return updated;
  }
}
