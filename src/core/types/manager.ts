/**
 * 監督モードの型。セーブデータにそのまま入るので、すべて JSON にできる形にする。
 */
import type { RngState } from '../rng';
import type { Ability, Runner } from './runner';
import type { SeasonRecord, TrainingId } from './success';

export const MANAGER_VERSION = 1;

/** 練習のグループ：A 主力 / B 中堅 / C 育成 */
export type GroupId = 'A' | 'B' | 'C';
export const GROUP_IDS: readonly GroupId[] = ['A', 'B', 'C'];
export const GROUP_LABELS: Record<GroupId, string> = { A: '主力', B: '中堅', C: '育成' };

export interface ManagedRunner {
  runner: Runner;
  group: GroupId;
  /** 体力 0〜100（練習で減り、休養で戻る） */
  stamina: number;
  /** 能力の伸びのたまり（1 たまると能力が +1） */
  bank: Partial<Record<keyof Ability, number>>;
}

export interface ManagerRaceResult {
  turn: number;
  /** 何年目（1〜） */
  year: number;
  choice: string;
  name: string;
  /** 出場したか */
  entered: boolean;
  /** 総合順位（予選会・選考会はチームの順位） */
  rank: number | null;
  /** 予選会・選考会を通過したか */
  passed?: boolean;
  /** 区間賞・個人1位などの選手 */
  highlights: string[];
}

export interface ManagerLog {
  turn: number;
  text: string;
  good?: boolean;
}

export interface ManagerState {
  version: number;
  seed: string;
  rngState: RngState;
  /** 1年目の年度 */
  startYear: number;
  universityId: string;
  /** 何年で終わるか（null は終わりなし） */
  years: number | null;
  /** 0 = 1年目の4月前半 */
  turn: number;
  members: ManagedRunner[];
  /** グループごとの練習 */
  plan: Record<GroupId, TrainingId>;
  season: SeasonRecord;
  results: ManagerRaceResult[];
  /** 大会・記録会を済ませたターン */
  raceDoneTurn: number;
  meetDoneTurn: number;
  /** 記録会に出たグループ（そのターンは練習しない） */
  meetGroup?: GroupId;
  finished: boolean;
  log: ManagerLog[];
}
