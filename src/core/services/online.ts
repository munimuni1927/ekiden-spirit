/**
 * オンライン駅伝（spec 6-9）のサーバーとのやりとり。
 * 実装：ブラウザ版・アプリ版とも HttpOnlineService（src/platform/web/httpOnline.ts）。サーバーは server/online/。
 */
import type { SoloReport, SoloTicket } from '../online/solo';
import type { OnlineRunner, RaceTicket, RunReport } from '../online/team';
import type { SoloEventId } from '../race/solo';
import type { VoteTally } from '../events/newyear';

/** プレイヤーの身分（端末で作るランダムの文字。アカウントではない） */
export interface OnlineIdentity {
  pid: string;
  secret: string;
}

export type OnlineError =
  /** サーバーにつながらない */
  | 'network'
  /** サーバーの準備がまだ（保存先がつながっていない） */
  | 'not_configured'
  | string;

export type OnlineResult<T> = { ok: true; data: T } | { ok: false; error: OnlineError; message?: string };

export interface CupInfo {
  id: string;
  label: string;
  startMs: number;
  endMs: number;
}

export interface MyTeamInfo {
  name: string;
  count: number;
  strength: number;
  updatedAt: number;
}

export interface StatusData {
  cup: CupInfo;
  /** 相手になれるチームの数 */
  teamCount: number;
  myTeam: MyTeamInfo | null;
  /** 今週の自分のいちばん良い記録 */
  myBest: { timeS: number; rank: number; entrants: number } | null;
  /** 今日あと何回走れるか */
  runsLeft: number;
  /** 個人種目：今日あと何回走れるか（駅伝とは別） */
  soloRunsLeft: number;
  /** 個人種目の今週の自分の記録（detail をつけて聞いたときだけ。マイページ用） */
  soloWeek?: Partial<Record<SoloEventId, { timeS: number; rank: number; entrants: number }>>;
}

export interface RegisterData {
  team: MyTeamInfo;
  /** 使えない名前を置きかえた選手（0始まりの位置） */
  renamed: number[];
}

export interface StartData {
  /** 署名された出走券（送り返すときはこの文字のまま） */
  ticket: string;
  sig: string;
}

export interface SubmitData {
  timeS: number;
  /** そのレースの中の順位 */
  place: number;
  /** 今週の順位（自分のいちばん良い記録で） */
  weekRank: number;
  entrants: number;
  bestTimeS: number;
  isBest: boolean;
}

export interface RankingRow {
  rank: number;
  pid: string;
  /** チーム名 */
  name: string;
  /** 個人種目：走った選手の名前 */
  runner?: string;
  /** 個人種目：走った選手が留学生 */
  intl?: boolean;
  timeS: number;
  /** そのレースの中の順位 */
  place: number;
}

export interface RankingData {
  cup: CupInfo;
  rows: RankingRow[];
  me: { rank: number; timeS: number } | null;
  entrants: number;
}

export interface TeamUpload {
  name: string;
  runners: OnlineRunner[];
}

export interface OnlineService {
  /** detail：個人種目の今週の記録もいっしょに（マイページ） */
  status(id: OnlineIdentity | null, detail?: boolean): Promise<OnlineResult<StatusData>>;
  /** チーム名を変える（登録したチームと、今週のランキングの名前も） */
  rename(id: OnlineIdentity, name: string): Promise<OnlineResult<{ name: string }>>;
  register(id: OnlineIdentity, team: TeamUpload): Promise<OnlineResult<RegisterData>>;
  unregister(id: OnlineIdentity): Promise<OnlineResult<{ removed: boolean }>>;
  start(id: OnlineIdentity, blocked: string[]): Promise<OnlineResult<StartData>>;
  submit(id: OnlineIdentity, start: StartData, report: RunReport): Promise<OnlineResult<SubmitData>>;
  /** event を渡すと個人種目のランキング */
  ranking(cupId: string | null, pid: string | null, event?: SoloEventId): Promise<OnlineResult<RankingData>>;
  /** 個人種目：選手カード1枚で走る（チームの登録はいらない）。label はチームを登録していないときにランキングに出す名前 */
  soloStart(id: OnlineIdentity, event: SoloEventId, runner: OnlineRunner, label: string, blocked: string[]): Promise<OnlineResult<StartData>>;
  soloSubmit(id: OnlineIdentity, start: StartData, report: SoloReport): Promise<OnlineResult<SubmitData>>;
  report(id: OnlineIdentity, target: string): Promise<OnlineResult<{ hidden: boolean }>>;
  /** 新春イベントの順位予想の答え（実際の総合順位の大学 ID。まだなら null） */
  eventResult(eventId: string): Promise<OnlineResult<{ hakone: string[] | null }>>;
  /** みんなの予想（大学ごとの人数） */
  votes(eventId: string): Promise<OnlineResult<VoteTally>>;
  /** 自分の予想をみんなの予想に数える。数えたあとの人数が返る */
  vote(id: OnlineIdentity, eventId: string, picks: readonly string[]): Promise<OnlineResult<VoteTally>>;
}

/** 出走券の文字を読む（中身を確かめるのはサーバー。端末はレースを組むのに使う） */
export function parseTicket(ticket: string): RaceTicket | null {
  try {
    const t = JSON.parse(ticket) as RaceTicket;
    return t && t.v === 1 && !('kind' in t) && t.me && Array.isArray(t.opponents) ? t : null;
  } catch {
    return null;
  }
}

/** 個人種目の出走券の文字を読む */
export function parseSoloTicket(ticket: string): SoloTicket | null {
  try {
    const t = JSON.parse(ticket) as SoloTicket;
    return t && t.v === 1 && t.kind === 'solo' && t.me?.runner && Array.isArray(t.opponents) ? t : null;
  } catch {
    return null;
  }
}
