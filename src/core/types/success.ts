/**
 * 育成モード（サクセス）の型。セーブデータにそのまま入るので、すべて JSON にできる形にする。
 */
import type { RngState } from '../rng';
import type { Ability, Condition, GrowthType, Runner } from './runner';

export type ExpKind = 'speed' | 'endurance' | 'technique' | 'mental';
export type ExpPoints = Record<ExpKind, number>;

export const EXP_KINDS: readonly ExpKind[] = ['speed', 'endurance', 'technique', 'mental'];
export const EXP_LABELS: Record<ExpKind, string> = {
  speed: 'スピード',
  endurance: '持久',
  technique: '技術',
  mental: '精神',
};

export type TrainingId = 'jog' | 'pace' | 'interval' | 'hill' | 'long' | 'strength' | 'rest';
export const TRAINING_IDS: readonly TrainingId[] = ['jog', 'pace', 'interval', 'hill', 'long', 'strength', 'rest'];
export const TRAINING_LABELS: Record<TrainingId, string> = {
  jog: 'ジョグ',
  pace: 'ペース走',
  interval: 'インターバル',
  hill: '坂道',
  long: 'ロング走',
  strength: '筋トレ',
  rest: '休養',
};

// ---------------------------------------------------------------- データ（JSON）

/** 仲間キャラ（data/success/companions.json） */
export interface CompanionDef {
  id: string;
  name: string;
  /** 同期・先輩・後輩・マネージャー・監督 など */
  role: string;
  /** 入学時の学年（先輩は 2〜4、後輩は 0 で「2年目から入部」） */
  grade: number;
  /** 一緒にやることが多い練習 */
  favorite: TrainingId[];
  /** 絆が上がるとヒントをくれる特殊能力 */
  teaches?: string;
  /** 練習に顔を出さない（監督など） */
  noTraining?: boolean;
  /** 選手として走らない（マネージャーなど） */
  notRunner?: boolean;
  /** 顔の絵の部品を決めるための値（app 側で使う） */
  look: { hair: number; hairColor: string; skin: string; eyes: number; brows?: number; glasses?: boolean };
  description: string;
}

export interface EventTrigger {
  /** その年の何ターン目（0〜23）の範囲 */
  turnInYear?: [number, number];
  /** 何年目（1〜4） */
  year?: number[];
  /** そのイベントを起こす仲間と、必要な絆 */
  charId?: string;
  bondMin?: number;
  /** フラグが立っている／立っていない */
  flag?: string;
  notFlag?: string;
  /** 条件を満たしたターンに起きる確率（0〜1。省略で 1） */
  chance?: number;
  /** 何で起きるか：ターンの始め（既定）／その仲間と練習したあと／大会のあと */
  timing?: 'turnStart' | 'afterTraining' | 'afterRace';
  /** 体力がこれ以下 */
  staminaMax?: number;
  /** 1回きり（既定 true） */
  once?: boolean;
  /** 自分の経歴がこのどれか */
  background?: BackgroundId[];
  /** 自分の伸び方がこのどれか */
  growth?: GrowthType[];
  /** 自分の大学の地区がこのどれか（箱嶺の話は関東の大学だけ、など） */
  region?: string[];
}

export type EventEffect =
  | { type: 'exp'; kind: ExpKind | 'all'; value: number }
  | { type: 'stamina'; value: number }
  | { type: 'condition'; value: number }
  | { type: 'ability'; key: keyof Ability; value: number }
  | { type: 'special'; id: string }
  | { type: 'hint'; id: string }
  | { type: 'bond'; charId: string; value: number }
  | { type: 'coach'; value: number }
  | { type: 'flag'; name: string; value?: number | boolean }
  | { type: 'injury'; turns: number };

export interface EventPage {
  /** 話し手（仲間の id か "narration"・"me"） */
  speaker?: string;
  text: string;
}

