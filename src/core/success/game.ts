/**
 * 育成モード（サクセス）の本体。状態（SuccessState）はすべて JSON にできる形で持ち、
 * このクラスはそれを書きかえる操作をまとめたもの。乱数は state.rngState から続けて使う。
 *
 * 1ターン（半月）の流れ：
 *   beginTurn()（仲間の顔ぶれ・ターン始めのイベント）→ イベントを順に resolveEvent()
 *   → 行動を1つ：train() / enterMeet() / 大会（prepareTeamRace() → 観戦 → finishTeamRace()）
 *   → advance()（次のターンへ。4月になると学年が上がる）
 */
import { BALANCE } from '../balance';
import { clampStat, overallOf } from '../runner/ability';
import { Rng } from '../rng';
import { flatTime } from '../runner/performance';
import { RaceSession, worldRaceOf, type RaceChoice } from '../race/session';
import { resolveRuleSet } from '../race/rules';
import { buildRosters, SELECT_TEAM_ID, selectionNamesFor, type WorldData } from '../race/season';
import { estimatePbs, generateAbility, generateInternational, generateIntlName, generateName, generateRoster, type University } from '../teams/generate';
import { initialHakoneStandings } from '../race/rules';
import type { MeetData } from '../types/data';
import type { Ability, Condition, GrowthType, Rank, Runner, SpecialAbilityDef } from '../types/runner';
import { ABILITY_KEYS, GROWTH_TYPES } from '../types/runner';
import type { AdPlacement } from '../services/ad';
import type { ObCard } from '../save/save';
import {
  BACKGROUND_IDS,
  EXP_KINDS,
  EXP_LABELS,
  TRAINING_IDS,
  TRAINING_LABELS,
  type BackgroundId,
  type ProfileRarity,
  type CampDef,
  type ComboDef,
  type CompanionDef,
  type EventEffect,
  type EventPage,
  type EventTrigger,
  type ExpKind,
  type ExpPoints,
  type GameEventDef,
  type RaceRecord,
  type RecordDef,
  type SuccessState,
  type TrainingId,
  type TurnDate,
} from '../types/success';
import { halfOfDateRule, isCampTurn, TOTAL_TURNS, turnDate, turnInYearOf } from './calendar';
import { EVENT_LABELS, meetOptions, runMeet, updatePb, type MeetOption, type MeetRunResult } from './meet';
import type { EventId, WorldCriterionData, WorldRaceData } from '../types/data';
import { runSelection, type SelectionRow } from './selection';

const S = BALANCE.success;
export const SUCCESS_VERSION = 1;

export interface SuccessData {
  world: WorldData;
  meets: readonly MeetData[];
  companions: readonly CompanionDef[];
  camps: readonly CampDef[];
  events: readonly GameEventDef[];
  /** 練習の組み合わせ。無ければコンボなし */
  combos?: readonly ComboDef[];
  /** 日本記録・学生記録。無ければ記録の判定なし */
  records?: readonly RecordDef[];
}

/** 画面に出す「何がどれだけ変わったか」 */
export interface Change {
  text: string;
  good: boolean;
}

export interface TrainingPreview {
  id: TrainingId;
  label: string;
  level: number;
  exp: ExpPoints;
  staminaDelta: number;
  /** 怪我の確率（%） */
  injuryPct: number;
  companions: string[];
  /** 前の練習との組み合わせでコンボのチャンスがあるとき */
  combo?: ComboDef;
}

export interface TrainingOutcome {
  id: TrainingId;
  exp: ExpPoints;
  staminaDelta: number;
  conditionDelta: number;
  injuredTurns: number;
  companions: string[];
  changes: Change[];
  /** 発動したコンボ */
  combo?: ComboDef;
}

export interface EventView {
  def: GameEventDef;
  charId?: string;
}

export interface EventOutcome {
  pages: EventPage[];
  success: boolean;
  changes: Change[];
}

export interface TeamRaceInfo {
  choice: RaceChoice;
  name: string;
  /** 部内選考の結果（自分の大学） */
  selection: SelectionRow[];
  slots: number;
  /** team = 大学のメンバーとして出る / select = 連合チームで出る / bench = 大学は出るが自分は出ない / none = 大学が出ない */
  participation: 'team' | 'select' | 'bench' | 'none';
  /** 応援するチーム */
  myTeamId: string;
  /** 駅伝：選考レースの出来で区間に入った（in）・外れた（out）選手、監督が区間に大抜擢した選手 */
  orderChanges?: { in: string[]; out: string[]; bakuteki: string | null };
  /** 登録メンバーに入ったが、区間を走らない（補欠） */
  reserve?: boolean;
  /** 大学が出ない（none）とき：その理由。seeded = シード校なので予選会・選考会を走らなくてよい */
  notEntered?: { reason: string; seeded: boolean };
  /** 世界大会（日本代表として走る） */
  world?: boolean;
}

export interface WorldStatusView {
  choice: 'world-student' | 'world-champs';
  name: string;
  event: EventId;
  /** いつ走るか */
  when: string;
  note: string;
  criteria: { label: string; met: boolean }[];
  /** 代表になる国（日本。留学生なら母国） */
  home: string;
  state: 'before' | 'selected' | 'not' | 'closed';
}

const MEDALS = ['金メダル', '銀メダル', '銅メダル'] as const;

export interface RaceOutcome {
  record: RaceRecord | null;
  changes: Change[];
  /** 自分の大学（または連合）のチームとしての結果 */
  teamRank: number | null;
  teamPassed?: boolean;
}

function zeroExp(): ExpPoints {
  return { speed: 0, endurance: 0, technique: 0, mental: 0 };
}

const TEAM_RACES: Exclude<RaceChoice, 'newyear' | 'world-student' | 'world-champs' | 'online-solo'>[] = ['zennihon-kanto-selection', 'izumo', 'hakone-qualifier', 'zennihon', 'hakone'];

export class SuccessGame {
  private rng: Rng;
  private raceSession: RaceSession | null = null;
  private raceInfo: TeamRaceInfo | null = null;
  readonly specials: ReadonlyMap<string, SpecialAbilityDef>;

  constructor(
    public state: SuccessState,
    readonly data: SuccessData,
  ) {
    this.rng = new Rng(state.rngState);
    this.specials = data.world.specialsMap;
    // 仲間（同期・先輩・後輩）は、チームの部員の1人として一緒に走る
    this.linkCompanionRunners();
  }

  /**
   * 仲間を部員と結びつける（同じ学年でいちばん強い、まだ結びついていない部員が、その仲間になる）。
   * 乱数は使わない。結びついた部員の名前は仲間の名前にする
   */
  private linkCompanionRunners(): void {
    const st = this.state;
    const used = new Set(st.companions.map((c) => c.runnerId).filter((x): x is string => !!x));
    for (const c of st.companions) {
      if (c.runnerId) continue;
      const def = this.companionDef(c.charId);
      if (!def || def.noTraining || def.notRunner) continue;
      const g = this.companionGrade(def);
      if (g === null) continue;
      const cand = st.teammates.filter((r) => r.grade === g && !used.has(r.id) && !r.international).sort((a, b) => overallOf(b.ability) - overallOf(a.ability))[0];
      if (!cand) continue;
      cand.name = def.name;
      c.runnerId = cand.id;
      used.add(cand.id);
    }
  }

  /** 部員（runnerId）が仲間なら、その仲間の id */
  companionOfRunner(runnerId: string): string | null {
    return this.state.companions.find((c) => c.runnerId === runnerId)?.charId ?? null;
  }

  /**
   * 絆リレー：自分と仲間のあいだでタスキをつなぐと、受けた側が少し速くなる。
   * 絆の段階（0〜3）× bondBoostPerStage。部員の id → 増え方
   */
  bondLinks(): Map<string, number> {
    const out = new Map<string, number>();
    for (const c of this.state.companions) {
      if (!c.runnerId || !this.state.teammates.some((r) => r.id === c.runnerId)) continue;
      const stage = bondStage(c.bond);
      if (stage > 0) out.set(c.runnerId, stage * BALANCE.control.bondBoostPerStage);
    }
    return out;
  }

  // ---------------------------------------------------------------- はじめる

