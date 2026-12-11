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

/** スカウトの候補（高校生） */
export interface ScoutCandidate {
  id: string;
  runner: Runner;
  /** 有望さ 1〜5 */
  stars: number;
  /** 来てくれる見込み（0〜1。大学の評判で変わる） */
  chance: number;
  /** 勧誘した */
  asked: boolean;
  /** 返事（2月に出る） */
  result?: 'joined' | 'declined';
}

/** その年の目標 */
export interface ManagerGoal {
  kind: 'qualify' | 'seed' | 'top3' | 'win';
  text: string;
  achieved?: boolean;
}

/** 年度のふり返り */
export interface YearReview {
  year: number;
  goal: ManagerGoal;
  results: ManagerRaceResult[];
  repFrom: number;
  repTo: number;
  /** 次の年の予算（万円） */
  budget: number;
  graduates: string[];
  /** 新入生（stars はスカウトで来た選手の有望さ。一般入部は null） */
  freshmen: { name: string; stars: number | null }[];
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
  /** 大学の評判 0〜100（成績で上下し、スカウトと予算に効く） */
  reputation: number;
  /** 予算（万円）。毎年4月に入る。合宿とスカウトに使う */
  budget: number;
  /** その年の目標 */
  goal: ManagerGoal;
  /** その年の夏合宿（合宿地 ID と何年目か） */
  camp: { id: string; year: number } | null;
  /** その年のスカウトの候補 */
  scouts: ScoutCandidate[];
  /** 春に入部する選手（スカウトで来てくれた） */
  recruits: Runner[];
  reviews: YearReview[];
  /** まだ見ていないふり返り */
  pendingReview: YearReview | null;
}