export interface EventChoice {
  label: string;
  effects: EventEffect[];
  /** 選んだあとに続くページ */
  after?: EventPage[];
  /** 成功するかどうかの確率（省略で必ず成功）。失敗したら failEffects */
  successChance?: number;
  failEffects?: EventEffect[];
  failAfter?: EventPage[];
}

export type EventScene = 'ground' | 'dorm' | 'office' | 'camp' | 'night';

export interface GameEventDef {
  id: string;
  title: string;
  /** 背景の種類（グラウンド・寮・監督室・合宿地・夜） */
  scene?: EventScene;
  /** 場所の名前（「寮の食堂」など） */
  place?: string;
  trigger: EventTrigger;
  pages: EventPage[];
  /** 選択肢がないイベントは effects をそのまま受け取る */
  effects?: EventEffect[];
  choices?: EventChoice[];
}

/** 夏合宿の合宿地（data/success/camps.json） */
export interface CampDef {
  id: string;
  name: string;
  description: string;
  /** 練習ごとの経験点の倍率（書いていない練習は BALANCE.success.campMulDefault） */
  trainingMul: Partial<Record<TrainingId, number>>;
  /** 体力の減り方の倍率 */
  staminaMul: number;
  /** この合宿でヒントがもらえるかもしれない特殊能力 */
  hints: string[];
}

// ---------------------------------------------------------------- 状態

export interface CompanionState {
  charId: string;
  bond: number;
  /** 入部済み（後輩は2年目から） */
  joined: boolean;
  /** チームで走る選手としての id（同じ大学の部員。卒業したら部員からいなくなる） */
  runnerId?: string;
}

/** その年の大会の結果のうち、あとの大会の出場校を決めるのに要るもの */
export interface SeasonRecord {
  /** 前年の箱根の総合順位（チーム ID の並び。最初はデータの順位） */
  hakoneStandings: string[];
  /** 前年の全日本の順位 */
  zennihonStandings: string[];
  /** 今年の全日本の関東地区選考会を通過した大学 */
  zksPassed?: string[];
  /** 関東以外の大学：今年の全日本の地区選考会の順位（全日本・出雲の地区代表を決める） */
  regionalRanking?: string[];
  /** 今年の箱根予選会の結果（連合チームを選ぶのに使う。イベントは捨てる） */
  hakoneQualifier?: {
    passed: string[];
    individuals: { runnerId: string; teamId: string; name: string; timeS: number; place: number }[];
  };
}

export interface HistoryEntry {
  turn: number;
  kind: 'training' | 'meet' | 'race' | 'event' | 'injury' | 'ability' | 'selection' | 'info';
  text: string;
}

/** 大会や記録会での自分の記録 */
export interface RaceRecord {
  turn: number;
  raceId: string;
  name: string;
  /** 「3区」「5000m 最終組」など */
  detail: string;
  timeS: number;
  rank: number | null;
  /** 区間賞・区間新・PB など */
  marks: string[];
  /** 記録会の組（0 = いちばん速い組） */
  heat?: number;
}

export interface PendingEvent {
  eventId: string;
  /** 仲間イベントの相手 */
  charId?: string;
}

/** 練習の組み合わせ（コンボ）：前のターンが prev のどれかで、今回 next を選ぶと、ときどき経験点が増える */
export interface ComboDef {
  id: string;
  name: string;
  prev: TrainingId[];
  next: TrainingId;
  /** 経験点の倍率 */
  mul: number;
  /** 発動したら調子も上がる（段階） */
  condition?: number;
  note?: string;
}

