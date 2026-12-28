/**
 * オンラインの個人種目（spec 6-10）：登録したチームの選手1人で、1500m〜マラソンを走る。
 * 駅伝と同じく、タイムは端末から受け取らない。出走券（署名つき）と、自分で出した操作の記録から、サーバーで同じレースを再現する。
 */
import { RaceSession } from '../race/session';
import type { WorldData } from '../race/season';
import { buildSoloSpec, soloEvent, soloHillCourse, soloPredict, type SoloEntrant, type SoloEventId } from '../race/solo';
import { EVENT_SEASON, isYamaCupId } from '../events/newyear';
import { QualifierViewer, type RaceViewer } from '../race/viewer';
import type { RunnerCommand } from '../types/race';
import { cupLabel, cupSeason, cupSeed, isCupId } from './cup';
import { teamAsUniversity, teamIdOf, type OnlineRunner, type OnlineTeam } from './team';

/** 個人種目の出走券。駅伝の出走券と取りちがえないように kind: 'solo' */
export interface SoloTicket {
  v: 1;
  kind: 'solo';
  runId: string;
  cupId: string;
  event: SoloEventId;
  pid: string;
  issuedAt: number;
  me: SoloEntrant;
  /** ほかの人の選手（pid は通報・非表示に使う） */
  opponents: (SoloEntrant & { pid: string })[];
}

/** 端末が送る中身：自分の選手に出せた命令（時刻つき） */
export interface SoloReport {
  commands: { t: number; kind: RunnerCommand }[];
}

export const COMMAND_KINDS: readonly RunnerCommand[] = ['paceHold', 'paceNormal', 'pacePush', 'attack', 'follow', 'spurt'];

/** 送れる命令の数の上限（ふつうは数十回） */
const MAX_COMMANDS = 400;

/** チームのその種目にいちばん合う選手（予想タイムがいちばん速い人）の位置。坂のある種目は world を渡す */
export function bestRunnerIndex(team: Pick<OnlineTeam, 'runners'>, event: SoloEventId, world?: Pick<WorldData, 'hakone'>): number {
  const ev = soloEvent(event);
  const hill = world ? soloHillCourse(world, ev) : null;
  let best = 0;
  let bestT = Infinity;
  team.runners.forEach((r, i) => {
    const t = soloPredict(r.ability, ev, hill);
    if (t < bestT) {
      bestT = t;
      best = i;
    }
  });
  return best;
}

/** チームの i 番目の選手をレースに出す形にする。ID はチームの中の位置から作る（駅伝と同じ） */
export function soloEntrantOf(team: OnlineTeam, index: number): SoloEntrant {
  const r = team.runners[index];
  return {
    teamId: team.id,
    teamName: team.name,
    color: teamAsUniversity(team).color,
    runner: { id: `${team.id}~${index}`, name: r.name, ability: { ...r.ability }, specials: [...r.specials], ...(r.international ? { international: true } : {}) },
  };
}

/** 選手カード1枚で出るとき（チームの登録はいらない）。label はランキングに出す名前（登録したチーム名か「◯◯大OB」） */
export function soloEntrantOfRunner(pid: string, label: string, r: OnlineRunner): SoloEntrant {
  const id = teamIdOf(pid);
  return {
    teamId: id,
    teamName: label,
    color: teamAsUniversity({ id, pid, name: label, runners: [], strength: 0 }).color,
    runner: { id: `${id}~s`, name: r.name, ability: { ...r.ability }, specials: [...r.specials], ...(r.international ? { international: true } : {}) },
  };
}

export function soloTitle(cupId: string, event: SoloEventId): string {
  if (isYamaCupId(cupId)) return `新春 ${soloEvent(event).label}`;
  return `オンライン ${soloEvent(event).label}（${cupLabel(cupId)}）`;
}

/** 大会の年度（期間限定の種目は新春イベントの年度） */
function soloSeason(cupId: string): number {
  return isCupId(cupId) ? cupSeason(cupId) : EVENT_SEASON;
}

/** 出走券からレースを組む（端末とサーバーで同じ関数を使う） */
export function buildSoloSession(world: WorldData, ticket: Pick<SoloTicket, 'cupId' | 'event' | 'me' | 'opponents'>): RaceSession {
  const seed = `${cupSeed(ticket.cupId)}:${ticket.event}`;
  const solo = buildSoloSpec(world, { event: ticket.event, seed, title: soloTitle(ticket.cupId, ticket.event), me: ticket.me, opponents: ticket.opponents });
  return new RaceSession({ world: { ...world, corporates: [...(world.corporates ?? []), ...solo.teams] }, choice: 'online-solo', season: soloSeason(ticket.cupId), seed, solo });
}

/** 観戦が終わったビューアから、送る中身を作る（自分の選手に出せた命令だけ） */
export function soloReportOf(viewer: RaceViewer, runnerId: string): SoloReport {
  if (!(viewer instanceof QualifierViewer)) return { commands: [] };
  return { commands: viewer.sim.sim.engine.events.flatMap((e) => (e.type === 'command' && e.runnerId === runnerId ? [{ t: e.t, kind: e.kind }] : [])) };
}

export type SoloReplayResult = { ok: true; timeS: number; place: number } | { ok: false; error: string };

/** サーバー：同じレースを最初から再現して、自分の選手のタイムと順位を出す */
export function replaySolo(world: WorldData, ticket: SoloTicket, report: unknown): SoloReplayResult {
  if (!report || typeof report !== 'object') return { ok: false, error: 'bad_report' };
  const raw = (report as { commands?: unknown }).commands;
  if (!Array.isArray(raw) || raw.length > MAX_COMMANDS) return { ok: false, error: 'bad_commands' };
  const commands: SoloReport['commands'] = [];
  for (const c of raw as { t?: unknown; kind?: unknown }[]) {
    if (!c || typeof c.t !== 'number' || !Number.isInteger(c.t) || c.t < 0 || !COMMAND_KINDS.includes(c.kind as RunnerCommand)) return { ok: false, error: 'bad_commands' };
    commands.push({ t: c.t, kind: c.kind as RunnerCommand });
  }
  const session = buildSoloSession(world, ticket);
  session.prepare();
  const viewer = session.start();
  if (viewer.kind !== 'qualifier') return { ok: false, error: 'bad_race' };
  const me = ticket.me.runner.id;
  // 同じ時刻の命令は、送られた順のまま（並べかえは時刻だけ）
  const sorted = commands.map((c, i) => ({ ...c, i })).sort((a, b) => a.t - b.t || a.i - b.i);
  for (const c of sorted) {
    if (viewer.done) break;
    if (c.t > viewer.t) viewer.advance(c.t - viewer.t);
    if (!viewer.done && viewer.t === c.t) viewer.command(me, c.kind);
  }
  viewer.skipToEnd();
  const row = session.qualifierResult()?.individuals.find((r) => r.runnerId === me);
  if (!row) return { ok: false, error: 'no_result' };
  return { ok: true, timeS: row.timeS, place: row.place };
}
