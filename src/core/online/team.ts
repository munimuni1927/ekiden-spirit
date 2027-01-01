/**
 * オンライン駅伝（spec 6-9）のチーム：登録の形の確かめ、強さ、レースの組み立てと、サーバーでの再現。
 * 端末とサーバーの両方が同じ関数でレースを組むので、同じ出走券なら同じレースになる。
 */
import { BALANCE } from '../balance';
import { RaceSession } from '../race/session';
import type { WorldData } from '../race/season';
import type { EkidenDayViewer } from '../race/viewer';
import { overallOf } from '../runner/ability';
import type { University } from '../teams/generate';
import type { Directive } from '../types/race';
import { ABILITY_KEYS, type Ability, type PersonalBests, type Runner } from '../types/runner';
import { cupSeason, cupSeed } from './cup';
import { charLength, containsNg, hasBadChars } from './ngwords';

const B = BALANCE.online;

export interface OnlineRunner {
  name: string;
  ability: Ability;
  specials: string[];
  pb: PersonalBests;
  /** 留学生（スカウトの留学生ガチャ。チームに1人まで。spec 6-19） */
  international?: boolean;
}

/** 登録されたチーム（ほかの人にも見える中身） */
export interface OnlineTeam {
  /** レースの中のチーム ID（on-<プレイヤーID>） */
  id: string;
  /** プレイヤーID（通報・非表示に使う） */
  pid: string;
  name: string;
  runners: OnlineRunner[];
  /** 7人の総合の平均（相手を選ぶ目安） */
  strength: number;
}

/** 出走券：サーバーが作って署名する。端末はこれでレースを組み、終わったら署名ごと送り返す */
export interface RaceTicket {
  v: 1;
  runId: string;
  cupId: string;
  pid: string;
  issuedAt: number;
  me: OnlineTeam;
  opponents: OnlineTeam[];
}

/** 走り終えて送るもの（タイムは送らない。サーバーが再現する） */
export interface RunReport {
  /** 区間ごとの走者 ID（自分のチームの選手） */
  order: string[];
  /** 出した監督の指示（何秒目に何を） */
  directives: { t: number; kind: Directive }[];
}

export const DIRECTIVE_KINDS: readonly Directive[] = ['push', 'hold', 'chase'];

const PID_RE = /^[a-z0-9]{20}$/;
const SECRET_RE = /^[A-Za-z0-9_-]{32}$/;

export function isPid(s: unknown): s is string {
  return typeof s === 'string' && PID_RE.test(s);
}

export function isSecret(s: unknown): s is string {
  return typeof s === 'string' && SECRET_RE.test(s);
}

export function teamIdOf(pid: string): string {
  return `on-${pid}`;
}

/** 自己ベストとして受け付ける範囲（秒）。外れたものは捨てる */
const PB_RANGE: Record<keyof PersonalBests, [number, number]> = {
  m5000: [720, 1500],
  m10000: [1500, 3000],
  half: [3300, 7200],
};

/** 7人（区間の数）の総合の平均。強い順に7人 */
export function teamStrength(runners: readonly { ability: Ability }[]): number {
  const top = runners
    .map((r) => overallOf(r.ability))
    .sort((a, b) => b - a)
    .slice(0, B.minRunners);
  if (top.length === 0) return 0;
  return Math.round((top.reduce((s, x) => s + x, 0) / top.length) * 10) / 10;
}

/** チーム名を確かめる。だめならその理由、よければ null（チームの登録・名前の変更・OB駅伝の名前で使う） */
export function checkTeamName(input: unknown, ng: readonly string[]): string | null {
  const name = typeof input === 'string' ? input.trim() : '';
  if (charLength(name) < 1) return 'チーム名を入れてください';
  if (charLength(name) > B.teamNameMax) return `チーム名は${B.teamNameMax}字までです`;
  if (hasBadChars(name)) return 'チーム名に使えない文字があります';
  if (containsNg(name, ng)) return 'チーム名に使えない言葉があります';
  return null;
}

/** 表の中で使う短い名前（4字） */
export function shortTeamName(name: string): string {
  return [...name].slice(0, 4).join('');
}

export type SanitizeResult = { ok: true; name: string; runners: OnlineRunner[]; /** 使えない名前を置きかえた選手（0始まりの位置） */ renamed: number[] } | { ok: false; error: string };

