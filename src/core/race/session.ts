/**
 * 大会モード（観戦）の1回分の流れ：
 *   大会と年度を選ぶ → prepare()（出場校とオーダーを決める。前段の予選会などは裏で走らせる）
 *   → 自分のチームを選ぶ・オーダーを入れ替える → start() で観戦 → （箱根は）nextDay() → 結果
 */
import { BALANCE } from '../balance';
import { Rng } from '../rng';
import { generateRoster, rollCondition, type University } from '../teams/generate';
import type { EkidenData, InternationalRule, QualifierData, WorldRaceData } from '../types/data';
import type { EkidenResult, IndividualResult, LegCourse, SimParticipant } from '../types/race';
import type { Condition, Runner } from '../types/runner';
import { EkidenRace, sectionCourses, type EkidenTeamEntry } from './ekidenRace';
import { intlOrderProblem } from './international';
import { autoOrder, pickEntry, predictLegTime } from './order';
import { HakoneQualifierSim, HeatSelectionSim, type QualifierResult } from './qualifier';
import { buildHakoneField, editionForYear, initialHakoneStandings, resolveRuleSet } from './rules';
import {
  buildRosters,
  dayWeights,
  intlOrderRule,
  runHakoneQualifierFor,
  runZennihonKantoSelection,
  SELECT_TEAM_ID,
  selectionDataFor,
  simpleEkidenEntries,
  hakoneEntries,
  type Rosters,
  type WorldData,
} from './season';
import { buildSoloSpec, type SoloSpec } from './solo';
import { countryRunners, japanMates, worldStarters } from './world';
import { EkidenDayViewer, HeatsViewer, QualifierViewer, type RaceViewer } from './viewer';

/** 大会当日の調子。育成モードの自分は、その時の調子のまま走る */
function raceDayCondition(rng: Rng, r: Runner): Condition {
  const c = rollCondition(rng, r.ability.stability);
  return r.isPlayer ? r.condition : c;
}

export type RaceChoice = 'izumo' | 'zennihon' | 'hakone' | 'hakone-qualifier' | 'zennihon-kanto-selection' | 'newyear' | 'world-student' | 'world-champs' | 'online-solo';

/** ニューイヤー駅伝の実業団チームの部員の数 */
const CORPORATE_ROSTER = 16;

export interface RaceMenuItem {
  choice: RaceChoice;
  name: string;
  short: string;
  /** 開催月 */
  month: number;
  /** 年度の何年に開かれるか（箱根は年度の翌年の1月） */
  yearOffset: number;
  /** 「6区間 45.1km」など */
  summary: string;
  days: number;
}

/** 大会の一覧（大会選択画面用。並びはシーズンの順） */
export function raceMenu(world: WorldData): RaceMenuItem[] {
  const ek = (choice: RaceChoice, r: EkidenData, yearOffset: number): RaceMenuItem => ({
    choice,
    name: r.names.official,
    short: r.names.short,
    month: r.dateRule.month,
    yearOffset,
    summary: `${r.sections.length}区間 ${Math.round(r.sections.reduce((s, x) => s + x.distanceKm, 0) * 10) / 10}km`,
    days: r.days.length,
  });
  const hq = world.hakoneQualifier;
  const zs = world.zennihonKantoSelection;
  return [
    {
      choice: 'zennihon-kanto-selection',
      name: zs.names.official,
      short: zs.names.short,
      month: zs.dateRule.month,
      yearOffset: 0,
      summary: `10000m ${zs.format.heats?.count ?? 4}組・${zs.format.countedTop}人の合計`,
      days: 1,
    },
    ek('izumo', world.izumo, 0),
    {
      choice: 'hakone-qualifier',
      name: hq.names.official,
      short: hq.names.short,
      month: hq.dateRule.month,
      yearOffset: 0,
      summary: `ハーフ・上位${hq.format.countedTop}人の合計`,
      days: 1,
    },
    ek('zennihon', world.zennihon, 0),
    ek('hakone', world.hakone, 1),
    ...(world.newyear ? [ek('newyear', world.newyear, 1)] : []),
    ...(['world-student', 'world-champs'] as const).flatMap((choice) => {
      const d = worldRaceOf(world, choice);
      if (!d) return [];
      const ev = d.event === 'half' ? 'ハーフ' : d.event === 'm10000' ? '10000m' : '5000m';
      return [{ choice, name: d.names.official, short: d.names.short, month: d.dateRule.month, yearOffset: 0, summary: `${ev}・${d.countries.length + 1}か国`, days: 1 }];
    }),
  ];
}

