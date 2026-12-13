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
    scenery: c?.scenery,
  });
}

/** チームの合計：上位 countedTop 人のタイムの合計 */
export function teamTotals(rows: readonly MassStartRow[], teamIds: readonly string[], countedTop: number): QualifierTeamResult[] {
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
  /** コースを直接わたす（オンラインの個人種目。なければ data から作る） */
  course?: LegCourse;
  /** 通過タイムを取る地点（km）。なければ予選会と同じ */
  splitsKm?: number[];
  /** 一斉スタートの走り方の上書き（オンラインの個人種目） */
  followChance?: number;
  dayFormScale?: number;
  staminaWeight?: number;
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
    this.course = input.course ?? qualifierCourse(data);
    this.splitsKm = (input.splitsKm ?? BALANCE.sim.qualifierSplitsKm).filter((km) => km * 1000 < this.course.distanceM);
    this.sim = new MassStartSim({
      seed: `${input.seed}:${data.id}:${input.edition}`,
      course: this.course,
      weather: this.weather,
      participants: input.teams.flatMap((t) => t.runners),
      specials: input.specials,
      checkpointsKm: this.splitsKm,
      detailedEvents: false,
      followChance: input.followChance,
      dayFormScale: input.dayFormScale,
      staminaWeight: input.staminaWeight,
    });
  }

  /** 途中で出した通過順位の速報 */
  readonly liveSplits: { atKm: number; teamIds: string[]; totals: number[]; t: number }[] = [];

  get done(): boolean {
    return this.sim.done;
  }

  /** 1秒進める。全員がある地点を通過したら、その地点の速報（split イベント）を返す */
  step(): RaceEvent[] {
    this.sim.step();
    const i = this.liveSplits.length;
    if (i >= this.splitsKm.length) return [];
    const all = [...this.sim.engine.active, ...this.sim.engine.finished];
    if (!all.every((r) => r.checkpointT[i] !== null)) return [];
    const rows: MassStartRow[] = all.map((r) => ({
      runnerId: r.p.runnerId,
      teamId: r.p.teamId,
      name: r.p.name,
      timeS: r.checkpointT[i]!,
      place: 0,
      splits: [],
    }));
    // その地点の通過タイムで、上位の人数の合計を出す
    const ranked = teamTotals(
      rows,
      this.input.teams.map((t) => t.teamId),
      this.input.data.format.countedTop,
    ).filter((x) => x.totalS !== null);
    const teamIds = ranked.map((x) => x.teamId);
    const totals = ranked.map((x) => x.totalS!);
    const ev: RaceEvent = { t: this.sim.engine.t, type: 'split', atKm: this.splitsKm[i], teamIds };
    this.liveSplits.push({ atKm: this.splitsKm[i], teamIds, totals, t: this.sim.engine.t });
    this.sim.engine.events.push(ev);
    return [ev];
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
      // step() で途中に出した速報はもう events に入っている
      if (i < this.liveSplits.length) return;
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

/** 全日本の関東地区選考会：組ごとに 10000m を走り、全員の合計タイムで競う（観戦用に1組ずつ進められる） */
export class HeatSelectionSim {
  readonly weather: Weather;
  readonly course: LegCourse;
  readonly heatLabels: string[];
  readonly finishedHeats: { label: string; results: MassStartRow[] }[] = [];
  current: MassStartSim | null = null;
  heatIndex = 0;
  private readonly events: RaceEvent[] = [];
  private tOffset = 0;

  constructor(readonly input: HeatSelectionInput) {
    const heatsDef = input.data.format.heats;
    if (!heatsDef) throw new Error(`${input.data.id} has no heats`);
    this.weather = input.weather ?? rollWeather(input.data.climate, Rng.fromSeed(`${input.seed}:weather:${input.data.id}`));
    this.course = qualifierCourse(input.data);
    this.heatLabels = Array.from({ length: heatsDef.count }, (_, h) => heatsDef.labels?.[h] ?? `${h + 1}組`);
    this.startHeat();
  }

  get done(): boolean {
    return this.current === null;
  }

  private startHeat(): void {
    const h = this.heatIndex;
    if (h >= this.heatLabels.length) {
      this.current = null;
      return;
    }
    this.current = new MassStartSim({
      seed: `${this.input.seed}:${this.input.data.id}:${this.input.edition}:heat${h + 1}`,
      course: this.course,
      // 組が進むほど夜が深まり、少し涼しくなる
      weather: { ...this.weather, tempC: Math.round((this.weather.tempC - h * 0.5) * 10) / 10 },
      participants: this.input.teams.flatMap((t) => t.heats[h] ?? []),
      specials: this.input.specials,
      pacingShift: this.input.data.format.heats?.pacingShift?.[h],
    });
  }

  /** 1秒進める。組が終わったら次の組に進む */
  step(): void {
    const cur = this.current;
    if (!cur) return;
    cur.step();
    if (cur.done) this.finishHeat();
  }

  /** 今の組を最後まで走らせる */
  finishHeat(): void {
    const cur = this.current;
    if (!cur) return;
    const res = cur.runToEnd();
    this.finishedHeats.push({ label: this.heatLabels[this.heatIndex], results: res.results });
    for (const e of res.events) this.events.push({ ...e, t: e.t + this.tOffset });
    this.tOffset += Math.max(...res.results.map((r) => r.timeS)) + 600;
    this.heatIndex++;
    this.startHeat();
  }

  /** ここまでに終わった組の合計で並べたチーム順位（途中経過） */
  standingsSoFar(): QualifierTeamResult[] {
    const rows = this.finishedHeats.flatMap((h) => h.results);
    const per = this.input.data.format.heats!.runnersPerTeamPerHeat * this.finishedHeats.length;
    return teamTotals(
      rows,
      this.input.teams.map((t) => t.teamId),
      Math.max(1, per),
    );
  }

  result(): QualifierResult {
    while (!this.done) this.finishHeat();
    const { data } = this.input;
    const all = this.finishedHeats.flatMap((h) => h.results);
    const passing = resolveRuleSet(data.ruleSets, this.input.edition).passingTeams;
    const teams = teamTotals(
      all,
      this.input.teams.map((t) => t.teamId),
      data.format.countedTop,
    );
    for (const t of teams) t.passed = t.rank !== null && t.rank <= passing;
    const ranked = [...all].sort((a, b) => a.timeS - b.timeS).map((r, i) => ({ ...r, place: i + 1 }));
    return {
      raceId: data.id,
      edition: this.input.edition,
      passingTeams: passing,
      individuals: ranked,
      teams,
      splits: [],
      heats: this.finishedHeats,
      events: this.events,
      weather: this.weather,
    };
  }
}

export function runHeatSelection(input: HeatSelectionInput): QualifierResult {
  return new HeatSelectionSim(input).result();
}
