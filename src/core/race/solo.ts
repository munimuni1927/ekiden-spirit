/**
 * 個人種目（オンライン駅伝の個人戦。spec 6-10）：1500m〜マラソンを、1人＝1チームとして一斉スタートで走る。
 * 世界大会と同じく予選会の一斉スタート（HakoneQualifierSim）を使う。架空の選手は大会の種目と週から毎回同じに作る。
 */
import { BALANCE } from '../balance';
import { buildLegCourse, trackCourse } from '../course/course';
import { Rng } from '../rng';
import { flatTime, steepleSlow } from '../runner/performance';
import { estimatePbs, generateAbility, generateName, type University } from '../teams/generate';
import type { WorldRaceData } from '../types/data';
import type { LegCourse, SimParticipant } from '../types/race';
import type { Ability, Runner } from '../types/runner';
import type { WorldData } from './season';

const S = BALANCE.online.solo;

export type SoloEventId = 'm1500' | 'm3000' | 'm3000sc' | 'm5000' | 'm10000' | 'half' | 'marathon';

export interface SoloEventDef {
  id: SoloEventId;
  label: string;
  /** ボタンに出す短い名前 */
  short: string;
  km: number;
  surface: 'track' | 'road';
  steeple: boolean;
}

export const SOLO_EVENTS: readonly SoloEventDef[] = [
  { id: 'm1500', label: '1500m', short: '1500m', km: 1.5, surface: 'track', steeple: false },
  { id: 'm3000', label: '3000m', short: '3000m', km: 3, surface: 'track', steeple: false },
  { id: 'm3000sc', label: '3000m障害', short: '3000m障害', km: 3, surface: 'track', steeple: true },
  { id: 'm5000', label: '5000m', short: '5000m', km: 5, surface: 'track', steeple: false },
  { id: 'm10000', label: '10000m', short: '10000m', km: 10, surface: 'track', steeple: false },
  { id: 'half', label: 'ハーフマラソン', short: 'ハーフ', km: 21.0975, surface: 'road', steeple: false },
  { id: 'marathon', label: 'マラソン', short: 'マラソン', km: 42.195, surface: 'road', steeple: false },
];

export function isSoloEvent(x: unknown): x is SoloEventId {
  return typeof x === 'string' && SOLO_EVENTS.some((e) => e.id === x);
}

export function soloEvent(id: SoloEventId): SoloEventDef {
  return SOLO_EVENTS.find((e) => e.id === id)!;
}

/** レースに出る1人（自分・ほかの人）。チームの名前と色は表示に使う */
export interface SoloEntrant {
  teamId: string;
  teamName: string;
  color: string;
  runner: { id: string; name: string; ability: Ability; specials: string[] };
}

/** 組み立てたレース（RaceSession の 'online-solo' に渡す） */
export interface SoloSpec {
  event: SoloEventDef;
  data: WorldRaceData;
  course: LegCourse;
  splitsKm: number[];
  /** 表示用のチーム（1人＝1チーム） */
  teams: University[];
  starters: { teamId: string; runners: SimParticipant[] }[];
  runners: Runner[];
  myTeamId: string | null;
  myRunnerId: string | null;
  title: string;
}

/** その種目の予想タイム（平坦。障害は遅れを足す）。相手の中から種目に合う選手を選ぶのに使う */
export function soloPredict(a: Ability, ev: SoloEventDef): number {
  const t = flatTime(a, ev.km);
  return ev.steeple ? t * (1 + steepleSlow(a)) : t;
}

function soloCourse(ev: SoloEventDef): LegCourse {
  if (ev.surface === 'track') return { ...trackCourse(`online-${ev.id}`, ev.label, ev.km), steeple: ev.steeple || undefined };
  return buildLegCourse({
    id: `online-${ev.id}`,
    label: ev.label,
    distanceKm: ev.km,
    elevation: [
      { km: 0, altitude: 10 },
      { km: ev.km, altitude: 10 },
    ],
    surface: 'road',
    // 周回コース（向きが変わり続ける）：風は向かい風・追い風の平均として扱う
    headingDeg: null,
    startPoint: 'スタート',
    endPoint: 'フィニッシュ',
  });
}