/** 世界大会のデータ（ないなら null） */
export function worldRaceOf(world: WorldData, choice: RaceChoice): WorldRaceData | null {
  if (choice === 'world-student') return world.worldStudent ?? null;
  if (choice === 'world-champs') return world.worldChamps ?? null;
  return null;
}

export interface RaceSessionInput {
  world: WorldData;
  choice: RaceChoice;
  /** 年度（4月始まり）。箱根はこの翌年の1月 */
  season: number;
  seed: string;
  /** 育成モードから使うときの上書き（なければ大会モードとして全部自動で決める） */
  overrides?: RaceSessionOverrides;
  /** オンラインの個人種目（choice が 'online-solo' のとき）。なければ架空の選手だけの 5000m */
  solo?: SoloSpec;
}

export interface RaceSessionOverrides {
  /** 大学ごとの部員（自分の大学は部内選考で選ばれた選手だけ、など） */
  rosters: Rosters;
  /** 前年の箱根の総合順位 */
  hakoneStandings: string[];
  /** 前年の全日本の順位（シード校を決める） */
  zennihonStandings: string[];
  /** 今年の全日本の関東地区選考会の通過校（全日本のとき） */
  zksPassed?: string[];
  /** 今年の箱根予選会の結果（箱根のとき） */
  hakoneQualifier?: { passed: string[]; individuals: IndividualResult[] };
  /** 応援する（自分の）チーム */
  myTeamId: string;
  /** 自分の大学の地区。関東以外なら、全日本の選考会はその地区の選考会になる */
  region?: string;
  /** 今年のその地区の選考会の順位（関東以外。全日本・出雲の地区代表に使う） */
  regionalRanking?: string[];
}

export class RaceSession {
  /** 選手ごとの指示の上限（監督モードが信頼から決める）。null ならふつう */
  directiveLimit: ((runnerId: string) => number | null) | null = null;
  readonly world: WorldData;
  readonly choice: RaceChoice;
  readonly season: number;
  readonly seed: string;
  readonly overrides?: RaceSessionOverrides;
  readonly solo: SoloSpec | null;
  readonly year: number;
  rosters: Rosters = new Map();
  edition = 0;
  title = '';
  prepared = false;
  myTeamId: string | null = null;

  // 駅伝
  private ekidenEntries: EkidenTeamEntry[] = [];
  private race: EkidenRace | null = null;
  /** 自分のチームのエントリー（補欠を含む）と、区間ごとの走者 ID */
  private myEntryList: Runner[] = [];
  private myOrderIds: string[] = [];
  private conditions = new Map<string, Condition>();

  // 予選会・選考会
  private hq: HakoneQualifierSim | null = null;
  private hs: HeatSelectionSim | null = null;
  private teamList: { teamId: string; ranked: boolean }[] = [];
  private runnerById = new Map<string, Runner>();

  /** 本戦の前に裏で走らせた予選会・選考会の結果 */
  preliminary: QualifierResult | null = null;

  constructor(input: RaceSessionInput) {
    this.world = input.world;
    this.choice = input.choice;
    this.season = input.season;
    this.seed = input.seed;
    this.overrides = input.overrides;
    this.solo = input.choice === 'online-solo' ? (input.solo ?? buildSoloSpec(input.world, { event: 'm5000', seed: input.seed, title: '5000m', me: null, opponents: [] })) : null;
    const item = raceMenu(input.world).find((m) => m.choice === input.choice);
    this.year = input.season + (item?.yearOffset ?? 0);
  }

  get ekidenData(): EkidenData | null {
    if (this.choice === 'hakone') return this.world.hakone;
    if (this.choice === 'zennihon') return this.world.zennihon;
    if (this.choice === 'izumo') return this.world.izumo;
    if (this.choice === 'newyear') return this.world.newyear ?? null;
    return null;
  }

  /** 世界大会のデータ（世界大会でなければ null） */
  get worldData(): WorldRaceData | null {
    return this.solo?.data ?? worldRaceOf(this.world, this.choice);
  }

