/**
 * 大会をつなげて動かす（予選会 → 出場校の決定 → 本戦 → 次回シード）。
 * データ（大学・大会）は引数で受け取る（core は import.meta などのビルド機能に依存しない）。
 */
import { BALANCE } from '../balance';
import { Rng } from '../rng';
import { generateRoster, rollCondition, toParticipant, type NamePool, type University } from '../teams/generate';
import type { EkidenData, Names, QualifierData, WorldRaceData } from '../types/data';
import type { EkidenResult, SimParticipant } from '../types/race';
import type { Runner, SpecialAbilityDef } from '../types/runner';
import { EkidenRace, sectionCourses, type EkidenTeamEntry } from './ekidenRace';
import { isIntl, sectionOpenToIntl } from './international';
import { autoOrder, pickEntry } from './order';
import { runHakoneQualifier, runHeatSelection, type QualifierResult } from './qualifier';
import { buildHakoneField, editionForYear, initialHakoneStandings, pickRegionalTeams, pickSelectTeamMembers, qualifierEntrants, resolveRuleSet, type HakoneField } from './rules';

export const SELECT_TEAM_ID = 'select';

export interface WorldData {
  universities: University[];
  names: NamePool;
  specials: SpecialAbilityDef[];
  specialsMap: ReadonlyMap<string, SpecialAbilityDef>;
  hakone: EkidenData;
  hakoneQualifier: QualifierData;
  zennihon: EkidenData;
  zennihonKantoSelection: QualifierData;
  izumo: EkidenData;
  /** ニューイヤー駅伝（実業団）。OB駅伝モードで使う */
  newyear?: EkidenData;
  /** 架空の実業団チーム（ニューイヤー駅伝の出場チーム） */
  corporates?: University[];
  /** 世界大会（日本代表）。育成モードで代表に選ばれたときだけ走る */
  worldStudent?: WorldRaceData;
  worldChamps?: WorldRaceData;
}

/** オーダーを組むときの留学生の決まり（autoOrder に渡す形） */
export function intlOrderRule(race: EkidenData, edition: number): { runMax: number; open: boolean[] } | undefined {
  const rule = resolveRuleSet(race.ruleSets, edition).entry.international;
  return rule ? { runMax: rule.runMax, open: race.sections.map((s) => sectionOpenToIntl(rule, s.no)) } : undefined;
}

export type Rosters = Map<string, Runner[]>;

/** 区間ごとのオーダーの重み（何日目の区間か） */
export function dayWeights(race: EkidenData): number[] {
  return race.sections.map((sec) => {
    const d = race.days.findIndex((day) => day.sectionNos.includes(sec.no));
    return BALANCE.race.orderDayWeights[d] ?? 1;
  });
}

export function buildRosters(world: WorldData, seed: string): Rosters {
  const m: Rosters = new Map();
  for (const u of world.universities) m.set(u.id, generateRoster(u, seed, world.names, world.specials));
  return m;
}

/** 大会当日の調子を決めて、シミュレーション用の選手にする */
export function withRaceDayCondition(runners: readonly Runner[], seed: string, teamId?: string): SimParticipant[] {
  const rng = Rng.fromSeed(seed);
  return runners.map((r) => {
    const rolled = rollCondition(rng, r.ability.stability);
    // 育成モードの自分は、その時の調子のまま走る
    const p = toParticipant(r, r.isPlayer ? r.condition : rolled);
    return teamId ? { ...p, teamId } : p;
  });
}

// ---------------------------------------------------------------- 箱根

export interface HakoneSeasonInput {
  seed: string;
  /** 本戦の開催年（1月）。予選会はその前年の10月 */
  year: number;
  /** 前回の本戦の順位（オープン参加を除く）。省略すると大学データの initialRank */
  prevStandings?: string[];
  rosters?: Rosters;
}

export interface HakoneSeasonResult {
  edition: number;
  qualifier: QualifierResult;
  field: HakoneField;
  entries: EkidenTeamEntry[];
  result: EkidenResult;
  rosters: Rosters;
}

export function runHakoneQualifierFor(world: WorldData, seed: string, edition: number, seeds: readonly string[], rosters: Rosters): QualifierResult {
  const q = world.hakoneQualifier;
  const rs = resolveRuleSet(q.ruleSets, edition);
  const entrants = qualifierEntrants(world.universities, seeds, rs.eligibleRegion);
  const teams = entrants
    .map((u) => {
      const starters = pickEntry(rosters.get(u.id) ?? [], q.format.maxStartersPerTeam, 21.0975, rs.international?.runMax);
      return { teamId: u.id, runners: withRaceDayCondition(starters, `${seed}:hq:${edition}:${u.id}`) };
    })
    .filter((t) => t.runners.length >= (q.format.minStartersPerTeam ?? q.format.countedTop));
  return runHakoneQualifier({ seed, data: q, edition, teams, specials: world.specialsMap });
}

