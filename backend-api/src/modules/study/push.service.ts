import { Injectable, Logger } from '@nestjs/common';
import axios from 'axios';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { localDate, localYesterday } from '../../shared/local-date';
import { DEFAULT_GOAL_MINUTES } from './study.service';

export type PushCategory = 'routine' | 'streak';
export const PUSH_CATEGORIES: PushCategory[] = ['routine', 'streak'];

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const EXPO_CHUNK = 100;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export interface PushCandidate {
  goalMinutes: number;
  secondsToday: number;
  goalMet: boolean;
  pushRoutine: boolean;
  pushStreak: boolean;
  /** Estudou em algum dos últimos 7 dias, ou ativou o push há menos de 7. */
  recentlyActive: boolean;
  /** Sequência que termina hoje se a meta não for cumprida (0 se não há). */
  streakAtRisk: number;
}

/** Texto do push, ou null se este aluno não deve receber esta categoria. */
export function pushMessage(
  category: PushCategory,
  c: PushCandidate,
): { title: string; body: string } | null {
  if (c.goalMet) return null;
  const left = Math.max(1, Math.ceil((c.goalMinutes * 60 - c.secondsToday) / 60));
  if (category === 'routine') {
    if (!c.pushRoutine || !c.recentlyActive) return null;
    return { title: 'Meta de hoje', body: `Faltam ${left} min para a sua meta de hoje.` };
  }
  if (!c.pushStreak || c.streakAtRisk < 2) return null;
  return {
    title: 'Sua sequência',
    body: `Sua sequência de ${c.streakAtRisk} dias termina hoje. ${
      left === 1 ? '1 minuto salva' : `${left} minutos salvam`
    }.`,
  };
}

@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);

  constructor(private prisma: PrismaService) {}

  async register(userId: string, deviceId: string | null, token: string, platform: string) {
    const device = deviceId ?? token;
    // O mesmo aparelho pode trocar de conta: o token segue quem logou por último.
    await this.prisma.pushToken.deleteMany({
      where: { token, NOT: { userId, deviceId: device } },
    });
    await this.prisma.pushToken.upsert({
      where: { userId_deviceId: { userId, deviceId: device } },
      create: { userId, deviceId: device, token, platform },
      update: { token, platform },
    });
  }

  async unregister(userId: string, deviceId: string | null) {
    if (!deviceId) return;
    await this.prisma.pushToken.deleteMany({ where: { userId, deviceId } });
  }

  /** Chamado pelo Cloud Scheduler. Reexecutar no mesmo dia não reenvia (PushLog). */
  async dispatch(category: PushCategory) {
    const now = new Date();
    // ponytail: varre todos os tokens em memória; filtrar no SQL quando passar de ~50 mil.
    const tokens = await this.prisma.pushToken.findMany({
      where: { user: { isActive: true, deletedAt: null } },
      include: {
        user: {
          select: {
            id: true,
            timezone: true,
            dailyGoalMinutes: true,
            pushRoutine: true,
            pushStreak: true,
            userStreak: { select: { currentStreak: true, lastActiveDate: true } },
          },
        },
      },
    });
    const userIds = [...new Set(tokens.map((t) => t.userId))];
    const days = await this.prisma.userStudyDay.findMany({
      where: { userId: { in: userIds }, lastCreditAt: { gte: new Date(now.getTime() - WEEK_MS) } },
      select: { userId: true, localDate: true, seconds: true, goalMetAt: true },
    });

    const messages: { to: string; title: string; body: string; sound: 'default' }[] = [];
    const decided = new Map<string, { title: string; body: string } | null>();
    for (const t of tokens) {
      const u = t.user;
      if (!decided.has(u.id)) {
        const today = localDate(u.timezone, now);
        const mine = days.filter((d) => d.userId === u.id);
        const day = mine.find((d) => d.localDate === today);
        let message = pushMessage(category, {
          goalMinutes: u.dailyGoalMinutes ?? DEFAULT_GOAL_MINUTES,
          secondsToday: day?.seconds ?? 0,
          goalMet: !!day?.goalMetAt,
          pushRoutine: u.pushRoutine,
          pushStreak: u.pushStreak,
          recentlyActive: mine.length > 0 || now.getTime() - t.createdAt.getTime() < WEEK_MS,
          streakAtRisk:
            u.userStreak?.lastActiveDate === localYesterday(u.timezone, now)
              ? u.userStreak.currentStreak
              : 0,
        });
        if (message) {
          try {
            await this.prisma.pushLog.create({
              data: { userId: u.id, category, localDate: today },
            });
          } catch {
            message = null; // já enviado hoje
          }
        }
        decided.set(u.id, message);
      }
      const message = decided.get(u.id);
      if (message) messages.push({ to: t.token, sound: 'default', ...message });
    }

    for (let i = 0; i < messages.length; i += EXPO_CHUNK) {
      await this.send(messages.slice(i, i + EXPO_CHUNK));
    }
    const users = [...decided.values()].filter(Boolean).length;
    this.logger.log(`push ${category}: ${users} aluno(s), ${messages.length} aparelho(s)`);
    return { category, users, devices: messages.length };
  }

  private async send(chunk: { to: string }[]) {
    try {
      const { data } = await axios.post(EXPO_PUSH_URL, chunk, { timeout: 15000 });
      const dead = (data?.data ?? [])
        .map((r: any, i: number) => (r?.details?.error === 'DeviceNotRegistered' ? chunk[i].to : null))
        .filter(Boolean);
      if (dead.length) await this.prisma.pushToken.deleteMany({ where: { token: { in: dead } } });
    } catch (error) {
      this.logger.warn(`expo push failed: ${error.message}`);
    }
  }
}