/**
 * 登録するチームの形を確かめて、決まった項目だけの形に作り直す（端末とサーバーの両方で使う）。
 * ng は prepareNgList した使えない言葉、specials は実在する特殊能力の ID。
 */
export function sanitizeTeam(input: unknown, ng: readonly string[], specials: ReadonlySet<string>): SanitizeResult {
  if (!input || typeof input !== 'object') return { ok: false, error: 'チームの形が正しくありません' };
  const raw = input as { name?: unknown; runners?: unknown };
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  const bad = checkTeamName(name, ng);
  if (bad) return { ok: false, error: bad };
  if (!Array.isArray(raw.runners)) return { ok: false, error: '選手がいません' };
  if (raw.runners.length < B.minRunners || raw.runners.length > B.maxRunners) return { ok: false, error: `選手は${B.minRunners}〜${B.maxRunners}人です` };

  const runners: OnlineRunner[] = [];
  const renamed: number[] = [];
  for (let i = 0; i < raw.runners.length; i++) {
    const r = sanitizeRunner(raw.runners[i], i, ng, specials);
    if (!r.ok) return r;
    if (r.renamed) renamed.push(i);
    runners.push(r.runner);
  }
  if (runners.filter((r) => r.international).length > 1) return { ok: false, error: '留学生は1チーム1人までです' };
  return { ok: true, name, runners, renamed };
}

/** 表示に使う短い名前（個人種目の「◯◯大OB」など）。使えなければ null */
export function sanitizeLabel(input: unknown, ng: readonly string[]): string | null {
  const s = typeof input === 'string' ? input.trim() : '';
  if (charLength(s) < 1 || charLength(s) > B.teamNameMax || hasBadChars(s) || containsNg(s, ng)) return null;
  return s;
}

export type SanitizeRunnerResult = { ok: true; runner: OnlineRunner; /** 使えない名前を置きかえた */ renamed: boolean } | { ok: false; error: string };

/** 選手1人の形を確かめて作り直す（チームの登録と、個人種目で使う）。i は置きかえる名前の番号（0始まり） */
export function sanitizeRunner(input: unknown, i: number, ng: readonly string[], specials: ReadonlySet<string>): SanitizeRunnerResult {
  let renamed = false;
  const r = input as { name?: unknown; ability?: unknown; specials?: unknown; pb?: unknown } | null;
  if (!r || typeof r !== 'object' || !r.ability || typeof r.ability !== 'object') return { ok: false, error: '選手の形が正しくありません' };
  const ability = {} as Ability;
  for (const k of ABILITY_KEYS) {
    const v = (r.ability as Record<string, unknown>)[k];
    if (typeof v !== 'number' || !Number.isFinite(v)) return { ok: false, error: '能力の値が正しくありません' };
    const n = Math.round(v);
    if (n < BALANCE.stat.min || n > BALANCE.stat.max) return { ok: false, error: '能力の値が正しくありません' };
    ability[k] = n;
  }
  const sp = Array.isArray(r.specials) ? r.specials : [];
  const okSpecials = [...new Set(sp.filter((x): x is string => typeof x === 'string' && specials.has(x)))];
  if (okSpecials.length > B.specialsMax) return { ok: false, error: '特殊能力が多すぎます' };
  const pb: PersonalBests = {};
  if (r.pb && typeof r.pb === 'object') {
    for (const k of Object.keys(PB_RANGE) as (keyof PersonalBests)[]) {
      const v = (r.pb as Record<string, unknown>)[k];
      const [lo, hi] = PB_RANGE[k];
      if (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi) pb[k] = Math.round(v * 10) / 10;
    }
  }
  let rn = typeof r.name === 'string' ? r.name.trim() : '';
  if (charLength(rn) < 1 || charLength(rn) > B.runnerNameMax || hasBadChars(rn) || containsNg(rn, ng)) {
    rn = `OB選手${i + 1}`;
    renamed = true;
  }
  const runner: OnlineRunner = { name: rn, ability, specials: okSpecials, pb };
  if ((r as { international?: unknown }).international === true) runner.international = true;
  return { ok: true, runner, renamed };
}

/** チームの色（ID から決める。ほかの人のチームを見分けやすく） */
const TEAM_COLORS = ['#e4572e', '#17bebb', '#ffc914', '#2e86ab', '#76b041', '#a23b72', '#f18f01', '#3b1f2b', '#5c80bc', '#c73e1d', '#4d9078', '#8e6c88'];

function colorOf(id: string): string {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return TEAM_COLORS[h % TEAM_COLORS.length];
}