/** 箱根の出場チームのエントリーとオーダーを決める */
export function hakoneEntries(world: WorldData, seed: string, edition: number, field: HakoneField, qualifier: QualifierResult, rosters: Rosters): EkidenTeamEntry[] {
  const race = world.hakone;
  const rs = resolveRuleSet(race.ruleSets, edition);
  const courses = sectionCourses(race);
  const intl = intlOrderRule(race, edition);
  const entries: EkidenTeamEntry[] = [];
  for (const teamId of [...field.seeds, ...field.qualifiers]) {
    const entry = pickEntry(rosters.get(teamId) ?? [], rs.entry.teamEntryMax, undefined, rs.entry.international?.entryMax);
    const order = autoOrder(entry, courses, dayWeights(race), intl);
    const byId = new Map(entry.map((r) => [r.id, r]));
    const runners = withRaceDayCondition(
      order.map((id) => byId.get(id)!),
      `${seed}:hakone:${edition}:${teamId}`,
    );
    entries.push({ teamId, ranked: true, runners });
  }
  if (field.selectTeam) {
    const excluded = new Set([...field.seeds, ...field.qualifiers]);
    const all = new Map<string, Runner>();
    for (const list of rosters.values()) for (const r of list) all.set(r.id, r);
    // 留学生は連合チームの選考の対象外
    const members = pickSelectTeamMembers(qualifier.individuals, excluded, undefined, undefined, (id) => isIntl(all.get(id)));
    const memberRunners = members.map((m) => all.get(m.runnerId)).filter((r): r is Runner => !!r);
    if (memberRunners.length >= courses.length) {
      const order = autoOrder(memberRunners, courses, dayWeights(race));
      const byId = new Map(memberRunners.map((r) => [r.id, r]));
      entries.push({
        teamId: SELECT_TEAM_ID,
        ranked: field.selectTeam.ranked,
        runners: withRaceDayCondition(
          order.map((id) => byId.get(id)!),
          `${seed}:hakone:${edition}:select`,
          SELECT_TEAM_ID,
        ),
      });
    }
  }
  return entries;
}

/** 予選会から本戦まで、箱根駅伝を1シーズン分まとめて動かす */
export function runHakoneSeason(world: WorldData, input: HakoneSeasonInput): HakoneSeasonResult {
  const edition = editionForYear(world.hakone.editionRule, input.year);
  const rosters = input.rosters ?? buildRosters(world, input.seed);
  const rs = resolveRuleSet(world.hakone.ruleSets, edition);
  const prev = input.prevStandings ?? initialHakoneStandings(world.universities);
  const seeds = prev.slice(0, rs.field.seeds);
  const qualifier = runHakoneQualifierFor(world, input.seed, edition, seeds, rosters);
  const passers = qualifier.teams.filter((t) => t.passed).map((t) => t.teamId);
  const field = buildHakoneField(rs, prev, passers);
  const entries = hakoneEntries(world, input.seed, edition, field, qualifier, rosters);
  const race = new EkidenRace({ seed: input.seed, race: world.hakone, edition, teams: entries, specials: world.specialsMap });
  while (!race.finished) {
    race.startNextDay();
    race.finishCurrentDay();
  }
  return { edition, qualifier, field, entries, result: race.result(), rosters };
}

// ---------------------------------------------------------------- 全日本・出雲

/** 全日本の関東地区選考会（シード校を除く関東の大学のうち、持ちタイム上位20校） */
export function runZennihonKantoSelection(world: WorldData, seed: string, year: number, seeds: readonly string[], rosters: Rosters): QualifierResult {
  const q = world.zennihonKantoSelection;
  const edition = editionForYear(q.editionRule, year);
  const heats = q.format.heats!;
  const intlMax = resolveRuleSet(q.ruleSets, edition).international?.runMax;
  const candidates = world.universities
    .filter((u) => u.region === '関東' && !seeds.includes(u.id))
    .map((u) => {
      const eight = pickEntry(rosters.get(u.id) ?? [], q.format.maxStartersPerTeam, 10, intlMax);
      const sum = eight.reduce((s, r) => s + (r.pb.m10000 ?? 9999), 0);
      return { u, eight, sum };
    })
    .filter((x) => x.eight.length >= q.format.maxStartersPerTeam)
    .sort((a, b) => a.sum - b.sum)
    .slice(0, 20);
  const teams = candidates.map(({ u, eight }) => {
    // 遅い順に1組から（エースは最終組）
    const ps = withRaceDayCondition([...eight].reverse(), `${seed}:zks:${edition}:${u.id}`);
    const hs: SimParticipant[][] = [];
    for (let h = 0; h < heats.count; h++) hs.push(ps.slice(h * heats.runnersPerTeamPerHeat, (h + 1) * heats.runnersPerTeamPerHeat));
    return { teamId: u.id, heats: hs };
  });
  return runHeatSelection({ seed, data: q, edition, teams, specials: world.specialsMap });
}

