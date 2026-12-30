import type { UseCase } from "@/application/ports/in";
import type { CourseRepositoryPort } from "@/application/ports/out";

export interface DeleteCourseInput {
  courseId: string;
}

export interface DeleteCourseResult {
  deleted: boolean;
  courseId: string;
}

export class DeleteCourseUseCase
  implements UseCase<DeleteCourseInput, DeleteCourseResult>
{
  constructor(private readonly courses: CourseRepositoryPort) {}

  async execute(input: DeleteCourseInput): Promise<DeleteCourseResult> {
    const courseId = input.courseId.trim();
    if (!courseId) throw new Error("Course id is required");
    const deleted = await this.courses.deleteById(courseId);
    if (!deleted) throw new Error(`Course not found: ${courseId}`);
    return { deleted: true, courseId };
  }
}