  static create(data: SuccessData, opts: { universityId: string; startYear: number; seed: string; playerName?: string; background?: BackgroundId; growth?: GrowthType }): SuccessGame {
    const w = data.world;
    const univ = w.universities.find((u) => u.id === opts.universityId);
    if (!univ) throw new Error(`unknown university ${opts.universityId}`);
    const rng = Rng.fromSeed(`${opts.seed}:success`);
    // 経歴と伸び方は、指定が無ければ乱数で決める（乱数は自分専用の列を使い、ほかの結果を変えない）
    const rolled = rollProfile(opts.seed);
    const background = opts.background ?? rolled.background;
    // 自分が留学生のときは、チームの留学生は自分だけ（1人の枠をほかの部員と争わない。spec 6-25）
    const intl = background === 'overseas';
    const roster = generateRoster(intl ? { ...univ, internationals: 0 } : univ, `${opts.seed}:team`, w.names, w.specials);
    const used = new Set(roster.map((r) => r.name));
    // いちばん弱い1年生と入れ替わりで自分が入る
    const weakestFresh = [...roster].filter((r) => r.grade === 1).sort((a, b) => overallOf(a.ability) - overallOf(b.ability))[0];
    const teammates = roster.filter((r) => r !== weakestFresh).map((r) => withGrowth(r, opts.seed));
    const bg = S.backgrounds[background];
    const growth = opts.growth ?? (opts.background ? rollProfile(opts.seed, opts.background).growth : rolled.growth);
    const ability = generateAbility(rng, S.playerAbilityBase + S.playerAbilityPerStrength * univ.strength + bg.abilityBonus);
    for (const [k, v] of Object.entries(bg.shift ?? {})) ability[k as keyof Ability] = clampStat(ability[k as keyof Ability] + (v ?? 0));
    const player: Runner = {
      id: `${univ.id}-player`,
      name: opts.playerName?.trim() || (intl && w.names.intl ? generateIntlName(rng, w.names.intl) : generateName(rng, w.names, used)),
      universityId: univ.id,
      grade: 1,
      ability,
      // 経歴によっては、高校時代に身につけた特殊能力を1つ持って入学する
      specials: bg.special && w.specialsMap.has(bg.special) ? [bg.special] : [],
      condition: 0,
      fatigue: 0,
      pb: estimatePbs(rng, ability),
      isPlayer: true,
      growth,
      ...(intl ? { international: true } : {}),
    };
    // 高校時代の記録なのでハーフの記録はなし
    delete player.pb.half;
    const initial = initialHakoneStandings(w.universities);
    const state: SuccessState = {
      version: SUCCESS_VERSION,
      seed: opts.seed,
      rngState: rng.state,
      startYear: opts.startYear,
      turn: 0,
      universityId: univ.id,
      player,
      stamina: S.staminaMax,
      exp: { speed: 20, endurance: 20, technique: 20, mental: 20 },
      teammates,
      companions: data.companions.map((c) => ({ charId: c.id, bond: 0, joined: c.grade >= 1 && c.grade <= 4 ? true : c.grade > 4 })),
      lineup: {},
      flags: {},
      seenEvents: [],
      hints: [],
      coachEval: S.coachEvalStart + bg.coachEval,
      camp: null,
      season: { hakoneStandings: initial, zennihonStandings: initial },
      records: [],
      achievements: [],
      history: [],
      pendingEvents: [],
      expBoostNext: false,
      trainingCount: {},
      faceSeed: player.id,
      finished: false,
      background,
    };
    const g = new SuccessGame(state, data);
    g.beginTurn();
    return g;
  }

  /** セーブデータから戻す */
  static load(data: SuccessData, state: SuccessState): SuccessGame {
    return new SuccessGame(state, data);
  }

  private save(): void {
    this.state.rngState = this.rng.state;
  }

  // ---------------------------------------------------------------- 状態の読み出し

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

  get turnsLeft(): number {
    return TOTAL_TURNS - this.state.turn;
  }

  get injured(): boolean {
    const inj = this.state.player.injury;
    return !!inj && inj.weeksLeft > 0;
  }

  /** このターンの行動がもう終わったか */
  get acted(): boolean {
    return this.state.flags.actedTurn === this.state.turn;
  }

  companionDef(id: string): CompanionDef | undefined {
    return this.data.companions.find((c) => c.id === id);
  }

  /** 今の学年（仲間）。卒業していたら null */
  companionGrade(def: CompanionDef): number | null {
    if (def.grade > 4) return null; // 監督など
    const g = def.grade === 0 ? this.date.year - 1 : def.grade + this.date.year - 1;
    return g >= 1 && g <= 4 ? g : null;
  }

  private activeCompanions(): CompanionDef[] {
    return this.data.companions.filter((c) => !c.noTraining && this.companionGrade(c) !== null);
  }

  bondOf(charId: string): number {
    return this.state.companions.find((c) => c.charId === charId)?.bond ?? 0;
  }

  trainingLevel(id: TrainingId): number {
    const n = this.state.trainingCount[id] ?? 0;
    return Math.min(S.trainingLevelMax, 1 + Math.floor(n / S.trainingLevelEvery));
  }

  get camp(): CampDef | null {
    const c = this.state.camp;
    if (!c || c.year !== this.date.year || !isCampTurn(this.date)) return null;
    return this.data.camps.find((x) => x.id === c.campId) ?? null;
  }

  /** 合宿地をまだ選んでいない合宿のターン */
  get needsCampChoice(): boolean {
    return isCampTurn(this.date) && (!this.state.camp || this.state.camp.year !== this.date.year);
  }

  // ---------------------------------------------------------------- ターンの始まり

  /** ターンの始め：練習に来る仲間を決め、ターン始めのイベントを積む（同じターンで2回呼んでも1回だけ） */
  beginTurn(): void {
    const st = this.state;
    if (st.finished || st.flags.startedTurn === st.turn) return;
    st.flags.startedTurn = st.turn;
    // 卒業後（世界選手権だけのターン）は練習もイベントもない
    if (this.afterGraduation) {
      st.lineup = {};
      this.save();
      return;
    }
    // 練習に来る仲間
    const lineup: Partial<Record<TrainingId, string[]>> = {};
    const pool = this.rng.shuffle([...this.activeCompanions()]);
    for (const c of pool.slice(0, S.companionsPerTurn)) {
      const options = TRAINING_IDS.filter((t) => t !== 'rest' || c.favorite.includes('rest'));
      const t = c.favorite.length > 0 && this.rng.chance(0.7) ? this.rng.pick(c.favorite) : this.rng.pick(options);
      (lineup[t] ??= []).push(c.id);
    }
    st.lineup = lineup;
    // ターン始めのイベント：日付が決まっているものは全部、確率で起きるものは1つまで
    let random = 0;
    for (const def of this.data.events) {
      const t = def.trigger;
      if ((t.timing ?? 'turnStart') !== 'turnStart' || t.charId) continue;
      if (!this.triggerOk(t, def.id)) continue;
      const fixed = t.turnInYear !== undefined && t.chance === undefined;
      if (!fixed) {
        if (random >= 1 || !this.rng.chance(t.chance ?? 1)) continue;
        random++;
      }
      st.pendingEvents.push({ eventId: def.id });
    }
    this.save();
  }

  private triggerOk(t: EventTrigger, id: string, charId?: string): boolean {
    const st = this.state;
    const d = this.date;
    if (t.once !== false && st.seenEvents.includes(id)) return false;
    if (st.pendingEvents.some((p) => p.eventId === id)) return false;
    if (t.year && !t.year.includes(d.year)) return false;
    if (t.turnInYear && (d.turnInYear < t.turnInYear[0] || d.turnInYear > t.turnInYear[1])) return false;
    if (t.flag && !st.flags[t.flag]) return false;
    if (t.notFlag && st.flags[t.notFlag]) return false;
    if (t.staminaMax !== undefined && st.stamina > t.staminaMax) return false;
    if (t.background && !t.background.includes(st.background ?? 'prefecture')) return false;
    if (t.growth && !t.growth.includes(st.player.growth ?? 'normal')) return false;
    if (t.region && !t.region.includes(this.university.region)) return false;
    if (t.charId) {
      if (charId !== undefined && t.charId !== charId) return false;
      const def = this.companionDef(t.charId);
      if (def && !def.noTraining && this.companionGrade(def) === null) return false;
      if (t.bondMin !== undefined && this.bondOf(t.charId) < t.bondMin) return false;
    }
    return true;
  }

  // ---------------------------------------------------------------- イベント

  nextEvent(): EventView | null {
    const p = this.state.pendingEvents[0];
    if (!p) return null;
    const def = this.data.events.find((e) => e.id === p.eventId);
    if (!def) {
      this.state.pendingEvents.shift();
      return this.nextEvent();
    }
    return { def, charId: p.charId };
  }

  /** いちばん前のイベントを、選んだ選択肢（なければ undefined）で終わらせる */
  resolveEvent(choiceIndex?: number): EventOutcome {
    const st = this.state;
    const view = this.nextEvent();
    if (!view) return { pages: [], success: true, changes: [] };
    st.pendingEvents.shift();
    const def = view.def;
    if (def.trigger.once !== false) st.seenEvents.push(def.id);
    let effects: EventEffect[] = def.effects ?? [];
    let pages: EventPage[] = [];
    let success = true;
    const choice = def.choices && choiceIndex !== undefined ? def.choices[choiceIndex] : def.choices?.[0];
    if (choice) {
      success = choice.successChance === undefined || this.rng.chance(choice.successChance);
      effects = success ? choice.effects : (choice.failEffects ?? []);
      pages = (success ? choice.after : choice.failAfter) ?? [];
    }
    const changes = effects.flatMap((e) => this.applyEffect(e));
    st.history.push({ turn: st.turn, kind: 'event', text: def.title });
    this.save();
    return { pages, success, changes };
  }

