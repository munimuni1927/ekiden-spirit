import { describe, expect, it } from 'vitest';
import { pbEventNear, traitsOf } from '../src/core/runner/traits';
import type { Ability } from '../src/core/types/runner';

const base: Ability = { speed: 60, stamina: 60, guts: 60, uphill: 60, downhill: 60, stability: 60, judgment: 60, heatTolerance: 60, coldTolerance: 60 };

describe('選手の特徴・自己ベストの種目', () => {
  it('自分の平均より高い能力を、高い順に2つまで「得意」として出す', () => {
    expect(traitsOf({ ...base, uphill: 80, speed: 75, guts: 70 })).toEqual(['上り得意', 'スピード型']);
  });
  it('どれも目立たないときは、全体に高ければ「万能型」、低ければ何も出さない', () => {
    const high = Object.fromEntries(Object.keys(base).map((k) => [k, 70])) as unknown as Ability;
    expect(traitsOf(high)).toEqual(['万能型']);
    const low = Object.fromEntries(Object.keys(base).map((k) => [k, 40])) as unknown as Ability;
    expect(traitsOf({ ...low, speed: 50 })).toEqual([]);
  });
  it('大会の距離にいちばん近い種目を選ぶ', () => {
    expect(pbEventNear(21.0975)).toBe('half');
    expect(pbEventNear(10)).toBe('m10000');
    expect(pbEventNear(5.8)).toBe('m5000');
    expect(pbEventNear(17.6)).toBe('half');
    expect(pbEventNear(12)).toBe('m10000');
  });
});
