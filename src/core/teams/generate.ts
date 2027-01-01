/**
 * 架空の大学と、その選手（ロスター）を自動生成する。
 */
import { BALANCE } from '../balance';
import { flatTime } from '../runner/performance';
import { clampStat, overallOf } from '../runner/ability';
import { Rng } from '../rng';
import type { Ability, Condition, Runner, SpecialAbilityDef } from '../types/runner';
import type { SimParticipant } from '../types/race';

export type UniversityTier = 'powerhouse' | 'mid' | 'new';

export interface University {
  id: string;
  name: string;
  short: string;
  region: string;
  tier: UniversityTier;
  /** 0〜100 */
  strength: number;
  color: string;
  /** ゲーム開始時の「前回の箱根駅伝」の順位 */
  initialRank?: number;
  /** 留学生（実業団なら外国籍の選手）の人数。無ければ 0（spec 6-25） */
  internationals?: number;
}

/** 留学生の名前を作る音 */
export interface IntlNamePool {
  first: string[];
  mid: string[];
  end: string[];
}

export interface NamePool {
  surnames: string[];
  givenNames: string[];
  /** 留学生の名前（無ければ、大学の部員に留学生は入らない） */
  intl?: IntlNamePool;
}

const T = BALANCE.teams;
const I = BALANCE.international;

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

/**
 * 留学生を1人作る（spec 6-25）。走力は大学の強さにあまり左右されず、日本人のエースと同じか少し上。
 * 乱数は自分専用の列を使うので、ほかの部員の結果は変わらない
 */
export function generateInternational(univ: University, seed: string, intl: IntlNamePool, defs: readonly SpecialAbilityDef[], grade: Runner['grade'], id: string): Runner {
  const rng = Rng.fromSeed(`${seed}:intl:${univ.id}:${id}`);
  const mean = I.base + I.perStrength * (univ.strength - 70) + I.gradeSpread[grade - 1];
  const form = rng.normal(0, I.sd);
  const v = (add: number, sd: number) => clampStat(mean + form + add + rng.normal(0, sd));
  const ability: Ability = {
    speed: v(I.shift.speed, I.typeSd),
    stamina: v(I.shift.stamina, I.typeSd),
    guts: v(I.shift.guts, 8),
    uphill: v(I.shift.uphill, 9),
    downhill: v(I.shift.downhill, 9),
    stability: v(I.shift.stability, 8),
    judgment: v(I.shift.judgment, 8),
    heatTolerance: v(I.shift.heatTolerance, 8),
    coldTolerance: v(I.shift.coldTolerance, 8),
  };
  return {
    id,
    name: generateIntlName(rng, intl),
    universityId: univ.id,
    grade,
    ability,
    specials: pickSpecials(rng, defs, false),
    condition: 0,
    fatigue: 0,
    pb: estimatePbs(rng, ability),
    international: true,
  };
}
export function generateName(rng: Rng, pool: NamePool, used: Set<string>): string {
  for (let i = 0; i < 50; i++) {
    const n = `${rng.pick(pool.surnames)} ${rng.pick(pool.givenNames)}`;
    if (!used.has(n)) {
      used.add(n);
      return n;
    }
  }
  const n = `${rng.pick(pool.surnames)} ${rng.pick(pool.givenNames)}${used.size}`;
  used.add(n);
  return n;
}

export function generateAbility(rng: Rng, mean: number): Ability {
  const base = mean + rng.normal(0, T.abilitySd);
  const core = (sd: number) => clampStat(base + rng.normal(0, sd));
  const wide = () => clampStat(mean - 4 + rng.normal(0, T.terrainSd));
  return {
    speed: core(5),
    stamina: core(5),
    guts: core(9),
    uphill: wide(),
    downhill: wide(),
    stability: core(9),
    judgment: core(9),
    heatTolerance: wide(),
    coldTolerance: wide(),
  };
}

function pickSpecials(rng: Rng, defs: readonly SpecialAbilityDef[], isAce: boolean): string[] {
  const blue = defs.filter((d) => d.color === 'blue');
  const red = defs.filter((d) => d.color === 'red');
  const gold = defs.filter((d) => d.color === 'gold');
  const out = new Set<string>();
  if (isAce && gold.length > 0 && rng.chance(T.goldChanceAce)) out.add(rng.pick(gold).id);
  for (let i = 0; i < 2; i++) if (blue.length > 0 && rng.chance(T.blueChance)) out.add(rng.pick(blue).id);
  if (red.length > 0 && rng.chance(T.redChance)) out.add(rng.pick(red).id);
  // 金特を持っているなら元の青特は外す
  for (const id of [...out]) {
    const d = defs.find((x) => x.id === id);
    if (d?.upgradeOf) out.delete(d.upgradeOf);
  }
  return [...out];
}

