/**
 * 監督モード（docs/spec.md 6-3）。架空の大学の監督として、部員を3つのグループに分けて練習させ、
 * 記録会に出し、登録メンバーとオーダーを決めて三大駅伝・予選会を戦う。
 *
 * 状態は ManagerState（セーブにそのまま入る）。このクラスはそれを書きかえる操作をまとめたもの。
 * 乱数は state.rngState から続けて使う。大会は育成モードと同じ RaceSession を使う。
 */
import { BALANCE } from '../balance';
import { clampStat, overallOf } from '../runner/ability';
import { flatTime } from '../runner/performance';
import { Rng } from '../rng';
import { RaceSession, type RaceChoice } from '../race/session';
import { initialHakoneStandings, resolveRuleSet } from '../race/rules';
import { buildRosters, SELECT_TEAM_ID, type WorldData } from '../race/season';
import { isAvailable } from '../race/order';
import { generateRoster, type University } from '../teams/generate';
import { halfOfDateRule, meetsAt, turnDate, turnInYearOf } from '../success/calendar';
import { EVENT_KM, EVENT_LABELS, updatePb } from '../success/meet';
import { runSelection } from '../success/selection';
import type { EventId, MeetData } from '../types/data';
import type { TurnDate } from '../types/success';
import type { Ability, Runner } from '../types/runner';
import { ABILITY_KEYS, GROWTH_TYPES } from '../types/runner';
import { EXP_KINDS, TRAINING_LABELS, type TrainingId } from '../types/success';
import { GROUP_IDS, GROUP_LABELS, MANAGER_VERSION, type GroupId, type ManagedRunner, type ManagerRaceResult, type ManagerState } from '../types/manager';

const M = BALANCE.manager;
const S = BALANCE.success;

export interface ManagerData {
  world: WorldData;
  meets: readonly MeetData[];
}

/** 画面に出す「何がどれだけ変わったか」 */
export interface ManagerChange {
  text: string;
  good?: boolean;
}

export interface GroupSummary {
  group: GroupId;
  label: string;
  training: TrainingId;
  count: number;
  injured: number;
  /** 体力の平均 */
  stamina: number;
  /** この練習での体力の増減 */
  staminaDelta: number;
  /** 怪我の危険（体力の平均から。%） */
  injuryPct: number;
}

export interface ManagerMeetOption {
  key: string;
  name: string;
  event: EventId;
  label: string;
}

export interface ManagerMeetRow {
  runnerId: string;
  name: string;
  grade: number;
  timeS: number;
  pb: boolean;
}

export interface ManagerRaceInfo {
  choice: RaceChoice;
  name: string;
  /** team = 出場 / none = 大学が出られない（理由は notEntered） */
  participation: 'team' | 'none';
  notEntered?: { reason: string; seeded: boolean };
  /** 登録メンバー（出場するとき） */
  entry: string[];
  slots: number;
  myTeamId: string;
}

const TEAM_RACES: RaceChoice[] = ['zennihon-kanto-selection', 'izumo', 'hakone-qualifier', 'zennihon', 'hakone'];

export class ManagerGame {
  private rng: Rng;
  private raceSession: RaceSession | null = null;
  private raceInfo: ManagerRaceInfo | null = null;

  private constructor(
    public readonly state: ManagerState,
    private readonly data: ManagerData,
  ) {
    this.rng = new Rng(state.rngState);
  }

  static create(data: ManagerData, opts: { universityId: string; startYear: number; seed: string; years: number | null }): ManagerGame {
    const w = data.world;
    const univ = w.universities.find((u) => u.id === opts.universityId);
    if (!univ) throw new Error(`unknown university ${opts.universityId}`);
    const rng = Rng.fromSeed(`${opts.seed}:manager`);
    const roster = generateRoster(univ, `${opts.seed}:mteam`, w.names, w.specials, M.rosterSize).map((r) => withGrowth(r, opts.seed));
    const initial = initialHakoneStandings(w.universities);
    const state: ManagerState = {
      version: MANAGER_VERSION,
      seed: opts.seed,
      rngState: rng.state,
      startYear: opts.startYear,
      universityId: univ.id,
      years: opts.years,
      turn: 0,
      members: roster.map((r) => ({ runner: r, group: 'C', stamina: S.staminaMax, bank: {} })),
      plan: { A: 'pace', B: 'jog', C: 'jog' },
      season: { hakoneStandings: initial, zennihonStandings: initial },
      results: [],
      raceDoneTurn: -1,
      meetDoneTurn: -1,
      finished: false,
      log: [],
    };
    const g = new ManagerGame(state, data);
    g.autoGroups();
    return g;
  }