export interface SimpleEkidenFieldInput {
  seed: string;
  year: number;
  race: EkidenData;
  /** 関東の出場校（シード＋選考会通過 など） */
  kantoTeams: string[];
  rosters: Rosters;
  world: WorldData;
  /** 関東以外の1つの地区：その年の地区選考会の順位（上から地区枠の数だけ出る）。無ければ強さで選ぶ */
  regionalRanking?: { region: string; order: readonly string[] };
}

/** 地区の選考会の通過数（全日本のその回の地区枠） */
export function regionalSlotCount(race: EkidenData, edition: number, region: string): number {
  const rs = resolveRuleSet(race.ruleSets, edition);
  return rs.field.regionalSlots?.find((s) => s.region === region)?.count ?? 1;
}

/** 全日本の地区選考会の名前（関東はデータのまま、ほかの地区は regionalNames の {region} を地区名に） */
export function selectionNamesFor(world: WorldData, region: string): Names {
  const q = world.zennihonKantoSelection;
  const n = q.regionalNames;
  if (region === '関東' || !n) return q.names;
  const fill = (s: string) => s.split('{region}').join(region);
  return { official: fill(n.official), short: fill(n.short), organizer: fill(n.organizer) };
}

/**
 * 全日本の地区選考会のデータ。関東はそのまま、ほかの地区は名前と通過数・出られる地区を入れかえる
 * （形式は関東と同じ 10000m×4組・各校2人の合計タイム。実際の地区の形式は地区ごとに違うが、そろえる）
 */
export function selectionDataFor(world: WorldData, region: string, edition: number): QualifierData {
  const q = world.zennihonKantoSelection;
  if (region === '関東' || !q.regionalNames) return q;
  const count = regionalSlotCount(world.zennihon, edition, region);
  return {
    ...q,
    names: selectionNamesFor(world, region),
    ruleSets: q.ruleSets.map((r) => ({ ...r, passingTeams: count, eligibleRegion: region })),
  };
}

/** 出雲・全日本：関東の出場校＋地区代表でエントリーを作る（招待・選抜チームはフェーズ2で） */
export function simpleEkidenEntries(input: SimpleEkidenFieldInput): { edition: number; entries: EkidenTeamEntry[] } {
  const { race, world } = input;
  const edition = editionForYear(race.editionRule, input.year);
  const rs = resolveRuleSet(race.ruleSets, edition);
  const teams = new Set(input.kantoTeams);
  for (const slot of rs.field.regionalSlots ?? []) {
    if (slot.region === '関東') continue;
    const rank = input.regionalRanking;
    if (rank && rank.region === slot.region) {
      // 地区選考会の順位の上から（シードなどでもう出る大学はとばす）。足りなければ強さで選んで埋める
      const picked = rank.order.filter((id) => !teams.has(id)).slice(0, slot.count);
      for (const id of picked) teams.add(id);
      if (picked.length < slot.count)
        for (const id of pickRegionalTeams(world.universities, slot.region, slot.count - picked.length, `${input.seed}:${race.id}:${edition}`, new Set([...teams, ...rank.order]))) teams.add(id);
      continue;
    }
    for (const id of pickRegionalTeams(world.universities, slot.region, slot.count, `${input.seed}:${race.id}:${edition}`, teams)) teams.add(id);
  }
  const courses = sectionCourses(race);
  const intl = intlOrderRule(race, edition);
  const entries: EkidenTeamEntry[] = [];
  for (const teamId of teams) {
    const entry = pickEntry(input.rosters.get(teamId) ?? [], rs.entry.teamEntryMax, undefined, rs.entry.international?.entryMax);
    // 走れる人数（留学生は出走の上限まで）が区間の数に足りないチームは出ない
    const domestic = entry.filter((r) => !isIntl(r)).length;
    if (domestic + Math.min(intl?.runMax ?? Infinity, entry.length - domestic) < courses.length) continue;
    const order = autoOrder(entry, courses, dayWeights(race), intl);
    const byId = new Map(entry.map((r) => [r.id, r]));
    entries.push({
      teamId,
      ranked: true,
      runners: withRaceDayCondition(
        order.map((id) => byId.get(id)!),
        `${input.seed}:${race.id}:${edition}:${teamId}`,
      ),
    });
  }
  return { edition, entries };
}
