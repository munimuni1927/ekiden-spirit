/**
 * 予選会（箱根：ハーフの一斉スタート、上位10人の合計）と
 * 選考会（全日本の関東地区：10000m を4組、各校2人ずつ、8人の合計）。
 */
import { BALANCE } from '../balance';
import { buildLegCourse, trackCourse } from '../course/course';
import { rollWeather } from '../course/weather';
import { Rng } from '../rng';
import { MassStartSim, type MassStartRow } from '../sim/massStart';
import type { QualifierData } from '../types/data';
import type { LegCourse, RaceEvent, SimParticipant, Weather } from '../types/race';
import type { SpecialAbilityDef } from '../types/runner';
import { resolveRuleSet } from './rules';

const EVENT_KM = { m5000: 5, m10000: 10, half: 21.0975 } as const;

export interface QualifierTeamResult {
  teamId: string;
  /** 数える人数分の合計（人数が足りなければ null） */
  totalS: number | null;
  rank: number | null;
  passed: boolean;
  counted: string[];
}

export interface QualifierResult {
  raceId: string;
  edition: number;
  passingTeams: number;
  individuals: MassStartRow[];
  teams: QualifierTeamResult[];
  /** 通過順位の速報（地点ごとのチーム順） */
  splits: { atKm: number; teamIds: string[] }[];
  /** 組ごとの結果（選考会） */
  heats?: { label: string; results: MassStartRow[] }[];
  events: RaceEvent[];
  weather: Weather;
}

export function qualifierCourse(data: QualifierData): LegCourse {
  const km = EVENT_KM[data.event];
  if (data.venue.surface === 'track') return trackCourse(`${data.id}-track`, data.names.short, km);
  const c = data.course;
  return buildLegCourse({
    id: `${data.id}-course`,
    label: data.names.short,
    distanceKm: c?.distanceKm ?? km,
    elevation: c?.elevation ?? [
      { km: 0, altitude: 0 },
      { km, altitude: 0 },
    ],
    surface: 'road',
    headingDeg: c?.headingDeg ?? 0,
    startPoint: data.venue.name,
    endPoint: data.venue.name,
  });
}

/** チームの合計：上位 countedTop 人のタイムの合計 */
function teamTotals(rows: readonly MassStartRow[], teamIds: readonly string[], countedTop: number): QualifierTeamResult[] {
  const byTeam = new Map<string, MassStartRow[]>();
  for (const id of teamIds) byTeam.set(id, []);
  for (const r of rows) byTeam.get(r.teamId)?.push(r);
  const list = [...byTeam].map(([teamId, rs]) => {
    const sorted = [...rs].sort((a, b) => a.timeS - b.timeS).slice(0, countedTop);
    return {
      teamId,
      totalS: sorted.length >= countedTop ? sorted.reduce((s, r) => s + r.timeS, 0) : null,
      rank: null as number | null,
      passed: false,
      counted: sorted.map((r) => r.runnerId),
    };
  });
  list.sort((a, b) => (a.totalS ?? Infinity) - (b.totalS ?? Infinity));
  let rank = 0;
  for (const t of list) if (t.totalS !== null) t.rank = ++rank;
  return list;
}

/** 途中の地点での「上位 countedTop 人の通過タイムの合計」でチームを並べる（速報用） */
function splitStandings(rows: readonly MassStartRow[], teamIds: readonly string[], idx: number, countedTop: number): string[] {
  const fake = rows.map((r) => ({ ...r, timeS: r.splits[idx] }));
  return teamTotals(fake, teamIds, countedTop)
    .filter((t) => t.totalS !== null)
    .map((t) => t.teamId);
}

export interface HakoneQualifierInput {
  seed: string;
  data: QualifierData;
  edition: number;
  teams: { teamId: string; runners: SimParticipant[] }[];
  specials: ReadonlyMap<string, SpecialAbilityDef>;
  weather?: Weather;
}

/** 箱根駅伝予選会（観戦用に少しずつ進められるクラス） */
export class HakoneQualifierSim {
  readonly sim: MassStartSim;
  readonly weather: Weather;
  readonly course: LegCourse;
  readonly splitsKm: number[];