  static load(data: ManagerData, state: ManagerState): ManagerGame {
    return new ManagerGame(state, data);
  }

  private save(): void {
    this.state.rngState = this.rng.state;
  }

  get date(): TurnDate {
    return turnDate(this.state.turn, this.state.startYear);
  }

  get university(): University {
    return this.data.world.universities.find((u) => u.id === this.state.universityId)!;
  }

  /** 残りの年（終わりなしなら null） */
  get yearsLeft(): number | null {
    return this.state.years === null ? null : this.state.years - this.date.year + 1;
  }

  // ---------------------------------------------------------------- 部員・グループ

  /** 部員（グループ順、同じグループは強い順） */
  roster(): ManagedRunner[] {
    const order = { A: 0, B: 1, C: 2 };
    return [...this.state.members].sort((a, b) => order[a.group] - order[b.group] || overallOf(b.runner.ability) - overallOf(a.runner.ability));
  }

  /** 強い順に A・B・C に分けなおす */
  autoGroups(): void {
    const sorted = [...this.state.members].sort((a, b) => overallOf(b.runner.ability) - overallOf(a.runner.ability));
    sorted.forEach((m, i) => (m.group = i < M.groupA ? 'A' : i < M.groupA + M.groupB ? 'B' : 'C'));
  }

  setGroup(runnerId: string, group: GroupId): void {
    const m = this.state.members.find((x) => x.runner.id === runnerId);
    if (m) m.group = group;
  }

  setPlan(group: GroupId, training: TrainingId): void {
    this.state.plan[group] = training;
  }

  private injuryPctFor(training: TrainingId, stamina: number): number {
    if (training === 'rest') return 0;
    const staminaMul = 1 + Math.max(0, S.injuryStaminaLine - stamina) * S.injuryPerStamina;
    return S.injuryBase * S.trainings[training].injury * staminaMul;
  }

  groups(): GroupSummary[] {
    return GROUP_IDS.map((g) => {
      const ms = this.state.members.filter((m) => m.group === g);
      const healthy = ms.filter((m) => isAvailable(m.runner));
      const stamina = healthy.length ? healthy.reduce((s, m) => s + m.stamina, 0) / healthy.length : 0;
      const t = this.state.plan[g];
      return {
        group: g,
        label: GROUP_LABELS[g],
        training: t,
        count: ms.length,
        injured: ms.length - healthy.length,
        stamina: Math.round(stamina),
        staminaDelta: S.trainings[t].stamina,
        injuryPct: Math.round(this.injuryPctFor(t, stamina) * 10) / 10,
      };
    });
  }

  // ---------------------------------------------------------------- 記録会

  /** このターンに出られる記録会（大会のターン・もう出たターンは無し） */
  meetOptions(): ManagerMeetOption[] {
    if (this.state.meetDoneTurn === this.state.turn || this.raceChoice()) return [];
    return meetsAt(this.data.meets, this.date).flatMap(({ meet, index }) =>
      meet.events.map((ev) => ({ key: `${meet.id}:${index}:${ev}`, name: meet.names.short, event: ev, label: `${meet.names.short} ${EVENT_LABELS[ev]}` })),
    );
  }

  /** そのグループ（怪我人のぞく）を記録会に出す。出た選手はこのターンの練習のかわり */
  runMeet(key: string, group: GroupId): ManagerMeetRow[] {
    const opt = this.meetOptions().find((o) => o.key === key);
    if (!opt) throw new Error('この記録会には出られません');
    const km = EVENT_KM[opt.event];
    const rows: ManagerMeetRow[] = [];
    for (const m of this.state.members) {
      if (m.group !== group || !isAvailable(m.runner)) continue;
      const r = m.runner;
      const tired = m.stamina < M.tiredLine ? 0.01 : 0;
      const timeS = flatTime(r.ability, km) * (1 + this.rng.normal(0, M.meetSd) - r.condition * M.meetCondition + tired);
      const before = r.pb[opt.event];
      r.pb = updatePb(r.pb, opt.event, timeS);
      m.stamina = Math.max(0, m.stamina - M.meetStamina);
      rows.push({ runnerId: r.id, name: r.name, grade: r.grade, timeS: Math.round(timeS * 100) / 100, pb: before === undefined || timeS < before });
    }
    rows.sort((a, b) => a.timeS - b.timeS);
    this.state.meetDoneTurn = this.state.turn;
    this.state.meetGroup = group;
    const pbs = rows.filter((r) => r.pb).length;
    this.log(`${opt.label}に${GROUP_LABELS[group]}グループ${rows.length}人が出場。自己ベスト${pbs}人`, pbs > 0);
    this.save();
    return rows;
  }

