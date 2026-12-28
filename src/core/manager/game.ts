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
import { RaceSession, worldRaceOf, type RaceChoice } from '../race/session';
import { initialHakoneStandings, resolveRuleSet } from '../race/rules';
import { buildRosters, SELECT_TEAM_ID, selectionNamesFor, type WorldData } from '../race/season';
import { isIntl, takeWithIntlMax } from '../race/international';
import { isAvailable } from '../race/order';
import { estimatePbs, generateAbility, generateInternational, generateName, generateRoster, type University } from '../teams/generate';
import { halfOfDateRule, isCampTurn, meetsAt, turnDate, turnInYearOf } from '../success/calendar';
import { EVENT_KM, EVENT_LABELS, updatePb } from '../success/meet';
import { runSelection } from '../success/selection';
import type { EventId, MeetData } from '../types/data';
import type { CampDef, TurnDate } from '../types/success';
import type { Ability, Runner } from '../types/runner';
import { ABILITY_KEYS, GROWTH_TYPES } from '../types/runner';
import { EXP_KINDS, TRAINING_LABELS, type TrainingId } from '../types/success';
import {
  GROUP_IDS,
  GROUP_LABELS,
  MANAGER_VERSION,
  type GroupId,
  type ManagedRunner,
  type ManagerGoal,
  type ManagerRaceResult,
  type ManagerState,
  type ScoutCandidate,
  type TalkEffect,
  type TalkEventDef,
  type TalkKind,
  type YearReview,
} from '../types/manager';

const M = BALANCE.manager;
const S = BALANCE.success;

export interface ManagerData {
  world: WorldData;
  meets: readonly MeetData[];
  /** 夏合宿の合宿地（育成モードと同じデータ） */
  camps: readonly CampDef[];
  /** 部員の相談イベント */
  talks: readonly TalkEventDef[];
}

