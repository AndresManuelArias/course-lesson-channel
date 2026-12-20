import type { Course } from "@/domain/entities";
import type { UseCase } from "@/application/ports/in";
import type { ClockPort, CourseRepositoryPort } from "@/application/ports/out";

export interface UpdateCourseInput {
  courseId: string;
  title?: string;
  description?: string;
  send_time_local?: string;
  is_published?: boolean;
}

export class UpdateCourseUseCase
  implements UseCase<UpdateCourseInput, Course>
{
  constructor(
    private readonly courses: CourseRepositoryPort,
    private readonly clock: ClockPort,
  ) {}

  async execute(input: UpdateCourseInput): Promise<Course> {
    const existing = await this.courses.findById(input.courseId);
    if (!existing) {
      throw new Error(`Course not found: ${input.courseId}`);
    }

    if (input.title !== undefined && !input.title.trim()) {
      throw new Error("Course title cannot be empty");
    }
    if (
      input.send_time_local !== undefined &&
      !input.send_time_local.trim()
    ) {
      throw new Error("Course send_time_local cannot be empty");
    }

    const updated = await this.courses.update(input.courseId, {
      ...(input.title !== undefined ? { title: input.title.trim() } : {}),
      ...(input.description !== undefined
        ? { description: input.description.trim() }
        : {}),
      ...(input.send_time_local !== undefined
        ? { send_time_local: input.send_time_local.trim() }
        : {}),
      ...(input.is_published !== undefined
        ? { is_published: input.is_published }
        : {}),
      updated_at: this.clock.now(),
    });

    if (!updated) {
      throw new Error(`Course not found: ${input.courseId}`);
    }

    return updated;
  }
}
