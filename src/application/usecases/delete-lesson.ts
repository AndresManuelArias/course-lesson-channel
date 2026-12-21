import type { UseCase } from "@/application/ports/in";
import type { LessonRepositoryPort } from "@/application/ports/out";

export interface DeleteLessonInput {
  lessonId: string;
}

export class DeleteLessonUseCase implements UseCase<DeleteLessonInput, void> {
  constructor(private readonly lessons: LessonRepositoryPort) {}

  async execute(input: DeleteLessonInput): Promise<void> {
    const deleted = await this.lessons.delete(input.lessonId);
    if (!deleted) {
      throw new Error(`Lesson not found: ${input.lessonId}`);
    }
  }
}
