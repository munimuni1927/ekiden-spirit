/**
 * 駅伝の1日分（箱根なら往路・復路それぞれ）のシミュレーション。
 * エンジン（engine.ts）の上に、たすきリレー・繰り上げスタート・時差スタートをのせる。
 */
import type { KuriageRule } from '../types/data';
import type {
  Directive,
  EkidenDayResult,
  LegCourse,
  RaceEvent,
  SectionResult,
  SimParticipant,
  TeamTime,
  Weather,
} from '../types/race';
import type { SpecialAbilityDef } from '../types/runner';
import { BALANCE } from '../balance';
import { RaceEngine } from './engine';

export interface EkidenSectionInput {
  no: number;
  course: LegCourse;
  weather: Weather;
  /** 区間記録（秒）。これより速ければ区間新 */
  recordS?: number;
}

export interface EkidenTeamDayInput {
  teamId: string;
  /** この日の区間順の走者 */
  runners: SimParticipant[];
  /** スタートの遅れ（秒）。復路の時差スタートで使う */
  startOffsetS: number;
  /** false ならオープン参加（順位がつかない） */
  ranked: boolean;
}

export interface EkidenDayConfig {
  seed: string;
  dayId: string;
  label: string;
  /** この日の最初の区間が、大会全体で何番目の区間か（0始まり） */
  legIndexBase: number;
  sections: EkidenSectionInput[];
  teams: EkidenTeamDayInput[];
  /** この日の中継所での繰り上げスタートのルール */
  kuriage: KuriageRule[];
  specials: ReadonlyMap<string, SpecialAbilityDef>;
}

interface TeamProgress {
  input: EkidenTeamDayInput;
  legStart: (number | null)[];
  legFinish: (number | null)[];
  legKey: (string | null)[];
  kuriage: boolean[];
}

export interface LiveTeamStatus {
  teamId: string;
  /** 今走っている区間（この日の中の番号、0始まり）。ゴール済みなら sections.length */
  legPos: number;
  distM: number;
  runnerId: string | null;
  /** この日のスタートからの経過（ゴール済みならこの日のタイム） */
  elapsedS: number;
  finished: boolean;
  /** 今の速度（m/s） */
  speedMs: number;
  /** 今走っている区間が繰り上げスタートだった */
  kuriage: boolean;
  /** 監督の指示の残り回数 */
  directivesLeft: number;
  /** 今効いている監督の指示（なければ null） */
  activeDirective: Directive | null;
  /** 今ブレーキ（失速）している */
  braking: boolean;
}

export class EkidenDaySim {
  readonly engine: RaceEngine;
  private readonly teams: TeamProgress[];
  /** 中継所ごとの、先頭チームの通過時刻 */
  private readonly leaderAt: (number | null)[];
  private readonly arrivalCount: number[];
  done = false;

  constructor(readonly cfg: EkidenDayConfig) {
    this.engine = new RaceEngine({ seed: cfg.seed, specials: cfg.specials, emitPassEvents: true, emitFollowEvents: true });
    const n = cfg.sections.length;
    this.teams = cfg.teams.map((input) => ({
      input,
      legStart: Array(n).fill(null),
      legFinish: Array(n).fill(null),
      legKey: Array(n).fill(null),
      kuriage: Array(n).fill(false),
    }));
    this.leaderAt = Array(n).fill(null);
    this.arrivalCount = Array(n).fill(0);
    this.events.push({ t: 0, type: 'start', legIndex: cfg.legIndexBase });
  }

  get t(): number {
    return this.engine.t;
  }

  get events(): RaceEvent[] {
    return this.engine.events;
  }

