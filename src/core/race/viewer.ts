/**
 * 観戦画面のための「ビューア」。駅伝・予選会・選考会を同じ操作で扱えるようにする。
 * - advance(秒) で進め、その間に起きたイベントを返す
 * - standings() で今の順位表（トップとの差・ペース）を返す
 * React には依存しない（画面は app 側）。
 */
import { BALANCE } from '../balance';
import type { EkidenDaySim } from '../sim/ekidenDay';
import type { LegRunner } from '../sim/engine';
import type { SceneryZone } from '../types/data';
import type { ControlState, Directive, LegCourse, RaceEvent, RunnerCommand, Weather } from '../types/race';
import type { HakoneQualifierSim, HeatSelectionSim, QualifierTeamResult } from './qualifier';

export interface CourseSegment {
  sectionNo: number | null;
  label: string;
  startKm: number;
  distanceKm: number;
  startPoint: string;
  endPoint: string;
  /** 区間の始点を 0km とした標高 */
  elevation: { km: number; altitude: number }[];
  /** 進む向き（北=0）。分からない・トラックは null（3D観戦で道の形を作るのに使う） */
  headingDeg: number | null;
  surface: 'road' | 'track';
  /** 3000m障害（3D観戦で障害と水濠を置き、選手が跳ぶ） */
  steeple?: boolean;
  /** 沿道の様子（3D観戦の景色）。区間の始点を 0km とする */
  scenery?: readonly SceneryZone[];
}

export interface ViewCourse {
  segments: CourseSegment[];
  totalKm: number;
  minAlt: number;
  maxAlt: number;
}

export interface LiveStanding {
  /** 表示順（1から） */
  rank: number;
  /** 公式の順位（オープン参加を除いた順位）。オープン参加は null */
  officialRank: number | null;
  teamId: string;
  runnerId: string | null;
  runnerName: string;
  sectionNo: number | null;
  /** コース全体での位置（km） */
  posKm: number;
  /** 先頭との差（秒）。先頭は 0 */
  gapS: number;
  /** 今のペース（秒/km）。走っていなければ null */
  paceSPerKm: number | null;
  finished: boolean;
  ranked: boolean;
  kuriage: boolean;
  directivesLeft: number;
  /** この選手が出せる指示の数（ふつうは区間ごとの上限。監督モードでは信頼で減る） */
  directivesMax: number;
  /** 今効いている監督の指示 */
  activeDirective: Directive | null;
  /** 今ブレーキ（失速）している */
  braking: boolean;
}

export interface BoardRow {
  teamId: string;
  totalS: number | null;
  rank: number | null;
}

/** 予選会・選考会のチーム順位（速報） */
export interface QualifierBoard {
  label: string;
  rows: BoardRow[];
  borderRank: number;
}

export interface RaceViewer {
  readonly kind: 'ekiden' | 'qualifier' | 'heats';
  readonly title: string;
  readonly dayLabel: string;
  readonly course: ViewCourse;
  readonly weather: Weather;
  /** スタート時刻（"08:00"）。不明なら null */
  readonly clockStart: string | null;
  /** シード・通過の境目の順位（なければ null） */
  readonly borderRank: number | null;
  readonly t: number;
  readonly done: boolean;
  advance(seconds: number): RaceEvent[];
  skipToEnd(): RaceEvent[];
  standings(): LiveStanding[];
  directive(teamId: string, kind: Directive): boolean;
  /** 自分の選手（育成モード）を操作する。走っていなければ false */
  command(runnerId: string, kind: RunnerCommand): boolean;
  /** 自分の選手の今の状態。走っていなければ null */
  controlState(runnerId: string): ControlState | null;
  /** 自分の選手が、このレース（その日・その組）でこのあと走る（まだ走り始めていない）か。「自分の番へ」の判定に使う */
  runsLater(runnerId: string): boolean;
  board(): QualifierBoard | null;
  /** そのチームの今の先頭との差（実況用） */
  gapOf(teamId: string): number;
}

const STEP_M = BALANCE.sim.gradeStepM;