/** 声かけの選択肢（画面用） */
export interface TalkOption {
  kind: TalkKind;
  label: string;
  note: string;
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

const TEAM_RACES: Exclude<RaceChoice, 'newyear' | 'world-student' | 'world-champs' | 'online-solo'>[] = ['zennihon-kanto-selection', 'izumo', 'hakone-qualifier', 'zennihon', 'hakone'];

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
      members: roster.map((r) => ({ runner: r, group: 'C', stamina: S.staminaMax, bank: {}, trust: M.trustStart })),
      plan: { A: 'pace', B: 'jog', C: 'jog' },
      season: { hakoneStandings: initial, zennihonStandings: initial },
      results: [],
      raceDoneTurn: -1,
      meetDoneTurn: -1,
      finished: false,
      log: [],
      reputation: univ.strength,
      budget: M.budgetBase + M.budgetPerRep * univ.strength,
      goal: { kind: 'qualify', text: '' },
      camp: null,
      scouts: [],
      recruits: [],
      reviews: [],
      pendingReview: null,
      talked: { turn: -1, ids: [] },
      consult: null,
    };
    const g = new ManagerGame(state, data);
    g.autoGroups();
    state.goal = g.makeGoal();
    return g;
  }

  static load(data: ManagerData, state: ManagerState): ManagerGame {
    // 4-4a のセーブ（評判・予算などが無い）も続けられるように
    const univ = data.world.universities.find((u) => u.id === state.universityId);
    const rep = univ?.strength ?? 50;
    state.reputation ??= rep;
    state.budget ??= M.budgetBase + M.budgetPerRep * rep;
    state.camp ??= null;
    state.scouts ??= [];
    state.recruits ??= [];
    state.reviews ??= [];
    state.pendingReview ??= null;
    state.talked ??= { turn: -1, ids: [] };
    state.consult ??= null;
    for (const m of state.members) m.trust ??= M.trustStart;
    const g = new ManagerGame(state, data);
    state.goal ??= g.makeGoal();
    return g;
  }

  // ---------------------------------------------------------------- 評判・目標

  /** 評判の段階（表示用） */
  get reputationLabel(): string {
    const r = this.state.reputation;
    return r >= 85 ? '全国屈指の名門' : r >= 70 ? '強豪' : r >= 55 ? '有力校' : r >= 40 ? '中堅' : '無名';
  }

  /** 前年の箱根の順位（シード校でなければ null） */
  private hakoneSeedRank(): number | null {
    const w = this.data.world;
    const rs = resolveRuleSet(w.hakone.ruleSets, this.date.season - w.hakone.editionRule.baseYear + w.hakone.editionRule.baseEdition);
    const i = this.state.season.hakoneStandings.indexOf(this.state.universityId);
    return i >= 0 && i < rs.field.seeds ? i + 1 : null;
  }

  /** 年の目標を決める（前年の箱根の順位から。関東以外の大学は箱嶺に出られないので、前年の全日本の順位から） */
  private makeGoal(): ManagerGoal {
    if (!this.isKanto) {
      const i = this.state.season.zennihonStandings.indexOf(this.state.universityId);
      const zr = i >= 0 && i < 8 ? i + 1 : null;
      const z = this.raceNameOf('zennihon');
      if (zr === null) return { kind: 'qualify', text: `${this.raceNameOf('zennihon-kanto-selection')}を通過して${z}に出る` };
      if (zr > 5) return { kind: 'seed', text: `${z}でシード権（8位以内）を取る` };
      if (zr > 1) return { kind: 'top3', text: `${z}で3位以内` };
      return { kind: 'win', text: `${z}で総合優勝` };
    }
    const r = this.hakoneSeedRank();
    const h = this.raceNameOf('hakone');
    if (r === null) return { kind: 'qualify', text: `${this.raceNameOf('hakone-qualifier')}を通過する` };
    if (r > 5) return { kind: 'seed', text: `${h}でシード権（10位以内）を取る` };
    if (r > 1) return { kind: 'top3', text: `${h}で3位以内` };
    return { kind: 'win', text: `${h}で総合優勝` };
  }

  /** その年の結果で目標を達成したか */
  private goalAchieved(goal: ManagerGoal, results: readonly ManagerRaceResult[]): boolean {
    if (!this.isKanto) {
      const zn = results.find((r) => r.choice === 'zennihon');
      const zrank = zn?.entered ? zn.rank : null;
      if (goal.kind === 'qualify') return zrank !== null || results.some((r) => r.choice === 'zennihon-kanto-selection' && r.passed);
      return zrank !== null && zrank <= (goal.kind === 'seed' ? 8 : goal.kind === 'top3' ? 3 : 1);
    }
    const hakone = results.find((r) => r.choice === 'hakone');
    const rank = hakone?.entered ? hakone.rank : null;
    switch (goal.kind) {
      case 'qualify':
        return results.some((r) => r.choice === 'hakone-qualifier' && r.passed) || rank !== null;
      case 'seed':
        return rank !== null && rank <= 10;
      case 'top3':
        return rank !== null && rank <= 3;
      case 'win':
        return rank === 1;
    }
  }

  private addReputation(d: number): void {
    this.state.reputation = Math.max(0, Math.min(100, Math.round((this.state.reputation + d) * 10) / 10));
  }

  // ---------------------------------------------------------------- 声かけ・相談・信頼

  /** このターンにあと何人に声をかけられるか */
  get talksLeft(): number {
    const t = this.state.talked;
    return M.talksPerTurn - (t.turn === this.state.turn ? t.ids.length : 0);
  }

  canTalk(runnerId: string): boolean {
    const t = this.state.talked;
    return this.talksLeft > 0 && !(t.turn === this.state.turn && t.ids.includes(runnerId)) && this.state.members.some((m) => m.runner.id === runnerId);
  }

  private member(runnerId: string): ManagedRunner {
    const m = this.state.members.find((x) => x.runner.id === runnerId);
    if (!m) throw new Error(`unknown member ${runnerId}`);
    return m;
  }

  private pct(p: number): number {
    return Math.round(Math.max(0, Math.min(0.95, p)) * 100);
  }

  /** 声かけの選択肢と見込み */
  talkOptions(runnerId: string): TalkOption[] {
    const m = this.member(runnerId);
    const cheer = this.pct(M.talkCheerChance + M.talkChancePerTrust * m.trust);
    const hint = this.pct(M.talkHintChance + M.talkChancePerTrust * m.trust);
    return [
      { kind: 'cheer', label: '励ます', note: m.runner.condition >= 2 ? '調子は最高。信頼が少し上がる' : `調子が上がる見込み ${cheer}%・信頼+${M.talkCheerTrust}` },
      { kind: 'listen', label: '話を聞く', note: `信頼+${M.talkListenTrust}・体力+${M.talkListenStamina}` },
      { kind: 'hint', label: 'コツを教える', note: this.hintPool(m).length ? `特殊能力を覚える見込み ${hint}%` : '教えられるコツがない' },
    ];
  }

  private hintPool(m: ManagedRunner): string[] {
    return this.data.world.specials.filter((s) => s.color === 'blue' && !m.runner.specials.includes(s.id)).map((s) => s.id);
  }

  /** 声をかける（1ターンに talksPerTurn 人まで、1人1回） */
  talk(runnerId: string, kind: TalkKind): { text: string; good: boolean } {
    if (!this.canTalk(runnerId)) throw new Error('声をかけられません');
    const st = this.state;
    const m = this.member(runnerId);
    const r = m.runner;
    if (st.talked.turn !== st.turn) st.talked = { turn: st.turn, ids: [] };
    st.talked.ids.push(runnerId);
    let text: string;
    let good = true;
    if (kind === 'cheer') {
      this.addTrust(m, M.talkCheerTrust);
      if (r.condition < 2 && this.rng.chance(M.talkCheerChance + M.talkChancePerTrust * m.trust)) {
        r.condition = (r.condition + 1) as Runner['condition'];
        text = `${r.name}を励ました。調子が上がった！`;
      } else {
        text = `${r.name}を励ました。${r.condition >= 2 ? '気合い十分だ' : '調子は変わらなかった'}`;
        good = r.condition >= 2;
      }
    } else if (kind === 'listen') {
      this.addTrust(m, M.talkListenTrust);
      m.stamina = Math.min(S.staminaMax, m.stamina + M.talkListenStamina);
      text = `${r.name}の話をじっくり聞いた。信頼が深まった`;
    } else {
      this.addTrust(m, M.talkHintTrust);
      const pool = this.hintPool(m);
      if (pool.length && this.rng.chance(M.talkHintChance + M.talkChancePerTrust * m.trust)) {
        const id = this.rng.pick(pool);
        r.specials = [...r.specials, id];
        const name = this.data.world.specials.find((s) => s.id === id)?.name ?? id;
        text = `${r.name}にコツを教えた。「${name}」を覚えた！`;
        this.log(`${r.name}が「${name}」を覚えた`, true);
      } else {
        text = `${r.name}にコツを教えた。まだ身についていないようだ`;
        good = false;
      }
    }
    this.save();
    return { text, good };
  }

  private addTrust(m: ManagedRunner, d: number): void {
    m.trust = Math.max(0, Math.min(100, Math.round((m.trust + d) * 10) / 10));
  }

  /** このターンの相談（まだ答えていなければ） */
  get consult(): { def: TalkEventDef; member: ManagedRunner; text: string } | null {
    const c = this.state.consult;
    if (!c || c.turn !== this.state.turn) return null;
    const def = this.data.talks.find((x) => x.id === c.eventId);
    const member = this.state.members.find((x) => x.runner.id === c.runnerId);
    if (!def || !member) return null;
    return { def, member, text: def.text.replace(/\{name\}/g, member.runner.name) };
  }

  /** 相談の選択肢の成功の見込み（%）。必ず成功なら null */
  consultChance(choice: number): number | null {
    const c = this.consult;
    const ch = c?.def.choices[choice];
    if (!c || !ch || ch.chance === undefined) return null;
    return this.pct(ch.chance + M.consultChancePerTrust * (c.member.trust - M.trustStart));
  }

  /** 相談に答える */
  answerConsult(choice: number): { text: string; good: boolean } {
    const c = this.consult;
    const ch = c?.def.choices[choice];
    if (!c || !ch) throw new Error('相談はありません');
    const p = this.consultChance(choice);
    const ok = p === null || this.rng.chance(p / 100);
    const eff = ok || !ch.ng ? ch.ok : ch.ng;
    const text = this.applyTalk(c.member, eff);
    this.state.consult = null;
    this.log(text, ok);
    this.save();
    return { text, good: ok };
  }

  private applyTalk(m: ManagedRunner, e: TalkEffect): string {
    const r = m.runner;
    if (e.trust) this.addTrust(m, e.trust);
    if (e.condition) r.condition = Math.max(-2, Math.min(2, r.condition + e.condition)) as Runner['condition'];
    if (e.stamina) m.stamina = Math.max(0, Math.min(S.staminaMax, m.stamina + e.stamina));
    if (e.ability) {
      const a = { ...r.ability };
      for (const [k, v] of Object.entries(e.ability)) a[k as keyof Ability] = clampStat(a[k as keyof Ability] + (v ?? 0));
      r.ability = a;
    }
    if (e.injury && r.injury) {
      r.injury.weeksLeft -= e.injury;
      if (r.injury.weeksLeft <= 0) delete r.injury;
    }
    return e.text.replace(/\{name\}/g, r.name);
  }

  /** 次のターンの相談を決める（条件に合う部員から） */
  private rollConsult(): void {
    const st = this.state;
    st.consult = null;
    if (st.finished || this.raceChoice() || !this.rng.chance(M.consultChance)) return;
    const ok = (when: TalkEventDef['when'], m: ManagedRunner): boolean => {
      const r = m.runner;
      switch (when) {
        case 'any':
          return !r.injury;
        case 'lowCondition':
          return !r.injury && r.condition < 0;
        case 'tired':
          return !r.injury && m.stamina < M.tiredLine;
        case 'injured':
          return !!r.injury;
        case 'freshman':
          return r.grade === 1 && this.date.month >= 4 && this.date.month <= 7;
        case 'senior':
          return r.grade === 4 && !r.injury;
        case 'groupC':
          return m.group === 'C' && !r.injury;
      }
    };
    const pairs: { def: TalkEventDef; m: ManagedRunner }[] = [];
    for (const def of this.data.talks) for (const m of st.members) if (ok(def.when, m)) pairs.push({ def, m });
    if (!pairs.length) return;
    // 条件のしぼられたイベント（any 以外）を出やすく
    const p = this.rng.weighted(pairs, (x) => (x.def.when === 'any' ? 1 : 3));
    st.consult = { turn: st.turn, eventId: p.def.id, runnerId: p.m.runner.id };
  }

  /** レース中にこの部員へ出せる指示の数（信頼で決まる）。部員でなければ null */
  directivesFor(runnerId: string): number | null {
    const m = this.state.members.find((x) => x.runner.id === runnerId);
    if (!m) return null;
    const [a, b] = M.trustDirective;
    return m.trust < a ? 1 : m.trust < b ? 2 : BALANCE.sim.directivesPerSection;
  }

  // ---------------------------------------------------------------- 夏合宿

  /** 合宿地を選べるか（7・8月で、その年まだ選んでいない） */
  get campOpen(): boolean {
    const d = this.date;
    return (d.month === 7 || d.month === 8) && this.state.camp?.year !== d.year;
  }

  campOptions(): { def: CampDef; cost: number; canPay: boolean }[] {
    if (!this.campOpen) return [];
    return this.data.camps.map((def) => ({ def, cost: M.campCost, canPay: this.state.budget >= M.campCost }));
  }

  /** 夏合宿の合宿地を決める（予算を使う） */
  chooseCamp(id: string): void {
    const opt = this.campOptions().find((o) => o.def.id === id);
    if (!opt || !opt.canPay) throw new Error('この合宿地は選べません');
    this.state.budget -= opt.cost;
    this.state.camp = { id, year: this.date.year };
    this.log(`夏合宿は${opt.def.name}に決定（${opt.cost}万円）`, true);
  }

  /** この年の合宿地（決まっていれば） */
  get camp(): CampDef | null {
    const c = this.state.camp;
    return c && c.year === this.date.year ? (this.data.camps.find((x) => x.id === c.id) ?? null) : null;
  }

  // ---------------------------------------------------------------- スカウト

  /** スカウトの候補が見られる期間か */
  get scoutOpen(): boolean {
    const t = this.date.turnInYear;
    return t >= M.scoutFrom && t <= M.scoutTo;
  }

  /** 来てくれる見込み */
  private scoutChance(stars: number): number {
    const p = M.scoutChanceBase - M.scoutChancePerStar * stars + M.scoutChancePerRep * (this.state.reputation - 50);
    return Math.max(M.scoutChanceMin, Math.min(M.scoutChanceMax, p));
  }

  /** その年の候補（はじめて開いたときに作る） */
  scoutList(): ScoutCandidate[] {
    const st = this.state;
    if (!this.scoutOpen && st.scouts.length === 0) return [];
    const year = this.date.year;
    if (st.scouts.length === 0 || !st.scouts[0].id.includes(`-s${year}-`)) {
      const rng = Rng.fromSeed(`${st.seed}:scout:${year}`);
      const w = this.data.world;
      const T = BALANCE.teams;
      const used = new Set(st.members.map((m) => m.runner.name));
      const out: ScoutCandidate[] = [];
      for (let i = 0; i < M.scoutCandidates; i++) {
        const stars = rng.weighted([1, 2, 3, 4, 5], (x) => [1, 3, 4, 3, 1.2][x - 1]);
        const mean = T.abilityBase + T.abilityPerStrength * M.scoutStrength + T.gradeSpread[0] + (stars - 3) * M.scoutStarStep;
        const ability = generateAbility(rng, mean);
        const runner: Runner = withGrowth(
          {
            id: `${st.universityId}-s${year}-${i + 1}`,
            name: generateName(rng, w.names, used),
            universityId: st.universityId,
            grade: 1,
            ability,
            specials: [],
            condition: 0,
            fatigue: 0,
            pb: estimatePbs(rng, ability),
          },
          st.seed,
        );
        delete runner.pb.half;
        // 見せる★は、できあがった能力から決めなおす（★と能力が食いちがわないように）
        const shown = Math.max(1, Math.min(5, 3 + Math.round((overallOf(ability) - (mean - (stars - 3) * M.scoutStarStep)) / M.scoutStarStep)));
        out.push({ id: runner.id, runner, stars: shown, chance: 0, asked: false });
      }
      st.scouts = out.sort((a, b) => b.stars - a.stars || overallOf(b.runner.ability) - overallOf(a.runner.ability));
    }
    for (const c of st.scouts) if (!c.result) c.chance = Math.round(this.scoutChance(c.stars) * 100) / 100;
    return st.scouts;
  }

  get scoutAsked(): number {
    return this.state.scouts.filter((c) => c.asked).length;
  }

  /** 勧誘する（予算を使う）。もう一度呼ぶと取りやめ（返金） */
  toggleScout(id: string): boolean {
    const c = this.scoutList().find((x) => x.id === id);
    if (!c || c.result || !this.scoutOpen) return false;
    if (c.asked) {
      c.asked = false;
      this.state.budget += M.scoutCost;
      return true;
    }
    if (this.scoutAsked >= M.scoutMaxAsk || this.state.budget < M.scoutCost) return false;
    c.asked = true;
    this.state.budget -= M.scoutCost;
    return true;
  }

  /** 2月：勧誘した候補の返事が出る */
  private decideScouts(out: ManagerChange[]): void {
    const st = this.state;
    const rng = Rng.fromSeed(`${st.seed}:scoutdecide:${this.date.year}`);
    const joined: string[] = [];
    for (const c of st.scouts) {
      if (!c.asked || c.result) continue;
      c.result = rng.chance(this.scoutChance(c.stars)) ? 'joined' : 'declined';
      if (c.result === 'joined') {
        st.recruits.push(c.runner);
        joined.push(`${c.runner.name}（★${c.stars}）`);
      }
    }
    if (st.scouts.some((c) => c.asked)) {
      const text = joined.length ? `スカウト：${listNames(joined)}が入部を決めた！` : 'スカウト：今年は入部を決めた選手がいなかった';
      out.push({ text, good: joined.length > 0 });
      this.log(text, joined.length > 0);
    }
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

  /** 関東の大学か（関東以外は箱嶺の予選会に出られず、全日本は自分の地区の選考会を走る） */
  get isKanto(): boolean {
    return this.university.region === '関東';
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
    // 大会の週は、大会が済んでから（走らなかった部員を記録会に出せる）
    if (this.raceChoice() && !this.raceDone) return [];
    if (this.meetGroupsOpen().length === 0) return [];
    // 地区の対校戦は、その地区の大学だけ
    const region = this.university.region;
    return meetsAt(
      this.data.meets.filter((m) => !m.entry.region || m.entry.region === region),
      this.date,
    ).flatMap(({ meet, index }) => meet.events.map((ev) => ({ key: `${meet.id}:${index}:${ev}`, name: meet.names.short, event: ev, label: `${meet.names.short} ${EVENT_LABELS[ev]}` })));
  }

  /** 記録会の key（大会id:回:種目）から表示名 */
  meetLabel(key: string): string {
    const [id, , ev] = key.split(':');
    const meet = this.data.meets.find((m) => m.id === id);
    return meet && ev in EVENT_LABELS ? `${meet.names.short} ${EVENT_LABELS[ev as EventId]}` : '';
  }

  /** このターンに記録会に出たグループ → 記録会の key */
  meetsDone(): Partial<Record<GroupId, string>> {
    const st = this.state;
    if (st.meetDoneTurn !== st.turn) return {};
    return st.meetsDone ?? (st.meetGroup ? { [st.meetGroup]: '' } : {});
  }

  /** 記録会に出られる部員か（怪我・このターンの大会を走った部員はのぞく） */
  private canMeet(m: ManagedRunner): boolean {
    if (!isAvailable(m.runner)) return false;
    return !(this.raceDone && (this.state.raceRan ?? []).includes(m.runner.id));
  }

  /** まだ記録会に出していて、出られる部員がいるグループ */
  meetGroupsOpen(): GroupId[] {
    const done = this.meetsDone();
    return GROUP_IDS.filter((g) => !(g in done) && this.state.members.some((m) => m.group === g && this.canMeet(m)));
  }

  /** そのグループの、記録会に出られる人数 */
  meetCount(group: GroupId): number {
    return this.state.members.filter((m) => m.group === group && this.canMeet(m)).length;
  }

  /** そのグループ（怪我人・大会を走った部員はのぞく）を記録会に出す。出た選手はこのターンの練習のかわり。グループごとに別の記録会に出せる */
  runMeet(key: string, group: GroupId): ManagerMeetRow[] {
    const opt = this.meetOptions().find((o) => o.key === key);
    if (!opt) throw new Error('この記録会には出られません');
    if (!this.meetGroupsOpen().includes(group)) throw new Error('このグループはもう記録会に出ました');
    const km = EVENT_KM[opt.event];
    const rows: ManagerMeetRow[] = [];
    for (const m of this.state.members) {
      if (m.group !== group || !this.canMeet(m)) continue;
      const r = m.runner;
      const tired = m.stamina < M.tiredLine ? 0.01 : 0;
      const timeS = flatTime(r.ability, km) * (1 + this.rng.normal(0, M.meetSd) - r.condition * M.meetCondition + tired);
      const before = r.pb[opt.event];
      r.pb = updatePb(r.pb, opt.event, timeS);
      m.stamina = Math.max(0, m.stamina - M.meetStamina);
      rows.push({ runnerId: r.id, name: r.name, grade: r.grade, timeS: Math.round(timeS * 100) / 100, pb: before === undefined || timeS < before });
    }
    rows.sort((a, b) => a.timeS - b.timeS);
    const st = this.state;
    st.meetsDone = { ...this.meetsDone(), [group]: key };
    st.meetDoneTurn = st.turn;
    delete st.meetGroup;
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
      'zennihon-kanto-selection': (this.isKanto ? undefined : w.zennihonKantoSelection.regionalDateRule) ?? w.zennihonKantoSelection.dateRule,
      izumo: w.izumo.dateRule,
      'hakone-qualifier': w.hakoneQualifier.dateRule,
      zennihon: w.zennihon.dateRule,
      hakone: w.hakone.dateRule,
    } as const;
    // 関東以外の大学は箱嶺の予選会に出られない（関東の大学だけの大会）
    return TEAM_RACES.find((c) => (this.isKanto || c !== 'hakone-qualifier') && turnInYearOf(rule[c].month, halfOfDateRule(rule[c])) === d.turnInYear) ?? null;
  }

  /** この大会は済んだか */
  get raceDone(): boolean {
    return this.state.raceDoneTurn === this.state.turn;
  }

  raceNameOf(choice: RaceChoice): string {
    if (choice === 'newyear') return this.data.world.newyear?.names.short ?? '';
    if (choice === 'world-student' || choice === 'world-champs') return worldRaceOf(this.data.world, choice)?.names.short ?? '';
    if (choice === 'online-solo') return '';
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
        return selectionNamesFor(w, this.university.region).short;
    }
  }

  /** 登録メンバーの距離（区間の平均）と人数 */
  entrySpec(choice: RaceChoice): { km: number; slots: number; intlMax?: number } {
    const w = this.data.world;
    const year = this.date.season;
    // 予選会・選考会は登録した全員が走るので、留学生は出走の上限まで
    const q = (d: typeof w.hakoneQualifier, km: number) => ({
      km,
      slots: d.format.maxStartersPerTeam,
      intlMax: resolveRuleSet(d.ruleSets, year - d.editionRule.baseYear + d.editionRule.baseEdition).international?.runMax,
    });
    if (choice === 'hakone-qualifier') return q(w.hakoneQualifier, 21.0975);
    if (choice === 'zennihon-kanto-selection') return q(w.zennihonKantoSelection, 10);
    const race = choice === 'hakone' ? w.hakone : choice === 'zennihon' ? w.zennihon : w.izumo;
    const rs = resolveRuleSet(race.ruleSets, year - race.editionRule.baseYear + race.editionRule.baseEdition);
    const km = race.sections.reduce((s, x) => s + x.distanceKm, 0) / race.sections.length;
    return { km, slots: rs.entry.teamEntryMax, intlMax: rs.entry.international?.entryMax };
  }

  /**
   * 登録メンバーのおすすめ（その距離の予想タイム順。怪我人はのぞく）。
   * groups を渡すと、そのグループの部員から先に選び、足りなければほかの部員で埋める
   */
  autoEntry(choice: RaceChoice, groups?: readonly GroupId[]): string[] {
    const spec = this.entrySpec(choice);
    const pick = (ms: readonly ManagedRunner[], n: number, intlMax = spec.intlMax) =>
      n <= 0 || ms.length === 0
        ? []
        : runSelection(
            ms.map((m) => m.runner),
            spec.km,
            Math.min(n, ms.length),
            50,
            undefined,
            intlMax,
          )
            .filter((r) => r.selected)
            .map((r) => r.runnerId);
    if (!groups || groups.length === 0) return pick(this.state.members, spec.slots);
    const inGroups = this.state.members.filter((m) => groups.includes(m.group) && isAvailable(m.runner));
    const first = pick(inGroups, spec.slots);
    const rest = this.state.members.filter((m) => !first.includes(m.runner.id) && isAvailable(m.runner));
    const intl = inGroups.filter((m) => first.includes(m.runner.id) && isIntl(m.runner)).length;
    return [...first, ...pick(rest, spec.slots - first.length, (spec.intlMax ?? Infinity) - intl)];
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
    const runnerOf = (id: string) => st.members.find((x) => x.runner.id === id)?.runner;
    const usable = (entry ?? this.autoEntry(choice)).filter((id) => {
      const r = runnerOf(id);
      return r && isAvailable(r);
    });
    const ids = takeWithIntlMax(usable, usable.length, spec.intlMax ?? Infinity, (id) => isIntl(runnerOf(id)));
    if (this.raceSession && this.raceInfo && sameIds(this.raceInfo.entry, ids)) return { session: this.raceSession, info: this.raceInfo };
    const w = this.data.world;
    const d = this.date;
    const rosters = buildRosters(w, `${st.seed}:y${d.year}`);
    const own = st.members.map((m) => m.runner);
    rosters.set(
      st.universityId,
      own.filter((r) => ids.includes(r.id)),
    );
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
        region: this.university.region,
        regionalRanking: st.season.regionalRanking,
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
    session.directiveLimit = (id) => this.directivesFor(id);
    this.raceSession = session;
    this.raceInfo = info;
    return { session, info };
  }

  get currentRace(): ManagerRaceInfo | null {
    return this.raceInfo;
  }

  private notEnteredReason(choice: RaceChoice): { reason: string; seeded: boolean } {
    if (choice === 'newyear' || choice === 'world-student' || choice === 'world-champs' || choice === 'online-solo') return { reason: '', seeded: false };
    const uni = this.university.name;
    const hakone = this.raceNameOf('hakone');
    const region = this.university.region;
    if (!this.isKanto) {
      if (choice === 'hakone' || choice === 'hakone-qualifier') return { reason: `${hakone}は関東の大学だけが出られる大会です。${region}の${uni}は出場できません`, seeded: false };
      if (choice === 'izumo')
        return { reason: `${uni}は${this.raceNameOf('izumo')}の${region}代表に選ばれませんでした（${this.raceNameOf('zennihon-kanto-selection')}の順位で決まります）`, seeded: false };
    }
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
      } else if (this.isKanto) st.season.zksPassed = passed;
      else st.season.regionalRanking = [...qr.teams].sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999)).map((x) => x.teamId);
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
    if (info.participation === 'team') {
      if (result.passed !== undefined) this.addReputation(result.passed ? M.repPass : M.repFail);
      else if (result.rank !== null) this.addReputation(result.rank === 1 ? M.repWin : result.rank <= 3 ? M.repTop3 : result.rank <= 10 ? M.repTop10 : M.repOutside);
    }
    st.results.push(result);
    st.raceDoneTurn = st.turn;
    // 走った部員（駅伝は区間を走った人だけ。補欠は記録会に出せる）
    st.raceRan = info.participation !== 'team' ? [] : ek ? ek.days.flatMap((x) => x.sections.map((sec) => sec.runnerId)).filter((id) => mine.has(id)) : [...info.entry];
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
    const meetGroups = this.meetsDone();
    const raced = this.raceChoice() !== null;
    const campNow = isCampTurn(this.date) ? this.camp : null;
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
      if (raced || m.group in meetGroups) {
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
      const camp = campNow && t !== 'rest' ? campNow : null;
      const mul =
        (camp ? (camp.trainingMul[t] ?? S.campMulDefault) : 1) *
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
      m.stamina = Math.max(0, Math.min(S.staminaMax, m.stamina + (camp && def.stamina < 0 ? def.stamina * camp.staminaMul : def.stamina)));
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
    // 相談に答えなかった／信頼は少しずつ下がる
    const ign = this.consult;
    if (ign) {
      this.addTrust(ign.member, M.consultIgnoreTrust);
      changes.push({ text: `${ign.member.runner.name}の相談に乗れなかった（信頼が下がった）` });
    }
    st.consult = null;
    for (const m of st.members) if (m.trust > M.trustFloor) m.trust = Math.max(M.trustFloor, Math.round((m.trust - M.trustDecay) * 10) / 10);
    st.turn++;
    if (this.date.turnInYear === M.scoutDecide) this.decideScouts(changes);
    this.raceSession = null;
    this.raceInfo = null;
    let newYear = false;
    if (st.years !== null && st.turn >= st.years * S.turnsPerYear) {
      st.finished = true;
      this.closeYear(this.date.year - 1, [], []);
    } else if (st.turn % S.turnsPerYear === 0) {
      newYear = true;
      this.newYear(changes);
    }
    this.rollConsult();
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
    // 新入生：スカウトで来た選手と、足りない人数は一般入部（大学の1年生の平均より少し弱い）
    const recruits = st.recruits.map((r) => ({ ...r, universityId: univ.id }));
    const stars = new Map(st.scouts.map((c) => [c.id, c.stars]));
    const walkOns = generateRoster({ ...univ, internationals: 0 }, `${st.seed}:mfresh:${year}`, this.data.world.names, this.data.world.specials, M.freshmenPerYear * 4)
      .filter((r) => r.grade === 1)
      .slice(0, Math.max(0, M.freshmenPerYear - recruits.length))
      .map((r, i) => {
        const a = { ...r.ability };
        for (const k of ABILITY_KEYS) a[k] = clampStat(a[k] - M.walkOnPenalty);
        return withGrowth({ ...r, ability: a, id: `${univ.id}-m${year}-${i + 1}` }, st.seed);
      });
    // 留学生のいる大学は、卒業でへったら新しい留学生が1人入る（一般入部の最後の1人と入れかわり）
    const intlPool = this.data.world.names.intl;
    if (intlPool && walkOns.length > 0 && st.members.filter((m) => isIntl(m.runner)).length < (univ.internationals ?? 0)) {
      const last = walkOns.length - 1;
      walkOns[last] = withGrowth(generateInternational(univ, `${st.seed}:mfresh:${year}`, intlPool, this.data.world.specials, 1, walkOns[last].id), st.seed);
    }
    const fresh = [...recruits, ...walkOns];
    st.members.push(...fresh.map((r) => ({ runner: r, group: 'C' as GroupId, stamina: S.staminaMax, bank: {}, trust: M.trustStart })));
    this.closeYear(
      year - 1,
      graduates.map((m) => m.runner.name),
      fresh.map((r) => ({ name: r.name, stars: stars.get(r.id) ?? null })),
    );
    st.recruits = [];
    st.scouts = [];
    st.season.zksPassed = undefined;
    st.season.regionalRanking = undefined;
    st.season.hakoneQualifier = undefined;
    // 予算と次の目標
    const income = M.budgetBase + M.budgetPerRep * st.reputation;
    st.budget = Math.round(Math.min(st.budget + income, income * M.budgetCapYears));
    st.goal = this.makeGoal();
    out.push({ text: `${year}年目の春。${graduates.length}人が卒業し、${fresh.length}人の新入生が入部した`, good: true });
    this.log(`${year}年目：卒業${graduates.length}人・新入生${fresh.length}人（スカウト${recruits.length}人）`);
  }

  /** 年度を閉じる：目標の判定・評判・ふり返りを残す */
  private closeYear(year: number, graduates: string[], freshmen: YearReview['freshmen']): void {
    const st = this.state;
    const results = st.results.filter((r) => r.year === year);
    const repFrom = st.reputation;
    const goal = { ...st.goal, achieved: this.goalAchieved(st.goal, results) };
    const hakone = results.find((r) => r.choice === 'hakone' && r.entered && r.rank !== null);
    const target = hakone ? 100 - M.repPerRank * hakone.rank! : M.repNoHakone;
    this.addReputation((target - st.reputation) * M.repPull);
    if (goal.achieved) {
      this.addReputation(M.goalRep);
      st.budget += M.goalBudget;
    } else this.addReputation(M.goalFailRep);
    const review: YearReview = {
      year,
      goal,
      results,
      repFrom: Math.round(repFrom),
      repTo: Math.round(st.reputation),
      budget: Math.round(Math.min(st.budget + M.budgetBase + M.budgetPerRep * st.reputation, (M.budgetBase + M.budgetPerRep * st.reputation) * M.budgetCapYears)),
      graduates,
      freshmen,
    };
    st.reviews.push(review);
    st.pendingReview = review;
    this.log(`${year}年目の目標「${goal.text}」${goal.achieved ? '達成！' : 'は届かなかった'}`, goal.achieved);
  }

  /** ふり返りを見た */
  closeReview(): void {
    this.state.pendingReview = null;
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