  /** 出場校・エントリーを決める（重い処理なので画面は読み込み中を出す） */
  prepare(): void {
    if (this.prepared) return;
    const w = this.world;
    const ov = this.overrides;
    const wd = worldRaceOf(w, this.choice);
    const solo = this.solo;
    this.rosters = solo
      ? new Map(solo.runners.map((r) => [r.universityId, [r]]))
      : this.choice === 'newyear'
        ? this.corporateRosters()
        : wd
          ? this.worldRosters(wd)
          : (ov?.rosters ?? buildRosters(w, this.seed));
    for (const list of this.rosters.values()) for (const r of list) this.runnerById.set(r.id, r);
    const prev = ov?.hakoneStandings ?? initialHakoneStandings(w.universities);
    const zennihonSeeds = (ov?.zennihonStandings ?? prev).slice(0, 8);

    switch (this.choice) {
      case 'hakone': {
        this.edition = editionForYear(w.hakone.editionRule, this.year);
        const rs = resolveRuleSet(w.hakone.ruleSets, this.edition);
        const pre: QualifierResult = ov?.hakoneQualifier
          ? {
              raceId: w.hakoneQualifier.id,
              edition: this.edition,
              passingTeams: ov.hakoneQualifier.passed.length,
              individuals: ov.hakoneQualifier.individuals.map((r) => ({ ...r, splits: [] })),
              teams: ov.hakoneQualifier.passed.map((teamId, i) => ({ teamId, totalS: null, rank: i + 1, passed: true, counted: [] })),
              splits: [],
              events: [],
              // 育成モードでは予選会の天気はもう使わない
              weather: { tempC: 0, humidity: 0, windMs: 0, windFromDeg: 0, sky: 'sunny' },
            }
          : runHakoneQualifierFor(w, this.seed, this.edition, prev.slice(0, rs.field.seeds), this.rosters);
        this.preliminary = pre;
        const field = buildHakoneField(
          rs,
          prev,
          pre.teams.filter((t) => t.passed).map((t) => t.teamId),
        );
        this.ekidenEntries = hakoneEntries(w, this.seed, this.edition, field, pre, this.rosters);
        this.title = `第${this.edition}回 ${w.hakone.names.short}`;
        break;
      }
      case 'zennihon': {
        const seeds = zennihonSeeds;
        let passed: string[];
        if (ov?.zksPassed) passed = ov.zksPassed;
        else {
          this.preliminary = runZennihonKantoSelection(w, this.seed, this.year, seeds, this.rosters);
          passed = this.preliminary.teams.filter((t) => t.passed).map((t) => t.teamId);
        }
        const kanto = [...seeds, ...passed];
        const r = simpleEkidenEntries({ seed: this.seed, year: this.year, race: w.zennihon, kantoTeams: kanto, rosters: this.rosters, world: w, regionalRanking: this.regionalRanking() });
        this.edition = r.edition;
        this.ekidenEntries = r.entries;
        this.title = `第${this.edition}回 ${w.zennihon.names.short}`;
        break;
      }
      case 'izumo': {
        const r = simpleEkidenEntries({ seed: this.seed, year: this.year, race: w.izumo, kantoTeams: prev.slice(0, 10), rosters: this.rosters, world: w, regionalRanking: this.regionalRanking() });
        this.edition = r.edition;
        this.ekidenEntries = r.entries;
        this.title = `第${this.edition}回 ${w.izumo.names.short}`;
        break;
      }
      case 'newyear': {
        const race = w.newyear!;
        const r = simpleEkidenEntries({ seed: this.seed, year: this.year, race, kantoTeams: [...this.rosters.keys()], rosters: this.rosters, world: w });
        this.edition = r.edition;
        this.ekidenEntries = r.entries;
        this.title = `第${this.edition}回 ${race.names.short}`;
        break;
      }
      case 'hakone-qualifier': {
        const q = w.hakoneQualifier;
        this.edition = editionForYear(q.editionRule, this.year);
        const rs = resolveRuleSet(w.hakone.ruleSets, this.edition);
        const seeds = prev.slice(0, rs.field.seeds);
        // 実際に走らせるのは start() のとき。ここでは出場チームだけ決めるために、同じ条件で組み立てる
        this.hq = this.buildHakoneQualifierSim(seeds);
        this.teamList = this.hq.input.teams.map((t) => ({ teamId: t.teamId, ranked: true }));
        this.title = `第${this.edition}回 ${q.names.short}`;
        break;
      }
      case 'world-student':
      case 'world-champs': {
        const d = wd!;
        this.edition = editionForYear(d.editionRule, this.year);
        const rule = this.overrides ? (rng: Rng, r: Runner) => raceDayCondition(rng, r) : undefined;
        this.hq = new HakoneQualifierSim({ seed: this.seed, data: d, edition: this.edition, teams: worldStarters(d, this.seed, this.rosters, rule), specials: w.specialsMap });
        this.teamList = this.hq.input.teams.map((t) => ({ teamId: t.teamId, ranked: true }));
        this.title = `${this.year} ${d.names.short}`;
        break;
      }
      case 'online-solo': {
        const sp = solo!;
        this.edition = 1;
        this.hq = new HakoneQualifierSim({
          seed: this.seed,
          data: sp.data,
          edition: 1,
          teams: sp.starters,
          specials: w.specialsMap,
          course: sp.course,
          splitsKm: sp.splitsKm,
          followChance: BALANCE.online.solo.followChance,
          dayFormScale: BALANCE.online.solo.dayFormScale,
          staminaWeight: BALANCE.online.solo.staminaWeight[sp.event.id],
        });
        this.teamList = sp.starters.map((t) => ({ teamId: t.teamId, ranked: true }));
        this.title = sp.title;
        break;
      }
      case 'zennihon-kanto-selection': {
        this.edition = editionForYear(w.zennihonKantoSelection.editionRule, this.year);
        const q = selectionDataFor(w, ov?.region ?? '関東', this.edition);
        this.hs = this.buildHeatSelectionSim(zennihonSeeds, q);
        this.teamList = this.hs.input.teams.map((t) => ({ teamId: t.teamId, ranked: true }));
        this.title = `第${this.edition}回 ${q.names.short}`;
        break;
      }
    }

    if (this.ekidenEntries.length > 0) {
      this.teamList = this.ekidenEntries.map((e) => ({ teamId: e.teamId, ranked: e.ranked }));
      for (const e of this.ekidenEntries) for (const p of e.runners) this.conditions.set(p.runnerId, p.condition);
    }
    this.prepared = true;
    this.setMyTeam(solo ? solo.myTeamId : ov ? ov.myTeamId : (this.teamList.find((t) => t.teamId !== SELECT_TEAM_ID)?.teamId ?? null));
  }