  private startLeg(tp: TeamProgress, pos: number, at: number, kuriage: boolean): void {
    const sec = this.cfg.sections[pos];
    const runner = tp.input.runners[pos];
    const lr = this.engine.startLeg(runner, this.cfg.legIndexBase + pos, sec.course, sec.weather, at, {
      key: `${tp.input.teamId}:${this.cfg.legIndexBase + pos}`,
      kuriageStart: kuriage,
      ...(pos > 0 && !kuriage ? { relayFromRunnerId: tp.input.runners[pos - 1].runnerId } : {}),
      ...(this.cfg.legIndexBase + pos === 0
        ? { pacingShift: BALANCE.sim.firstLegPacingShift, followChance: BALANCE.sim.firstLegFollowChance }
        : {}),
    });
    tp.legStart[pos] = at;
    tp.legKey[pos] = lr.key;
    tp.kuriage[pos] = kuriage;
  }

  /** 1秒進める */
  step(): void {
    if (this.done) return;
    const tNext = this.engine.t + 1;
    const n = this.cfg.sections.length;

    // スタート（時差スタートを含む）
    for (const tp of this.teams) {
      if (tp.legStart[0] === null && tp.input.startOffsetS < tNext) this.startLeg(tp, 0, tp.input.startOffsetS, false);
    }

    // 繰り上げスタート：先頭の通過から決められた時間がたったら、まだ来ていないチームの次の走者を出す
    for (const rule of this.cfg.kuriage) {
      const pos = this.cfg.sections.findIndex((s) => s.no === rule.afterSection);
      if (pos < 0 || pos >= n - 1) continue;
      const leader = this.leaderAt[pos];
      if (leader === null) continue;
      const cutoff = leader + rule.minutesBehindLeader * 60;
      if (cutoff >= tNext) continue;
      for (const tp of this.teams) {
        if (tp.legStart[pos + 1] === null && tp.legFinish[pos] === null && tp.legStart[pos] !== null) {
          this.startLeg(tp, pos + 1, cutoff, true);
          this.events.push({
            t: cutoff,
            type: 'kuriage',
            sectionNo: rule.afterSection,
            teamId: tp.input.teamId,
            nextRunnerId: tp.input.runners[pos + 1].runnerId,
          });
        }
      }
    }

    const finished = this.engine.step();
    for (const lr of finished) {
      const tp = this.teams.find((x) => x.input.teamId === lr.p.teamId)!;
      const pos = lr.legIndex - this.cfg.legIndexBase;
      const ft = lr.finishT!;
      tp.legFinish[pos] = ft;
      if (this.leaderAt[pos] === null) this.leaderAt[pos] = ft;
      this.arrivalCount[pos]++;
      const sec = this.cfg.sections[pos];
      const timeS = ft - tp.legStart[pos]!;
      if (sec.recordS !== undefined && timeS < sec.recordS && tp.input.ranked) {
        this.events.push({ t: ft, type: 'sectionRecord', sectionNo: sec.no, runnerId: lr.p.runnerId, teamId: tp.input.teamId, timeS });
      }
      if (pos === n - 1) {
        this.events.push({
          t: ft,
          type: 'finish',
          teamId: tp.input.teamId,
          runnerId: lr.p.runnerId,
          rank: this.arrivalCount[pos],
          totalS: this.dayTimeOf(tp),
        });
      } else {
        const next = tp.input.runners[pos + 1];
        this.events.push({
          t: ft,
          type: 'relay',
          legIndex: lr.legIndex,
          sectionNo: sec.no,
          teamId: tp.input.teamId,
          runnerId: lr.p.runnerId,
          nextRunnerId: tp.legStart[pos + 1] === null ? next.runnerId : null,
          rank: this.arrivalCount[pos],
          sectionTimeS: timeS,
        });
        if (tp.legStart[pos + 1] === null) this.startLeg(tp, pos + 1, ft, false);
      }
    }

    if (this.teams.every((tp) => tp.legFinish[n - 1] !== null && tp.legFinish.every((f) => f !== null))) {
      this.done = true;
    }
  }

  /** 監督の指示を、そのチームの今走っている選手に出す */
  directive(teamId: string, kind: Directive): boolean {
    const tp = this.teams.find((x) => x.input.teamId === teamId);
    if (!tp) return false;
    for (let pos = this.cfg.sections.length - 1; pos >= 0; pos--) {
      const key = tp.legKey[pos];
      if (key && tp.legFinish[pos] === null) return this.engine.issueDirective(key, kind);
    }
    return false;
  }