  // ---------------------------------------------------------------- 大会

  raceChoice(): RaceChoice | null {
    return this.raceChoiceAt(this.state.turn);
  }

  /** 次の大会（このターンを含む）。何ターン先か */
  nextRace(): { choice: RaceChoice; name: string; turnsAway: number } | null {
    for (let i = 0; i < S.turnsPerYear; i++) {
      const c = this.raceChoiceAt(this.state.turn + i);
      if (c && !(i === 0 && this.raceDone)) return { choice: c, name: this.raceNameOf(c), turnsAway: i };
    }
    return null;
  }

  private raceChoiceAt(turn: number): RaceChoice | null {
    const w = this.data.world;
    const d = turnDate(turn, this.state.startYear);
    const rule = {
      'zennihon-kanto-selection': w.zennihonKantoSelection.dateRule,
      izumo: w.izumo.dateRule,
      'hakone-qualifier': w.hakoneQualifier.dateRule,
      zennihon: w.zennihon.dateRule,
      hakone: w.hakone.dateRule,
    } as const;
    return TEAM_RACES.find((c) => turnInYearOf(rule[c].month, halfOfDateRule(rule[c])) === d.turnInYear) ?? null;
  }

  /** この大会は済んだか */
  get raceDone(): boolean {
    return this.state.raceDoneTurn === this.state.turn;
  }

  raceNameOf(choice: RaceChoice): string {
    const w = this.data.world;
    switch (choice) {
      case 'hakone':
        return w.hakone.names.short;
      case 'izumo':
        return w.izumo.names.short;
      case 'zennihon':
        return w.zennihon.names.short;
      case 'hakone-qualifier':
        return w.hakoneQualifier.names.short;
      case 'zennihon-kanto-selection':
        return w.zennihonKantoSelection.names.short;
    }
  }

  /** 登録メンバーの距離（区間の平均）と人数 */
  entrySpec(choice: RaceChoice): { km: number; slots: number } {
    const w = this.data.world;
    if (choice === 'hakone-qualifier') return { km: 21.0975, slots: w.hakoneQualifier.format.maxStartersPerTeam };
    if (choice === 'zennihon-kanto-selection') return { km: 10, slots: w.zennihonKantoSelection.format.maxStartersPerTeam };
    const race = choice === 'hakone' ? w.hakone : choice === 'zennihon' ? w.zennihon : w.izumo;
    const year = this.date.season;
    const rs = resolveRuleSet(race.ruleSets, year - race.editionRule.baseYear + race.editionRule.baseEdition);
    const km = race.sections.reduce((s, x) => s + x.distanceKm, 0) / race.sections.length;
    return { km, slots: rs.entry.teamEntryMax };
  }

  /** 登録メンバーのおすすめ（その距離の予想タイム順。怪我人はのぞく） */
  autoEntry(choice: RaceChoice): string[] {
    const spec = this.entrySpec(choice);
    return runSelection(
      this.state.members.map((m) => m.runner),
      spec.km,
      spec.slots,
      50,
    )
      .filter((r) => r.selected)
      .map((r) => r.runnerId);
  }

