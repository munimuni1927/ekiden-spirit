/**
 * 画面の状態（Zustand）。ゲームのロジックは core を呼ぶだけで、ここには書かない。
 * セーブは SaveRepository（StorageService 経由）で扱い、localStorage を直接触らない。
 */
import { create } from 'zustand';
import { defaultSave, SAVE_KEY, SaveRepository, type SaveData } from '../../core/save/save';
import { createWebServices } from '../../platform/web/services';

export const services = createWebServices();
const saveRepo = new SaveRepository(services.storage);
/** 最後にセーブした時刻（セーブデータ本体には持たないので、別のキーで保存する） */
const LAST_SAVED_KEY = 'ekiden-game/last-saved-at';

export interface Toast {
  id: number;
  message: string;
}

interface GameState {
  save: SaveData;
  loaded: boolean;
  hasSave: boolean;
  lastSavedAt: string | null;
  toast: Toast | null;
  load(): Promise<void>;
  setRaceSpeed(speed: 1 | 4 | 16): Promise<void>;
  saveNow(): Promise<void>;
  clearData(): Promise<void>;
  showToast(message: string): void;
}

let toastSeq = 0;

export const useGame = create<GameState>((set, get) => ({
  save: defaultSave(),
  loaded: false,
  hasSave: false,
  lastSavedAt: null,
  toast: null,

  async load() {
    const save = await saveRepo.load();
    const hasSave = (await services.storage.get<unknown>(SAVE_KEY)) !== null;
    const lastSavedAt = await services.storage.get<string>(LAST_SAVED_KEY);
    set({ save, hasSave, lastSavedAt, loaded: true });
  },

  async setRaceSpeed(speed) {
    const save = { ...get().save, settings: { ...get().save.settings, raceSpeed: speed } };
    set({ save });
    await saveRepo.save(save);
    set({ hasSave: true });
  },

  async saveNow() {
    const now = new Date().toISOString();
    await saveRepo.save(get().save);
    await services.storage.set(LAST_SAVED_KEY, now);
    set({ hasSave: true, lastSavedAt: now });
  },

  async clearData() {
    await saveRepo.clear();
    await services.storage.remove(LAST_SAVED_KEY);
    set({ save: defaultSave(), hasSave: false, lastSavedAt: null });
  },

  showToast(message) {
    set({ toast: { id: ++toastSeq, message } });
  },
}));

export function showToast(message: string): void {
  useGame.getState().showToast(message);
}
