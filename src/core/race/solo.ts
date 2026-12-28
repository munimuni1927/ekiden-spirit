/**
 * 個人種目（オンライン駅伝の個人戦。spec 6-10）：1500m〜マラソンを、1人＝1チームとして一斉スタートで走る。
 * 世界大会と同じく予選会の一斉スタート（HakoneQualifierSim）を使う。架空の選手は大会の種目と週から毎回同じに作る。
 */
import { BALANCE } from '../balance';
import { buildLegCourse, trackCourse } from '../course/course';
import { Rng } from '../rng';
import { flatTime, steepleSlow } from '../runner/performance';
import { predictLegTime } from './order';
import { estimatePbs, generateAbility, generateName, type University } from '../teams/generate';
import type { WorldRaceData } from '../types/data';
import type { LegCourse, SimParticipant } from '../types/race';
import { ABILITY_KEYS, type Ability, type Runner } from '../types/runner';
import { clampStat } from '../runner/ability';
import type { WorldData } from './season';

const S = BALANCE.online.solo;

export type SoloEventId = 'm1500' | 'm3000' | 'm3000sc' | 'm5000' | 'm10000' | 'half' | 'marathon' | 'yama';

export interface SoloEventDef {
  id: SoloEventId;
  label: string;
  /** ボタンに出す短い名前 */
  short: string;
  km: number;
  surface: 'track' | 'road';
  steeple: boolean;
  /** 期間限定の種目（新春イベントの山上り。spec 6-18）。ランキングは週ではなく期間でまとめる */
  limited?: boolean;
  /** 箱嶺の区間のコースを走る（区間の番号）。坂があるので目安のタイムも坂で計算する */
  hakoneSection?: number;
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

/** 新春イベントの山上りタイムアタック（箱嶺の山上りの区間。距離は大会のデータと同じ） */
export const YAMA_EVENT: SoloEventDef = { id: 'yama', label: '山上りタイムアタック', short: '山上り', km: 20.8, surface: 'road', steeple: false, limited: true, hakoneSection: 5 };

/** いつもの7種目＋期間限定の種目 */
export const ALL_SOLO_EVENTS: readonly SoloEventDef[] = [...SOLO_EVENTS, YAMA_EVENT];

export function isSoloEvent(x: unknown): x is SoloEventId {
  return typeof x === 'string' && ALL_SOLO_EVENTS.some((e) => e.id === x);
}

export function soloEvent(id: SoloEventId): SoloEventDef {
  return ALL_SOLO_EVENTS.find((e) => e.id === id)!;
}

/** レースに出る1人（自分・ほかの人）。チームの名前と色は表示に使う */
export interface SoloEntrant {
  teamId: string;
  teamName: string;
  color: string;
  runner: { id: string; name: string; ability: Ability; specials: string[]; /** 留学生（ランキングの印に使う） */ international?: boolean };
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

/**
 * その種目の予想タイム（平坦。障害は遅れを足す）。相手の中から種目に合う選手を選ぶのに使う。
 * 坂のある種目（山上り）は course を渡すと、坂の分（上り適性・下り適性）も入れる
 */
export function soloPredict(a: Ability, ev: SoloEventDef, course?: LegCourse | null): number {
  const t = flatTime(a, ev.km, S.staminaWeight[ev.id]);
  if (ev.hakoneSection && course) return t * (predictLegTime(a, course) / flatTime(a, course.distanceM / 1000));
  return ev.steeple ? t * (1 + steepleSlow(a)) : t;
}

/** 坂のある種目のコース（それ以外は null。目安のタイムに使う） */
export function soloHillCourse(world: Pick<WorldData, 'hakone'>, ev: SoloEventDef): LegCourse | null {
  return ev.hakoneSection ? soloCourse(ev, world) : null;
}

function soloCourse(ev: SoloEventDef, world: Pick<WorldData, 'hakone'>): LegCourse {
  const sec = ev.hakoneSection ? world.hakone.sections.find((s) => s.no === ev.hakoneSection) : undefined;
  if (sec) {
    // 箱嶺の区間のコース（標高・向き・景色）。中継所の名前は出さない
    return buildLegCourse({
      id: `online-${ev.id}`,
      label: ev.label,
      distanceKm: sec.distanceKm,
      elevation: sec.elevation,
      surface: 'road',
      headingDeg: sec.headingDeg,
      startPoint: 'スタート',
      endPoint: 'フィニッシュ（山の上の湖）',
      scenery: sec.scenery,
    });
  }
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

/** i 番目（0がいちばん強い）の架空の選手の狙う強さ。上位 topShare は狭い幅に集め、残りは fieldBottom まで等しく下げる */
function invitedLevel(i: number, fill: number): number {
  const top = Math.max(1, Math.min(fill, Math.ceil(fill * S.topShare)));
  if (i < top) return S.fieldTop - (top > 1 ? (S.topBand * i) / (top - 1) : 0);
  const rest = fill - top;
  const from = S.fieldTop - S.topBand - (S.fieldTop - S.topBand - S.fieldBottom) / Math.max(1, rest);
  return rest > 1 ? from - ((from - S.fieldBottom) * (i - top)) / (rest - 1) : from;
}

/** 架空の選手の能力：速さと持久力の平均を狙った強さに近づけ（飛びぬけた選手を出さない）、型の差は invitedTypeGap まで */
function invitedAbility(rng: Rng, level: number): Ability {
  const a = generateAbility(rng, level);
  const target = level + rng.normal(0, S.invitedSd);
  const shift = target - (a.speed + a.stamina) / 2;
  const gap = Math.max(-S.invitedTypeGap, Math.min(S.invitedTypeGap, a.speed - a.stamina));
  const out = { ...a };
  for (const k of ABILITY_KEYS) out[k] = clampStat(a[k] + shift);
  out.speed = clampStat(target + gap / 2);
  out.stamina = clampStat(target - gap / 2);
  return out;
}

/** 能力の全部を shift だけ上げ下げする（型の差はそのまま） */
function shiftAbility(a: Ability, shift: number): Ability {
  const out = { ...a };
  for (const k of ABILITY_KEYS) out[k] = clampStat(a[k] + shift);
  return out;
}

/** 目安のタイムが want にいちばん近くなるように、能力を全体に上げ下げする（上位集団の選手をそろえる） */
function fitToTime(a: Ability, ev: SoloEventDef, want: number, hill: LegCourse | null): Ability {
  let best = a;
  let err = Infinity;
  for (let s = -15; s <= 15; s++) {
    const b = shiftAbility(a, s);
    const e = Math.abs(soloPredict(b, ev, hill) - want);
    if (e < err) {
      err = e;
      best = b;
    }
  }
  return best;
}

/** 世界大会と同じ形のデータ（観戦・結果の画面がそのまま使える） */
function soloData(ev: SoloEventDef, title: string, world: Pick<WorldData, 'hakone'>): WorldRaceData {
  const track = ev.surface === 'track';
  const sec = ev.hakoneSection ? world.hakone.sections.find((s) => s.no === ev.hakoneSection) : undefined;
  return {
    id: `online-${ev.id}`,
    kind: 'qualifier',
    forRace: 'online',
    names: { official: title, short: title, organizer: 'バクエキ オンライン' },
    editionRule: { baseEdition: 1, baseYear: 2026 },
    dateRule: { month: 1, rule: '毎週' },
    event: 'm5000',
    venue: { name: track ? 'スタジアム' : sec ? '山上りコース' : '周回コース', surface: track ? 'track' : 'road' },
    format: { maxEntriesPerTeam: 1, maxStartersPerTeam: 1, countedTop: 1, scoring: 'sum-time' },
    ruleSets: [{ id: 'online', editionFrom: 1, passingTeams: 0, eligibleRegion: 'オンライン' }],
    climate: track ? S.climateTrack : (sec?.climate ?? S.climateRoad),
    reference: [],
    sources: [],
    estimated: [],
    stage: 'senior',
    clockStart: track ? S.clockTrack : sec ? S.clockHill : S.clockRoad,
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
    runners.push({
      id: r.id,
      name: r.name,
      universityId: teamId,
      grade: 4,
      ability: { ...r.ability },
      specials: [...r.specials],
      condition: 0,
      fatigue: 0,
      pb,
      ...(r.international ? { international: true } : {}),
    });
    starters.push({ teamId, runners: [{ runnerId: r.id, teamId, name: r.name, ability: r.ability, specials: r.specials, condition: 0 }] });
  };
  for (const e of players) add(e.teamId, e.teamName, e.color, e.runner, {});
  // 上位集団は、目安のタイムが「いちばん強い人」から topTimeBand の幅に入るようにそろえる（種目ごとに。1人だけ独走しないように）
  const shiftEv = S.fieldShift[ev.id] ?? 0;
  const top = Math.max(1, Math.min(fill, Math.ceil(fill * S.topShare)));
  // 目安：全部の能力が fieldTop の選手のタイム
  const course = soloCourse(ev, world);
  const hill = ev.hakoneSection ? course : null;
  const tTop = soloPredict(Object.fromEntries(ABILITY_KEYS.map((k) => [k, S.fieldTop])) as unknown as Ability, ev, hill);
  for (let i = 0; i < fill; i++) {
    const level = invitedLevel(i, fill) + shiftEv;
    let ability = invitedAbility(rng, level);
    if (i < top) ability = fitToTime(ability, ev, tTop * (1 + (top > 1 ? (S.topTimeBand * i) / (top - 1) : 0)), hill);
    const corp = corps.length > 0 ? corps[i % corps.length] : null;
    const id = `sf-${ev.id}-${i + 1}`;
    add(id, corp?.name ?? '招待選手', corp?.color ?? '#6b7280', { id, name: generateName(rng, world.names, used), ability, specials: [] }, estimatePbs(rng, ability));
  }
  return {
    event: ev,
    data: soloData(ev, input.title, world),
    course,
    splitsKm: soloSplits(ev),
    teams,
    starters,
    runners,
    myTeamId: input.me?.teamId ?? null,
    myRunnerId: input.me?.runner.id ?? null,
    title: input.title,
  };
}
