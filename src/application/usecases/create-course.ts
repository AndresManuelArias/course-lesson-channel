import type { Course } from "@/domain/entities";
import type { UseCase } from "@/application/ports/in";
import type {
  ClockPort,
  CourseRepositoryPort,
  IdGeneratorPort,
} from "@/application/ports/out";

export interface CreateCourseInput {
  title: string;
  description: string;
  send_time_local: string;
  is_published?: boolean;
}

export class CreateCourseUseCase
  implements UseCase<CreateCourseInput, Course>
{
  constructor(
    private readonly courses: CourseRepositoryPort,
    private readonly ids: IdGeneratorPort,
    private readonly clock: ClockPort,
  ) {}

  async execute(input: CreateCourseInput): Promise<Course> {
    const title = input.title.trim();
    if (!title) {
      throw new Error("Course title is required");
    }

    const sendTime = input.send_time_local.trim();
    if (!sendTime) {
      throw new Error("Course send_time_local is required");
    }

    const now = this.clock.now();
    return this.courses.create({
      id: this.ids.generate(),
      title,
      description: input.description.trim(),
      send_time_local: sendTime,
      is_published: input.is_published ?? false,
      created_at: now,
      updated_at: now,
    });
  }
}