function buildViewCourse(courses: readonly LegCourse[], sectionNos: (number | null)[]): ViewCourse {
  let start = 0;
  let minAlt = Infinity;
  let maxAlt = -Infinity;
  const segments = courses.map((c, i) => {
    const seg: CourseSegment = {
      sectionNo: sectionNos[i],
      label: c.label,
      startKm: start,
      distanceKm: c.distanceM / 1000,
      startPoint: c.startPoint,
      endPoint: c.endPoint,
      elevation: c.elevation,
      headingDeg: c.headingDeg,
      surface: c.surface,
      ...(c.steeple ? { steeple: true } : {}),
      ...(c.scenery ? { scenery: c.scenery } : {}),
    };
    for (const e of c.elevation) {
      minAlt = Math.min(minAlt, e.altitude);
      maxAlt = Math.max(maxAlt, e.altitude);
    }
    start += c.distanceM / 1000;
    return seg;
  });
  return { segments, totalKm: start, minAlt, maxAlt };
}

/** 「先頭がその地点を通ったときのタイム」を 100m ごとに覚えておき、差を出す表 */
class GapTable {
  private readonly best: number[] = [];

  record(fromIdx: number, toIdx: number, value: number): void {
    for (let i = Math.max(0, fromIdx); i <= toIdx; i++) {
      if (this.best[i] === undefined || value < this.best[i]) this.best[i] = value;
    }
  }

  /** 位置 posM での差。100m の区切りの間は、先頭がその区切りを通った時刻から補間する */
  gap(posM: number, value: number): number {
    const i = Math.floor(posM / STEP_M);
    const b0 = this.best[i];
    if (b0 === undefined) return 0;
    const frac = (posM - i * STEP_M) / STEP_M;
    const b1 = this.best[i + 1];
    const prev = this.best[i - 1];
    const cell = b1 !== undefined ? b1 - b0 : prev !== undefined ? b0 - prev : 0;
    return Math.max(0, value - (b0 + cell * frac));
  }
}

// ---------------------------------------------------------------- 駅伝

/** 出した監督の指示の記録（オンライン駅伝で、サーバーが同じレースを再現するために送る） */
export interface DirectiveLogEntry {
  /** 指示を出したときのレースの秒（その日のスタートから） */
  t: number;
  teamId: string;
  kind: Directive;
}

export interface EkidenViewerOptions {
  title: string;
  dayLabel: string;
  clockStart: string | null;
  borderRank: number | null;
  /** 前日までの合計タイム（2日目の差を総合で出すため） */
  carried: ReadonlyMap<string, number>;
  rankedTeams: ReadonlySet<string>;
  runnerName(runnerId: string): string;
  /** 選手ごとの指示の上限（監督モード：信頼で決まる）。無ければ区間ごとの上限のまま */
  directiveLimit?: (runnerId: string) => number | null;
}

export class EkidenDayViewer implements RaceViewer {
  readonly kind = 'ekiden' as const;
  readonly course: ViewCourse;
  private readonly table = new GapTable();
  private readonly lastIdx = new Map<string, number>();
  private readonly lastGap = new Map<string, number>();
  /** 選手ごとに出した指示の数（directiveLimit があるときに数える） */
  private readonly used = new Map<string, number>();
  /** 通った指示の記録（出した順） */
  readonly directiveLog: DirectiveLogEntry[] = [];

  constructor(
    readonly sim: EkidenDaySim,
    private readonly o: EkidenViewerOptions,
  ) {
    this.course = buildViewCourse(
      sim.cfg.sections.map((s) => s.course),
      sim.cfg.sections.map((s) => s.no),
    );
  }

  get title() {
    return this.o.title;
  }
  get dayLabel() {
    return this.o.dayLabel;
  }
  get clockStart() {
    return this.o.clockStart;
  }
  get borderRank() {
    return this.o.borderRank;
  }
  get weather(): Weather {
    return this.sim.cfg.sections[0].weather;
  }
  get t() {
    return this.sim.t;
  }
  get done() {
    return this.sim.done;
  }

  /** まだ返していないイベントの位置（作った直後のスタートのイベントも返すため） */
  private cursor = 0;

  advance(seconds: number): RaceEvent[] {
    for (let i = 0; i < seconds && !this.sim.done; i++) {
      this.sim.step();
      this.updateTable();
    }
    const out = this.sim.events.slice(this.cursor);
    this.cursor = this.sim.events.length;
    return out;
  }

  skipToEnd(): RaceEvent[] {
    return this.advance(Number.MAX_SAFE_INTEGER);
  }

  private posM(legPos: number, distM: number): number {
    const segs = this.course.segments;
    if (legPos >= segs.length) return this.course.totalKm * 1000;
    return segs[legPos].startKm * 1000 + distM;
  }