  /** 世界大会：日本（渡された選手。足りなければ架空の代表で埋める）＋各国の選手 */
  private worldRosters(d: WorldRaceData): Rosters {
    const m: Rosters = new Map();
    const own = this.overrides?.rosters.get(d.japan.id) ?? [];
    const need = Math.max(0, d.format.maxStartersPerTeam - own.length);
    m.set(d.japan.id, [...own, ...japanMates(d, this.seed, this.world.names, need)]);
    // 自分が留学生のとき：母国の代表に自分が入る（その国の下の選手と入れかわり）
    for (const [id, list] of countryRunners(d, this.seed)) m.set(id, [...(this.overrides?.rosters.get(id) ?? []), ...list].slice(0, list.length));
    return m;
  }

  /** ニューイヤー駅伝：渡されたチーム（OBチーム）＋架空の実業団の部員 */
  private corporateRosters(): Rosters {
    const w = this.world;
    const m: Rosters = new Map(this.overrides?.rosters ?? []);
    for (const c of w.corporates ?? []) if (!m.has(c.id)) m.set(c.id, generateRoster(c, `${this.seed}:corp`, w.names, w.specials, CORPORATE_ROSTER));
    return m;
  }

  private buildHakoneQualifierSim(seeds: string[]): HakoneQualifierSim {
    // runHakoneQualifierFor と同じ手順で出場チームを作る（観戦できるようにクラスで持つ）
    const w = this.world;
    const q = w.hakoneQualifier;
    const rs = resolveRuleSet(q.ruleSets, this.edition);
    const entrants = w.universities.filter((u) => !seeds.includes(u.id) && (rs.eligibleRegion === '全国' || u.region === rs.eligibleRegion));
    const teams = entrants
      .map((u) => {
        const starters = pickEntry(this.rosters.get(u.id) ?? [], q.format.maxStartersPerTeam, 21.0975, rs.international?.runMax);
        const rng = Rng.fromSeed(`${this.seed}:hq:${this.edition}:${u.id}`);
        return {
          teamId: u.id,
          runners: starters.map((r) => ({
            runnerId: r.id,
            teamId: u.id,
            name: r.name,
            ability: r.ability,
            specials: r.specials,
            condition: raceDayCondition(rng, r),
          })),
        };
      })
      .filter((t) => t.runners.length >= (q.format.minStartersPerTeam ?? q.format.countedTop));
    return new HakoneQualifierSim({ seed: this.seed, data: q, edition: this.edition, teams, specials: w.specialsMap });
  }

