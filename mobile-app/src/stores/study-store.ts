/**
 * Meta do dia. Persiste o último valor (a Home desenha na hora) e se o convite
 * para escolher a meta já foi mostrado neste aparelho.
 */
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { studyService, type StudySettings, type StudyToday } from '../services/api/study.service';

interface StudyState {
  today: StudyToday | null;
  goalPromptSeen: boolean;
  refresh: () => Promise<void>;
  updateSettings: (settings: StudySettings) => Promise<void>;
  markGoalPromptSeen: () => void;
}

export const useStudyStore = create<StudyState>()(
  persist(
    (set) => ({
      today: null,
      goalPromptSeen: false,
      // Backend antigo sem a rota, ou offline: mantém o que já tinha.
      refresh: async () => {
        const today = await studyService.today().catch(() => null);
        if (today) set({ today });
      },
      updateSettings: async (settings) => {
        set({ today: await studyService.updateSettings(settings) });
      },
      markGoalPromptSeen: () => set({ goalPromptSeen: true }),
    }),
    {
      name: 'study-storage',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ today: s.today, goalPromptSeen: s.goalPromptSeen }),
    },
  ),
);