/** 入学前の経歴 */
export type BackgroundId = 'ihChamp' | 'ekidenAce' | 'national' | 'mountain' | 'prefecture' | 'unknown' | 'convert' | 'overseas';
export const BACKGROUND_IDS: readonly BackgroundId[] = ['ihChamp', 'ekidenAce', 'national', 'mountain', 'prefecture', 'unknown', 'convert', 'overseas'];
/** 経歴ガチャのレア度 */
export type ProfileRarity = 'SSR' | 'SR' | 'R' | 'N';
export const BACKGROUND_LABELS: Record<BackgroundId, string> = {
  ihChamp: '元インターハイ王者',
  ekidenAce: '高校駅伝の全国大会で区間賞',
  national: '全国大会の経験者',
  mountain: '山あいの町で育った',
  prefecture: '県大会の上位',
  unknown: '無名の高校出身',
  convert: 'ほかの競技からの転向',
  overseas: '海外からの留学生',
};
export const BACKGROUND_NOTES: Record<BackgroundId, string> = {
  ihChamp: '入学時から力がある。期待も大きいが、伸びしろは小さめ',
  ekidenAce: '襷をつなぐ走りを知っている。ロードに強く、安定している',
  national: '全国の舞台を知っている。ふつうより少し強い',
  mountain: '通学路はずっと坂道。上りにめっぽう強い',
  prefecture: 'ごく普通のスタート。ここからが勝負',
  unknown: '入学時は弱いが、練習の吸収がいい',
  convert: 'スピードはあるが長い距離はこれから。練習の吸収がいい',
  overseas: '入学時からとても速い。伸びしろは小さめ。駅伝はチーム1人の留学生枠で走る',
};

export interface SuccessState {
  version: number;
  seed: string;
  rngState: RngState;
  /** 入学年度 */
  startYear: number;
  /** 0〜95（1ターン＝半月、4月前半が 0） */
  turn: number;
  universityId: string;
  player: Runner;
  /** 体力 0〜100 */
  stamina: number;
  exp: ExpPoints;
  /** 自分の大学の他の部員（AI） */
  teammates: Runner[];
  companions: CompanionState[];
  /** このターンに各練習へ顔を出す仲間 */
  lineup: Partial<Record<TrainingId, string[]>>;
  flags: Record<string, number | boolean>;
  /** 起きたイベント（1回きりのもの） */
  seenEvents: string[];
  /** ヒント（特殊能力を安く取れる） */
  hints: string[];
  /** 監督の評価 0〜100（部内選考に使う） */
  coachEval: number;
  /** 夏合宿の合宿地（その年に選んだもの） */
  camp: { year: number; campId: string } | null;
  season: SeasonRecord;
  records: RaceRecord[];
  /** 自分が作った日本記録・学生記録（無ければまだ無い） */
  recordsSet?: { id: RecordDef['id']; event: RecordDef['event']; timeS: number; turn: number }[];
  achievements: string[];
  history: HistoryEntry[];
  pendingEvents: PendingEvent[];
  /** 次の練習の経験点を増やす（広告の報酬） */
  expBoostNext: boolean;
  /** 練習ごとの回数（練習レベルに使う） */
  trainingCount: Partial<Record<TrainingId, number>>;
  /** 顔の絵を決めるシード（作り直せる） */
  faceSeed: string;
  /** 世界大会の代表（キー：世界学生大会は「world-student:年目」、卒業後の世界選手権は「world-champs」） */
  world?: Record<string, { selected: boolean; turn: number }>;
  finished: boolean;
  /** 最後にした練習とそのターン（コンボの判定用。すぐ前のターンのときだけ使う） */
  lastTraining?: TrainingId;
  lastTrainingTurn?: number;
  /** 入学前の経歴（古いセーブには無い＝県大会の上位） */
  background?: BackgroundId;
}

export interface TurnDate {
  /** 1〜4 年目 */
  year: number;
  /** 年度（4月始まり） */
  season: number;
  month: number;
  /** 0 = 前半 / 1 = 後半 */
  half: 0 | 1;
  turnInYear: number;
}

export type { Condition };

/** 日本記録・学生記録など（タイムのみ。保持者の名前は持たない） */
export interface RecordDef {
  id: 'nr' | 'student';
  label: string;
  /** 結果に付ける短い印（日本新・学生新） */
  short: string;
  event: 'm5000' | 'm10000' | 'half';
  timeS: number;
  date: string;
}
