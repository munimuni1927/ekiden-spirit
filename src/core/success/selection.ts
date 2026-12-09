/**
 * 部内選考：大会ごとに、部員を「その距離の予想タイム」で並べ、持ちタイムと監督の評価で少し補正する。
 * 上位から定員までがメンバー入り。
 */
import { BALANCE } from '../balance';
import { isAvailable } from '../race/order';
import { flatTime } from '../runner/performance';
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

export function runSelection(members: readonly Runner[], km: number, slots: number, coachEval: number): SelectionRow[] {
  const rows = members.map((r) => ({
    r,
    injured: !isAvailable(r),
    scoreS: selectionScore(r, km, r.isPlayer ? coachEval : null),
  }));
  rows.sort((a, b) => Number(a.injured) - Number(b.injured) || a.scoreS - b.scoreS);
  return rows.map((x, i) => ({
    runnerId: x.r.id,
    name: x.r.name,
    grade: x.r.grade,
    isPlayer: !!x.r.isPlayer,
    scoreS: Math.round(x.scoreS),
    rank: i + 1,
    selected: !x.injured && i < slots,
    injured: x.injured,
  }));
}
