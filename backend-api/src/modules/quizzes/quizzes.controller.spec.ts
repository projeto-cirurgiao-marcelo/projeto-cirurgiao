import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Role } from '@prisma/client';
import { QuizzesController } from './quizzes.controller';
import { RolesGuard } from '../auth/guards/roles.guard';

describe('QuizzesController — DELETE quizzes/:quizId', () => {
  const handler = QuizzesController.prototype.deleteQuiz;

  it('exige papel de instrutor ou admin (aluno não apaga quiz)', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toContain(RolesGuard);
    const roles: Role[] = Reflect.getMetadata('roles', handler);
    expect(roles).toEqual(expect.arrayContaining([Role.ADMIN, Role.INSTRUCTOR]));
    expect(roles).not.toContain(Role.STUDENT);
  });
});
