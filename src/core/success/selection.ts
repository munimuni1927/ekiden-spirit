/**
 * 部内選考：大会ごとに、部員を「その距離の予想タイム」で並べ、持ちタイムと監督の評価で少し補正する。
 * 上位から定員までがメンバー入り。
 * 乱数を渡すと、選考レース（調子で上下する）の結果も入れる。順位が入れかわって定員に入った選手は「下剋上」。
 * さらに、監督がときどき定員のすぐ外の下級生（または評価の高い自分）を「大抜擢」する。
 */
import { BALANCE } from '../balance';
import { isIntl, takeWithIntlMax } from '../race/international';
import { isAvailable } from '../race/order';
import { flatTime } from '../runner/performance';
import type { Rng } from '../rng';
import type { EventId } from '../types/data';
import type { Runner } from '../types/runner';

const S = BALANCE.success;

export interface SelectionRow {
  runnerId: string;
  name: string;
  grade: number;
  isPlayer: boolean;
  /** 部内選考の評価（予想タイム・秒。小さいほど良い） */
  scoreS: number;
  /** 何番目か（1から） */
  rank: number;
  selected: boolean;
  injured: boolean;
  /** 選考レースの出来（予想タイムに対する割合。-0.01 = 1% 速かった）。乱数なしなら 0 */
  trial: number;
  /** 選考レースの前（予想タイムだけ）の順位 */
  baseRank: number;
  /** gekokujo = 選考レースで定員に入った / bakuteki = 監督の大抜擢 / out = 入るはずが外れた */
  tag?: 'gekokujo' | 'bakuteki' | 'out';
  /** 留学生 */
  international?: boolean;
  /** 速さでは定員の中なのに、留学生の人数の上限で外れた */
  intlOver?: boolean;
}

/** その距離に近い種目の持ちタイム */
function pbEventFor(km: number): EventId {
  if (km <= 7.5) return 'm5000';
  if (km <= 15) return 'm10000';
  return 'half';
}

const KM: Record<EventId, number> = { m5000: 5, m10000: 10, half: 21.0975 };

export function selectionScore(r: Runner, km: number, coachEval: number | null): number {
  const base = flatTime(r.ability, km);
  const ev = pbEventFor(km);
  const pb = r.pb[ev];
  let adj = 0;
  if (pb !== undefined) {
    const expected = flatTime(r.ability, KM[ev]);
    // 持ちタイムが能力の予想より速い（記録会で結果を出している）ほど評価が上がる
    adj += Math.max(-0.03, Math.min(0.03, ((expected - pb) / expected) * S.selectionPbWeight));
  }
  if (coachEval !== null) adj += ((coachEval - 50) * S.selectionCoachWeight) / 100;
  return base * (1 - adj);
}

export function runSelection(members: readonly Runner[], km: number, slots: number, coachEval: number, rng?: Rng, intlMax = Infinity): SelectionRow[] {
  const rows = members.map((r) => ({
    r,
    injured: !isAvailable(r),
    base: selectionScore(r, km, r.isPlayer ? coachEval : null),
    scoreS: 0,
    baseRank: 0,
    selected: false,
    tag: undefined as SelectionRow['tag'],
  }));
  type Row = (typeof rows)[number];
  const byInjury = (a: Row, b: Row) => Number(a.injured) - Number(b.injured);
  // 定員に入る選手（怪我人をのぞき、留学生は intlMax 人まで）
  const inSlots = (list: Row[]) =>
    new Set(
      takeWithIntlMax(
        list.filter((x) => !x.injured),
        slots,
        intlMax,
        (x) => isIntl(x.r),
      ),
    );
  const baseRows = [...rows].sort((a, b) => byInjury(a, b) || a.base - b.base);
  baseRows.forEach((x, i) => (x.baseRank = i + 1));
  const baseIn = inSlots(baseRows);
  for (const x of rows) {
    // 選考レース：調子が良いほど速い。ばらつきもある
    x.scoreS = rng ? x.base * (1 + rng.normal(0, S.selectionTrialSd) - x.r.condition * S.selectionTrialCondition) : x.base;
  }
  rows.sort((a, b) => byInjury(a, b) || a.scoreS - b.scoreS);
  const nowIn = inSlots(rows);
  rows.forEach((x) => (x.selected = nowIn.has(x)));
  if (rng) {
    for (const x of rows) {
      if (x.selected && !baseIn.has(x)) x.tag = 'gekokujo';
      else if (!x.selected && !x.injured && baseIn.has(x)) x.tag = 'out';
    }
    // 大抜擢：定員のすぐ外の 1〜2年生（自分は監督の評価が高いほど選ばれやすい）
    const intlFull = rows.filter((x) => x.selected && isIntl(x.r)).length >= intlMax;
    const cands = rows.filter((x, i) => !x.injured && !x.selected && i < slots + S.selectionBakutekiRange && (x.r.grade <= 2 || x.r.isPlayer) && !(intlFull && isIntl(x.r)));
    const me = cands.find((x) => x.r.isPlayer);
    const meChance = me ? S.selectionBakutekiChance + Math.max(0, coachEval - 50) * S.selectionBakutekiCoach : 0;
    const pick = me && rng.chance(meChance) ? me : cands.length > 0 && rng.chance(S.selectionBakutekiChance) ? cands[rng.int(0, cands.length - 1)] : null;
    // 外れるのは、定員の中でいちばん下の（下剋上でない）選手
    const drop = [...rows].reverse().find((x) => x.selected && x.tag !== 'gekokujo' && !x.r.isPlayer);
    if (pick && drop) {
      pick.selected = true;
      pick.tag = 'bakuteki';
      drop.selected = false;
      drop.tag = 'out';
    }
  }
  return rows.map((x, i) => ({
    runnerId: x.r.id,
    name: x.r.name,
    grade: x.r.grade,
    isPlayer: !!x.r.isPlayer,
    scoreS: Math.round(x.scoreS),
    rank: i + 1,
    selected: x.selected,
    injured: x.injured,
    trial: x.base > 0 ? x.scoreS / x.base - 1 : 0,
    baseRank: x.baseRank,
    tag: x.tag,
    ...(isIntl(x.r) ? { international: true } : {}),
    ...(isIntl(x.r) && !x.selected && !x.injured && i < slots ? { intlOver: true } : {}),
  }));
}