  private updateTable(): void {
    for (const s of this.sim.live()) {
      const idx = Math.floor(this.posM(s.legPos, s.distM) / STEP_M);
      const prev = this.lastIdx.get(s.teamId) ?? -1;
      if (idx > prev) {
        this.table.record(prev + 1, idx, (this.o.carried.get(s.teamId) ?? 0) + s.elapsedS);
        this.lastIdx.set(s.teamId, idx);
      }
    }
  }

  standings(): LiveStanding[] {
    const live = this.sim.live();
    const rows = live.map((s) => {
      const posM = this.posM(s.legPos, s.distM);
      const virtual = (this.o.carried.get(s.teamId) ?? 0) + s.elapsedS;
      const sec = this.sim.cfg.sections[Math.min(s.legPos, this.sim.cfg.sections.length - 1)];
      return { s, posM, virtual, sectionNo: sec.no };
    });
    const finishedBest = Math.min(...rows.filter((r) => r.s.finished).map((r) => r.virtual), Infinity);
    rows.sort((a, b) => {
      if (a.s.finished !== b.s.finished) return a.s.finished ? -1 : 1;
      if (a.s.finished) return a.virtual - b.virtual;
      return b.posM - a.posM;
    });
    let official = 0;
    return rows.map((r, i) => {
      const ranked = this.o.rankedTeams.has(r.s.teamId);
      const gapS = r.s.finished ? r.virtual - finishedBest : this.table.gap(r.posM, r.virtual);
      this.lastGap.set(r.s.teamId, gapS);
      return {
        rank: i + 1,
        officialRank: ranked ? ++official : null,
        teamId: r.s.teamId,
        runnerId: r.s.runnerId,
        runnerName: r.s.runnerId ? this.o.runnerName(r.s.runnerId) : '',
        sectionNo: r.s.finished ? null : r.sectionNo,
        posKm: r.posM / 1000,
        gapS,
        paceSPerKm: r.s.speedMs > 0 ? 1000 / r.s.speedMs : null,
        finished: r.s.finished,
        ranked,
        kuriage: r.s.kuriage,
        directivesLeft: this.limitLeft(r.s.runnerId, r.s.directivesLeft),
        directivesMax: this.limitMax(r.s.runnerId),
        activeDirective: r.s.activeDirective,
        braking: r.s.braking,
      };
    });
  }

  private limitMax(runnerId: string | null): number {
    const per = BALANCE.sim.directivesPerSection;
    const lim = runnerId && this.o.directiveLimit ? this.o.directiveLimit(runnerId) : null;
    return lim === null || lim === undefined ? per : Math.min(per, lim);
  }

  private limitLeft(runnerId: string | null, engineLeft: number): number {
    if (!runnerId || !this.o.directiveLimit) return engineLeft;
    return Math.max(0, Math.min(engineLeft, this.limitMax(runnerId) - (this.used.get(runnerId) ?? 0)));
  }

  directive(teamId: string, kind: Directive): boolean {
    const s = this.sim.live().find((x) => x.teamId === teamId);
    const id = s && !s.finished ? s.runnerId : null;
    if (id && this.o.directiveLimit && this.limitLeft(id, 1) <= 0) return false;
    const ok = this.sim.directive(teamId, kind);
    if (ok && id) this.used.set(id, (this.used.get(id) ?? 0) + 1);
    if (ok) this.directiveLog.push({ t: this.sim.t, teamId, kind });
    return ok;
  }

  command(runnerId: string, kind: RunnerCommand): boolean {
    return this.sim.engine.command(runnerId, kind);
  }

  controlState(runnerId: string): ControlState | null {
    return this.sim.engine.controlState(runnerId);
  }

  runsLater(runnerId: string): boolean {
    if (this.done) return false;
    // その日の最初の区間（1区・6区）はスタートの号砲から走るので、飛ばす先がない
    return this.sim.cfg.teams.some((t) => t.runners.some((r, i) => i > 0 && r.runnerId === runnerId)) && !this.sim.engine.hasStarted(runnerId);
  }

  board(): QualifierBoard | null {
    return null;
  }

  gapOf(teamId: string): number {
    if (!this.lastGap.has(teamId)) this.standings();
    return this.lastGap.get(teamId) ?? 0;
  }
}

// ---------------------------------------------------------------- 一斉スタート（個人の順位表）