  /**
   * 大会の準備：登録メンバー（entry）で出場校を決め、セッションを作る。重いので画面は読み込み中を出す。
   * entry を省くとおすすめ。同じターンでもう一度呼ぶと同じものを返す（entry が変わったら作り直す）
   */
  prepareRace(entry?: readonly string[]): { session: RaceSession; info: ManagerRaceInfo } | null {
    const choice = this.raceChoice();
    if (!choice || this.raceDone) return null;
    const st = this.state;
    const spec = this.entrySpec(choice);
    const ids = (entry ?? this.autoEntry(choice)).filter((id) => {
      const m = st.members.find((x) => x.runner.id === id);
      return m && isAvailable(m.runner);
    });
    if (this.raceSession && this.raceInfo && sameIds(this.raceInfo.entry, ids)) return { session: this.raceSession, info: this.raceInfo };
    const w = this.data.world;
    const d = this.date;
    const rosters = buildRosters(w, `${st.seed}:y${d.year}`);
    const own = st.members.map((m) => m.runner);
    rosters.set(st.universityId, own.filter((r) => ids.includes(r.id)));
    const session = new RaceSession({
      world: w,
      choice,
      season: d.season,
      seed: `${st.seed}:mrace:${st.turn}`,
      overrides: {
        rosters,
        hakoneStandings: st.season.hakoneStandings,
        zennihonStandings: st.season.zennihonStandings,
        zksPassed: st.season.zksPassed,
        hakoneQualifier: st.season.hakoneQualifier,
        myTeamId: st.universityId,
      },
    });
    session.prepare();
    const inField = session.teams().some((t) => t.teamId === st.universityId);
    session.setMyTeam(inField ? st.universityId : null);
    const info: ManagerRaceInfo = {
      choice,
      name: this.raceNameOf(choice),
      participation: inField ? 'team' : 'none',
      entry: ids,
      slots: spec.slots,
      myTeamId: st.universityId,
    };
    if (!inField) info.notEntered = this.notEnteredReason(choice);
    this.raceSession = session;
    this.raceInfo = info;
    return { session, info };
  }

  get currentRace(): ManagerRaceInfo | null {
    return this.raceInfo;
  }

  private notEnteredReason(choice: RaceChoice): { reason: string; seeded: boolean } {
    const uni = this.university.name;
    const hakone = this.raceNameOf('hakone');
    switch (choice) {
      case 'hakone-qualifier':
        return { reason: `${uni}は前回の${hakone}でシード権を取っているので、${this.raceNameOf(choice)}は走りません`, seeded: true };
      case 'zennihon-kanto-selection':
        return { reason: `${uni}は前回の${this.raceNameOf('zennihon')}でシード権を取っているので、${this.raceNameOf(choice)}は走りません`, seeded: true };
      case 'hakone':
        return { reason: `${uni}は${this.raceNameOf('hakone-qualifier')}で敗退し、${hakone}の出場権を逃しました`, seeded: false };
      case 'zennihon':
        return { reason: `${uni}は${this.raceNameOf('zennihon-kanto-selection')}を通過できず、${this.raceNameOf('zennihon')}の出場権を逃しました`, seeded: false };
      case 'izumo':
        return { reason: `${this.raceNameOf('izumo')}は前回の${hakone}のシード校が出る大会です。${uni}は出場権がありません`, seeded: false };
    }
  }

  /** 大会が終わったあと：結果を読み、出場校の情報・選手の持ちタイムを更新する */
  finishRace(): ManagerRaceResult {
    const st = this.state;
    if (!this.raceSession || !this.raceInfo) this.prepareRace();
    const session = this.raceSession;
    const info = this.raceInfo;
    if (!session || !info) throw new Error('no race');
    if (!session.finished) {
      let v = session.currentViewer ?? session.start();
      for (;;) {
        v.skipToEnd();
        const next = session.nextDay();
        if (!next) break;
        v = next;
      }
    }
    const result: ManagerRaceResult = { turn: st.turn, year: this.date.year, choice: info.choice, name: info.name, entered: info.participation === 'team', rank: null, highlights: [] };
    const mine = new Map(st.members.map((m) => [m.runner.id, m]));
    const ek = session.ekidenResult();
    const qr = session.qualifierResult();
    if (ek) {
      const order = ek.overall.filter((t) => t.teamId !== SELECT_TEAM_ID && t.rank !== null).map((t) => t.teamId);
      if (info.choice === 'hakone') st.season.hakoneStandings = mergeStandings(order, st.season.hakoneStandings);
      if (info.choice === 'zennihon') st.season.zennihonStandings = mergeStandings(order, st.season.zennihonStandings);
      result.rank = ek.overall.find((t) => t.teamId === st.universityId)?.rank ?? null;
      for (const sec of ek.days.flatMap((x) => x.sections)) {
        const m = mine.get(sec.runnerId);
        if (!m) continue;
        m.stamina = Math.max(0, m.stamina - M.meetStamina);
        if (sec.rank === 1) result.highlights.push(`${sec.sectionNo}区 区間賞 ${m.runner.name}`);
        if (sec.isSectionRecord) result.highlights.push(`${sec.sectionNo}区 区間新 ${m.runner.name}`);
      }
    }
    if (qr) {
      const passed = qr.teams.filter((t) => t.passed).map((t) => t.teamId);
      if (info.choice === 'hakone-qualifier') {
        st.season.hakoneQualifier = {
          passed,
          individuals: qr.individuals.map((r) => ({ runnerId: r.runnerId, teamId: r.teamId, name: r.name, timeS: r.timeS, place: r.place })),
        };
      } else st.season.zksPassed = passed;
      const t = qr.teams.find((x) => x.teamId === st.universityId);
      result.rank = t?.rank ?? null;
      result.passed = t?.passed;
      const ev: EventId = info.choice === 'hakone-qualifier' ? 'half' : 'm10000';
      for (const row of qr.individuals) {
        const m = mine.get(row.runnerId);
        if (!m) continue;
        m.runner.pb = updatePb(m.runner.pb, ev, row.timeS);
        m.stamina = Math.max(0, m.stamina - M.meetStamina);
        if (row.place === 1) result.highlights.push(`個人1位 ${m.runner.name}`);
      }
    }
    if (info.participation === 'team') {
      const rankText = result.passed !== undefined ? `${result.rank ?? '-'}位で${result.passed ? '通過！' : '敗退'}` : `総合${result.rank ?? '-'}位`;
      this.log(`${info.name} ${rankText}`, result.passed ?? (result.rank !== null && result.rank <= 10));
    } else this.log(`${info.name}：出場なし`);
    st.results.push(result);
    st.raceDoneTurn = st.turn;
    this.raceSession = null;
    this.raceInfo = null;
    this.save();
    return result;
  }