  runToEnd(maxS = 12 * 3600): EkidenDayResult {
    while (!this.done && this.engine.t < maxS) this.step();
    if (!this.done) throw new Error(`ekiden day did not finish within ${maxS}s`);
    return this.result();
  }

  /** この日のチームのタイム = 各区間のタイムの合計（繰り上げがあっても実際に走った時間の合計） */
  private dayTimeOf(tp: TeamProgress): number {
    let sum = 0;
    for (let i = 0; i < tp.legFinish.length; i++) {
      const s = tp.legStart[i];
      const f = tp.legFinish[i];
      if (s !== null && f !== null) sum += f - s;
    }
    return sum;
  }

  /** 観戦用：今の各チームの位置 */
  live(): LiveTeamStatus[] {
    const n = this.cfg.sections.length;
    return this.teams.map((tp) => {
      let pos = 0;
      for (let i = n - 1; i >= 0; i--) {
        if (tp.legStart[i] !== null) {
          pos = i;
          break;
        }
      }
      const finished = tp.legFinish[n - 1] !== null;
      const key = tp.legKey[pos];
      const lr = key ? this.engine.active.find((r) => r.key === key) ?? this.engine.finished.find((r) => r.key === key) : undefined;
      let elapsed = 0;
      for (let i = 0; i <= pos; i++) {
        const s = tp.legStart[i];
        if (s === null) continue;
        const f = tp.legFinish[i];
        elapsed += (f ?? Math.max(s, this.engine.t)) - s;
      }
      return {
        teamId: tp.input.teamId,
        legPos: finished ? n : pos,
        distM: lr?.dist ?? 0,
        runnerId: tp.input.runners[pos]?.runnerId ?? null,
        elapsedS: elapsed,
        finished,
        speedMs: lr && !finished ? lr.v : 0,
        kuriage: tp.kuriage[pos],
        directivesLeft: lr && !finished ? lr.directivesLeft : 0,
        activeDirective: lr && !finished ? (lr.directive?.kind ?? null) : null,
        braking: !!lr && !finished && lr.braking,
      };
    });
  }

  result(): EkidenDayResult {
    const sections: SectionResult[] = [];
    this.cfg.sections.forEach((sec, pos) => {
      const rows = this.teams.map((tp) => {
        const r = tp.input.runners[pos];
        const timeS = tp.legFinish[pos]! - tp.legStart[pos]!;
        return {
          sectionNo: sec.no,
          teamId: tp.input.teamId,
          runnerId: r.runnerId,
          name: r.name,
          timeS,
          rank: null as number | null,
          isSectionRecord: tp.input.ranked && sec.recordS !== undefined && timeS < sec.recordS,
          kuriageStart: tp.kuriage[pos],
          ranked: tp.input.ranked,
        };
      });
      rows.sort((a, b) => a.timeS - b.timeS);
      let rank = 0;
      for (const row of rows) if (row.ranked) row.rank = ++rank;
      for (const { ranked: _ranked, ...row } of rows) sections.push(row);
    });
    const teams = rankTeams(this.teams.map((tp) => ({ teamId: tp.input.teamId, timeS: this.dayTimeOf(tp), ranked: tp.input.ranked })));
    const startOffsets = Object.fromEntries(this.cfg.teams.map((x) => [x.teamId, x.startOffsetS]));
    return { dayId: this.cfg.dayId, label: this.cfg.label, teams, sections, events: this.events, startOffsets };
  }
}

/** タイム順に並べて、順位がつくチームにだけ順位をつける */
export function rankTeams(rows: { teamId: string; timeS: number; ranked: boolean }[]): TeamTime[] {
  const sorted = [...rows].sort((a, b) => a.timeS - b.timeS);
  let rank = 0;
  return sorted.map((r) => ({ teamId: r.teamId, timeS: r.timeS, rank: r.ranked ? ++rank : null }));
}
