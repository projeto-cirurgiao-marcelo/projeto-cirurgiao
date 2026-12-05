import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { localDate } from '../../shared/local-date';
import { StreakService } from '../gamification/streak.service';
import { UpdateStudySettingsDto } from './dto/study.dto';

export const DEFAULT_GOAL_MINUTES = 10;
/** Os players salvam progresso a cada 10 s enquanto o vídeo toca. */
const FIRST_CREDIT_SECONDS = 10;
const MAX_CREDIT_SECONDS = 15;
const MAX_QUIZ_SECONDS = 600;

/**
 * Segundos de estudo que um POST /progress vale: o tempo de relógio desde o
 * crédito anterior, com teto. O teto pelo relógio do servidor impede inflar o
 * total com chamadas repetidas.
 */
export function watchCredit(lastCreditAt: Date | null, now: Date): number {
  if (!lastCreditAt) return FIRST_CREDIT_SECONDS;
  const elapsed = Math.round((now.getTime() - lastCreditAt.getTime()) / 1000);
  return Math.max(0, Math.min(elapsed, MAX_CREDIT_SECONDS));
}

@Injectable()
export class StudyService {
  private readonly logger = new Logger(StudyService.name);

  constructor(
    private prisma: PrismaService,
    private streak: StreakService,
  ) {}

  /** Chamado a cada progresso de vídeo salvo. */
  creditWatch(userId: string): Promise<void> {
    return this.add(userId, (last) => watchCredit(last, new Date()));
  }

  /** Chamado ao enviar um quiz, com o tempo informado pelo cliente. */
  creditQuiz(userId: string, timeSpent?: number | null): Promise<void> {
    const seconds = Math.max(0, Math.min(Math.round(timeSpent ?? 0), MAX_QUIZ_SECONDS));
    return this.add(userId, () => seconds);
  }

  async getToday(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { timezone: true, dailyGoalMinutes: true, pushRoutine: true, pushStreak: true },
    });
    const [day, streak] = await Promise.all([
      this.prisma.userStudyDay.findUnique({
        where: { userId_localDate: { userId, localDate: localDate(user.timezone) } },
      }),
      this.streak.getStreak(userId),
    ]);
    return {
      goalMinutes: user.dailyGoalMinutes ?? DEFAULT_GOAL_MINUTES,
      goalChosen: user.dailyGoalMinutes != null,
      secondsToday: day?.seconds ?? 0,
      goalMet: !!day?.goalMetAt,
      streak: { current: streak.current, longest: streak.longest },
      pushRoutine: user.pushRoutine,
      pushStreak: user.pushStreak,
    };
  }

  async updateSettings(userId: string, dto: UpdateStudySettingsDto) {
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        dailyGoalMinutes: dto.dailyGoalMinutes,
        pushRoutine: dto.pushRoutine,
        pushStreak: dto.pushStreak,
      },
    });
    // Meta menor pode já estar cumprida com o que foi estudado hoje.
    await this.add(userId, () => 0);
    return this.getToday(userId);
  }

  /** Estudo não pode quebrar o fluxo que o chamou: erro só vai para o log. */
  private async add(
    userId: string,
    secondsFor: (lastCreditAt: Date | null) => number,
  ): Promise<void> {
    try {
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { timezone: true, dailyGoalMinutes: true },
      });
      if (!user) return;

      const now = new Date();
      const key = { userId_localDate: { userId, localDate: localDate(user.timezone, now) } };
      const existing = await this.prisma.userStudyDay.findUnique({ where: key });
      const seconds = secondsFor(existing?.lastCreditAt ?? null);
      if (seconds <= 0 && !existing) return;

      const day =
        seconds > 0
          ? await this.prisma.userStudyDay.upsert({
              where: key,
              create: { ...key.userId_localDate, seconds, firstStudyAt: now, lastCreditAt: now },
              update: { seconds: { increment: seconds }, lastCreditAt: now },
            })
          : existing!;

      const goalSeconds = (user.dailyGoalMinutes ?? DEFAULT_GOAL_MINUTES) * 60;
      if (day.goalMetAt || day.seconds < goalSeconds) return;

      // updateMany com goalMetAt: null => só uma chamada concorrente marca o dia.
      const { count } = await this.prisma.userStudyDay.updateMany({
        where: { id: day.id, goalMetAt: null },
        data: { goalMetAt: now },
      });
      if (count) await this.streak.recordActivity(userId);
    } catch (error) {
      this.logger.warn(`study credit failed for user ${userId}: ${error.message}`);
    }
  }
}