  constructor(readonly input: HakoneQualifierInput) {
    const { data } = input;
    const max = data.format.maxStartersPerTeam;
    for (const t of input.teams) {
      if (t.runners.length > max) throw new Error(`${t.teamId}: starters ${t.runners.length} > ${max}`);
    }
    this.weather = input.weather ?? rollWeather(data.climate, Rng.fromSeed(`${input.seed}:weather:${data.id}`));
    this.course = qualifierCourse(data);
    this.splitsKm = BALANCE.sim.qualifierSplitsKm.filter((km) => km * 1000 < this.course.distanceM);
    this.sim = new MassStartSim({
      seed: `${input.seed}:${data.id}:${input.edition}`,
      course: this.course,
      weather: this.weather,
      participants: input.teams.flatMap((t) => t.runners),
      specials: input.specials,
      checkpointsKm: this.splitsKm,
      detailedEvents: false,
    });
  }

  runToEnd(): QualifierResult {
    const { data } = this.input;
    const res = this.sim.runToEnd();
    const teamIds = this.input.teams.map((t) => t.teamId);
    const passing = resolveRuleSet(data.ruleSets, this.input.edition).passingTeams;
    const teams = teamTotals(res.results, teamIds, data.format.countedTop);
    for (const t of teams) t.passed = t.rank !== null && t.rank <= passing;
    const splits = this.splitsKm.map((atKm, i) => ({ atKm, teamIds: splitStandings(res.results, teamIds, i, data.format.countedTop) }));
    const events: RaceEvent[] = [...res.events];
    splits.forEach((s, i) => {
      // 速報は、その地点を全員が通過した時刻に出す
      const t = Math.max(...res.results.map((r) => r.splits[i]));
      events.push({ t, type: 'split', atKm: s.atKm, teamIds: s.teamIds });
    });
    events.sort((a, b) => a.t - b.t);
    return {
      raceId: data.id,
      edition: this.input.edition,
      passingTeams: passing,
      individuals: res.results,
      teams,
      splits,
      events,
      weather: this.weather,
    };
  }
}

export function runHakoneQualifier(input: HakoneQualifierInput): QualifierResult {
  return new HakoneQualifierSim(input).runToEnd();
}

export interface HeatSelectionInput {
  seed: string;
  data: QualifierData;
  edition: number;
  /** heats[i] = その組に出す選手（各校 runnersPerTeamPerHeat 人） */
  teams: { teamId: string; heats: SimParticipant[][] }[];
  specials: ReadonlyMap<string, SpecialAbilityDef>;
  weather?: Weather;
}

/** 全日本の関東地区選考会：組ごとに 10000m を走り、全員の合計タイムで競う */
export function runHeatSelection(input: HeatSelectionInput): QualifierResult {
  const { data } = input;
  const heatsDef = data.format.heats;
  if (!heatsDef) throw new Error(`${data.id} has no heats`);
  const rng = Rng.fromSeed(`${input.seed}:weather:${data.id}`);
  const weather = input.weather ?? rollWeather(data.climate, rng);
  const course = qualifierCourse(data);
  const heats: { label: string; results: MassStartRow[] }[] = [];
  const all: MassStartRow[] = [];
  const events: RaceEvent[] = [];
  let tOffset = 0;
  for (let h = 0; h < heatsDef.count; h++) {
    const participants = input.teams.flatMap((t) => t.heats[h] ?? []);
    const res = new MassStartSim({
      seed: `${input.seed}:${data.id}:${input.edition}:heat${h + 1}`,
      course,
      weather: { ...weather, tempC: Math.round((weather.tempC - h * 0.5) * 10) / 10 },
      participants,
      specials: input.specials,
    }).runToEnd();
    heats.push({ label: heatsDef.labels?.[h] ?? `${h + 1}組`, results: res.results });
    all.push(...res.results);
    for (const e of res.events) events.push({ ...e, t: e.t + tOffset });
    tOffset += Math.max(...res.results.map((r) => r.timeS)) + 600;
  }
  const passing = resolveRuleSet(data.ruleSets, input.edition).passingTeams;
  const teamIds = input.teams.map((t) => t.teamId);
  const teams = teamTotals(all, teamIds, data.format.countedTop);
  for (const t of teams) t.passed = t.rank !== null && t.rank <= passing;
  const ranked = [...all].sort((a, b) => a.timeS - b.timeS).map((r, i) => ({ ...r, place: i + 1 }));
  return { raceId: data.id, edition: input.edition, passingTeams: passing, individuals: ranked, teams, splits: [], heats, events, weather };
}