  private addExp(kind: ExpKind | 'all', value: number, out: Change[]): void {
    const kinds = kind === 'all' ? EXP_KINDS : [kind];
    for (const k of kinds) {
      this.state.exp[k] = Math.max(0, this.state.exp[k] + value);
      out.push({ text: `${EXP_LABELS[k]}点 ${value >= 0 ? '+' : ''}${value}`, good: value >= 0 });
    }
  }

  private setStamina(delta: number, out: Change[]): void {
    const before = this.state.stamina;
    this.state.stamina = Math.max(0, Math.min(S.staminaMax, before + delta));
    const d = this.state.stamina - before;
    if (d !== 0) out.push({ text: `体力 ${d > 0 ? '+' : ''}${d}`, good: d > 0 });
  }

  private setCondition(delta: number, out: Change[]): void {
    const p = this.state.player;
    const c = Math.max(-2, Math.min(2, p.condition + delta)) as Condition;
    if (c !== p.condition) out.push({ text: c > p.condition ? '調子が上がった' : '調子が下がった', good: c > p.condition });
    p.condition = c;
  }

  private addSpecial(id: string, out: Change[]): void {
    const p = this.state.player;
    if (p.specials.includes(id)) return;
    const def = this.specials.get(id);
    if (!def) return;
    if (def.upgradeOf) p.specials = p.specials.filter((s) => s !== def.upgradeOf);
    p.specials.push(id);
    this.state.hints = this.state.hints.filter((h) => h !== id);
    out.push({ text: `特殊能力「${def.name}」を習得！`, good: def.color !== 'red' });
  }

  private applyEffect(e: EventEffect): Change[] {
    const st = this.state;
    const out: Change[] = [];
    switch (e.type) {
      case 'exp':
        this.addExp(e.kind, e.value, out);
        break;
      case 'stamina':
        this.setStamina(e.value, out);
        break;
      case 'condition':
        this.setCondition(e.value, out);
        break;
      case 'ability': {
        const a = st.player.ability;
        a[e.key] = clampStat(a[e.key] + e.value);
        out.push({ text: `${abilityLabel(e.key)} ${e.value >= 0 ? '+' : ''}${e.value}`, good: e.value >= 0 });
        break;
      }
      case 'special':
        this.addSpecial(e.id, out);
        break;
      case 'hint': {
        const def = this.specials.get(e.id);
        if (def && !st.player.specials.includes(e.id) && !st.hints.includes(e.id)) {
          st.hints.push(e.id);
          out.push({ text: `「${def.name}」のヒントを得た！`, good: true });
        }
        break;
      }
      case 'bond': {
        const c = st.companions.find((x) => x.charId === e.charId);
        if (c) {
          c.bond = Math.max(0, Math.min(100, c.bond + e.value));
          const name = this.companionDef(e.charId)?.name ?? e.charId;
          out.push({ text: `${name}との絆 ${e.value >= 0 ? '+' : ''}${e.value}`, good: e.value >= 0 });
        }
        break;
      }
      case 'coach':
        st.coachEval = Math.max(0, Math.min(100, st.coachEval + e.value));
        out.push({ text: `監督の評価が${e.value >= 0 ? '上がった' : '下がった'}`, good: e.value >= 0 });
        break;
      case 'flag':
        st.flags[e.name] = e.value ?? true;
        break;
      case 'injury':
        this.injure(e.turns, out);
        break;
    }
    return out;
  }

  private injure(turns: number, out: Change[]): void {
    const p = this.state.player;
    p.injury = { weeksLeft: Math.max(turns, p.injury?.weeksLeft ?? 0), severity: turns >= S.injuryHeavyTurns[0] ? 'heavy' : 'light' };
    out.push({ text: `怪我をしてしまった…（${turns}ターン休み）`, good: false });
    this.state.history.push({ turn: this.state.turn, kind: 'injury', text: `怪我（${turns}ターン）` });
  }

  // ---------------------------------------------------------------- 練習

  private trainingMul(id: TrainingId): number {
    let mul = (S.conditionTrainMul[this.state.player.condition] ?? 1) * S.expScale * this.growthMul;
    mul *= 1 + (this.trainingLevel(id) - 1) * S.trainingLevelBonus;
    const camp = this.camp;
    if (camp && id !== 'rest') mul *= camp.trainingMul[id] ?? S.campMulDefault;
    if (this.state.expBoostNext) mul *= BALANCE.ads.expBoostMultiplier;
    return mul;
  }

  /** 伸び方と経歴による、練習の経験点の倍率（学年で変わる） */
  get growthMul(): number {
    const p = this.state.player;
    const byGrade = S.growthExpMul[p.growth ?? 'normal'][p.grade - 1] ?? 1;
    return byGrade * S.backgrounds[this.state.background ?? 'prefecture'].expMul;
  }

  private companionBonus(id: TrainingId): number {
    return (this.state.lineup[id] ?? []).reduce((s, c) => s + S.companionExpBonus + (this.bondOf(c) >= S.companionBondHigh ? S.companionHighBonus : 0), 0);
  }

  private injuryPct(id: TrainingId): number {
    const def = S.trainings[id];
    const staminaMul = 1 + Math.max(0, S.injuryStaminaLine - this.state.stamina) * S.injuryPerStamina;
    return Math.round(S.injuryBase * def.injury * staminaMul * 10) / 10;
  }

  previewTraining(id: TrainingId): TrainingPreview {
    const def = S.trainings[id];
    const mul = this.trainingMul(id) * (1 + this.companionBonus(id));
    const exp = zeroExp();
    for (const k of EXP_KINDS) exp[k] = Math.round(def.exp[k] * mul);
    const camp = this.camp;
    const staminaDelta = Math.round(def.stamina < 0 && camp ? def.stamina * camp.staminaMul : def.stamina);
    return {
      id,
      label: TRAINING_LABELS[id],
      level: this.trainingLevel(id),
      exp,
      staminaDelta,
      injuryPct: id === 'rest' ? 0 : this.injuryPct(id),
      companions: this.state.lineup[id] ?? [],
      combo: this.comboFor(id),
    };
  }

  /** 前のターンの練習と、今回の練習で、そろうコンボ */
  comboFor(id: TrainingId): ComboDef | undefined {
    const last = this.state.lastTraining;
    if (!last || this.state.lastTrainingTurn !== this.state.turn - 1) return undefined;
    return this.data.combos?.find((c) => c.next === id && c.prev.includes(last));
  }

  /** 練習できない理由（できるなら null） */
  trainingBlocked(id: TrainingId): string | null {
    if (this.state.finished) return '育成は終わっています';
    if (this.acted) return 'このターンの行動は終わっています';
    if (this.state.pendingEvents.length > 0) return 'イベントが残っています';
    if (this.needsCampChoice) return '合宿地を選んでください';
    if (this.injured && id !== 'rest') return '怪我のため休養しかできません';
    if (this.raceInfo?.participation === 'team' || this.raceInfo?.participation === 'select') return '大会に出場します';
    return null;
  }

  train(id: TrainingId): TrainingOutcome {
    const blocked = this.trainingBlocked(id);
    if (blocked) throw new Error(blocked);
    const st = this.state;
    const pv = this.previewTraining(id);
    const changes: Change[] = [];
    // 怪我の判定は練習前の体力で
    let injuredTurns = 0;
    if (id !== 'rest' && this.rng.chance(pv.injuryPct / 100)) {
      const heavy = this.rng.chance(S.injuryHeavyChance);
      const [lo, hi] = heavy ? S.injuryHeavyTurns : S.injuryLightTurns;
      injuredTurns = this.rng.int(lo, hi);
    }
    // コンボ：組み合わせがそろっていれば、ときどき経験点が増える（怪我をしたときは無し）
    const combo = injuredTurns === 0 && pv.combo && this.rng.chance(S.comboChance) ? pv.combo : undefined;
    if (combo) changes.push({ text: `コンボ「${combo.name}」！ 経験点 ×${combo.mul}`, good: true });
    // 怪我をしたら経験点は半分
    const exp = zeroExp();
    for (const k of EXP_KINDS) {
      exp[k] = injuredTurns > 0 ? Math.round(pv.exp[k] / 2) : combo ? Math.round(pv.exp[k] * combo.mul) : pv.exp[k];
      if (exp[k] > 0) this.addExp(k, exp[k], changes);
    }
    this.setStamina(pv.staminaDelta, changes);
    if (injuredTurns > 0) this.injure(injuredTurns, changes);
    // 調子の変化
    const condBefore = st.player.condition;
    if (combo?.condition) this.setCondition(combo.condition, changes);
    else if (id === 'rest' && this.rng.chance(S.conditionUpChanceRest)) this.setCondition(1, changes);
    else if (st.stamina < S.tiredLine && this.rng.chance(S.conditionDownChanceTired)) this.setCondition(-1, changes);
    else if (this.rng.chance(S.conditionDriftChance)) this.setCondition(this.rng.chance(0.5) ? 1 : -1, changes);
    // 絆と、仲間のイベント
    for (const cid of pv.companions) {
      const c = st.companions.find((x) => x.charId === cid);
      if (!c) continue;
      const fav = this.companionDef(cid)?.favorite.includes(id) ? 2 : 0;
      c.bond = Math.min(100, c.bond + S.companionBondGain + fav);
    }
    for (const cid of pv.companions) {
      const ev = this.data.events
        .filter((e) => e.trigger.timing === 'afterTraining' && e.trigger.charId === cid && this.triggerOk(e.trigger, e.id, cid))
        .sort((a, b) => (a.trigger.bondMin ?? 0) - (b.trigger.bondMin ?? 0))[0];
      if (ev && this.rng.chance(ev.trigger.chance ?? 1)) {
        st.pendingEvents.push({ eventId: ev.id, charId: cid });
        break;
      }
    }
    // 合宿ではヒントを得ることがある
    const camp = this.camp;
    if (camp && id !== 'rest' && this.rng.chance(0.12)) {
      const h = this.rng.pick(camp.hints);
      this.applyEffect({ type: 'hint', id: h }).forEach((c) => changes.push(c));
    }
    st.trainingCount[id] = (st.trainingCount[id] ?? 0) + 1;
    st.lastTraining = id;
    st.lastTrainingTurn = st.turn;
    st.expBoostNext = false;
    st.flags.actedTurn = st.turn;
    st.history.push({ turn: st.turn, kind: 'training', text: TRAINING_LABELS[id] });
    this.save();
    return { id, exp, staminaDelta: pv.staminaDelta, conditionDelta: st.player.condition - condBefore, injuredTurns, companions: pv.companions, changes, combo };
  }