  /** 関東以外の大学を応援するとき、その地区の選考会の順位 */
  private regionalRanking(): { region: string; order: string[] } | undefined {
    const ov = this.overrides;
    return ov?.region && ov.region !== '関東' && ov.regionalRanking ? { region: ov.region, order: ov.regionalRanking } : undefined;
  }

  private buildHeatSelectionSim(seeds: string[], q: QualifierData): HeatSelectionSim {
    const w = this.world;
    const { eligibleRegion: region, international } = resolveRuleSet(q.ruleSets, this.edition);
    const heats = q.format.heats!;
    const candidates = w.universities
      .filter((u) => u.region === region && !seeds.includes(u.id))
      .map((u) => {
        const eight = pickEntry(this.rosters.get(u.id) ?? [], q.format.maxStartersPerTeam, 10, international?.runMax);
        return { u, eight, sum: eight.reduce((s, r) => s + (r.pb.m10000 ?? 9999), 0) };
      })
      .filter((x) => x.eight.length >= q.format.maxStartersPerTeam)
      .sort((a, b) => a.sum - b.sum)
      .slice(0, 20);
    const teams = candidates.map(({ u, eight }) => {
      const rng = Rng.fromSeed(`${this.seed}:zks:${this.edition}:${u.id}`);
      const ps: SimParticipant[] = [...eight].reverse().map((r) => ({
        runnerId: r.id,
        teamId: u.id,
        name: r.name,
        ability: r.ability,
        specials: r.specials,
        condition: raceDayCondition(rng, r),
      }));
      const hs: SimParticipant[][] = [];
      for (let h = 0; h < heats.count; h++) hs.push(ps.slice(h * heats.runnersPerTeamPerHeat, (h + 1) * heats.runnersPerTeamPerHeat));
      return { teamId: u.id, heats: hs };
    });
    return new HeatSelectionSim({ seed: this.seed, data: q, edition: this.edition, teams, specials: w.specialsMap });
  }

  /** 今見ている（最後に作った）ビューア */
  currentViewer: RaceViewer | null = null;

  /** その選手が出るチーム（出ないなら null） */
  teamOfRunner(runnerId: string): string | null {
    for (const e of this.ekidenEntries) if (e.runners.some((p) => p.runnerId === runnerId)) return e.teamId;
    for (const t of this.hq?.input.teams ?? []) if (t.runners.some((p) => p.runnerId === runnerId)) return t.teamId;
    for (const t of this.hs?.input.teams ?? []) if (t.heats.some((h) => h.some((p) => p.runnerId === runnerId))) return t.teamId;
    return null;
  }

  /** 出場チーム */
  teams(): { teamId: string; ranked: boolean }[] {
    return this.teamList;
  }

  university(teamId: string): University | undefined {
    return this.world.universities.find((u) => u.id === teamId) ?? this.solo?.teams.find((u) => u.id === teamId);
  }

  runner(runnerId: string): Runner | undefined {
    return this.runnerById.get(runnerId);
  }

  runnerName(runnerId: string): string {
    return this.runnerById.get(runnerId)?.name ?? runnerId;
  }

  conditionOf(runnerId: string): Condition {
    return this.conditions.get(runnerId) ?? 0;
  }

  /** 自分のチーム（応援する大学）を決める。駅伝ならエントリーとオーダーを読み込む（keep：同じチームなら、いじったオーダーを残す） */
  setMyTeam(teamId: string | null, keep = false): void {
    if (keep && teamId === this.myTeamId && this.myOrderIds.length > 0) return;
    this.myTeamId = teamId;
    this.myEntryList = [];
    this.myOrderIds = [];
    const race = this.ekidenData;
    if (!race || !teamId || teamId === SELECT_TEAM_ID) return;
    const entry = this.ekidenEntries.find((e) => e.teamId === teamId);
    if (!entry) return;
    const rs = resolveRuleSet(race.ruleSets, this.edition);
    const all = pickEntry(this.rosters.get(teamId) ?? [], rs.entry.teamEntryMax, undefined, rs.entry.international?.entryMax);
    this.myOrderIds = entry.runners.map((p) => p.runnerId);
    this.myEntryList = all;
    const rng = Rng.fromSeed(`${this.seed}:reserve-cond:${teamId}`);
    for (const r of all) if (!this.conditions.has(r.id)) this.conditions.set(r.id, raceDayCondition(rng, r));
  }