/** 持ちタイムを能力から作る（少しばらつかせる） */
export function estimatePbs(rng: Rng, a: Ability): Runner['pb'] {
  const r = () => 1 + rng.normal(0, T.pbSd);
  return {
    m5000: Math.round(flatTime(a, 5) * r() * 100) / 100,
    m10000: Math.round(flatTime(a, 10) * r() * 100) / 100,
    half: Math.round(flatTime(a, 21.0975) * r()),
  };
}

export function generateRoster(
  univ: University,
  seed: string,
  pool: NamePool,
  defs: readonly SpecialAbilityDef[],
  size: number = T.rosterSize,
): Runner[] {
  const rng = Rng.fromSeed(`${seed}:roster:${univ.id}`);
  const mean = T.abilityBase + T.abilityPerStrength * univ.strength;
  const used = new Set<string>();
  const aces = univ.strength >= 70 ? 2 : 1;
  const runners: Runner[] = [];
  for (let i = 0; i < size; i++) {
    const grade = ((i % 4) + 1) as Runner['grade'];
    const isAce = i < aces;
    let a = generateAbility(rng, mean + T.gradeSpread[grade - 1]);
    if (isAce) a = { ...a, speed: clampStat(a.speed + T.aceBonus), stamina: clampStat(a.stamina + T.aceBonus) };
    runners.push({
      id: `${univ.id}-${i + 1}`,
      name: generateName(rng, pool, used),
      universityId: univ.id,
      grade,
      ability: a,
      specials: pickSpecials(rng, defs, isAce),
      condition: 0,
      fatigue: 0,
      pb: estimatePbs(rng, a),
    });
  }
  // 大学の強さとのずれをならす：選手ごとの乱数が偏って、ある大学だけ全体に強すぎる・弱すぎることがないように
  // （チームの平均が「強さから決まる平均」からずれたぶんの rosterNormalize 割を戻す。選手どうしの差はそのまま）
  let drift = 0;
  runners.forEach((r, i) => {
    const expect = mean + T.gradeSpread[r.grade - 1] + (i < aces ? T.aceBonus : 0);
    drift += (r.ability.speed + r.ability.stamina) / 2 - expect;
  });
  const shift = (drift / runners.length) * T.rosterNormalize;
  if (shift !== 0) {
    for (const r of runners) {
      r.ability = { ...r.ability, speed: clampStat(r.ability.speed - shift), stamina: clampStat(r.ability.stamina - shift) };
      r.pb = estimatePbs(rng, r.ability);
    }
  }
  // 留学生：同じ学年のいちばん弱い部員と入れかわりで入る（ID は引きつぐ）
  if (pool.intl && univ.internationals) {
    const g = Rng.fromSeed(`${seed}:intl-grade:${univ.id}`).shuffle([1, 2, 3, 4] as Runner['grade'][]);
    for (let k = 0; k < Math.min(univ.internationals, g.length); k++) {
      const same = runners.filter((r) => r.grade === g[k] && !r.international).sort((x, y) => overallOf(x.ability) - overallOf(y.ability));
      if (same.length === 0) continue;
      runners[runners.indexOf(same[0])] = generateInternational(univ, seed, pool.intl, defs, g[k], same[0].id);
    }
  }
  return runners.sort((x, y) => overallOf(y.ability) - overallOf(x.ability));
}

/** 大会当日の調子を決める（安定感が高いほど普通に近い） */
export function rollCondition(rng: Rng, stability: number): Condition {
  const sd = 0.6 + 0.8 * (1 - stability / 100);
  const v = Math.round(rng.normal(0.1, sd));
  return Math.max(-2, Math.min(2, v)) as Condition;
}

export function toParticipant(r: Runner, condition: Condition = r.condition): SimParticipant {
  return {
    runnerId: r.id,
    teamId: r.universityId,
    name: r.name,
    ability: r.ability,
    specials: r.specials,
    condition,
    ...(r.bondWith ? { bondWith: r.bondWith } : {}),
  };
}
