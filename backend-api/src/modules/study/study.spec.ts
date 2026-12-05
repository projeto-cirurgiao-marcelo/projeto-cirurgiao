import { localDate, localYesterday } from '../../shared/local-date';
import { StreakService } from '../gamification/streak.service';
import { pushMessage, PushCandidate, PushService } from './push.service';
import { StudyService, watchCredit } from './study.service';

const at = (iso: string) => new Date(iso);

describe('localDate', () => {
  it('o dia vira à meia-noite de Brasília, não às 21h', () => {
    // 22h de terça em Brasília = 01h de quarta em UTC
    expect(localDate('America/Sao_Paulo', at('2026-12-09T01:00:00Z'))).toBe('2026-12-08');
    expect(localYesterday('America/Sao_Paulo', at('2026-12-09T01:00:00Z'))).toBe('2026-12-07');
  });
  it('fuso inválido cai em Brasília', () => {
    expect(localDate('Nao/Existe', at('2026-12-09T01:00:00Z'))).toBe('2026-12-08');
  });
});

describe('watchCredit', () => {
  const now = at('2026-12-08T22:00:00Z');
  it('primeiro crédito do dia vale um intervalo', () => {
    expect(watchCredit(null, now)).toBe(10);
  });
  it('credita o tempo de relógio, com teto de 15 s', () => {
    expect(watchCredit(new Date(now.getTime() - 10_000), now)).toBe(10);
    expect(watchCredit(new Date(now.getTime() - 3_600_000), now)).toBe(15);
  });
  it('chamadas repetidas no mesmo instante não rendem nada', () => {
    expect(watchCredit(now, now)).toBe(0);
  });
});

describe('pushMessage', () => {
  const base: PushCandidate = {
    goalMinutes: 10,
    secondsToday: 120,
    goalMet: false,
    pushRoutine: true,
    pushStreak: true,
    recentlyActive: true,
    streakAtRisk: 12,
  };
  it('rotina informa os minutos que faltam', () => {
    expect(pushMessage('routine', base)?.body).toBe('Faltam 8 min para a sua meta de hoje.');
  });
  it('sequência cita os dias em risco', () => {
    expect(pushMessage('streak', base)?.body).toBe(
      'Sua sequência de 12 dias termina hoje. 8 minutos salvam.',
    );
  });
  it('meta cumprida, interruptor desligado, sumido há 7 dias ou sequência < 2: não envia', () => {
    expect(pushMessage('routine', { ...base, goalMet: true })).toBeNull();
    expect(pushMessage('streak', { ...base, goalMet: true })).toBeNull();
    expect(pushMessage('routine', { ...base, pushRoutine: false })).toBeNull();
    expect(pushMessage('routine', { ...base, recentlyActive: false })).toBeNull();
    expect(pushMessage('streak', { ...base, pushStreak: false })).toBeNull();
    expect(pushMessage('streak', { ...base, streakAtRisk: 1 })).toBeNull();
  });
});

describe('StreakService (fuso do aluno)', () => {
  afterEach(() => jest.useRealTimers());

  it('estudo seg 20h e ter 22h (Brasília) mantém a sequência em 2', async () => {
    let row: any = null;
    const prisma: any = {
      user: { findUnique: async () => ({ timezone: 'America/Sao_Paulo' }) },
      userStreak: {
        findUnique: async () => row,
        create: async ({ data }) => (row = { ...data }),
        update: async ({ data }) => (row = { ...row, ...data }),
      },
    };
    const streak = new StreakService(prisma, { capture: jest.fn() } as any);

    jest.useFakeTimers().setSystemTime(at('2026-12-07T23:00:00Z')); // seg 20h
    await streak.recordActivity('u1');
    jest.setSystemTime(at('2026-12-09T01:00:00Z')); // ter 22h
    await streak.recordActivity('u1');

    expect(row.currentStreak).toBe(2);
    expect(row.lastActiveDate).toBe('2026-12-08');
  });
});

describe('StudyService', () => {
  it('ao cruzar a meta marca o dia e avança a sequência uma única vez', async () => {
    let day: any = null;
    const prisma: any = {
      user: { findUnique: async () => ({ timezone: 'America/Sao_Paulo', dailyGoalMinutes: 5 }) },
      userStudyDay: {
        findUnique: async () => day,
        upsert: async ({ create, update }) =>
          (day = day
            ? { ...day, seconds: day.seconds + update.seconds.increment, lastCreditAt: update.lastCreditAt }
            : { id: 'd1', goalMetAt: null, ...create }),
        updateMany: async ({ data }) => {
          if (day.goalMetAt) return { count: 0 };
          day = { ...day, ...data };
          return { count: 1 };
        },
      },
    };
    const streak = { recordActivity: jest.fn() };
    const study = new StudyService(prisma, streak as any);

    await study.creditQuiz('u1', 200);
    expect(streak.recordActivity).not.toHaveBeenCalled();
    await study.creditQuiz('u1', 200); // 400 s >= 300 s
    await study.creditQuiz('u1', 200);

    expect(day.seconds).toBe(600);
    expect(day.goalMetAt).toBeInstanceOf(Date);
    expect(streak.recordActivity).toHaveBeenCalledTimes(1);
  });
});

describe('PushService.dispatch', () => {
  it('segundo disparo no mesmo dia não reenvia', async () => {
    const logs = new Set<string>();
    const prisma: any = {
      pushToken: {
        findMany: async () => [
          {
            userId: 'u1',
            token: 'ExponentPushToken[a]',
            createdAt: new Date(),
            user: {
              id: 'u1',
              timezone: 'America/Sao_Paulo',
              dailyGoalMinutes: 10,
              pushRoutine: true,
              pushStreak: true,
              userStreak: null,
            },
          },
        ],
        deleteMany: jest.fn(),
      },
      userStudyDay: { findMany: async () => [] },
      pushLog: {
        create: async ({ data }) => {
          const k = `${data.userId}|${data.category}|${data.localDate}`;
          if (logs.has(k)) throw new Error('P2002');
          logs.add(k);
        },
      },
    };
    const push = new PushService(prisma);
    const send = jest.spyOn(push as any, 'send').mockResolvedValue(undefined);

    expect((await push.dispatch('routine')).devices).toBe(1);
    expect((await push.dispatch('routine')).devices).toBe(0);
    expect(send).toHaveBeenCalledTimes(1);
  });
});