function individualStandings(runners: readonly LegRunner[], table: GapTable, rankedTeams: ReadonlySet<string> | null): LiveStanding[] {
  const sorted = [...runners].sort((a, b) => {
    const af = a.finishT !== null;
    const bf = b.finishT !== null;
    if (af !== bf) return af ? -1 : 1;
    if (af) return a.finishT! - b.finishT!;
    return b.dist - a.dist;
  });
  const leaderFinish = sorted.find((r) => r.finishT !== null)?.finishT ?? null;
  return sorted.map((r, i) => {
    const finished = r.finishT !== null;
    const now = finished ? r.finishT! : r.lastT - r.startT;
    return {
      rank: i + 1,
      officialRank: i + 1,
      teamId: r.p.teamId,
      runnerId: r.p.runnerId,
      runnerName: r.p.name,
      sectionNo: null,
      posKm: r.dist / 1000,
      gapS: finished ? r.finishT! - (leaderFinish ?? r.finishT!) : table.gap(r.dist, now),
      paceSPerKm: !finished && r.v > 0 ? 1000 / r.v : null,
      finished,
      ranked: rankedTeams ? rankedTeams.has(r.p.teamId) : true,
      kuriage: false,
      directivesLeft: 0,
      directivesMax: 0,
      activeDirective: null,
      braking: !finished && r.braking,
    };
  });
}

function recordRunners(runners: readonly LegRunner[], table: GapTable, lastIdx: Map<string, number>): void {
  for (const r of runners) {
    const idx = Math.floor(r.dist / STEP_M);
    const prev = lastIdx.get(r.key) ?? -1;
    if (idx > prev) {
      table.record(prev + 1, idx, r.finishT ?? r.lastT - r.startT);
      lastIdx.set(r.key, idx);
    }
  }
}

export interface QualifierViewerOptions {
  title: string;
  clockStart: string | null;
  passingTeams: number;
}

/** 箱根駅伝予選会（ハーフの一斉スタート、途中の通過順位の速報つき） */
export class QualifierViewer implements RaceViewer {
  readonly kind = 'qualifier' as const;
  readonly dayLabel = '';
  readonly course: ViewCourse;
  private readonly table = new GapTable();
  private readonly lastIdx = new Map<string, number>();

  constructor(
    readonly sim: HakoneQualifierSim,
    private readonly o: QualifierViewerOptions,
  ) {
    this.course = buildViewCourse([sim.course], [null]);
  }

  get title() {
    return this.o.title;
  }
  get clockStart() {
    return this.o.clockStart;
  }
  get borderRank() {
    return this.o.passingTeams;
  }
  get weather() {
    return this.sim.weather;
  }
  get t() {
    return this.sim.sim.engine.t;
  }
  get done() {
    return this.sim.done;
  }

  private allRunners(): LegRunner[] {
    return [...this.sim.sim.engine.active, ...this.sim.sim.engine.finished];
  }

  private cursor = 0;

  advance(seconds: number): RaceEvent[] {
    const events = this.sim.sim.engine.events;
    for (let i = 0; i < seconds && !this.sim.done; i++) {
      this.sim.step();
      recordRunners(this.allRunners(), this.table, this.lastIdx);
    }
    const out = events.slice(this.cursor);
    this.cursor = events.length;
    return out;
  }

  skipToEnd(): RaceEvent[] {
    return this.advance(Number.MAX_SAFE_INTEGER);
  }

  standings(): LiveStanding[] {
    return individualStandings(this.allRunners(), this.table, null);
  }

  command(runnerId: string, kind: RunnerCommand): boolean {
    return this.sim.sim.engine.command(runnerId, kind);
  }

  controlState(runnerId: string): ControlState | null {
    return this.sim.sim.engine.controlState(runnerId);
  }

  /** 一斉スタートなので、みんなはじめから走っている */
  runsLater(): boolean {
    return false;
  }

  directive(): boolean {
    return false;
  }

  board(): QualifierBoard | null {
    if (this.sim.done) {
      const res = this.sim.runToEnd();
      return { label: '結果', rows: res.teams.map((t) => ({ teamId: t.teamId, totalS: t.totalS, rank: t.rank })), borderRank: res.passingTeams };
    }
    const last = this.sim.liveSplits[this.sim.liveSplits.length - 1];
    if (!last) return null;
    return {
      label: `${last.atKm}km 通過`,
      rows: last.teamIds.map((teamId, i) => ({ teamId, totalS: last.totals[i] ?? null, rank: i + 1 })),
      borderRank: this.o.passingTeams,
    };
  }

