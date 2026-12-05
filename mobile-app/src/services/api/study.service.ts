/** Meta diária de estudo e sequência (GET /study/today, PATCH /study/settings). */
import { apiClient } from './client';

export const GOAL_OPTIONS = [5, 10, 15, 30] as const;

export interface StudyToday {
  goalMinutes: number;
  /** false = o aluno ainda não escolheu a meta (vale o padrão do servidor). */
  goalChosen: boolean;
  secondsToday: number;
  goalMet: boolean;
  streak: { current: number; longest: number };
  pushRoutine: boolean;
  pushStreak: boolean;
}

export interface StudySettings {
  dailyGoalMinutes?: number;
  pushRoutine?: boolean;
  pushStreak?: boolean;
}

export const studyService = {
  async today(): Promise<StudyToday> {
    return (await apiClient.get<StudyToday>('/study/today')).data;
  },
  async updateSettings(settings: StudySettings): Promise<StudyToday> {
    return (await apiClient.patch<StudyToday>('/study/settings', settings)).data;
  },
};
