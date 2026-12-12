/** レース（シミュレーション）まわりの型 */
import type { Ability, Condition } from './runner';
import type { SceneryZone } from '../types/data';

export interface Weather {
  tempC: number;
  humidity: number;
  windMs: number;
  /** 風が吹いてくる方角（北=0） */
  windFromDeg: number;
  sky: 'sunny' | 'cloudy' | 'rain' | 'snow';
}

/** シミュレーション用に前計算した1区間（1本のレース）のコース */
export interface LegCourse {
  id: string;
  label: string;
  distanceM: number;
  /** gradeStepM（100m）ごとの勾配（0.05 = 5%上り、-0.05 = 5%下り） */
  grades: number[];
  surface: 'road' | 'track';
  /** 3000m障害（障害と水濠がある。走力が少し落ちる） */
  steeple?: boolean;
  /** 進行方向（北=0）。トラックのように向きが変わり続けるときは null */
  headingDeg: number | null;
  startPoint: string;
  endPoint: string;
  /** 表示用の標高 */
  elevation: { km: number; altitude: number }[];
  /** 沿道の様子（3D観戦の景色） */
  scenery?: readonly SceneryZone[];
}

/** シミュレーションに参加する選手（その日の状態込み） */
export interface SimParticipant {
  runnerId: string;
  teamId: string;
  name: string;
  ability: Ability;
  specials: string[];
  condition: Condition;
  /**
   * 絆リレー（育成モード）：この選手からタスキを受けると、受けた区間だけ力が増す。
   * キーは渡す選手の runnerId、値は速さの増え方（0.01 = 1%）
   */
  bondWith?: Record<string, number>;
}

export type Directive = 'push' | 'hold' | 'chase';

/** 自分で操作するときの命令（ペース・仕掛ける・ついていく・スパート） */
export type RunnerCommand = 'paceHold' | 'paceNormal' | 'pacePush' | 'attack' | 'follow' | 'spurt';

/** 自分で操作している選手の今の状態（画面に出す） */
export interface ControlState {
  runnerId: string;
  /** 体力（余力） 0〜1。0.2 を切ると失速しはじめる */
  energy: number;
  /** 気力 0〜100。仕掛ける・ついていく・スパートで使う */
  spirit: number;
  pace: -1 | 0 | 1;
  attacking: boolean;
  following: boolean;
  spurting: boolean;
  /** 残りの距離（m） */
  remainingM: number;
  /** すぐ前・すぐ後ろの選手との距離（m）。いなければ null */
  aheadM: number | null;
  behindM: number | null;
  /** 命令ごとの必要な気力と、今使えるか */
  costs: Record<'attack' | 'follow' | 'spurt', number>;
  can: Record<'attack' | 'follow' | 'spurt', boolean>;
  /** 絆リレーで力が増している（増え方） */
  bondBoost: number;
}

export type RaceEvent =
  | { t: number; type: 'start'; legIndex: number }
  | { t: number; type: 'pass'; legIndex: number; runnerId: string; teamId: string; passedRunnerId: string; passedTeamId: string }
  | { t: number; type: 'brake'; legIndex: number; runnerId: string; teamId: string; atM: number }
  | { t: number; type: 'follow'; legIndex: number; runnerId: string; teamId: string; targetRunnerId: string; targetTeamId: string }
  | { t: number; type: 'drop'; legIndex: number; runnerId: string; teamId: string; targetRunnerId: string; targetTeamId: string }
  | { t: number; type: 'spurt'; legIndex: number; runnerId: string; teamId: string }
  | {
      t: number;
      type: 'relay';
      legIndex: number;
      sectionNo: number;
      teamId: string;
      runnerId: string;
      nextRunnerId: string | null;
      rank: number;
      sectionTimeS: number;
    }
  | { t: number; type: 'kuriage'; sectionNo: number; teamId: string; nextRunnerId: string }
  | { t: number; type: 'finish'; teamId: string; runnerId: string; rank: number; totalS: number }
  | { t: number; type: 'sectionRecord'; sectionNo: number; runnerId: string; teamId: string; timeS: number }
  | { t: number; type: 'split'; atKm: number; teamIds: string[] }
  | { t: number; type: 'directive'; runnerId: string; teamId: string; kind: Directive }
  | { t: number; type: 'command'; runnerId: string; teamId: string; kind: RunnerCommand }
  | { t: number; type: 'bondRelay'; legIndex: number; runnerId: string; teamId: string; fromRunnerId: string; boost: number };

export interface SectionResult {
  sectionNo: number;
  teamId: string;
  runnerId: string;
  name: string;
  timeS: number;
  /** 区間順位（オープン参加のチームは null） */
  rank: number | null;
  isSectionRecord: boolean;
  /** 繰り上げスタートだった */
  kuriageStart: boolean;
}

export interface TeamTime {
  teamId: string;
  timeS: number;
  rank: number | null;
}

export interface EkidenDayResult {
  dayId: string;
  label: string;
  teams: TeamTime[];
  sections: SectionResult[];
  events: RaceEvent[];
  /** チームごとのスタートの遅れ（秒）。復路の時差スタート */
  startOffsets: Record<string, number>;
}

export interface EkidenResult {
  raceId: string;
  edition: number;
  days: EkidenDayResult[];
  overall: TeamTime[];
  /** 次回のシード権を得たチーム（順位順） */
  nextSeeds: string[];
}

export interface IndividualResult {
  runnerId: string;
  teamId: string;
  name: string;
  timeS: number;
  place: number;
}
