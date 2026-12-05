import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { AnalyticsService } from '../../shared/analytics/analytics.service';
import { AnalyticsEvents } from '../../shared/analytics/analytics.events';
import { localDate, localYesterday } from '../../shared/local-date';

@Injectable()
export class StreakService {
  private readonly logger = new Logger(StreakService.name);

  constructor(
    private prisma: PrismaService,
    private analytics: AnalyticsService,
  ) {}

  /** Chamado só pelo StudyService, quando a meta do dia é cumprida. */
  async recordActivity(userId: string): Promise<void> {
    const { today, yesterday } = await this.days(userId);
    const streak = await this.prisma.userStreak.findUnique({
      where: { userId },
    });

    if (!streak) {
      await this.prisma.userStreak.create({
        data: {
          userId,
          currentStreak: 1,
          longestStreak: 1,
          lastActiveDate: today,
        },
      });

      // Analytics: primeira atividade conta como streak incrementado para 1
      this.analytics.capture(userId, AnalyticsEvents.STREAK_INCREMENTED, {
        newStreak: 1,
      });
      return;
    }

    // Ja registrou atividade hoje
    if (streak.lastActiveDate === today) {
      return;
    }

    if (streak.lastActiveDate === yesterday) {
      // Continua streak
      const newCurrent = streak.currentStreak + 1;
      const newLongest = Math.max(streak.longestStreak, newCurrent);
      await this.prisma.userStreak.update({
        where: { userId },
        data: {
          currentStreak: newCurrent,
          longestStreak: newLongest,
          lastActiveDate: today,
        },
      });

      // Analytics: streak incrementado (best-effort)
      this.analytics.capture(userId, AnalyticsEvents.STREAK_INCREMENTED, {
        newStreak: newCurrent,
      });

      this.logger.log(`User ${userId} streak: ${newCurrent} days`);
    } else {
      // Streak quebrado, reseta para 1
      await this.prisma.userStreak.update({
        where: { userId },
        data: {
          currentStreak: 1,
          lastActiveDate: today,
        },
      });

      this.logger.log(`User ${userId} streak reset to 1`);
    }
  }

  async getStreak(userId: string) {
    const streak = await this.prisma.userStreak.findUnique({
      where: { userId },
    });

    if (!streak) {
      return {
        current: 0,
        longest: 0,
        lastActiveDate: '',
        freezesAvailable: 1,
        todayCompleted: false,
      };
    }

    const { today, yesterday } = await this.days(userId);
    const todayCompleted = streak.lastActiveDate === today;

    // Se nao fez atividade ontem nem hoje, streak efetivo e 0
    const effectiveStreak =
      streak.lastActiveDate === today || streak.lastActiveDate === yesterday
        ? streak.currentStreak
        : 0;

    return {
      current: effectiveStreak,
      longest: streak.longestStreak,
      lastActiveDate: streak.lastActiveDate || '',
      freezesAvailable: streak.freezesAvailable,
      todayCompleted,
    };
  }

  /** Hoje e ontem no fuso do aluno (o dia não vira às 21h de Brasília). */
  private async days(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { timezone: true },
    });
    const tz = user?.timezone ?? 'America/Sao_Paulo';
    return { today: localDate(tz), yesterday: localYesterday(tz) };
  }
}
