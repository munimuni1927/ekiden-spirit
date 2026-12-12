/**
 * セーブデータの形と読み書き。StorageService を通して保存する（localStorage を直接触らない）。
 */
import type { AdRewardLedger } from '../ads/ledger';
import type { StorageService } from '../services/storage';
import type { Runner } from '../types/runner';
import type { SuccessState } from '../types/success';
import type { ManagerState } from '../types/manager';

export const SAVE_VERSION = 1;
export const SAVE_KEY = 'ekiden-game/save';

export interface ObCard {
  id: string;
  createdAt: string;
  runner: Runner;
  overallScore: number;
  achievements: string[];
  /** 顔の絵を決めるシード */
  faceSeed?: string;
}

export interface Settings {
  /** ゲーム内の開始年度（入学年度） */
  startYear: number;
  soundOn: boolean;
  raceSpeed: 1 | 4 | 16;
}

export interface SaveData {
  version: number;
  settings: Settings;
  obCards: ObCard[];
  adLedger?: AdRewardLedger;
  /** 育成モードの途中データ */
  success?: SuccessState;
  /** 監督モードの途中データ */
  manager?: ManagerState;
  /** OB駅伝（ニューイヤー駅伝）の戦績 */
  obEkiden?: ObEkidenRecord;
  /** オンライン駅伝（spec 6-9）の身分と、最後に登録したチーム */
  online?: OnlineSave;
}

export interface OnlineSave {
  /** プレイヤーID（20字）と鍵（32字）。端末で作るランダムの文字 */
  pid: string;
  secret: string;
  /** 最後に登録したチーム名とカード（組みなおすときのはじめの選び） */
  teamName?: string;
  cardIds?: string[];
  /** 非表示にしたプレイヤー（ランキングで名前を隠し、相手にも選ばれない） */
  blocked: string[];
}

export interface ObEkidenRecord {
  plays: number;
  /** いちばん良い順位とタイム */
  bestRank: number | null;
  bestTimeS: number | null;
  /** 直近の結果（新しい順に最大10件） */
  history: { key: string; rank: number; timeS: number; at: string }[];
}

export function defaultSave(): SaveData {
  return {
    version: SAVE_VERSION,
    settings: { startYear: 2027, soundOn: true, raceSpeed: 4 },
    obCards: [],
  };
}

/** 古いバージョンのセーブを今の形に直す。直せないものは初期データにする */
export function migrateSave(raw: unknown): SaveData {
  if (!raw || typeof raw !== 'object') return defaultSave();
  const r = raw as Partial<SaveData>;
  if (typeof r.version !== 'number') return defaultSave();
  // バージョンが上がったら、ここに順番に変換を足していく
  const base = defaultSave();
  return {
    ...base,
    ...r,
    settings: { ...base.settings, ...(r.settings ?? {}) },
    obCards: Array.isArray(r.obCards) ? r.obCards : [],
    version: SAVE_VERSION,
  };
}

export class SaveRepository {
  constructor(private readonly storage: StorageService) {}

  async load(): Promise<SaveData> {
    try {
      return migrateSave(await this.storage.get<unknown>(SAVE_KEY));
    } catch {
      return defaultSave();
    }
  }

  async save(data: SaveData): Promise<void> {
    await this.storage.set(SAVE_KEY, { ...data, version: SAVE_VERSION });
  }

  async clear(): Promise<void> {
    await this.storage.remove(SAVE_KEY);
  }
}