  // ---------------------------------------------------------------- ターンを進める

  /**
   * 練習してターンを進める。大会のターンで、まだ大会を済ませていなければ自動で走らせる。
   * 記録会に出たグループは、このターンは練習しない
   */
  advance(): { changes: ManagerChange[]; newYear: boolean; finished: boolean } {
    const st = this.state;
    if (st.finished) return { changes: [], newYear: false, finished: true };
    const changes: ManagerChange[] = [];
    if (this.raceChoice() && !this.raceDone) {
      const r = this.finishRace();
      changes.push({ text: r.entered ? `${r.name}：${r.passed !== undefined ? (r.passed ? '通過' : '敗退') : `${r.rank ?? '-'}位`}` : `${r.name}：出場なし` });
    }
    const meetGroup = st.meetDoneTurn === st.turn ? st.meetGroup : undefined;
    const raced = this.raceChoice() !== null;
    const ups: string[] = [];
    const hurt: string[] = [];
    for (const m of st.members) {
      const r = m.runner;
      if (r.injury && r.injury.weeksLeft > 0) {
        r.injury.weeksLeft--;
        if (r.injury.weeksLeft <= 0) delete r.injury;
        m.stamina = Math.min(S.staminaMax, m.stamina + M.restRecover);
        continue;
      }
      // 大会の週と、記録会に出たグループは練習しない（少し回復）
      if (raced || m.group === meetGroup) {
        m.stamina = Math.min(S.staminaMax, m.stamina + M.restRecover);
        continue;
      }
      const t = st.plan[m.group];
      if (this.rng.chance(this.injuryPctFor(t, m.stamina) / 100)) {
        const heavy = this.rng.chance(S.injuryHeavyChance);
        const [lo, hi] = heavy ? S.injuryHeavyTurns : S.injuryLightTurns;
        r.injury = { weeksLeft: this.rng.int(lo, hi), severity: heavy ? 'heavy' : 'light' };
        hurt.push(r.name);
      }
      const def = S.trainings[t];
      const mul =
        M.expToAbility *
        (S.growthExpMul[r.growth ?? 'normal'][r.grade - 1] ?? 1) *
        (S.conditionTrainMul[r.condition] ?? 1) *
        (m.stamina < M.tiredLine ? 0.5 : 1) *
        (r.injury ? 0.5 : 1) *
        (1 + this.rng.float(-M.gainSpread, M.gainSpread));
      let up = false;
      for (const k of ABILITY_KEYS) {
        const w = S.abilityExp[k] ?? {};
        let exp = 0;
        for (const e of EXP_KINDS) exp += (def.exp[e] ?? 0) * (w[e] ?? 0);
        if (exp <= 0) continue;
        // 高い能力ほど伸びにくい
        const v = r.ability[k];
        const top = 1 + Math.max(0, v - M.topFrom) / M.topWidth;
        const hard = (1 + Math.max(0, v - M.hardFrom) / M.hardWidth) * top * top;
        const bank = (m.bank[k] ?? 0) + (exp * mul) / hard;
        const whole = Math.floor(bank);
        m.bank[k] = bank - whole;
        if (whole > 0) {
          r.ability = { ...r.ability, [k]: clampStat(v + whole) } as Ability;
          if (k === 'speed' || k === 'stamina') up = true;
        }
      }
      if (up) ups.push(r.name);
      m.stamina = Math.max(0, Math.min(S.staminaMax, m.stamina + def.stamina));
      // 調子の波
      if (t === 'rest' && this.rng.chance(S.conditionUpChanceRest)) r.condition = Math.min(2, r.condition + 1) as Runner['condition'];
      else if (m.stamina < S.tiredLine && this.rng.chance(S.conditionDownChanceTired)) r.condition = Math.max(-2, r.condition - 1) as Runner['condition'];
      else if (this.rng.chance(S.conditionDriftChance)) r.condition = Math.max(-2, Math.min(2, r.condition + (this.rng.chance(0.5) ? 1 : -1))) as Runner['condition'];
    }
    if (ups.length) changes.push({ text: `スピード・スタミナが伸びた：${listNames(ups)}`, good: true });
    if (hurt.length) {
      changes.push({ text: `怪我：${listNames(hurt)}` });
      this.log(`怪我：${listNames(hurt)}`);
    }
    st.turn++;
    this.raceSession = null;
    this.raceInfo = null;
    let newYear = false;
    if (st.years !== null && st.turn >= st.years * S.turnsPerYear) st.finished = true;
    else if (st.turn % S.turnsPerYear === 0) {
      newYear = true;
      this.newYear(changes);
    }
    this.save();
    return { changes, newYear, finished: st.finished };
  }

