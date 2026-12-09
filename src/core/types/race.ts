/** レース（シミュレーション）まわりの型 */
import type { Ability, Condition } from './runner';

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
  /** 進行方向（北=0）。トラックのように向きが変わり続けるときは null */
  headingDeg: number | null;
  startPoint: string;
  endPoint: string;
  /** 表示用の標高 */
  elevation: { km: number; altitude: number }[];
}

/** シミュレーションに参加する選手（その日の状態込み） */
export interface SimParticipant {
  runnerId: string;
  teamId: string;
  name: string;
  ability: Ability;
  specials: string[];
  condition: Condition;
}

export type Directive = 'push' | 'hold' | 'chase';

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
  | { t: number; type: 'directive'; runnerId: string; teamId: string; kind: Directive };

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
