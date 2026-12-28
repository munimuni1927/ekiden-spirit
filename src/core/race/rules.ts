/**
 * 年度（回）ごとのルールセットの解決と、出場校の決め方。
 */
import { BALANCE } from '../balance';
import { Rng } from '../rng';
import type { EditionRule, RuleSetData } from '../types/data';
import type { IndividualResult } from '../types/race';
import type { University } from '../teams/generate';

/** 開催暦年 → 第何回 */
export function editionForYear(rule: EditionRule, year: number): number {
  return rule.baseEdition + (year - rule.baseYear);
}

/** 第何回 → 開催暦年 */
export function yearForEdition(rule: EditionRule, edition: number): number {
  return rule.baseYear + (edition - rule.baseEdition);
}

/** その回に使うルールセットを選ぶ（editionFrom 〜 editionTo の範囲。範囲外なら最も近い過去のもの） */
export function resolveRuleSet<T extends { editionFrom: number; editionTo?: number | null }>(sets: readonly T[], edition: number): T {
  // JSON では「以後ずっと」を省略または null で書く
  const hit = sets.find((s) => edition >= s.editionFrom && (s.editionTo == null || edition <= s.editionTo));
  if (hit) return hit;
  const past = [...sets].filter((s) => s.editionFrom <= edition).sort((a, b) => b.editionFrom - a.editionFrom);
  if (past.length > 0) return past[0];
  const first = [...sets].sort((a, b) => a.editionFrom - b.editionFrom)[0];
  if (!first) throw new Error('no rule sets');
  return first;
}

/** ゲーム開始時の「前回の箱根駅伝」の順位（大学データの initialRank） */
export function initialHakoneStandings(universities: readonly University[]): string[] {
  return universities
    .filter((u) => u.initialRank !== undefined)
    .sort((a, b) => a.initialRank! - b.initialRank!)
    .map((u) => u.id);
}

export interface HakoneField {
  seeds: string[];
  qualifiers: string[];
  /** 連合・選抜チームを出すか */
  selectTeam: { name: string; ranked: boolean } | null;
}

/** 箱根の出場校：前回の上位（シード）＋予選会の通過校＋連合（選抜）チーム */
export function buildHakoneField(ruleSet: RuleSetData, prevStandings: readonly string[], qualifierPassers: readonly string[]): HakoneField {
  const seeds = prevStandings.slice(0, ruleSet.field.seeds);
  const qualifiers = qualifierPassers.filter((id) => !seeds.includes(id)).slice(0, ruleSet.field.qualifiers);
  return { seeds, qualifiers, selectTeam: ruleSet.field.selectTeam ?? null };
}

/** 予選会に出る大学（シード校以外で、参加できる地区の大学） */
export function qualifierEntrants(
  universities: readonly University[],
  seeds: readonly string[],
  eligibleRegion: string,
): University[] {
  return universities.filter((u) => !seeds.includes(u.id) && (eligibleRegion === '全国' || u.region === eligibleRegion));
}

/**
 * 連合・選抜チームのメンバーを、予選会の個人成績から選ぶ。
 * 本戦に出られなかった大学から、1校あたり selectTeamPerSchool 人まで、個人順位の上から。
 */
export function pickSelectTeamMembers(
  individuals: readonly IndividualResult[],
  excludedTeams: ReadonlySet<string>,
  size: number = BALANCE.race.selectTeamSize,
  perSchool: number = BALANCE.race.selectTeamPerSchool,
  /** 選ばない選手（留学生は連合チームの選考の対象外） */
  skip: (runnerId: string) => boolean = () => false,
): IndividualResult[] {
  const count = new Map<string, number>();
  const out: IndividualResult[] = [];
  for (const r of [...individuals].sort((a, b) => a.place - b.place)) {
    if (excludedTeams.has(r.teamId) || skip(r.runnerId)) continue;
    const c = count.get(r.teamId) ?? 0;
    if (c >= perSchool) continue;
    count.set(r.teamId, c + 1);
    out.push(r);
    if (out.length >= size) break;
  }
  return out;
}

/** 関東以外の地区代表を決める（地区大会の代わりに、強さ＋ばらつきで選ぶ） */
export function pickRegionalTeams(
  universities: readonly University[],
  region: string,
  count: number,
  seed: string,
  exclude: ReadonlySet<string> = new Set(),
): string[] {
  const rng = Rng.fromSeed(`${seed}:regional:${region}`);
  return universities
    .filter((u) => u.region === region && !exclude.has(u.id))
    .map((u) => ({ id: u.id, score: u.strength + rng.normal(0, BALANCE.race.regionalNoise) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, count)
    .map((x) => x.id);
}