  chooseCamp(campId: string): void {
    if (!this.data.camps.some((c) => c.id === campId)) throw new Error(`unknown camp ${campId}`);
    this.state.camp = { year: this.date.year, campId };
    this.state.history.push({ turn: this.state.turn, kind: 'info', text: `夏合宿：${this.data.camps.find((c) => c.id === campId)!.name}` });
    this.save();
  }

  // ---------------------------------------------------------------- 記録会

  meetOptions(): MeetOption[] {
    if (this.camp || this.needsCampChoice) return [];
    return meetOptions({
      seed: this.state.seed,
      turn: this.state.turn,
      date: this.date,
      meets: this.data.meets,
      player: this.state.player,
      stamina: this.state.stamina,
      specials: this.specials,
      teammates: this.state.teammates,
      region: this.university.region,
      championEvents: this.championEvents(),
    });
  }

  /** 今年度の地区の対校戦で優勝した種目 */
  private championEvents(): EventId[] {
    const season = this.date.season;
    return (Object.keys(EVENT_LABELS) as EventId[]).filter((ev) => this.state.flags[`champ:${season}:${ev}`] === true);
  }

  enterMeet(key: string): { result: MeetRunResult; changes: Change[]; marks: string[] } {
    const st = this.state;
    const opt = this.meetOptions().find((o) => o.key === key);
    if (!opt) throw new Error(`no meet ${key}`);
    if (!opt.canEnter) throw new Error(opt.blockedReason);
    if (this.acted || st.pendingEvents.length > 0) throw new Error('今は出られません');
    const meet = this.data.meets.find((m) => m.id === opt.meetId)!;
    const result = runMeet({ seed: st.seed, turn: st.turn, option: opt, meet, player: st.player, specials: this.specials, teammates: st.teammates });
    const changes: Change[] = [];
    const n = result.rows.length;
    const ratio = n > 1 ? 1 - (result.player.place - 1) / (n - 1) : 1;
    const gain = Math.round((S.raceExpBase + S.raceExpTop * ratio) * 0.7 * S.expScale);
    for (const k of EXP_KINDS) this.addExp(k, gain, changes);
    const marks: string[] = [];
    if (result.newPb) {
      st.player.pb = updatePb(st.player.pb, opt.event, result.player.timeS);
      marks.push('自己ベスト');
      this.addExp('all', S.pbExp, changes);
      st.coachEval = Math.min(100, st.coachEval + S.coachEvalPb);
      changes.push({ text: `${EVENT_LABELS[opt.event]}の自己ベスト更新！`, good: true });
      this.applyRecords(opt.event, result.player.timeS, marks, changes);
    }
    if (result.player.place === 1) {
      if (meet.entry.regionalChampionship) {
        // 地区の対校戦で優勝：全国の対校戦にこの種目で出られる（C資格）
        marks.push('優勝');
        st.flags[`champ:${this.date.season}:${opt.event}`] = true;
        const nat = this.data.meets.find((m) => m.entry.championPass);
        changes.push({ text: `${opt.name}で優勝！${nat ? `${nat.names.short}の${EVENT_LABELS[opt.event]}に出られる` : ''}`, good: true });
        st.achievements.push(`${opt.name} ${EVENT_LABELS[opt.event]} 優勝`);
      } else marks.push('組1着');
    }
    this.setStamina(S.raceStamina, changes);
    if (st.stamina < S.tiredLine && this.rng.chance(S.conditionDownChanceTired)) this.setCondition(-1, changes);
    const rec: RaceRecord = {
      turn: st.turn,
      raceId: opt.meetId,
      name: opt.name,
      detail: `${EVENT_LABELS[opt.event]} ${opt.heatLabel}`,
      timeS: result.player.timeS,
      rank: result.player.place,
      marks,
      heat: opt.heatIndex,
    };
    st.records.push(rec);
    st.flags.actedTurn = st.turn;
    st.flags.lastMeetTurn = st.turn;
    st.history.push({ turn: st.turn, kind: 'meet', text: `${opt.name} ${EVENT_LABELS[opt.event]} ${result.player.place}着` });
    this.queueAfterRaceEvent();
    this.save();
    return { result, changes, marks };
  }

  private queueAfterRaceEvent(): void {
    for (const def of this.data.events) {
      if (def.trigger.timing !== 'afterRace' || !this.triggerOk(def.trigger, def.id)) continue;
      if (this.rng.chance(def.trigger.chance ?? 1)) {
        this.state.pendingEvents.push({ eventId: def.id });
        return;
      }
    }
  }

  // ---------------------------------------------------------------- 大会（チームで出るレース）

  /** このターンに開かれる大会 */
  teamRaceChoice(): RaceChoice | null {
    const world = this.worldRaceNow();
    if (world || this.afterGraduation) return world;
    const w = this.data.world;
    const d = this.date;
    const rule = {
      'zennihon-kanto-selection': (this.isKanto ? undefined : w.zennihonKantoSelection.regionalDateRule) ?? w.zennihonKantoSelection.dateRule,
      izumo: w.izumo.dateRule,
      'hakone-qualifier': w.hakoneQualifier.dateRule,
      zennihon: w.zennihon.dateRule,
      hakone: w.hakone.dateRule,
    } as const;
    // 関東以外の大学は箱嶺の予選会に出られない（関東の大学だけの大会）ので、その週は大会なし
    return TEAM_RACES.find((c) => (this.isKanto || c !== 'hakone-qualifier') && turnInYearOf(rule[c].month, halfOfDateRule(rule[c])) === d.turnInYear) ?? null;
  }

