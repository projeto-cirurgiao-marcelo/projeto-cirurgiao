import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { QuizGeneratorService } from './quiz-generator.service';
import { VttTextService } from '../../shared/vtt/vtt-text.service';
import { GenerateQuizDto } from './dto/generate-quiz.dto';
import { Difficulty, QuizDifficulty } from '@prisma/client';

/** Amostra e taxa de erro mínimas pra uma questão virar "a mais errada". */
const MOST_MISSED_MIN_ANSWERS = 5;
const MOST_MISSED_MIN_ERROR_RATE = 0.3;

interface MostMissedRow {
  questionId: string;
  question: string;
  quizId: string;
  videoId: string;
  courseId: string;
  answers: number;
  wrong: number;
}

export interface MostMissedQuestion extends Omit<MostMissedRow, 'wrong'> {
  /** Erros a cada 10 respostas (arredondado). */
  wrongPer10: number;
  period: 'week' | 'all';
}

@Injectable()
export class QuizzesService {
  private readonly logger = new Logger(QuizzesService.name);

  constructor(
    private prisma: PrismaService,
    private quizGenerator: QuizGeneratorService,
    private vttTextService: VttTextService,
  ) {}

  /**
   * Gera um novo quiz para um vídeo
   */
  async generateQuiz(videoId: string, dto: GenerateQuizDto) {
    this.logger.log(`Generating quiz for video ${videoId}`);

    // 1. Verificar se o video existe
    const video = await this.prisma.video.findUnique({
      where: { id: videoId },
    });

    if (!video) {
      throw new NotFoundException('Video nao encontrado');
    }

    // 2. Buscar conteudo de texto do VTT no R2
    const textContent = await this.vttTextService.getPlainText(videoId);

    if (!textContent) {
      throw new BadRequestException(
        'Este video nao possui legendas VTT. Verifique se o arquivo subtitles_pt.vtt existe na pasta do video no R2.',
      );
    }

    // 4. Gerar quiz com IA
    const generatedQuiz = await this.quizGenerator.generateQuiz({
      content: textContent,
      videoTitle: video.title,
      difficulty: dto.difficulty || QuizDifficulty.MEDIUM,
      questionCount: dto.questionCount || 5,
    });

    // 5. Salvar no banco de dados
    const quiz = await this.prisma.quiz.create({
      data: {
        videoId,
        title: dto.title || `Quiz: ${video.title}`,
        description: dto.description || `Quiz sobre ${video.title}`,
        difficulty: dto.difficulty || QuizDifficulty.MEDIUM,
        timeLimit: dto.timeLimit,
        passingScore: dto.passingScore || 70,
        questions: {
          create: generatedQuiz.questions.map((q, index) => {
            // Herda difficulty da questão gerada (se a IA retornar), senão da
            // dificuldade global do quiz, senão MEDIUM.
            // QuizDifficulty e Difficulty têm os mesmos literais (EASY/MEDIUM/HARD).
            const quizLevel = dto.difficulty || QuizDifficulty.MEDIUM;
            const questionDifficulty: Difficulty =
              ((q as any).difficulty as Difficulty) ??
              (quizLevel as unknown as Difficulty);
            return {
              question: q.question,
              options: q.options,
              correctAnswer: q.correctAnswer,
              explanation: q.explanation,
              order: index + 1,
              points: 10,
              difficulty: questionDifficulty,
            };
          }),
        },
      },
      include: {
        questions: {
          orderBy: { order: 'asc' },
        },
      },
    });

    this.logger.log(
      `Quiz created with id ${quiz.id} and ${quiz.questions.length} questions`,
    );

    return quiz;
  }

  /**
   * Lista todos os quizzes de um vídeo
   */
  async listQuizzesByVideo(videoId: string) {
    const quizzes = await this.prisma.quiz.findMany({
      where: { videoId },
      include: {
        questions: {
          orderBy: { order: 'asc' },
          select: {
            id: true,
            question: true,
            options: true,
            order: true,
            points: true,
            // NÃO incluir correctAnswer e explanation aqui
          },
        },
        _count: {
          select: {
            attempts: true,
          },
        },
      },
    });

    return quizzes;
  }

