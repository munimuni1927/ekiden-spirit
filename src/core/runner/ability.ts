import { BALANCE } from '../balance';
import type { Ability, Rank } from '../types/runner';
import { ABILITY_KEYS } from '../types/runner';

export function clampStat(v: number): number {
  return Math.max(BALANCE.stat.min, Math.min(BALANCE.stat.max, Math.round(v)));
}

/** 能力値をランク（S〜G）に変換 */
export function rankOf(value: number): Rank {
  for (const [rank, min] of BALANCE.rankThresholds) {
    if (value >= min) return rank;
  }
  return 'G';
}

export function mapAbility(a: Ability, fn: (v: number, key: keyof Ability) => number): Ability {
  const out = {} as Ability;
  for (const k of ABILITY_KEYS) out[k] = fn(a[k], k);
  return out;
}

/** 総合力のざっくりした指標（表示・並べ替え用） */
export function overallOf(a: Ability): number {
  return Math.round(
    a.speed * 0.3 +
      a.stamina * 0.3 +
      a.guts * 0.1 +
      a.stability * 0.1 +
      a.judgment * 0.06 +
      (a.uphill + a.downhill) * 0.04 +
      (a.heatTolerance + a.coldTolerance) * 0.03,
  );
}
