import { BALANCE } from '../balance';
import type { Ability, PersonalBests } from '../types/runner';
import { ABILITY_KEYS } from '../types/runner';

/** 能力ごとの「得意」の言い方 */
export const TRAIT_LABELS: Record<keyof Ability, string> = {
  speed: 'スピード型',
  stamina: 'スタミナ型',
  guts: '粘り強い',
  uphill: '上り得意',
  downhill: '下り得意',
  stability: '安定型',
  judgment: '駆け引き上手',
  heatTolerance: '暑さに強い',
  coldTolerance: '寒さに強い',
};

/**
 * 選手の特徴（得意なこと）を、目立つ順に最大 BALANCE.traits.max 個。
 * 自分の能力の平均より高いものを得意とみなす。どれも目立たなければ「万能型」か空
 */
export function traitsOf(a: Ability): string[] {
  const T = BALANCE.traits;
  const avg = ABILITY_KEYS.reduce((s, k) => s + a[k], 0) / ABILITY_KEYS.length;
  const picks = ABILITY_KEYS.filter((k) => a[k] >= T.min && a[k] - avg >= T.above)
    .sort((x, y) => a[y] - a[x])
    .slice(0, T.max);
  if (picks.length === 0) return avg >= T.min + T.above ? ['万能型'] : [];
  return picks.map((k) => TRAIT_LABELS[k]);
}

export type PbEvent = keyof PersonalBests;
const EVENT_KM: Record<PbEvent, number> = { m5000: 5, m10000: 10, half: 21.0975 };

/** 大会の距離（1人あたり km）にいちばん近い種目。自己ベストの並びの先頭に出す */
export function pbEventNear(km: number): PbEvent {
  return (Object.keys(EVENT_KM) as PbEvent[]).reduce((best, e) => (Math.abs(Math.log(EVENT_KM[e] / km)) < Math.abs(Math.log(EVENT_KM[best] / km)) ? e : best), 'm10000');
}