  private raceNameOf(choice: RaceChoice): string {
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

  /** 部内選考の距離と定員 */
  private selectionSpec(choice: RaceChoice, edition: number): { km: number; slots: number; intlMax?: number } {
    const w = this.data.world;
    // 予選会・選考会は選ばれた全員が走るので、留学生は出走の上限まで
    const q = (d: typeof w.hakoneQualifier, km: number) => ({ km, slots: d.format.maxStartersPerTeam, intlMax: resolveRuleSet(d.ruleSets, edition).international?.runMax });
    if (choice === 'hakone-qualifier') return q(w.hakoneQualifier, 21.0975);
    if (choice === 'zennihon-kanto-selection') return q(w.zennihonKantoSelection, 10);
    const race = choice === 'hakone' ? w.hakone : choice === 'zennihon' ? w.zennihon : w.izumo;
    const rs = resolveRuleSet(race.ruleSets, edition);
    const km = race.sections.reduce((s, x) => s + x.distanceKm, 0) / race.sections.length;
    return { km, slots: rs.entry.teamEntryMax, intlMax: rs.entry.international?.entryMax };
  }

  /** 自分の大学の部員（自分を含む） */
  members(): Runner[] {
    return [this.state.player, ...this.state.teammates];
  }

  /**
   * 大会の準備（出場校・部内選考・オーダー）。重いので画面は読み込み中を出す。
   * 同じターンでもう一度呼ぶと同じものを返す。
   */
  prepareTeamRace(): { session: RaceSession; info: TeamRaceInfo } | null {
    const choice = this.teamRaceChoice();
    if (!choice) return null;
    if (this.raceSession && this.raceInfo && this.state.flags.raceTurn === this.state.turn) return { session: this.raceSession, info: this.raceInfo };
    if (choice === 'world-student' || choice === 'world-champs') return this.prepareWorldRace(choice);
    const st = this.state;
    const d = this.date;
    const w = this.data.world;
    const probe = new RaceSession({ world: w, choice, season: d.season, seed: st.seed });
    const spec = this.selectionSpec(choice, this.editionOf(choice, probe.year));
    const selection = runSelection(this.members(), spec.km, spec.slots, st.coachEval, Rng.fromSeed(`${st.seed}:selection:${st.turn}`), spec.intlMax);
    const selectedIds = new Set(selection.filter((r) => r.selected).map((r) => r.runnerId));
    const rosters = buildRosters(w, `${st.seed}:y${d.year}`);
    const links = this.bondLinks();
    const me = st.player.id;
    const own = this.members().map((r) => {
      if (r.id === me && links.size > 0) return { ...r, bondWith: Object.fromEntries(links) };
      const b = links.get(r.id);
      return b ? { ...r, bondWith: { [me]: b } } : r;
    });
    // 自分の大学：まずは選ばれた選手で出場校を決める
    rosters.set(
      st.universityId,
      own.filter((r) => selectedIds.has(r.id)),
    );
    const overrides = {
      rosters,
      hakoneStandings: st.season.hakoneStandings,
      zennihonStandings: st.season.zennihonStandings,
      zksPassed: st.season.zksPassed,
      hakoneQualifier: st.season.hakoneQualifier,
      myTeamId: st.universityId,
      region: this.university.region,
      regionalRanking: st.season.regionalRanking,
    };
    let session = new RaceSession({ world: w, choice, season: d.season, seed: `${st.seed}:race:${st.turn}`, overrides });
    session.prepare();
    const ownInField = session.teams().some((t) => t.teamId === st.universityId);
    if (!ownInField) {
      // 大学が出ないとき：連合チームに選ばれることがある（箱根）。部員を全員渡して作り直す
      rosters.set(st.universityId, own);
      session = new RaceSession({ world: w, choice, season: d.season, seed: `${st.seed}:race:${st.turn}`, overrides: { ...overrides, rosters } });
      session.prepare();
    }
    let myTeam = session.teamOfRunner(st.player.id);
    // 駅伝：区間に走る選手も、選考レースの出来と監督の抜擢で決める（予想タイムだけで決めない）
    let orderChanges: TeamRaceInfo['orderChanges'];
    if (ownInField && myTeam !== SELECT_TEAM_ID && session.ekidenData) {
      session.setMyTeam(st.universityId);
      orderChanges = this.adjustOrder(session, selection, spec.km);
      myTeam = session.myOrder().includes(st.player.id) ? st.universityId : null;
    }
    let participation: TeamRaceInfo['participation'];
    if (myTeam === SELECT_TEAM_ID) participation = 'select';
    else if (myTeam) participation = 'team';
    else if (ownInField) participation = 'bench';
    else participation = 'none';
    // 怪我をしていたら出られない（部内選考で外れている）
    const myTeamId = myTeam ?? st.universityId;
    session.setMyTeam(myTeamId, true);
    const info: TeamRaceInfo = { choice, name: this.raceNameOf(choice), selection, slots: spec.slots, participation, myTeamId, orderChanges };
    if (participation === 'bench' && session.myEntry().some((r) => r.id === st.player.id)) info.reserve = true;
    if (participation === 'none' || (participation === 'select' && !ownInField)) info.notEntered = this.notEnteredReason(choice);
    this.raceSession = session;
    this.raceInfo = info;
    st.flags.raceTurn = st.turn;
    if (participation === 'team' || participation === 'select') {
      st.history.push({ turn: st.turn, kind: 'selection', text: `${info.name}のメンバーに選ばれた` });
      if (choice === 'hakone') st.flags.hakoneSelected = true;
    }
    return { session, info };
  }

  /**
   * 駅伝の区間の入れかえ：登録メンバーのうち、選考レースの出来を入れた評価が区間の選手より良い補欠を入れる。
   * さらに監督がときどき補欠の 1〜2年生（または評価の高い自分）を区間に大抜擢する
   */
  private adjustOrder(session: RaceSession, selection: SelectionRow[], km: number): TeamRaceInfo['orderChanges'] {
    const order = session.myOrder();
    if (order.length === 0) return undefined;
    const trial = new Map(selection.map((r) => [r.runnerId, r.trial]));
    const score = (r: Runner) => flatTime(r.ability, km) * (1 + (trial.get(r.id) ?? 0) * S.orderTrialWeight);
    const byId = new Map(session.myEntry().map((r) => [r.id, r]));
    const ins: string[] = [];
    const outs: string[] = [];
    const reserves = session.myReserves().sort((a, b) => score(a) - score(b));
    for (const r of reserves) {
      const cur = session.myOrder();
      // 区間の中でいちばん評価の低い選手（いま入れた選手はのぞく）
      let worst = -1;
      for (let i = 0; i < cur.length; i++) {
        const x = byId.get(cur[i]);
        if (!x || ins.includes(x.id) || session.swapProblem(i, r.id)) continue;
        if (worst < 0 || score(x) > score(byId.get(cur[worst])!)) worst = i;
      }
      if (worst < 0 || score(r) >= score(byId.get(cur[worst])!)) continue;
      outs.push(cur[worst]);
      ins.push(r.id);
      session.swap(worst, r.id);
    }
    // 監督の大抜擢
    const rng = Rng.fromSeed(`${this.state.seed}:order:${this.state.turn}`);
    const me = this.state.player.id;
    const cands = session.myReserves().filter((r) => r.grade <= 2 || r.id === me);
    const mine = cands.find((r) => r.id === me);
    const meChance = mine ? S.orderBakutekiChance + Math.max(0, this.state.coachEval - 50) * S.selectionBakutekiCoach : 0;
    const pick = mine && rng.chance(meChance) ? mine : cands.length > 0 && rng.chance(S.orderBakutekiChance) ? cands[rng.int(0, cands.length - 1)] : null;
    let bakuteki: string | null = null;
    if (pick) {
      const cur = session.myOrder();
      let worst = -1;
      for (let i = 0; i < cur.length; i++) {
        const x = byId.get(cur[i]);
        if (!x || ins.includes(x.id) || x.id === me || session.swapProblem(i, pick.id)) continue;
        if (worst < 0 || score(x) > score(byId.get(cur[worst])!)) worst = i;
      }
      if (worst >= 0) {
        outs.push(cur[worst]);
        session.swap(worst, pick.id);
        bakuteki = pick.id;
      }
    }
    return { in: ins, out: outs.filter((id) => !session.myOrder().includes(id)), bakuteki };
  }

  /** 大学が大会に出られない理由（予選会・選考会はシード校なので出ない） */
  private notEnteredReason(choice: RaceChoice): { reason: string; seeded: boolean } {
    if (choice === 'newyear' || choice === 'world-student' || choice === 'world-champs' || choice === 'online-solo') return { reason: '', seeded: false };
    const uni = this.university.name;
    const hakone = this.raceNameOf('hakone');
    const zennihon = this.raceNameOf('zennihon');
    const region = this.university.region;
    if (!this.isKanto) {
      switch (choice) {
        case 'hakone':
        case 'hakone-qualifier':
          return { reason: `${hakone}は関東の大学だけが出られる大会です。${region}の${uni}は出場できません`, seeded: false };
        case 'zennihon':
          return { reason: `${uni}は${this.raceNameOf('zennihon-kanto-selection')}を通過できず、${zennihon}の出場権を逃しました`, seeded: false };
        case 'izumo':
          return { reason: `${uni}は${this.raceNameOf('izumo')}の${region}代表に選ばれませんでした（${this.raceNameOf('zennihon-kanto-selection')}の順位で決まります）`, seeded: false };
        default:
          break;
      }
    }
    switch (choice) {
      case 'hakone-qualifier':
        return { reason: `${uni}は前回の${hakone}でシード権を取っているので、${this.raceNameOf(choice)}は走りません`, seeded: true };
      case 'zennihon-kanto-selection':
        return { reason: `${uni}は前回の${zennihon}でシード権を取っているので、${this.raceNameOf(choice)}は走りません`, seeded: true };
      case 'hakone':
        return {
          reason: `${uni}は${this.raceNameOf('hakone-qualifier')}で敗退し、${hakone}の出場権を逃しました${this.state.player.international ? '（留学生は連合チームの選考の対象外です）' : ''}`,
          seeded: false,
        };
      case 'zennihon':
        return { reason: `${uni}は${this.raceNameOf('zennihon-kanto-selection')}を通過できず、${zennihon}の出場権を逃しました`, seeded: false };
      case 'izumo':
        return { reason: `${this.raceNameOf('izumo')}は前回の${hakone}のシード校が出る大会です。${uni}は出場権がありません`, seeded: false };
    }
  }

  private editionOf(choice: RaceChoice, year: number): number {
    const w = this.data.world;
    const race = choice === 'zennihon' ? w.zennihon : choice === 'izumo' ? w.izumo : w.hakone;
    return year - race.editionRule.baseYear + race.editionRule.baseEdition;
  }

  /** 大会が終わったあと：結果を読み、出場校の情報・自分の記録・経験点を更新する */
  finishTeamRace(): RaceOutcome {
    const st = this.state;
    const session = this.raceSession;
    const info = this.raceInfo;
    if (!session || !info) throw new Error('no race');
    if (!session.finished) {
      // まだ走り終わっていなければ最後まで計算する
      let v = session.currentViewer ?? session.start();
      for (;;) {
        v.skipToEnd();
        const next = session.nextDay();
        if (!next) break;
        v = next;
      }
    }
    const changes: Change[] = [];
    let record: RaceRecord | null = null;
    let teamRank: number | null = null;
    let teamPassed: boolean | undefined;
    const me = st.player.id;
    const ek = session.ekidenResult();
    const qr = session.qualifierResult();
    const label = `${session.title}`;
    if (ek) {
      const order = ek.overall.filter((t) => t.teamId !== SELECT_TEAM_ID && t.rank !== null).map((t) => t.teamId);
      if (info.choice === 'hakone') st.season.hakoneStandings = mergeStandings(order, st.season.hakoneStandings);
      if (info.choice === 'zennihon') st.season.zennihonStandings = mergeStandings(order, st.season.zennihonStandings);
      teamRank = ek.overall.find((t) => t.teamId === info.myTeamId)?.rank ?? null;
      const sec = ek.days.flatMap((d) => d.sections).find((s) => s.runnerId === me);
      if (sec) {
        const n = ek.overall.length;
        const marks: string[] = [];
        if (sec.rank === 1) marks.push('区間賞');
        if (sec.isSectionRecord) marks.push('区間新');
        record = { turn: st.turn, raceId: info.choice, name: label, detail: `${sec.sectionNo}区`, timeS: sec.timeS, rank: sec.rank, marks };
        this.rewardRace(sec.rank, n, marks, changes);
        for (const m of marks) st.achievements.push(`${label} ${sec.sectionNo}区 ${m}`);
        if (teamRank === 1) st.achievements.push(`${label} 総合優勝`);
      }
    }
    const world = session.worldData;
    if (qr) {
      const passed = qr.teams.filter((t) => t.passed).map((t) => t.teamId);
      if (world) {
        // 世界大会：予選会の通過はない
      } else if (info.choice === 'hakone-qualifier') {
        st.season.hakoneQualifier = {
          passed,
          individuals: qr.individuals.map((r) => ({ runnerId: r.runnerId, teamId: r.teamId, name: r.name, timeS: r.timeS, place: r.place })),
        };
      } else if (this.isKanto) st.season.zksPassed = passed;
      else {
        // 関東以外：地区選考会の順位（全日本・出雲の地区代表に使う。関東の選考会は全日本のときに自動で走らせる）
        st.season.regionalRanking = [...qr.teams].sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999)).map((x) => x.teamId);
      }
      const t = qr.teams.find((x) => x.teamId === st.universityId);
      teamRank = t?.rank ?? null;
      teamPassed = t?.passed;
      const row = qr.individuals.find((r) => r.runnerId === me);
      if (row) {
        const marks: string[] = [];
        const ev = world ? world.event : info.choice === 'hakone-qualifier' ? 'half' : 'm10000';
        if (st.player.pb[ev] === undefined || row.timeS < st.player.pb[ev]!) {
          st.player.pb = updatePb(st.player.pb, ev, row.timeS);
          marks.push('自己ベスト');
          this.applyRecords(ev, row.timeS, marks, changes);
        }
        const medal = world && row.place <= 3 ? MEDALS[row.place - 1] : null;
        if (medal) marks.push(medal);
        else if (row.place === 1) marks.push('個人1位');
        record = {
          turn: st.turn,
          raceId: info.choice,
          name: label,
          detail: world ? EVENT_LABELS[world.event] : info.choice === 'hakone-qualifier' ? 'ハーフ' : '10000m',
          timeS: row.timeS,
          rank: row.place,
          marks,
        };
        this.rewardRace(row.place, qr.individuals.length, marks, changes);
        if (medal) {
          st.achievements.push(`${label} ${medal}`);
          this.addExp('all', BALANCE.world.medalExp, changes);
          changes.push({ text: `${world!.names.short}で${medal}！`, good: true });
        } else if (row.place === 1) st.achievements.push(`${label} 個人1位`);
        // 団体（3人の合計）のメダル
        if (world && world.format.countedTop > 1 && t?.rank && t.rank <= 3) st.achievements.push(`${label} 団体${MEDALS[t.rank - 1]}`);
      }
      if (!world && t?.passed && info.participation === 'team') st.achievements.push(`${label} 通過`);
    }
    if (record) {
      st.records.push(record);
      st.flags.actedTurn = st.turn;
      st.history.push({ turn: st.turn, kind: 'race', text: `${label} ${record.detail} ${record.rank ?? '-'}位` });
      // 卒業後（世界選手権）は大学の監督の講評などのイベントはない
      if (!this.afterGraduation) this.queueAfterRaceEvent();
    }
    st.flags.raceDoneTurn = st.turn;
    this.raceSession = null;
    this.raceInfo = null;
    this.save();
    return { record, changes, teamRank, teamPassed };
  }

  /** その種目の記録（日本記録・学生記録）。タイムの速い順 */
  recordsFor(event: EventId): { def: RecordDef; timeS: number; mine: boolean }[] {
    const st = this.state;
    return (
      (this.data.records ?? [])
        // 日本記録は日本国籍の選手だけ（学生記録は留学生もふくむ）
        .filter((r) => r.event === event && !(st.player.international && r.id === 'nr'))
        .map((def) => {
          const mineS = st.recordsSet?.find((x) => x.id === def.id && x.event === event)?.timeS;
          return mineS !== undefined && mineS < def.timeS ? { def, timeS: mineS, mine: true } : { def, timeS: def.timeS, mine: false };
        })
        .sort((a, b) => a.timeS - b.timeS)
    );
  }

  /** 自己ベストのとき、日本記録・学生記録を破ったかを調べて印・経験点をつける */
  private applyRecords(event: EventId, timeS: number, marks: string[], changes: Change[]): void {
    const st = this.state;
    for (const r of this.recordsFor(event)) {
      if (timeS >= r.timeS) continue;
      marks.push(r.def.short);
      st.recordsSet = [...(st.recordsSet ?? []).filter((x) => !(x.id === r.def.id && x.event === event)), { id: r.def.id, event, timeS, turn: st.turn }];
      const exp = r.def.id === 'nr' ? S.recordExpNational : S.recordExpStudent;
      this.addExp('all', exp, changes);
      st.coachEval = Math.min(100, st.coachEval + S.coachEvalRecord);
      changes.push({ text: `${EVENT_LABELS[event]}で${r.def.label}を更新！`, good: true });
      const ach = `${EVENT_LABELS[event]} ${r.def.short}`;
      if (!st.achievements.includes(ach)) st.achievements.push(ach);
    }
  }

  private rewardRace(rank: number | null, n: number, marks: string[], changes: Change[]): void {
    const st = this.state;
    const ratio = rank !== null && n > 1 ? 1 - (rank - 1) / (n - 1) : 0.5;
    this.addExp('all', Math.round((S.raceExpBase + S.raceExpTop * ratio) * S.expScale), changes);
    if (marks.includes('区間賞')) this.addExp('all', S.sectionAwardExp, changes);
    if (marks.includes('区間新')) this.addExp('all', S.sectionRecordExp, changes);
    if (marks.includes('自己ベスト')) this.addExp('all', S.pbExp, changes);
    st.coachEval = Math.max(0, Math.min(100, st.coachEval + Math.round(S.coachEvalRaceTop * ratio) - 2));
    this.setStamina(S.raceStamina, changes);
  }

  /** 大会の準備をしていれば、その情報 */
  get currentRace(): TeamRaceInfo | null {
    return this.state.flags.raceTurn === this.state.turn ? this.raceInfo : null;
  }

  // ---------------------------------------------------------------- 能力アップ

  /** 能力を1上げるのに要る経験点 */
  abilityCost(key: keyof Ability): ExpPoints {
    const v = this.state.player.ability[key];
    const steep = Math.max(0, v - S.abilityCostSteepFrom) / S.abilityCostSteepWidth;
    const total = S.abilityCostBase * (1 + Math.max(0, v - S.abilityCostFrom) / S.abilityCostSlope) * (1 + steep * steep);
    const cost = zeroExp();
    const w = S.abilityExp[key];
    for (const k of EXP_KINDS) if (w[k]) cost[k] = Math.ceil(total * w[k]!);
    return cost;
  }

  private canPay(cost: ExpPoints): boolean {
    return EXP_KINDS.every((k) => this.state.exp[k] >= cost[k]);
  }

  private pay(cost: ExpPoints): void {
    for (const k of EXP_KINDS) this.state.exp[k] -= cost[k];
  }

  canRaise(key: keyof Ability): boolean {
    return this.state.player.ability[key] < BALANCE.stat.max && this.canPay(this.abilityCost(key));
  }

  raiseAbility(key: keyof Ability, times = 1): number {
    let n = 0;
    while (n < times && this.canRaise(key)) {
      this.pay(this.abilityCost(key));
      this.state.player.ability[key] += 1;
      n++;
    }
    if (n > 0) this.state.history.push({ turn: this.state.turn, kind: 'ability', text: `${abilityLabel(key)} +${n}` });
    return n;
  }

  /** 取れる特殊能力（青）と、消せる赤特 */
  specialOptions(): { def: SpecialAbilityDef; cost: ExpPoints; hint: boolean; kind: 'learn' | 'remove'; canPay: boolean }[] {
    const p = this.state.player;
    const out: { def: SpecialAbilityDef; cost: ExpPoints; hint: boolean; kind: 'learn' | 'remove'; canPay: boolean }[] = [];
    for (const def of this.specials.values()) {
      if (def.color === 'blue') {
        if (p.specials.includes(def.id)) continue;
        // 金特を持っていれば元の青特はいらない
        if ([...this.specials.values()].some((g) => g.upgradeOf === def.id && p.specials.includes(g.id))) continue;
        const hint = this.state.hints.includes(def.id);
        const total = Math.round(S.specialCost * (hint ? S.specialHintDiscount : 1));
        const cost = { ...zeroExp(), technique: Math.ceil(total / 2), mental: Math.floor(total / 2) };
        out.push({ def, cost, hint, kind: 'learn', canPay: this.canPay(cost) });
      } else if (def.color === 'red' && p.specials.includes(def.id)) {
        const cost = { ...zeroExp(), mental: S.removeRedCost };
        out.push({ def, cost, hint: false, kind: 'remove', canPay: this.canPay(cost) });
      }
    }
    return out.sort((a, b) => Number(b.hint) - Number(a.hint));
  }

  learnSpecial(id: string): boolean {
    const opt = this.specialOptions().find((o) => o.def.id === id);
    if (!opt || !opt.canPay) return false;
    this.pay(opt.cost);
    const p = this.state.player;
    if (opt.kind === 'remove') p.specials = p.specials.filter((s) => s !== id);
    else this.addSpecial(id, []);
    this.state.hints = this.state.hints.filter((h) => h !== id);
    this.state.history.push({ turn: this.state.turn, kind: 'ability', text: `${opt.kind === 'remove' ? '克服' : '習得'}：${opt.def.name}` });
    this.save();
    return true;
  }

  // ---------------------------------------------------------------- 広告の報酬

  grantAdReward(placement: AdPlacement): Change[] {
    const out: Change[] = [];
    const A = BALANCE.ads;
    switch (placement) {
      case 'exp_boost':
        this.state.expBoostNext = true;
        out.push({ text: `次の練習の経験点が ${A.expBoostMultiplier} 倍！`, good: true });
        break;
      case 'stamina_recover': {
        this.setStamina(A.staminaRecover, out);
        const inj = this.state.player.injury;
        if (inj && inj.weeksLeft > 0) {
          inj.weeksLeft = Math.max(0, inj.weeksLeft - A.injuryWeeksReduce);
          out.push({ text: '怪我の治りが早まった', good: true });
        }
        break;
      }
      case 'meet_bonus':
        this.addExp('all', A.meetBonusExp, out);
        break;
      case 'ending_bonus':
        this.addExp('all', A.meetBonusExp * 2, out);
        break;
    }
    this.save();
    return out;
  }

  // ---------------------------------------------------------------- 世界大会（日本代表）

  /** 4年間が終わったあとの、世界選手権だけのターン */
  get afterGraduation(): boolean {
    return this.state.turn >= TOTAL_TURNS;
  }

  private worldData(choice: 'world-student' | 'world-champs'): WorldRaceData | null {
    return worldRaceOf(this.data.world, choice);
  }

  /** 自分が代表になる国（日本。留学生なら母国） */
  private homeOf(d: WorldRaceData): { id: string; name: string } {
    const home = this.state.player.international ? d.countries.find((c) => c.id === d.intlHome) : undefined;
    return home ?? d.japan;
  }

  private worldKey(choice: 'world-student' | 'world-champs', year = this.date.year): string {
    return choice === 'world-student' ? `${choice}:${year}` : choice;
  }

  /** 世界学生大会が開かれるターン（年度の何ターン目） */
  private worldTurnInYear(d: WorldRaceData): number {
    return turnInYearOf(d.dateRule.month, halfOfDateRule(d.dateRule));
  }

  /** このターンに走る世界大会（代表に選ばれているときだけ） */
  private worldRaceNow(): RaceChoice | null {
    const st = this.state;
    if (this.afterGraduation) return st.world?.[this.worldKey('world-champs')]?.selected ? 'world-champs' : null;
    const d = this.worldData('world-student');
    if (!d || this.date.turnInYear !== this.worldTurnInYear(d)) return null;
    return st.world?.[this.worldKey('world-student')]?.selected ? 'world-student' : null;
  }

  /** 基準を 1 つずつ見る（atTurn の時点で） */
  private criterionMet(c: WorldCriterionData, atTurn: number): boolean {
    const st = this.state;
    const recent = (r: RaceRecord, within: number) => r.turn <= atTurn && atTurn - r.turn <= within;
    switch (c.kind) {
      case 'pb':
        return (st.player.pb[c.event] ?? Infinity) <= c.maxS;
      case 'meetPlace':
        return st.records.some((r) => r.raceId === c.meetId && r.heat === 0 && r.rank !== null && r.rank <= c.maxPlace && recent(r, c.withinTurns));
      case 'sectionAward':
        return st.records.some((r) => c.races.includes(r.raceId) && r.marks.includes('区間賞') && recent(r, c.withinTurns));
      case 'worldPlace':
        return st.records.some((r) => r.raceId === c.raceId && r.rank !== null && r.rank <= c.maxPlace);
    }
  }

  /**
   * 世界大会の代表選考の様子（予定の画面に出す）。
   * state：before = まだ決まっていない / selected = 選ばれた / not = 選ばれなかった / closed = もう出られない
   */
  worldStatus(): WorldStatusView[] {
    const st = this.state;
    const out: WorldStatusView[] = [];
    const ws = this.worldData('world-student');
    if (ws) {
      const grades = ws.selection.grades ?? [];
      const decide = ws.selection.decideTurnInYear ?? 0;
      const raceT = this.worldTurnInYear(ws);
      // 次に代表を決める年（まだ出られる年）
      let year: number | null = null;
      for (let y = this.date.year; y <= S.years; y++) {
        const grade = st.player.grade + (y - this.date.year);
        if (!grades.includes(grade)) continue;
        if (y === this.date.year && this.date.turnInYear > raceT) continue;
        year = y;
        break;
      }
      const dec = year !== null ? st.world?.[this.worldKey('world-student', year)] : undefined;
      const when = year !== null ? `${year}年目 ${ws.dateRule.month}月（代表は${(((decide >> 1) + 3) % 12) + 1}月に決まる）` : '';
      out.push({
        choice: 'world-student',
        name: ws.names.short,
        event: ws.event,
        when,
        note: `${grades.join('・')}年生の夏。どれか1つを満たせば代表に選ばれる`,
        criteria: ws.selection.criteria.map((c) => ({ label: c.label, met: this.criterionMet(c, st.turn) })),
        home: this.homeOf(ws).name,
        state: year === null ? 'closed' : dec ? (dec.selected ? 'selected' : 'not') : 'before',
      });
    }
    const wc = this.worldData('world-champs');
    if (wc) {
      const dec = st.world?.[this.worldKey('world-champs')];
      out.push({
        choice: 'world-champs',
        name: wc.names.short,
        event: wc.event,
        when: '4年間を終えたあと（卒業後）',
        note: 'どれか1つを満たして卒業すれば代表に選ばれる',
        criteria: wc.selection.criteria.map((c) => ({ label: c.label, met: this.criterionMet(c, st.turn) })),
        home: this.homeOf(wc).name,
        state: dec ? (dec.selected ? 'selected' : 'not') : 'before',
      });
    }
    return out;
  }

  /** 代表を決める日なら決める（決めたら true＝選ばれた） */
  private decideWorld(choice: 'world-student' | 'world-champs', out: Change[]): boolean {
    const st = this.state;
    const d = this.worldData(choice);
    if (!d) return false;
    if (choice === 'world-student') {
      if (!(d.selection.grades ?? []).includes(st.player.grade) || this.date.turnInYear !== (d.selection.decideTurnInYear ?? 0)) return false;
    }
    const key = this.worldKey(choice);
    if (st.world?.[key]) return st.world[key].selected;
    const selected = d.selection.criteria.some((c) => this.criterionMet(c, st.turn));
    st.world = { ...(st.world ?? {}), [key]: { selected, turn: st.turn } };
    if (selected) {
      const home = this.homeOf(d).name;
      const text = `${choice === 'world-champs' ? '卒業後、' : ''}${d.names.short}の${home}代表に選ばれた！`;
      out.unshift({ text, good: true });
      st.history.push({ turn: st.turn, kind: 'selection', text });
      st.achievements.push(`${d.names.short} ${home}代表`);
      this.addExp('all', BALANCE.world.selectedExp, out);
    } else if (choice === 'world-student') {
      st.history.push({ turn: st.turn, kind: 'info', text: `${d.names.short}の代表には選ばれなかった` });
    }
    return selected;
  }

  /** 世界大会の準備：日本（自分＋架空の代表）と各国の選手 */
  private prepareWorldRace(choice: 'world-student' | 'world-champs'): { session: RaceSession; info: TeamRaceInfo } {
    const st = this.state;
    const w = this.data.world;
    const data = this.worldData(choice)!;
    const me = st.player;
    const injured = this.injured;
    const home = this.homeOf(data);
    const overrides = {
      rosters: new Map([[home.id, injured ? [] : [me]]]),
      hakoneStandings: st.season.hakoneStandings,
      zennihonStandings: st.season.zennihonStandings,
      myTeamId: home.id,
    };
    const session = new RaceSession({ world: w, choice, season: this.date.season, seed: `${st.seed}:race:${st.turn}`, overrides });
    session.prepare();
    session.setMyTeam(home.id, true);
    const team = (session.rosters.get(home.id) ?? []).slice(0, data.format.maxStartersPerTeam);
    const selection: SelectionRow[] = team.map((r, i) => ({
      runnerId: r.id,
      name: r.name,
      grade: r.grade,
      isPlayer: r.id === me.id,
      scoreS: 0,
      rank: i + 1,
      selected: true,
      injured: false,
      trial: 0,
      baseRank: i + 1,
    }));
    const info: TeamRaceInfo = {
      choice,
      name: data.names.short,
      selection,
      slots: data.format.maxStartersPerTeam,
      participation: injured ? 'none' : 'team',
      myTeamId: home.id,
      world: true,
    };
    if (injured) info.notEntered = { reason: '怪我のため、代表を辞退した', seeded: false };
    this.raceSession = session;
    this.raceInfo = info;
    st.flags.raceTurn = st.turn;
    return { session, info };
  }

  // ---------------------------------------------------------------- 次のターンへ

  /** 次のターンに進める。大会のターンで大会をまだ計算していなければ、ここで計算する */
  advance(): { newYear: boolean; changes: Change[]; finished: boolean } {
    const st = this.state;
    if (st.finished) return { newYear: false, changes: [], finished: true };
    if (st.pendingEvents.length > 0) throw new Error('イベントが残っています');
    const changes: Change[] = [];
    if (this.teamRaceChoice() && st.flags.raceDoneTurn !== st.turn) {
      this.prepareTeamRace();
      changes.push(...this.finishTeamRace().changes);
      // 大会のあとのイベントは次のターンに見せる
    }
    const inj = st.player.injury;
    if (inj && inj.weeksLeft > 0) {
      inj.weeksLeft--;
      if (inj.weeksLeft <= 0) {
        delete st.player.injury;
        changes.push({ text: '怪我が治った！', good: true });
      }
    }
    // 行動しなかったターン（怪我など）は少し体力が戻る
    if (!this.acted) this.setStamina(10, changes);
    st.turn++;
    this.raceSession = null;
    this.raceInfo = null;
    let newYear = false;
    if (st.turn >= TOTAL_TURNS) {
      // 4年間が終わった：世界選手権の代表に選ばれたら、卒業後に 1 ターンだけ続く
      if (!(st.turn === TOTAL_TURNS && this.decideWorld('world-champs', changes))) st.finished = true;
    } else {
      if (st.turn % S.turnsPerYear === 0) {
        newYear = true;
        this.newYear(changes);
      }
      this.decideWorld('world-student', changes);
    }
    this.save();
    if (!st.finished) this.beginTurn();
    return { newYear, changes, finished: st.finished };
  }

  private newYear(out: Change[]): void {
    const st = this.state;
    const year = this.date.year;
    const univ = this.university;
    // 4年生は卒業。残りは学年が上がって成長する
    st.teammates = st.teammates
      .filter((r) => r.grade < 4)
      .map((r) => {
        const g = (S.teammateGrowthPerYear[r.grade - 1] ?? 0) * (S.growthTeammateMul[r.growth ?? 'normal'][r.grade - 1] ?? 1);
        const a = { ...r.ability };
        for (const k of ABILITY_KEYS) a[k] = clampStat(a[k] + g * (k === 'speed' || k === 'stamina' ? 1 : 0.6) + this.rng.normal(0, 1));
        return { ...r, grade: (r.grade + 1) as Runner['grade'], ability: a };
      });
    const fresh = generateRoster({ ...univ, internationals: 0 }, `${st.seed}:fresh:${year}`, this.data.world.names, this.data.world.specials)
      .filter((r) => r.grade === 1)
      .slice(0, S.freshmenPerYear)
      .map((r, i) => withGrowth({ ...r, id: `${univ.id}-y${year}-${i + 1}` }, st.seed));
    // 留学生のいる大学は、卒業でへったら新しい留学生が1人入る（自分が留学生のときは入らない）
    const intlPool = this.data.world.names.intl;
    if (intlPool && fresh.length > 0 && !st.player.international && st.teammates.filter((r) => r.international).length < (univ.internationals ?? 0)) {
      const last = fresh.length - 1;
      fresh[last] = withGrowth(generateInternational(univ, `${st.seed}:fresh:${year}`, intlPool, this.data.world.specials, 1, fresh[last].id), st.seed);
    }
    st.teammates.push(...fresh);
    st.player.grade = Math.min(4, st.player.grade + 1) as Runner['grade'];
    st.season.zksPassed = undefined;
    st.season.regionalRanking = undefined;
    st.season.hakoneQualifier = undefined;
    st.camp = null;
    delete st.flags.hakoneSelected;
    out.push({ text: `${year}年目の春。${st.player.grade}年生になった！`, good: true });
    this.linkCompanionRunners();
  }

  // ---------------------------------------------------------------- おわり

  /** 総合評価 */
  finalScore(): number {
    const p = this.state.player;
    let score = overallOf(p.ability) * 10;
    for (const id of p.specials) {
      const c = this.specials.get(id)?.color;
      score += c === 'gold' ? S.scoreGold : c === 'blue' ? S.scoreBlue : S.scoreRed;
    }
    score += this.state.achievements.length * S.scorePerAchievement;
    return Math.max(0, Math.round(score));
  }

  /** 育成を終えて選手カードを作る（now は作った日時。ISO 文字列） */
  makeObCard(now: string): ObCard {
    const p = this.state.player;
    const runner: Runner = { ...p, ability: { ...p.ability }, specials: [...p.specials], pb: { ...p.pb }, grade: 4, condition: 0, fatigue: 0, isPlayer: false };
    delete runner.injury;
    return {
      id: `ob-${this.state.seed}-${p.id}`,
      createdAt: now,
      runner,
      overallScore: this.finalScore(),
      achievements: [...this.state.achievements],
      faceSeed: this.state.faceSeed,
    };
  }
}

