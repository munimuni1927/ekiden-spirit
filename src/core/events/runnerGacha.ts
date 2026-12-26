/**
 * 新春の選手ガチャ（spec 6-18）。育成をしていない人でも、引いた選手でイベントに出られるようにする。
 * - 引いた選手は、ふつうの選手カード（ObCard）として持ち物に入る（山上り・個人種目・OB駅伝・オンライン駅伝に使える）
 * - i 回目の結果は `${base}:${i}` のシードで決まる（同じセーブなら同じ結果。引き直しでずるはできない）
 * - 強さはレア度で決まり、育成でよく育てた選手より少し下（BALANCE.events.newyear.runnerGacha）
 */
import { BALANCE } from '../balance';
import { Rng } from '../rng';
import { clampStat, overallOf } from '../runner/ability';
import { estimatePbs, generateName, type NamePool } from '../teams/generate';
import type { ObCard } from '../save/save';
import type { Ability, Runner, SpecialAbilityDef } from '../types/runner';
import type { ProfileRarity } from '../types/success';

const G = BALANCE.events.newyear.runnerGacha;
const S = BALANCE.success;

export type GachaRunnerType = keyof typeof G.types;
export const GACHA_RUNNER_TYPES = Object.keys(G.types) as GachaRunnerType[];
export const GACHA_TYPE_LABELS: Record<GachaRunnerType, string> = { climber: '山上り型', speed: 'スピード型', stamina: 'スタミナ型', balance: '安定型' };
export const GACHA_TYPE_NOTES: Record<GachaRunnerType, string> = {
  climber: '上り坂がとくい。山上りで光る',
  speed: 'スピードが武器。短い種目向き',
  stamina: '長い距離でもバテない',
  balance: '調子の波が小さく、レース運びがうまい',
};

/** 引いた結果 */
export interface GachaRunner {
  rarity: ProfileRarity;
  type: GachaRunnerType;
  card: ObCard;
}

/** 選手ガチャを引くのに使うデータ（core は data を import しないので、引数で受け取る） */
export interface GachaRunnerData {
  names: NamePool;
  specials: readonly SpecialAbilityDef[];
  /** 「◯◯大OB」に使う大学の ID（このなかから1つ選ぶ） */
  universityIds: readonly string[];
}

function pickWeighted<K extends string>(rng: Rng, table: Record<K, { weight: number }>): K {
  const keys = Object.keys(table) as K[];
  let r = rng.next();
  for (const k of keys) {
    r -= table[k].weight;
    if (r < 0) return k;
  }
  return keys[keys.length - 1];
}

/** 選手カードのカード ID（ガチャで引いたものとわかるように ny- で始める） */
export function gachaCardId(base: string, i: number): string {
  return `ny-${base}-${i}`;
}

export function isGachaCard(card: ObCard): boolean {
  return card.id.startsWith('ny-');
}

/** i 回目の結果（now はカードを作った日時。ISO 文字列） */
export function drawGachaRunner(data: GachaRunnerData, base: string, i: number, now: string): GachaRunner {
  const rng = Rng.fromSeed(`${base}:runner:${i}`);
  const rarity = pickWeighted(rng, G.rarity);
  const type = pickWeighted(rng, G.types);
  const r = G.rarity[rarity];
  const shift = G.types[type].shift as Partial<Record<keyof Ability, number>>;
  const v = (k: keyof Ability, mean: number, sd: number) => clampStat(Math.round(mean + (shift[k] ?? 0) + rng.normal(0, sd)));
  const m = r.mean;
  const ability: Ability = {
    speed: v('speed', m, G.sd),
    stamina: v('stamina', m, G.sd),
    guts: v('guts', m - 2, G.sd * 2),
    uphill: v('uphill', m - 5, G.sd * 2),
    downhill: v('downhill', m - 5, G.sd * 2),
    stability: v('stability', m - 3, G.sd * 2),
    judgment: v('judgment', m - 3, G.sd * 2),
    heatTolerance: v('heatTolerance', m - 6, G.sd * 2),
    coldTolerance: v('coldTolerance', m - 6, G.sd * 2),
  };
  // 特殊能力：金特（あれば、その元の青特は付けない）と青特
  const blue = data.specials.filter((d) => d.color === 'blue');
  const gold = data.specials.filter((d) => d.color === 'gold');
  const specials = new Set<string>();
  // 山上り型は上りの特殊能力が出やすい（あれば）
  const isHill = (d: SpecialAbilityDef) => /上り|坂|山/.test(d.name);
  const hillGold = gold.filter(isHill);
  if (gold.length > 0 && rng.chance(r.goldChance)) specials.add(rng.pick(type === 'climber' && hillGold.length > 0 ? hillGold : gold).id);
  const hillBlue = blue.filter(isHill);
  for (let k = 0; k < r.blue; k++) {
    if (!rng.chance(G.blueChance)) continue;
    const pool = type === 'climber' && hillBlue.length > 0 && k === 0 ? hillBlue : blue;
    if (pool.length > 0) specials.add(rng.pick(pool).id);
  }
  for (const id of [...specials]) {
    const up = data.specials.find((d) => d.id === id)?.upgradeOf;
    if (up) specials.delete(up);
  }
  const universityId = data.universityIds.length > 0 ? rng.pick(data.universityIds) : 'ob';
  const id = gachaCardId(base, i);
  const runner: Runner = {
    id,
    name: generateName(rng, data.names, new Set()),
    universityId,
    grade: 4,
    ability,
    specials: [...specials],
    condition: 0,
    fatigue: 0,
    pb: estimatePbs(rng, ability),
  };
  let score = overallOf(ability) * 10;
  for (const sid of runner.specials) {
    const c = data.specials.find((d) => d.id === sid)?.color;
    score += c === 'gold' ? S.scoreGold : c === 'blue' ? S.scoreBlue : S.scoreRed;
  }
  return { rarity, type, card: { id, createdAt: now, runner, overallScore: Math.max(0, Math.round(score)), achievements: [], faceSeed: `${base}:face:${i}` } };
}

/** 選手ガチャをいま引ける回数（無料ののこり） */
export function gachaFreeLeft(used: number, bonus: number): number {
  return Math.max(0, G.freeDraws + bonus - used);
}