  private newYear(out: ManagerChange[]): void {
    const st = this.state;
    const year = this.date.year;
    const univ = this.university;
    const graduates = st.members.filter((m) => m.runner.grade >= 4);
    st.members = st.members.filter((m) => m.runner.grade < 4);
    for (const m of st.members) m.runner = { ...m.runner, grade: (m.runner.grade + 1) as Runner['grade'] };
    const fresh = generateRoster(univ, `${st.seed}:mfresh:${year}`, this.data.world.names, this.data.world.specials, M.freshmenPerYear * 4)
      .filter((r) => r.grade === 1)
      .slice(0, M.freshmenPerYear)
      .map((r, i) => withGrowth({ ...r, id: `${univ.id}-m${year}-${i + 1}` }, st.seed));
    // 同じ名前の部員がいたら、新入生のほうの名前を変えずに ID だけで区別する（名前の重なりはまれ）
    st.members.push(...fresh.map((r) => ({ runner: r, group: 'C' as GroupId, stamina: S.staminaMax, bank: {} })));
    st.season.zksPassed = undefined;
    st.season.hakoneQualifier = undefined;
    out.push({ text: `${year}年目の春。${graduates.length}人が卒業し、${fresh.length}人の新入生が入部した`, good: true });
    this.log(`${year}年目：卒業${graduates.length}人・新入生${fresh.length}人`);
  }

  private log(text: string, good?: boolean): void {
    this.state.log.push({ turn: this.state.turn, text, good });
    if (this.state.log.length > 200) this.state.log.splice(0, this.state.log.length - 200);
  }

  /** 練習の名前 */
  static trainingLabel(t: TrainingId): string {
    return TRAINING_LABELS[t];
  }
}

function withGrowth(r: Runner, seed: string): Runner {
  if (r.growth) return r;
  const growth = Rng.fromSeed(`${seed}:mgrowth:${r.id}`).weighted(GROWTH_TYPES, (g) => S.growthWeights[g]);
  return { ...r, growth };
}

function mergeStandings(order: readonly string[], prev: readonly string[]): string[] {
  const set = new Set(order);
  return [...order, ...prev.filter((id) => !set.has(id))];
}

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((x) => b.includes(x));
}

function listNames(names: string[]): string {
  return names.length > 4 ? `${names.slice(0, 4).join('、')} ほか${names.length - 4}人` : names.join('、');
}