  /**
   * Obtém um quiz específico (sem respostas corretas)
   */
  async getQuiz(quizId: string) {
    const quiz = await this.prisma.quiz.findUnique({
      where: { id: quizId },
      include: {
        video: {
          select: {
            id: true,
            title: true,
          },
        },
        questions: {
          orderBy: { order: 'asc' },
          select: {
            id: true,
            question: true,
            options: true,
            order: true,
            points: true,
            // NÃO incluir correctAnswer e explanation
          },
        },
      },
    });

    if (!quiz) {
      throw new NotFoundException('Quiz não encontrado');
    }

    return quiz;
  }

  /**
   * Obtém um quiz com respostas (apenas para correção)
   */
  async getQuizWithAnswers(quizId: string) {
    const quiz = await this.prisma.quiz.findUnique({
      where: { id: quizId },
      include: {
        questions: {
          orderBy: { order: 'asc' },
        },
      },
    });

    if (!quiz) {
      throw new NotFoundException('Quiz não encontrado');
    }

    return quiz;
  }

  /**
   * Verifica se uma resposta está correta sem revelar o gabarito.
   * Usado pelo mobile pra disparar feedback visual (LottieFeedback) imediato
   * sem expor correctAnswer via DevTools.
   */
  async checkAnswer(
    quizId: string,
    questionId: string,
    answer: number,
  ): Promise<{ isCorrect: boolean }> {
    const question = await this.prisma.quizQuestion.findFirst({
      where: { id: questionId, quizId },
      select: { correctAnswer: true },
    });

    if (!question) {
      throw new NotFoundException('Questão não encontrada neste quiz');
    }

    return { isCorrect: question.correctAnswer === answer };
  }

  /**
   * Questão que os alunos mais erram — card "A mais errada da semana" da Home
   * do app. Tenta os últimos 7 dias; sem amostra, cai para todo o histórico;
   * sem nada elegível, null (o app mostra o card sem estatística). Conta a
   * primeira resposta de cada aluno por questão. Não devolve alternativas
   * nem gabarito.
   */
  async getMostMissedQuestion(): Promise<MostMissedQuestion | null> {
    for (const period of ['week', 'all'] as const) {
      const since = period === 'week' ? new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) : new Date(0);
      const rows = await this.prisma.$queryRaw<MostMissedRow[]>`
        SELECT qq."id" AS "questionId", qq."question", q."id" AS "quizId",
               v."id" AS "videoId", m."courseId",
               COUNT(*)::int AS "answers",
               COUNT(*) FILTER (WHERE NOT a."isCorrect")::int AS "wrong"
        FROM (
          -- Uma resposta por aluno e questão (a primeira): refazer o quiz não
          -- infla a amostra, e "N em cada 10 colegas" conta pessoas.
          SELECT DISTINCT ON (ans."questionId", att."userId")
                 ans."questionId", ans."isCorrect", ans."createdAt"
          FROM "quiz_answers" ans
          JOIN "quiz_attempts" att ON att."id" = ans."attemptId"
          ORDER BY ans."questionId", att."userId", ans."createdAt"
        ) a
        JOIN "quiz_questions" qq ON qq."id" = a."questionId"
        JOIN "quizzes" q ON q."id" = qq."quizId"
        JOIN "videos" v ON v."id" = q."videoId"
        JOIN "modules" m ON m."id" = v."moduleId"
        WHERE a."createdAt" >= ${since}
          AND v."isPublished" AND v."deletedAt" IS NULL AND m."deletedAt" IS NULL
        GROUP BY qq."id", q."id", v."id", m."courseId"
        HAVING COUNT(*) >= ${MOST_MISSED_MIN_ANSWERS}
           AND COUNT(*) FILTER (WHERE NOT a."isCorrect")::float / COUNT(*) >= ${MOST_MISSED_MIN_ERROR_RATE}
        ORDER BY COUNT(*) FILTER (WHERE NOT a."isCorrect")::float / COUNT(*) DESC, COUNT(*) DESC
        LIMIT 1`;
      const row = rows[0];
      if (row) {
        const { wrong, ...rest } = row;
        return { ...rest, wrongPer10: Math.round((wrong / row.answers) * 10), period };
      }
    }
    return null;
  }

  /**
   * Deleta um quiz
   */
  async deleteQuiz(quizId: string) {
    const quiz = await this.prisma.quiz.findUnique({
      where: { id: quizId },
    });

    if (!quiz) {
      throw new NotFoundException('Quiz não encontrado');
    }

    await this.prisma.quiz.delete({
      where: { id: quizId },
    });

    this.logger.log(`Quiz ${quizId} deleted`);

    return { message: 'Quiz deletado com sucesso' };
  }

}