/** 絆の段階（0〜3） */
/**
 * 経歴と伸び方を乱数で決める（選手をつくる画面で「引き直し」に使う）。
 * 経歴を指定すると、その経歴に合った伸び方の出やすさで伸び方だけを決める
 */
/** 経歴ガチャのレア度 */
export function profileRarity(background: BackgroundId): ProfileRarity {
  return S.backgrounds[background].rarity;
}

/** 経歴が入学時にくれる特殊能力（無ければ null） */
export function profileSpecial(background: BackgroundId): string | null {
  return S.backgrounds[background].special ?? null;
}

export function rollProfile(seed: string, background?: BackgroundId): { background: BackgroundId; growth: GrowthType } {
  const rng = Rng.fromSeed(`${seed}:background`);
  const rolled = rng.weighted(BACKGROUND_IDS, (b) => S.backgrounds[b].weight);
  const bg = background ?? rolled;
  const weights = S.backgrounds[bg].growth ?? S.growthWeights;
  return { background: bg, growth: rng.weighted(GROWTH_TYPES, (g) => weights[g]) };
}

/** チームメイトに伸び方をつける（選手ごとに決まった乱数なので、何度呼んでも同じ） */
function withGrowth(r: Runner, seed: string): Runner {
  if (r.growth) return r;
  const growth = Rng.fromSeed(`${seed}:growth:${r.id}`).weighted(GROWTH_TYPES, (g) => S.growthWeights[g]);
  return { ...r, growth };
}