  /** オーダーを編集できるか（駅伝で、自分のチームが選ばれていて、まだ始まっていない） */
  get canEditOrder(): boolean {
    return this.myOrderIds.length > 0 && this.race === null;
  }

  courses(): LegCourse[] {
    const race = this.ekidenData;
    return race ? sectionCourses(race) : [];
  }

  /** 自分のチームのエントリー（補欠を含む） */
  myEntry(): Runner[] {
    return this.myEntryList;
  }

  /** 区間ごとの走者 ID */
  myOrder(): string[] {
    return [...this.myOrderIds];
  }

  /** 補欠（オーダーに入っていない選手） */
  myReserves(): Runner[] {
    return this.myEntryList.filter((r) => !this.myOrderIds.includes(r.id));
  }

  /**
   * 2人を入れ替える。a・b は区間の位置（0始まり）か、補欠の選手 ID。
   * 区間どうしなら入れ替え、区間と補欠なら補欠を区間に入れる。
   */
  swap(a: number | string, b: number | string): boolean {
    if (!this.canEditOrder) return false;
    const next = this.swapped(a, b);
    if (!next || this.orderProblem(next)) return false;
    this.myOrderIds = next;
    return true;
  }

  /** 入れ替えると留学生の決まりに合わなくなるなら、その理由（入れ替えられるなら null） */
  swapProblem(a: number | string, b: number | string): string | null {
    const next = this.swapped(a, b);
    return next ? this.orderProblem(next) : null;
  }

  /** 今の大会の留学生の決まり（駅伝・予選会・選考会） */
  intlRule(): InternationalRule | undefined {
    if (this.ekidenData) return resolveRuleSet(this.ekidenData.ruleSets, this.edition).entry.international;
    if (this.worldData) return undefined;
    const q = this.hs?.input.data ?? (this.choice === 'hakone-qualifier' ? this.world.hakoneQualifier : null);
    return q ? resolveRuleSet(q.ruleSets, this.edition).international : undefined;
  }

  /** そのオーダーが留学生の決まりに合わないときの理由（合っていれば null） */
  orderProblem(ids: readonly string[]): string | null {
    const race = this.ekidenData;
    if (!race) return null;
    return intlOrderProblem(
      ids.map((id) => this.runnerById.get(id)),
      race.sections.map((s) => s.no),
      this.intlRule(),
    );
  }

  /** 入れ替えたあとの並び（できない組み合わせなら null） */
  private swapped(a: number | string, b: number | string): string[] | null {
    const order = [...this.myOrderIds];
    const toPos = (x: number | string) => (typeof x === 'number' ? x : this.myOrderIds.indexOf(x));
    const pa = toPos(a);
    const pb = toPos(b);
    if (pa >= 0 && pb >= 0) {
      [order[pa], order[pb]] = [order[pb], order[pa]];
      return order;
    }
    if (pa >= 0 && typeof b === 'string' && this.myEntryList.some((r) => r.id === b)) {
      order[pa] = b;
      return order;
    }
    if (pb >= 0 && typeof a === 'string' && this.myEntryList.some((r) => r.id === a)) {
      order[pb] = a;
      return order;
    }
    return null;
  }

  /**
   * オーダーをまとめて決める（オンライン駅伝のサーバーが、送られたオーダーを入れる）。
   * 区間の数だけ、エントリーの中の別々の選手でなければ false で何もしない。
   */
  setMyOrder(ids: readonly string[]): boolean {
    if (!this.canEditOrder || ids.length !== this.myOrderIds.length) return false;
    if (new Set(ids).size !== ids.length) return false;
    if (!ids.every((id) => this.myEntryList.some((r) => r.id === id))) return false;
    if (this.orderProblem(ids)) return false;
    this.myOrderIds = [...ids];
    return true;
  }

  /** 自分のオーダーの区間ごとの予想タイム（坂を考えたもの） */
  predictedTimes(): number[] {
    const courses = this.courses();
    return this.myOrderIds.map((id, i) => {
      const r = this.runnerById.get(id);
      return r && courses[i] ? predictLegTime(r.ability, courses[i]) : 0;
    });
  }

