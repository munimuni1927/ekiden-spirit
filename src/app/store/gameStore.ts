/**
 * 画面の状態（Zustand）。ゲームのロジックは core を呼ぶだけで、ここには書かない。
 */
import { create } from 'zustand';
import { runHakoneSeason, type HakoneSeasonResult } from '../../core/race/season';
import { defaultSave, SaveRepository, type SaveData } from '../../core/save/save';
import { WORLD } from '../../data/world';
import { createWebServices } from '../../platform/web/services';

const services = createWebServices();
const saveRepo = new SaveRepository(services.storage);

interface GameState {
  save: SaveData;
  loaded: boolean;
  running: boolean;
  hakone: HakoneSeasonResult | null;
  seed: string;
  load(): Promise<void>;
  setSeed(seed: string): void;
  setStartYear(year: number): Promise<void>;
  runHakone(): void;
}

export const useGame = create<GameState>((set, get) => ({
  save: defaultSave(),
  loaded: false,
  running: false,
  hakone: null,
  seed: 'demo',

  async load() {
    set({ save: await saveRepo.load(), loaded: true });
  },

  setSeed(seed) {
    set({ seed });
  },

  async setStartYear(year) {
    const save = { ...get().save, settings: { ...get().save.settings, startYear: year } };
    set({ save });
    await saveRepo.save(save);
  },

  runHakone() {
    set({ running: true });
    // 画面の更新を先に出してから重い計算をする
    setTimeout(() => {
      const { seed, save } = get();
      const hakone = runHakoneSeason(WORLD, { seed, year: save.settings.startYear + 1 });
      set({ hakone, running: false });
    }, 30);
  },
}));
