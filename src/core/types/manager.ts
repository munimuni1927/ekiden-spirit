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
  /** 監督への信頼 0〜100（声かけで上がり、少しずつ下がる。レース中の指示の回数が決まる） */
  trust: number;
}

// ---------------------------------------------------------------- 声かけ・相談

/** 声かけの種類：励ます（調子）・話を聞く（信頼）・コツを教える（特殊能力） */
export type TalkKind = 'cheer' | 'listen' | 'hint';

/** 相談イベントが出る条件 */
export type TalkWhen = 'any' | 'lowCondition' | 'tired' | 'injured' | 'freshman' | 'senior' | 'groupC';

export interface TalkEffect {
  trust?: number;
  condition?: number;
  stamina?: number;
  ability?: Partial<Record<keyof Ability, number>>;
  /** 怪我の残りターンを減らす（マイナスなら延びる） */
  injury?: number;
  /** 結果の文（{name} は部員の名前） */
  text: string;
}

export interface TalkChoice {
  label: string;
  /** 成功の見込み（信頼が高いほど上がる）。無ければ必ず ok */
  chance?: number;
  ok: TalkEffect;
  ng?: TalkEffect;
}

export interface TalkEventDef {
  id: string;
  when: TalkWhen;
  text: string;
  choices: TalkChoice[];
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
  /** meetsDone が どのターンのものか */
  meetDoneTurn: number;
  /** 古いセーブの形（1ターンに1グループだけ）。読み込むと meetsDone に移す */
  meetGroup?: GroupId;
  /** このターンに記録会に出たグループ → 出た記録会（そのターンは練習しない）。グループごとに別の記録会に出せる */
  meetsDone?: Partial<Record<GroupId, string>>;
  /** このターンの大会を走った部員（大会のあと、残りのグループを記録会に出すときに除く） */
  raceRan?: string[];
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
  /** このターンに声をかけた部員（ID） */
  talked: { turn: number; ids: string[] };
  /** このターンに相談に来た部員（答えないと信頼が下がる） */
  consult: { turn: number; eventId: string; runnerId: string } | null;
}