/** 通過タイムを取る地点：トラックは1kmごと（10000m は2kmごと）、道路は5kmごと */
function soloSplits(ev: SoloEventDef): number[] {
  const step = ev.surface === 'road' ? 5 : ev.km > 5 ? 2 : 1;
  const out: number[] = [];
  for (let km = step; km < ev.km; km += step) out.push(km);
  return out;
}

/** 世界大会と同じ形のデータ（観戦・結果の画面がそのまま使える） */
function soloData(ev: SoloEventDef, title: string): WorldRaceData {
  const track = ev.surface === 'track';
  return {
    id: `online-${ev.id}`,
    kind: 'qualifier',
    forRace: 'online',
    names: { official: title, short: title, organizer: 'えきすぴ オンライン' },
    editionRule: { baseEdition: 1, baseYear: 2026 },
    dateRule: { month: 1, rule: '毎週' },
    event: 'm5000',
    venue: { name: track ? 'スタジアム' : '周回コース', surface: track ? 'track' : 'road' },
    format: { maxEntriesPerTeam: 1, maxStartersPerTeam: 1, countedTop: 1, scoring: 'sum-time' },
    ruleSets: [{ id: 'online', editionFrom: 1, passingTeams: 0, eligibleRegion: 'オンライン' }],
    climate: track ? S.climateTrack : S.climateRoad,
    reference: [],
    sources: [],
    estimated: [],
    stage: 'senior',
    clockStart: track ? S.clockTrack : S.clockRoad,
    japan: { id: 'online-none', name: '', color: '#888888', mates: 0, mateLevel: 0, mateFrom: '' },
    countries: [],
    namePools: {},
    selection: { criteria: [] },
  };
}

/**
 * 個人種目のレースを組む。人数は種目ごと（balance の online.solo.field）：自分＋ほかの人の選手＋架空の選手。
 * 架空の選手は seed（週と種目）から作るので、同じ週・同じ種目ならいつも同じ顔ぶれ。
 */
export function buildSoloSpec(world: WorldData, input: { event: SoloEventId; seed: string; title: string; me: SoloEntrant | null; opponents: readonly SoloEntrant[] }): SoloSpec {
  const ev = soloEvent(input.event);
  const field = S.field[ev.id] ?? 20;
  const players = [...(input.me ? [input.me] : []), ...input.opponents].slice(0, field);
  const fill = Math.max(0, field - players.length);
  const rng = Rng.fromSeed(`${input.seed}:solo-field:${ev.id}`);
  const corps = world.corporates ?? [];
  const used = new Set<string>();
  const teams: University[] = [];
  const runners: Runner[] = [];
  const starters: SoloSpec['starters'] = [];
  const add = (teamId: string, teamName: string, color: string, r: SoloEntrant['runner'], pb: Runner['pb']) => {
    teams.push({ id: teamId, name: teamName, short: [...teamName].slice(0, 4).join(''), region: 'オンライン', tier: 'mid', strength: 0, color });
    runners.push({ id: r.id, name: r.name, universityId: teamId, grade: 4, ability: { ...r.ability }, specials: [...r.specials], condition: 0, fatigue: 0, pb });
    starters.push({ teamId, runners: [{ runnerId: r.id, teamId, name: r.name, ability: r.ability, specials: r.specials, condition: 0 }] });
  };
  for (const e of players) add(e.teamId, e.teamName, e.color, e.runner, {});
  for (let i = 0; i < fill; i++) {
    const level = (fill > 1 ? S.fieldTop - ((S.fieldTop - S.fieldBottom) * i) / (fill - 1) : S.fieldTop) + (S.fieldShift[ev.id] ?? 0);
    const ability = generateAbility(rng, level);
    const corp = corps.length > 0 ? corps[i % corps.length] : null;
    const id = `sf-${ev.id}-${i + 1}`;
    add(id, corp?.name ?? '招待選手', corp?.color ?? '#6b7280', { id, name: generateName(rng, world.names, used), ability, specials: [] }, estimatePbs(rng, ability));
  }
  return {
    event: ev,
    data: soloData(ev, input.title),
    course: soloCourse(ev),
    splitsKm: soloSplits(ev),
    teams,
    starters,
    runners,
    myTeamId: input.me?.teamId ?? null,
    myRunnerId: input.me?.runner.id ?? null,
    title: input.title,
  };
}
