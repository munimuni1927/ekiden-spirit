/**
 * 駅伝本戦（出雲・全日本・箱根）を、大会データ（EkidenData）から組み立てて走らせる。
 * 箱根のような2日制では、1日目の結果から2日目の時差スタートを決める。
 */
import { buildLegCourse } from '../course/course';
import { rollWeather } from '../course/weather';
import { Rng } from '../rng';
import { EkidenDaySim, rankTeams } from '../sim/ekidenDay';
import type { EkidenData, RuleSetData } from '../types/data';
import type { EkidenDayResult, EkidenResult, LegCourse, SimParticipant, Weather } from '../types/race';
import type { SpecialAbilityDef } from '../types/runner';
import { resolveRuleSet } from './rules';

export interface EkidenTeamEntry {
  teamId: string;
  /** false ならオープン参加（連合チームなど） */
  ranked: boolean;
  /** 全区間の走者（1区から順） */
  runners: SimParticipant[];
}

export interface EkidenRaceSetup {
  seed: string;
  race: EkidenData;
  edition: number;
  teams: EkidenTeamEntry[];
  specials: ReadonlyMap<string, SpecialAbilityDef>;
  /** 区間ごとの天気。省略すると例年の気候からランダムに決める */
  weather?: Weather[];
}

export function sectionCourses(race: EkidenData): LegCourse[] {
  return race.sections.map((s) =>
    buildLegCourse({
      id: `${race.id}-${s.no}`,
      label: `${s.no}区`,
      distanceKm: s.distanceKm,
      elevation: s.elevation,
      surface: s.surface,
      headingDeg: s.headingDeg,
      startPoint: s.startPoint,
      endPoint: s.endPoint,
      scenery: s.scenery,
    }),
  );
}

export function rollSectionWeather(race: EkidenData, seed: string): Weather[] {
  const rng = Rng.fromSeed(`${seed}:weather:${race.id}`);
  return race.sections.map((s) => rollWeather(s.climate, rng));
}

export function ruleSetFor(race: EkidenData, edition: number): RuleSetData {
  return resolveRuleSet(race.ruleSets, edition);
}

/** 大会を1日ずつ進めるためのクラス（観戦画面からも使う） */
export class EkidenRace {
  readonly ruleSet: RuleSetData;
  readonly courses: LegCourse[];
  readonly weather: Weather[];
  readonly dayResults: EkidenDayResult[] = [];
  current: EkidenDaySim | null = null;

  constructor(readonly setup: EkidenRaceSetup) {
    this.ruleSet = ruleSetFor(setup.race, setup.edition);
    this.courses = sectionCourses(setup.race);
    this.weather = setup.weather ?? rollSectionWeather(setup.race, setup.seed);
    const n = setup.race.sections.length;
    for (const t of setup.teams) {
      if (t.runners.length !== n) throw new Error(`${t.teamId}: runners ${t.runners.length} != sections ${n}`);
    }
  }

  get dayCount(): number {
    return this.setup.race.days.length;
  }

  get finished(): boolean {
    return this.dayResults.length >= this.dayCount;
  }

  /** 次の日のシミュレーションを用意する */
  startNextDay(): EkidenDaySim {
    const dayIndex = this.dayResults.length;
    const day = this.setup.race.days[dayIndex];
    if (!day) throw new Error('race already finished');
    const race = this.setup.race;
    const posOf = (no: number) => race.sections.findIndex((s) => s.no === no);
    const positions = day.sectionNos.map(posOf);

    // 2日目以降：前日までの合計タイムの差で時差スタート（一定以上遅れたら一斉スタート）
    const offsets = new Map<string, number>();
    if (dayIndex > 0 && this.ruleSet.secondDay?.gapStart) {
      const totals = this.totalsSoFar();
      const leader = Math.min(...totals.values());
      const cap = this.ruleSet.secondDay.simultaneousStartIfBehindMin * 60;
      for (const [teamId, total] of totals) {
        const gap = total - leader;
        offsets.set(teamId, gap >= cap ? cap : gap);
      }
    }

    const lastNo = day.sectionNos[day.sectionNos.length - 1];
    this.current = new EkidenDaySim({
      seed: `${this.setup.seed}:${race.id}:${this.setup.edition}:${day.id}`,
      dayId: day.id,
      label: day.label,
      legIndexBase: positions[0],
      sections: positions.map((p) => ({
        no: race.sections[p].no,
        course: this.courses[p],
        weather: this.weather[p],
        recordS: race.sections[p].reference.recordS,
      })),
      teams: this.setup.teams.map((t) => ({
        teamId: t.teamId,
        ranked: t.ranked,
        runners: positions.map((p) => t.runners[p]),
        startOffsetS: offsets.get(t.teamId) ?? 0,
      })),
      kuriage: this.ruleSet.kuriage.filter((k) => day.sectionNos.includes(k.afterSection) && k.afterSection !== lastNo),
      specials: this.setup.specials,
    });
    return this.current;
  }

  /** 今の日を最後まで走らせて結果を記録する */
  finishCurrentDay(): EkidenDayResult {
    if (!this.current) throw new Error('no day in progress');
    const res = this.current.runToEnd();
    this.dayResults.push(res);
    this.current = null;
    return res;
  }

  private totalsSoFar(): Map<string, number> {
    const m = new Map<string, number>();
    for (const d of this.dayResults) for (const t of d.teams) m.set(t.teamId, (m.get(t.teamId) ?? 0) + t.timeS);
    return m;
  }

  result(): EkidenResult {
    if (!this.finished) throw new Error('race not finished');
    const totals = this.totalsSoFar();
    const rankedSet = new Set(this.setup.teams.filter((t) => t.ranked).map((t) => t.teamId));
    const overall = rankTeams([...totals].map(([teamId, timeS]) => ({ teamId, timeS, ranked: rankedSet.has(teamId) })));
    const nextSeeds = overall.filter((t) => t.rank !== null && t.rank <= this.ruleSet.nextSeeds).map((t) => t.teamId);
    return {
      raceId: this.setup.race.id,
      edition: this.setup.edition,
      days: this.dayResults,
      overall,
      nextSeeds,
    };
  }
}

/** 大会を最初から最後まで一気に走らせる */
export function runEkiden(setup: EkidenRaceSetup): EkidenResult {
  const race = new EkidenRace(setup);
  while (!race.finished) {
    race.startNextDay();
    race.finishCurrentDay();
  }
  return race.result();
}