export function bondStage(bond: number): number {
  return S.bondStages.filter((x) => bond >= x).length;
}

/** 怪我の危険度：0 = 低い / 1 = 注意 / 2 = 危険 */
export function injuryRisk(pct: number): 0 | 1 | 2 {
  const [warn, danger] = S.injuryRiskLevels;
  return pct >= danger ? 2 : pct >= warn ? 1 : 0;
}

/** 総合評価のランク（境目は balance.ts の success.scoreRanks） */
export function scoreRank(score: number): Rank {
  for (const [rank, min] of S.scoreRanks) if (score >= min) return rank;
  return 'G';
}

function abilityLabel(key: keyof Ability): string {
  const labels: Record<keyof Ability, string> = {
    speed: 'スピード',
    stamina: 'スタミナ',
    guts: '根性',
    uphill: '上り適性',
    downhill: '下り適性',
    stability: '安定感',
    judgment: '判断力',
    heatTolerance: '暑さ耐性',
    coldTolerance: '寒さ耐性',
  };
  return labels[key];
}

/** 大会の順位を先頭に、出ていない大学は前の順のまま後ろにつける */
function mergeStandings(order: readonly string[], prev: readonly string[]): string[] {
  const set = new Set(order);
  return [...order, ...prev.filter((id) => !set.has(id))];
}
