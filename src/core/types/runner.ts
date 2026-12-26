/** 選手まわりの型 */

/** 1〜100 の能力値 */
export type Stat = number;

export interface Ability {
  /** スピード：巡航ペースの速さ */
  speed: Stat;
  /** スタミナ：長い距離への対応力 */
  stamina: Stat;
  /** 根性：疲れてからの粘り、競り合い */
  guts: Stat;
  /** 上り適性 */
  uphill: Stat;
  /** 下り適性 */
  downhill: Stat;
  /** 安定感：ブレーキの起きにくさ、調子の波の小ささ */
  stability: Stat;
  /** 判断力：ペース配分のうまさ */
  judgment: Stat;
  /** 暑さ耐性 */
  heatTolerance: Stat;
  /** 寒さ耐性 */
  coldTolerance: Stat;
}

export const ABILITY_KEYS: readonly (keyof Ability)[] = [
  'speed',
  'stamina',
  'guts',
  'uphill',
  'downhill',
  'stability',
  'judgment',
  'heatTolerance',
  'coldTolerance',
];

export const ABILITY_LABELS: Record<keyof Ability, string> = {
  speed: 'スピード',
  stamina: 'スタミナ',
  guts: '根性',
  uphill: '上り適性',
  downhill: '下り適性',
  stability: '安定感',
  judgment: '判断力',
  heatTolerance: '暑さ耐性',
  coldTolerance: '寒さ耐性',
};

export type Rank = 'S' | 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G';

/** 調子：2 絶好調 / 1 好調 / 0 普通 / -1 不調 / -2 絶不調 */
export type Condition = 2 | 1 | 0 | -1 | -2;

export const CONDITION_LABELS: Record<Condition, string> = {
  2: '絶好調',
  1: '好調',
  0: '普通',
  [-1]: '不調',
  [-2]: '絶不調',
};

export type SpecialColor = 'gold' | 'blue' | 'red';

/** 特殊能力の効果が出る条件（すべて満たしたときに効く） */
export interface EffectCondition {
  /** 勾配（0.03 = 3%）の範囲 */
  gradeMin?: number;
  gradeMax?: number;
  surface?: 'track' | 'road';
  /** 集団の人数（自分を含む） */
  packMin?: number;
  packMax?: number;
  /** 区間の進み具合 0〜1 */
  progressMin?: number;
  progressMax?: number;
  /** 残り距離（m）がこれ以下 */
  remainingMMax?: number;
  /** 気温 */
  tempMin?: number;
  tempMax?: number;
  /** 100m 以内の前に選手がいる */
  chasing?: boolean;
  /** 区間の距離（km） */
  legKmMin?: number;
  legKmMax?: number;
  /** 余力（0〜1） */
  energyMax?: number;
}

export interface SpecialEffect {
  when?: EffectCondition;
  /** 速度の倍率 */
  speedMul?: number;
  /** 余力の減り方の倍率 */
  energyMul?: number;
  /** ブレーキ確率の倍率（区間のはじめに判定） */
  brakeMul?: number;
  /** ついて行ける速度差に足す */
  followTolAdd?: number;
}

export interface SpecialAbilityDef {
  id: string;
  name: string;
  color: SpecialColor;
  description: string;
  /** 金特のとき、元になる青特 */
  upgradeOf?: string;
  effects: SpecialEffect[];
}

export interface PersonalBests {
  m5000?: number;
  m10000?: number;
  half?: number;
}

export interface Runner {
  id: string;
  name: string;
  universityId: string;
  grade: 1 | 2 | 3 | 4;
  ability: Ability;
  /** SpecialAbilityDef.id */
  specials: string[];
  condition: Condition;
  /** 0〜100 の疲労の蓄積 */
  fatigue: number;
  injury?: { weeksLeft: number; severity: 'light' | 'heavy' };
  pb: PersonalBests;
  isPlayer?: boolean;
  /** 留学生（スカウトの留学生ガチャ。OB駅伝・オンライン駅伝のチームでは1チーム1人まで。spec 6-19） */
  international?: boolean;
  obCardId?: string;
  /** 伸び方（育成モードで使う。無ければ普通） */
  growth?: GrowthType;
  /** 絆リレー（育成モードの大会のときだけ付ける。セーブには入れない） */
  bondWith?: Record<string, number>;
}

/** 伸び方：早熟は1・2年で伸び、晩成は3・4年で伸びる */
export type GrowthType = 'early' | 'normal' | 'late';
export const GROWTH_TYPES: readonly GrowthType[] = ['early', 'normal', 'late'];
export const GROWTH_LABELS: Record<GrowthType, string> = { early: '早熟', normal: '普通', late: '晩成' };