  gapOf(): number {
    return 0;
  }
}

/** 全日本の関東地区選考会（10000m を組ごとに。チーム順位はそれまでの組の合計） */
export class HeatsViewer implements RaceViewer {
  readonly kind = 'heats' as const;
  readonly course: ViewCourse;
  private table = new GapTable();
  private lastIdx = new Map<string, number>();
  private heatOfTable = 0;
  private cursorSim: unknown = null;
  private cursor = 0;

  constructor(
    readonly sim: HeatSelectionSim,
    private readonly o: QualifierViewerOptions,
  ) {
    this.course = buildViewCourse([sim.course], [null]);
  }

  get title() {
    return this.o.title;
  }
  get dayLabel() {
    return this.sim.heatLabels[Math.min(this.sim.heatIndex, this.sim.heatLabels.length - 1)];
  }
  get clockStart() {
    return this.o.clockStart;
  }
  get borderRank() {
    return this.o.passingTeams;
  }
  get weather() {
    return this.sim.weather;
  }
  get t() {
    return this.sim.current?.engine.t ?? 0;
  }
  get done() {
    return this.sim.done;
  }

  private resetIfNewHeat(): void {
    if (this.heatOfTable !== this.sim.heatIndex) {
      this.table = new GapTable();
      this.lastIdx = new Map();
      this.heatOfTable = this.sim.heatIndex;
    }
  }

  advance(seconds: number): RaceEvent[] {
    const out: RaceEvent[] = [];
    for (let i = 0; i < seconds && !this.sim.done; i++) {
      const cur = this.sim.current!;
      if (this.cursorSim !== cur) {
        this.cursorSim = cur;
        this.cursor = 0;
      }
      this.sim.step();
      out.push(...cur.engine.events.slice(this.cursor));
      this.cursor = cur.engine.events.length;
      if (cur.done) break; // 組の切り替わりで一度止める（画面で次の組の案内を出せるように）
      this.resetIfNewHeat();
      recordRunners([...cur.engine.active, ...cur.engine.finished], this.table, this.lastIdx);
    }
    this.resetIfNewHeat();
    return out;
  }

  skipToEnd(): RaceEvent[] {
    const out: RaceEvent[] = [];
    while (!this.sim.done) out.push(...this.advance(Number.MAX_SAFE_INTEGER));
    return out;
  }

  standings(): LiveStanding[] {
    const cur = this.sim.current;
    if (!cur) {
      const last = this.sim.finishedHeats[this.sim.finishedHeats.length - 1];
      return (last?.results ?? []).map((r, i) => ({
        rank: i + 1,
        officialRank: i + 1,
        teamId: r.teamId,
        runnerId: r.runnerId,
        runnerName: r.name,
        sectionNo: null,
        posKm: this.course.totalKm,
        gapS: r.timeS - last.results[0].timeS,
        paceSPerKm: null,
        finished: true,
        ranked: true,
        kuriage: false,
        directivesLeft: 0,
        directivesMax: 0,
        activeDirective: null,
        braking: false,
      }));
    }
    return individualStandings([...cur.engine.active, ...cur.engine.finished], this.table, null);
  }

  command(runnerId: string, kind: RunnerCommand): boolean {
    return this.sim.current?.engine.command(runnerId, kind) ?? false;
  }

  controlState(runnerId: string): ControlState | null {
    return this.sim.current?.engine.controlState(runnerId) ?? null;
  }

  /** あとの組に自分の選手がいる */
  runsLater(runnerId: string): boolean {
    if (this.done) return false;
    const now = this.sim.heatIndex;
    return this.sim.input.teams.some((t) => t.heats.some((h, i) => i > now && h.some((p) => p.runnerId === runnerId)));
  }

  directive(): boolean {
    return false;
  }

  board(): QualifierBoard | null {
    const n = this.sim.finishedHeats.length;
    if (n === 0) return null;
    const rows: QualifierTeamResult[] = this.sim.done ? this.sim.result().teams : this.sim.standingsSoFar();
    return {
      label: this.sim.done ? '結果' : `${this.sim.heatLabels[n - 1]}終了時点`,
      rows: rows.map((t) => ({ teamId: t.teamId, totalS: t.totalS, rank: t.rank })),
      borderRank: this.o.passingTeams,
    };
  }

  gapOf(): number {
    return 0;
  }
}
