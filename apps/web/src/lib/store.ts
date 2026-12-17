import { create } from 'zustand';
import { persist } from 'zustand/middleware';
type State = {
  skeleton: boolean;
  mirror: boolean;
  camera: string;
  fps: number;
  outputLanguage: 'ru' | 'tg';
  set: (
    value: Partial<Pick<State, 'skeleton' | 'mirror' | 'camera' | 'fps' | 'outputLanguage'>>,
  ) => void;
};
export const useSettings = create<State>()(
  persist(
    (set) => ({ skeleton: true, mirror: true, camera: '', fps: 12, outputLanguage: 'ru', set }),
    {
      name: 'rsl-settings',
    },
  ),
);
