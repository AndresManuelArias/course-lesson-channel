import type { Lesson, LessonContentType } from "@/domain/entities";
import type { UseCase } from "@/application/ports/in";
import type {
  ClockPort,
  CourseRepositoryPort,
  IdGeneratorPort,
  LessonRepositoryPort,
} from "@/application/ports/out";

export interface CreateLessonInput {
  course_id: string;
  order_index: number;
  title: string;
  content_type: LessonContentType;
  media_url?: string | null;
  external_url?: string | null;
  caption?: string | null;
}

export class CreateLessonUseCase
  implements UseCase<CreateLessonInput, Lesson>
{
  constructor(
    private readonly lessons: LessonRepositoryPort,
    private readonly courses: CourseRepositoryPort,
    private readonly ids: IdGeneratorPort,
    private readonly clock: ClockPort,
  ) {}

  async execute(input: CreateLessonInput): Promise<Lesson> {
    const course = await this.courses.findById(input.course_id);
    if (!course) {
      throw new Error(`Course not found: ${input.course_id}`);
    }

    const title = input.title.trim();
    if (!title) {
      throw new Error("Lesson title is required");
    }

    if (!Number.isInteger(input.order_index) || input.order_index < 1) {
      throw new Error("Lesson order_index must be a positive integer");
    }

    const existing = await this.lessons.findByCourseAndOrder(
      input.course_id,
      input.order_index,
    );
    if (existing) {
      throw new Error(
        `Lesson order_index ${input.order_index} already exists for course ${input.course_id}`,
      );
    }

    return this.lessons.create({
      id: this.ids.generate(),
      course_id: input.course_id,
      order_index: input.order_index,
      title,
      content_type: input.content_type,
      media_url: input.media_url ?? null,
      external_url: input.external_url ?? null,
      caption: input.caption ?? null,
      created_at: this.clock.now(),
    });
  }
}
