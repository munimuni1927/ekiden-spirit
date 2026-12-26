import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/core/balance';
import { drawGachaRunner, gachaCardId, gachaFreeLeft, isGachaCard, type GachaRunnerData } from '../src/core/events/runnerGacha';
import { sanitizeRunner } from '../src/core/online/team';
import { overallOf } from '../src/core/runner/ability';
import { NAMES, SPECIALS, UNIVERSITIES } from '../src/data';

const G = BALANCE.events.newyear.runnerGacha;
const DATA: GachaRunnerData = { names: NAMES, specials: SPECIALS, universityIds: UNIVERSITIES.map((u) => u.id) };
const NOW = '2026-12-26T10:00:00+09:00';

describe('新春の選手ガチャ（spec 6-18）', () => {
  it('レア度の重みの合計は1', () => {
    const sum = Object.values(G.rarity).reduce((a, r) => a + r.weight, 0);
    expect(sum).toBeCloseTo(1, 6);
    expect(Object.values(G.types).reduce((a, t) => a + t.weight, 0)).toBeCloseTo(1, 6);
  });

  it('同じ base と回数なら同じ選手。回数が違えば別のカード', () => {
    const a = drawGachaRunner(DATA, 'rtest', 0, NOW);
    const b = drawGachaRunner(DATA, 'rtest', 0, NOW);
    const c = drawGachaRunner(DATA, 'rtest', 1, NOW);
    expect(a).toEqual(b);
    expect(c.card.id).not.toBe(a.card.id);
    expect(a.card.id).toBe(gachaCardId('rtest', 0));
    expect(isGachaCard(a.card)).toBe(true);
  });

  it('レア度が上がるほど強い。SSR でも育成でよく育てた選手（総合90）には届きにくい。オンラインの確かめも通る', () => {
    const by: Record<string, number[]> = { SSR: [], SR: [], R: [], N: [] };
    const ids = new Set(SPECIALS.map((s) => s.id));
    for (let i = 0; i < 2000; i++) {
      const d = drawGachaRunner(DATA, 'rstat', i, NOW);
      by[d.rarity].push(overallOf(d.card.runner.ability));
      if (i < 200) expect(sanitizeRunner(d.card.runner, 0, [], ids).ok).toBe(true);
    }
    const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    expect(avg(by.N)).toBeLessThan(avg(by.R));
    expect(avg(by.R)).toBeLessThan(avg(by.SR));
    expect(avg(by.SR)).toBeLessThan(avg(by.SSR));
    expect(avg(by.SSR)).toBeLessThan(88);
    expect(Math.max(...by.SSR)).toBeLessThan(92);
    // SSR はおよそ5%
    expect(by.SSR.length / 2000).toBeGreaterThan(0.02);
    expect(by.SSR.length / 2000).toBeLessThan(0.09);
  });

  it('無料の回数は freeDraws＋増えたぶん', () => {
    expect(gachaFreeLeft(0, 0)).toBe(G.freeDraws);
    expect(gachaFreeLeft(G.freeDraws, 0)).toBe(0);
    expect(gachaFreeLeft(G.freeDraws, 1)).toBe(1);
  });
});
