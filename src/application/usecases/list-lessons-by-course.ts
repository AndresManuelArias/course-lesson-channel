import type { Lesson } from "@/domain/entities";
import type { UseCase } from "@/application/ports/in";
import type { CourseRepositoryPort, LessonRepositoryPort } from "@/application/ports/out";

export interface ListLessonsByCourseInput {
  courseId: string;
}

export class ListLessonsByCourseUseCase
  implements UseCase<ListLessonsByCourseInput, Lesson[]>
{
  constructor(
    private readonly lessons: LessonRepositoryPort,
    private readonly courses: CourseRepositoryPort,
  ) {}

  async execute(input: ListLessonsByCourseInput): Promise<Lesson[]> {
    const course = await this.courses.findById(input.courseId);
    if (!course) {
      throw new Error(`Course not found: ${input.courseId}`);
    }

    const lessons = await this.lessons.listByCourseId(input.courseId);
    return [...lessons].sort((a, b) => a.order_index - b.order_index);
  }
}