  /** CPU と同じ考え方でオーダーを組み直す */
  autoOrderMine(): void {
    const race = this.ekidenData;
    if (!race || !this.canEditOrder) return;
    this.myOrderIds = autoOrder(this.myEntryList, this.courses(), dayWeights(race), intlOrderRule(race, this.edition));
  }

  /** 観戦を始める（1日目、または予選会・選考会） */
  start(): RaceViewer {
    if (!this.prepared) this.prepare();
    const race = this.ekidenData;
    if (race) {
      const entries = this.ekidenEntries.map((e) => {
        if (e.teamId !== this.myTeamId || this.myOrderIds.length === 0) return e;
        const runners = this.myOrderIds.map((id) => {
          const r = this.runnerById.get(id)!;
          return { runnerId: r.id, teamId: e.teamId, name: r.name, ability: r.ability, specials: r.specials, condition: this.conditionOf(id), ...(r.bondWith ? { bondWith: r.bondWith } : {}) };
        });
        return { ...e, runners };
      });
      this.race = new EkidenRace({ seed: this.seed, race, edition: this.edition, teams: entries, specials: this.world.specialsMap });
      return this.dayViewer();
    }
    const passing = this.passingTeams();
    const wd = this.worldData;
    if (this.hq) return (this.currentViewer = new QualifierViewer(this.hq, { title: this.title, clockStart: wd?.clockStart ?? '08:30', passingTeams: passing }));
    return (this.currentViewer = new HeatsViewer(this.hs!, { title: this.title, clockStart: '18:00', passingTeams: passing }));
  }

  private passingTeams(): number {
    if (this.worldData) return 0;
    if (this.hq) return resolveRuleSet(this.world.hakoneQualifier.ruleSets, this.edition).passingTeams;
    if (this.hs) return resolveRuleSet(this.hs.input.data.ruleSets, this.edition).passingTeams;
    return 0;
  }

  private dayViewer(): RaceViewer {
    this.currentViewer = this.makeDayViewer();
    return this.currentViewer;
  }

  private makeDayViewer(): RaceViewer {
    const race = this.race!;
    const data = race.setup.race;
    const sim = race.startNextDay();
    const day = data.days[race.dayResults.length];
    const carried = new Map<string, number>();
    for (const d of race.dayResults) for (const t of d.teams) carried.set(t.teamId, (carried.get(t.teamId) ?? 0) + t.timeS);
    return new EkidenDayViewer(sim, {
      title: this.title,
      dayLabel: data.days.length > 1 ? day.label : '',
      clockStart: day.startTime,
      borderRank: race.ruleSet.nextSeeds > 0 ? race.ruleSet.nextSeeds : null,
      carried,
      rankedTeams: new Set(this.teamList.filter((t) => t.ranked).map((t) => t.teamId)),
      runnerName: (id) => this.runnerName(id),
      directiveLimit: this.directiveLimit ?? undefined,
    });
  }

  /** 今の日が終わったら次の日（箱根の復路）へ。もうなければ null */
  nextDay(): RaceViewer | null {
    const race = this.race;
    if (!race) return null;
    if (race.current) race.finishCurrentDay();
    if (race.finished) return null;
    return this.dayViewer();
  }

  get finished(): boolean {
    if (this.race) return this.race.finished || (this.race.current?.done === true && this.race.dayResults.length + 1 >= this.race.dayCount);
    if (this.hq) return this.hq.done;
    if (this.hs) return this.hs.done;
    return false;
  }

  /** 駅伝の結果（全日程が終わってから） */
  ekidenResult(): EkidenResult | null {
    const race = this.race;
    if (!race) return null;
    if (race.current?.done) race.finishCurrentDay();
    return race.finished ? race.result() : null;
  }

  /** 終わった日までの途中結果（箱根の往路のあとなど） */
  dayResults() {
    const race = this.race;
    if (!race) return [];
    if (race.current?.done) race.finishCurrentDay();
    return race.dayResults;
  }

  /** 予選会・選考会の結果 */
  qualifierResult(): QualifierResult | null {
    if (this.hq?.done) return this.hq.runToEnd();
    if (this.hs?.done) return this.hs.result();
    return null;
  }

  /** 中継所の名前（実況用） */
  relayPoint(sectionNo: number): string {
    return this.ekidenData?.sections.find((s) => s.no === sectionNo)?.endPoint ?? '';
  }
}
