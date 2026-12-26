/**
 * スカウト（選手ガチャ。spec 6-19）。引いた選手は、ふつうの選手カード（ObCard）として持ち物に入る。
 * - 常設の「スカウトガチャ」と、期間限定のガチャ（バナー。data の scout/banners.json）
 * - i 回目の結果は `${base}:${バナーID}:${i}` のシードで決まる（同じセーブなら同じ結果。引き直しのずるはできない）
 * - 10回まとめて引くと SR 以上が1人は必ず出る。期間限定は天井（pity 回）で目玉の SSR を1人もらえる
 * - 強さはレア度で決まり、育成でよく育てた選手より少し下（BALANCE.scout）。世界レベルのバナーだけ育成の最高クラスくらい
 */
import { BALANCE } from '../balance';
import { Rng } from '../rng';
import { clampStat, overallOf } from '../runner/ability';
import { estimatePbs, generateName, type NamePool } from '../teams/generate';
import type { ObCard } from '../save/save';
import type { Ability, Runner, SpecialAbilityDef } from '../types/runner';
import type { ProfileRarity } from '../types/success';

const G = BALANCE.scout;
const S = BALANCE.success;

export type ScoutRarity = ProfileRarity;
export const RARITY_ORDER: readonly ScoutRarity[] = ['N', 'R', 'SR', 'SSR'];
export type GachaRunnerType = keyof typeof G.types;
export const GACHA_RUNNER_TYPES = Object.keys(G.types) as GachaRunnerType[];
export const GACHA_TYPE_LABELS: Record<GachaRunnerType, string> = { climber: '山上り型', speed: 'スピード型', stamina: 'スタミナ型', balance: '安定型' };
export const GACHA_TYPE_NOTES: Record<GachaRunnerType, string> = {
  climber: '上り坂がとくい。山上りで光る',
  speed: 'スピードが武器。短い種目向き',
  stamina: '長い距離でもバテない',
  balance: '調子の波が小さく、レース運びがうまい',
};

/** スカウトの種類（data の scout/banners.json の1つ） */
export interface ScoutBanner {
  id: string;
  name: string;
  /** normal = 常設、limited = 期間限定 */
  kind: 'normal' | 'limited';
  /** 期間（ISO。limited だけ。to の時刻になったら終わり） */
  from?: string;
  to?: string;
  /** 説明 */
  note: string;
  /** 天井でもらえる目玉の選手の説明 */
  featured?: string;
  /** タイプの出やすさ（無いタイプは出ない）。無ければ BALANCE.scout.types の weight */
  types?: Partial<Record<GachaRunnerType, number>>;
  /** 能力に足す数（タイプのかたよりに重ねる） */
  shift?: Partial<Record<keyof Ability, number>>;
  /** レア度ごとに、主な能力の平均に足す数 */
  meanBonus?: Partial<Record<ScoutRarity, number>>;
  /** SSR に必ずつける特殊能力（金特の ID） */
  ssrSpecial?: string;
  /** 留学生（名前がカタカナ。チームでは1人まで） */
  international?: boolean;
  /** 画面の色 */
  color?: string;
}

/** 留学生の名前を作る音 */
export interface IntlNamePool {
  first: string[];
  mid: string[];
  end: string[];
}

/** スカウトに使うデータ（core は data を import しないので、引数で受け取る） */
export interface ScoutData {
  names: NamePool;
  intlNames: IntlNamePool;
  specials: readonly SpecialAbilityDef[];
  /** 「◯◯大OB」に使う大学の ID（このなかから1つ選ぶ） */
  universityIds: readonly string[];
}

/** 引いた結果 */
export interface GachaRunner {
  rarity: ScoutRarity;
  type: GachaRunnerType;
  bannerId: string;
  card: ObCard;
}

function pickWeighted<K extends string>(rng: Rng, table: Partial<Record<K, number>>): K {
  const keys = (Object.keys(table) as K[]).filter((k) => (table[k] ?? 0) > 0);
  const total = keys.reduce((a, k) => a + (table[k] ?? 0), 0);
  let r = rng.next() * total;
  for (const k of keys) {
    r -= table[k] ?? 0;
    if (r < 0) return k;
  }
  return keys[keys.length - 1];
}

/** バナーのレア度の確率（minRarity より下は出ない。足りないぶんは比で配り直す） */
export function rarityRates(minRarity: ScoutRarity = 'N'): Record<ScoutRarity, number> {
  const from = RARITY_ORDER.indexOf(minRarity);
  const out = { SSR: 0, SR: 0, R: 0, N: 0 } as Record<ScoutRarity, number>;
  let total = 0;
  for (const r of RARITY_ORDER.slice(from)) total += G.rarity[r].weight;
  for (const r of RARITY_ORDER.slice(from)) out[r] = G.rarity[r].weight / total;
  return out;
}

/** バナーのタイプの確率 */
export function typeRates(banner: ScoutBanner): Record<GachaRunnerType, number> {
  const table: Partial<Record<GachaRunnerType, number>> = banner.types ?? Object.fromEntries(GACHA_RUNNER_TYPES.map((t) => [t, G.types[t].weight]));
  const total = Object.values(table).reduce((a, b) => a + (b ?? 0), 0);
  return Object.fromEntries(GACHA_RUNNER_TYPES.map((t) => [t, (table[t] ?? 0) / total])) as Record<GachaRunnerType, number>;
}

