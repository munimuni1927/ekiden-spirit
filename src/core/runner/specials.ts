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
  if (w.remainingMMax !== undefined && c.remainingM > w.remainingMMax) return false;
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

/** 走っている最中に効く効果（速度・余力）をまとめて掛け算する */
export function evalRunningEffects(effects: readonly SpecialEffect[], c: EffectContext): CombinedEffect {
  let speedMul = 1;
  let energyMul = 1;
  for (const e of effects) {
    if (e.speedMul === undefined && e.energyMul === undefined) continue;
    if (!conditionMatches(e.when, c)) continue;
    if (e.speedMul !== undefined) speedMul *= e.speedMul;
    if (e.energyMul !== undefined) energyMul *= e.energyMul;
  }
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