/** チームを大学と同じ形にする（表示とレースの出場チームの一覧に入れる） */
export function teamAsUniversity(t: OnlineTeam): University {
  return { id: t.id, name: t.name, short: shortTeamName(t.name), region: '実業団', tier: 'mid', strength: 0, color: colorOf(t.id) };
}

/** レースで走る選手にする。ID はチームの中の位置から作る（端末が送る ID は使わない） */
export function teamRunners(t: OnlineTeam): Runner[] {
  return t.runners.map((r, i) => ({
    id: `${t.id}~${i}`,
    name: r.name,
    universityId: t.id,
    grade: 4,
    ability: { ...r.ability },
    specials: [...r.specials],
    condition: 0,
    fatigue: 0,
    pb: { ...r.pb },
    isPlayer: false,
    ...(r.international ? { international: true } : {}),
  }));
}

/**
 * 出走券からレースを組む。出場は40チーム：自分＋相手＋架空の実業団（相手の数だけ減らす）。
 * world はゲームのデータ（ニューイヤー駅伝と実業団が入っていること）。
 */
export function buildCupSession(world: WorldData, ticket: Pick<RaceTicket, 'cupId' | 'me' | 'opponents'>): RaceSession {
  const teams = [ticket.me, ...ticket.opponents];
  const corporates = world.corporates ?? [];
  const fill = corporates.slice(0, Math.max(0, corporates.length - ticket.opponents.length));
  const w: WorldData = { ...world, corporates: [...teams.map(teamAsUniversity), ...fill] };
  const rosters = new Map<string, Runner[]>(teams.map((t) => [t.id, teamRunners(t)]));
  return new RaceSession({
    world: w,
    choice: 'newyear',
    season: cupSeason(ticket.cupId),
    seed: cupSeed(ticket.cupId),
    overrides: { rosters, hakoneStandings: [], zennihonStandings: [], myTeamId: ticket.me.id },
  });
}

/** 観戦が終わったビューアから、送る中身を作る（自分のチームの指示だけ） */
export function runReportOf(session: RaceSession, viewer: EkidenDayViewer): RunReport {
  const mine = session.myTeamId;
  return {
    order: session.myOrder(),
    directives: viewer.directiveLog.filter((d) => d.teamId === mine).map((d) => ({ t: d.t, kind: d.kind })),
  };
}

export type ReplayResult = { ok: true; timeS: number; place: number } | { ok: false; error: string };

/** サーバー：同じレースを最初から再現して、自分のチームの総合タイムと順位を出す */
export function replayCup(world: WorldData, ticket: RaceTicket, report: unknown): ReplayResult {
  if (!report || typeof report !== 'object') return { ok: false, error: 'bad_report' };
  const rep = report as { order?: unknown; directives?: unknown };
  if (!Array.isArray(rep.order) || !rep.order.every((x) => typeof x === 'string')) return { ok: false, error: 'bad_order' };
  if (!Array.isArray(rep.directives) || rep.directives.length > 200) return { ok: false, error: 'bad_directives' };
  const directives: { t: number; kind: Directive }[] = [];
  for (const d of rep.directives as { t?: unknown; kind?: unknown }[]) {
    if (!d || typeof d.t !== 'number' || !Number.isInteger(d.t) || d.t < 0 || !DIRECTIVE_KINDS.includes(d.kind as Directive)) return { ok: false, error: 'bad_directives' };
    directives.push({ t: d.t, kind: d.kind as Directive });
  }
  const session = buildCupSession(world, ticket);
  session.prepare();
  if (session.ekidenData?.days.length !== 1) return { ok: false, error: 'bad_race' };
  if (!session.setMyOrder(rep.order as string[])) return { ok: false, error: 'bad_order' };
  const viewer = session.start() as EkidenDayViewer;
  directives.sort((a, b) => a.t - b.t);
  for (const d of directives) {
    if (viewer.done) break;
    if (d.t > viewer.t) viewer.advance(d.t - viewer.t);
    if (!viewer.done && viewer.t === d.t) viewer.directive(ticket.me.id, d.kind);
  }
  viewer.skipToEnd();
  const result = session.ekidenResult();
  const mine = result?.overall.find((t) => t.teamId === ticket.me.id);
  if (!mine || mine.rank === null || mine.rank === undefined) return { ok: false, error: 'no_result' };
  return { ok: true, timeS: mine.timeS, place: mine.rank };
}