/** 留学生の名前（音を組み合わせる。名前の長さはオンラインの上限の12文字以内） */
export function generateIntlName(rng: Rng, pool: IntlNamePool): string {
  const word = (n: number, end: boolean) => {
    let w = rng.pick(pool.first);
    for (let i = 1; i < n - (end ? 1 : 0); i++) w += rng.pick(pool.mid);
    if (end) w += rng.pick(pool.end);
    return w;
  };
  const name = `${word(rng.int(2, 3), false)} ${word(rng.int(3, 4), true)}`;
  return name.length <= BALANCE.online.runnerNameMax ? name : name.slice(0, BALANCE.online.runnerNameMax);
}

/** 選手カードのカード ID（ガチャで引いたものとわかるように gc- で始める） */
export function gachaCardId(base: string, bannerId: string, i: number | string): string {
  return `gc-${base}-${bannerId}-${i}`;
}

export function isGachaCard(card: ObCard): boolean {
  return card.id.startsWith('gc-');
}

export function isIntlCard(card: ObCard): boolean {
  return card.runner.international === true;
}

/** バナーが今ひらいているか（常設はいつも） */
export function bannerOpen(b: ScoutBanner, now: number): boolean {
  if (b.kind === 'normal') return true;
  return !!b.from && !!b.to && now >= Date.parse(b.from) && now < Date.parse(b.to);
}

/** 1回の値段（スカウトpt） */
export function drawCost(b: ScoutBanner, count: 1 | 10): number {
  const one = b.kind === 'limited' ? G.cost.limited : G.cost.normal;
  return count === 1 ? one : one * (10 - G.tenDiscount);
}

interface DrawOpts {
  /** このレア度より下は出ない（10連の保証） */
  minRarity?: ScoutRarity;
  /** レア度を決める（天井） */
  rarity?: ScoutRarity;
  /** シードとカード ID の末尾（ふつうは回数） */
  key: string;
}

/** 1人引く（now はカードを作った日時。ISO 文字列） */
export function drawScoutRunner(data: ScoutData, banner: ScoutBanner, base: string, now: string, opts: DrawOpts): GachaRunner {
  const rng = Rng.fromSeed(`${base}:${banner.id}:${opts.key}`);
  const rarity = opts.rarity ?? pickWeighted(rng, rarityRates(opts.minRarity));
  const type = pickWeighted(rng, typeRates(banner));
  const r = G.rarity[rarity];
  const typeShift = G.types[type].shift as Partial<Record<keyof Ability, number>>;
  const extra = banner.shift ?? {};
  const v = (k: keyof Ability, mean: number, sd: number) => clampStat(Math.round(mean + (typeShift[k] ?? 0) + (extra[k] ?? 0) + rng.normal(0, sd)));
  const m = r.mean + (banner.meanBonus?.[rarity] ?? 0);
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
  const fixedGold = rarity === 'SSR' && banner.ssrSpecial && gold.some((d) => d.id === banner.ssrSpecial) ? banner.ssrSpecial : null;
  if (fixedGold) specials.add(fixedGold);
  else if (gold.length > 0 && rng.chance(r.goldChance)) specials.add(rng.pick(type === 'climber' && hillGold.length > 0 ? hillGold : gold).id);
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
  const id = gachaCardId(base, banner.id, opts.key);
  const runner: Runner = {
    id,
    name: banner.international ? generateIntlName(rng, data.intlNames) : generateName(rng, data.names, new Set()),
    universityId,
    grade: 4,
    ability,
    specials: [...specials],
    condition: 0,
    fatigue: 0,
    pb: estimatePbs(rng, ability),
  };
  if (banner.international) runner.international = true;
  let score = overallOf(ability) * 10;
  for (const sid of runner.specials) {
    const c = data.specials.find((d) => d.id === sid)?.color;
    score += c === 'gold' ? S.scoreGold : c === 'blue' ? S.scoreBlue : S.scoreRed;
  }
  const card: ObCard = { id, createdAt: now, runner, overallScore: Math.max(0, Math.round(score)), achievements: [], faceSeed: `${base}:${banner.id}:face:${opts.key}` };
  return { rarity, type, bannerId: banner.id, card };
}

/**
 * start 回目から count 人引く。10人のときは、SR 以上が1人もいなければ最後の1人を SR 以上で引き直す
 */
export function drawScout(data: ScoutData, banner: ScoutBanner, base: string, start: number, count: 1 | 10, now: string): GachaRunner[] {
  const out = Array.from({ length: count }, (_, k) => drawScoutRunner(data, banner, base, now, { key: String(start + k) }));
  if (count === 10) {
    const floor = RARITY_ORDER.indexOf(G.tenMin);
    if (!out.some((d) => RARITY_ORDER.indexOf(d.rarity) >= floor)) {
      out[9] = drawScoutRunner(data, banner, base, now, { key: `${start + 9}g`, minRarity: G.tenMin });
    }
  }
  return out;
}

/** 天井でもらう目玉の SSR（n は何人目か） */
export function drawPityRunner(data: ScoutData, banner: ScoutBanner, base: string, n: number, now: string): GachaRunner {
  return drawScoutRunner(data, banner, base, now, { key: `pity${n}`, rarity: 'SSR' });
}

/** チームの留学生が上限（1人）をこえていないか */
export function intlOk(runners: readonly { international?: boolean }[]): boolean {
  return runners.filter((r) => r.international).length <= 1;
}
