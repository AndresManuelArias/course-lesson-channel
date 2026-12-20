import { EnrollmentStatus } from "@/domain/entities";
import type { Enrollment } from "@/domain/entities";
import type { UseCase } from "@/application/ports/in";
import type {
  ClockPort,
  CourseRepositoryPort,
  EnrollmentRepositoryPort,
  IdGeneratorPort,
  UserRepositoryPort,
} from "@/application/ports/out";

export interface EnrollUserInCourseInput {
  user_id: string;
  course_id: string;
}

export class EnrollUserInCourseUseCase
  implements UseCase<EnrollUserInCourseInput, Enrollment>
{
  constructor(
    private readonly enrollments: EnrollmentRepositoryPort,
    private readonly users: UserRepositoryPort,
    private readonly courses: CourseRepositoryPort,
    private readonly ids: IdGeneratorPort,
    private readonly clock: ClockPort,
  ) {}

  async execute(input: EnrollUserInCourseInput): Promise<Enrollment> {
    const user = await this.users.findById(input.user_id);
    if (!user) {
      throw new Error(`User not found: ${input.user_id}`);
    }

    const course = await this.courses.findById(input.course_id);
    if (!course) {
      throw new Error(`Course not found: ${input.course_id}`);
    }

    const existing = await this.enrollments.findByUserAndCourse(
      input.user_id,
      input.course_id,
    );
    if (existing) {
      throw new Error(
        `Enrollment already exists for user ${input.user_id} and course ${input.course_id}`,
      );
    }

    return this.enrollments.create({
      id: this.ids.generate(),
      user_id: input.user_id,
      course_id: input.course_id,
      current_order_index: 1,
      status: EnrollmentStatus.ACTIVE,
      last_sent_at: null,
      created_at: this.clock.now(),
    });
  }
}
