import type { Course } from "@/domain/entities";
import type { UseCase } from "@/application/ports/in";
import type { CourseRepositoryPort } from "@/application/ports/out";

export type ListCoursesInput = Record<string, never>;

export class ListCoursesUseCase
  implements UseCase<ListCoursesInput, Course[]>
{
  constructor(private readonly courses: CourseRepositoryPort) {}

  async execute(_input: ListCoursesInput): Promise<Course[]> {
    void _input;
    return this.courses.list();
  }
}
