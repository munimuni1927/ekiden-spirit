import { BALANCE } from '../balance';
import type { EffectCondition, SpecialAbilityDef, SpecialEffect } from '../types/runner';

/** 特殊能力の効果を判定するときの状況 */
export interface EffectContext {
  grade: number;
  surface: 'track' | 'road';
  packSize: number;
  progress: number;
  remainingM: number;
  tempC: number;
  chasing: boolean;
  legKm: number;
  energy: number;
}

export function conditionMatches(w: EffectCondition | undefined, c: EffectContext): boolean {
  if (!w) return true;
  if (w.gradeMin !== undefined && c.grade < w.gradeMin) return false;
  if (w.gradeMax !== undefined && c.grade > w.gradeMax) return false;
  if (w.surface !== undefined && c.surface !== w.surface) return false;
  if (w.packMin !== undefined && c.packSize < w.packMin) return false;
  if (w.packMax !== undefined && c.packSize > w.packMax) return false;
  if (w.progressMin !== undefined && c.progress < w.progressMin) return false;
  if (w.progressMax !== undefined && c.progress > w.progressMax) return false;
  // 短い種目では、残りの割合 spurtMaxShare までにする（1500m の「残り1000m」がレースの大半にならないように）
  if (w.remainingMMax !== undefined && c.remainingM > Math.min(w.remainingMMax, c.legKm * 1000 * BALANCE.performance.spurtMaxShare)) return false;
  if (w.tempMin !== undefined && c.tempC < w.tempMin) return false;
  if (w.tempMax !== undefined && c.tempC > w.tempMax) return false;
  if (w.chasing !== undefined && c.chasing !== w.chasing) return false;
  if (w.legKmMin !== undefined && c.legKm < w.legKmMin) return false;
  if (w.legKmMax !== undefined && c.legKm > w.legKmMax) return false;
  if (w.energyMax !== undefined && c.energy > w.energyMax) return false;
  return true;
}

export interface CombinedEffect {
  speedMul: number;
  energyMul: number;
}

/**
 * よい効果の重ね方：大きい順に、1つ目はそのまま、2つ目から stackDecay 倍ずつ小さくして足す（balance.ts の performance.stackDecay）。
 * gains は「どれだけ得か」（速度なら +0.02、余力なら 0.05 減る）
 */
export function stackGains(gains: number[]): number {
  if (gains.length === 0) return 0;
  if (gains.length === 1) return gains[0];
  gains.sort((a, b) => b - a);
  let total = 0;
  let w = 1;
  for (const g of gains) {
    total += g * w;
    w *= BALANCE.performance.stackDecay;
  }
  return total;
}

/** 走っている最中に効く効果（速度・余力）をまとめる。悪い効果はそのまま掛け、よい効果は重なるほど効きを小さくする（stackGains） */
export function evalRunningEffects(effects: readonly SpecialEffect[], c: EffectContext): CombinedEffect {
  let speedMul = 1;
  let energyMul = 1;
  const speedGains: number[] = [];
  const energyGains: number[] = [];
  for (const e of effects) {
    if (e.speedMul === undefined && e.energyMul === undefined) continue;
    if (!conditionMatches(e.when, c)) continue;
    if (e.speedMul !== undefined) {
      if (e.speedMul > 1) speedGains.push(e.speedMul - 1);
      else speedMul *= e.speedMul;
    }
    if (e.energyMul !== undefined) {
      if (e.energyMul < 1) energyGains.push(1 - e.energyMul);
      else energyMul *= e.energyMul;
    }
  }
  speedMul *= 1 + stackGains(speedGains);
  energyMul *= 1 - stackGains(energyGains);
  return { speedMul, energyMul };
}

/** 区間のはじめに1回だけ決まる効果（ブレーキ確率・ついて行ける幅） */
export function staticEffects(effects: readonly SpecialEffect[]): { brakeMul: number; followTolAdd: number } {
  let brakeMul = 1;
  let followTolAdd = 0;
  for (const e of effects) {
    if (e.brakeMul !== undefined) brakeMul *= e.brakeMul;
    if (e.followTolAdd !== undefined) followTolAdd += e.followTolAdd;
  }
  return { brakeMul, followTolAdd };
}

export function collectEffects(ids: readonly string[], defs: ReadonlyMap<string, SpecialAbilityDef>): SpecialEffect[] {
  const out: SpecialEffect[] = [];
  for (const id of ids) {
    const d = defs.get(id);
    if (d) out.push(...d.effects);
  }
  return out;
}
