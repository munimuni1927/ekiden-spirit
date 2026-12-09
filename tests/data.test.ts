/**
 * データ（JSON）の検証：出典・確認日があるか、距離や標高が矛盾していないか。
 */
import { describe, expect, it } from 'vitest';
import { MEETS, QUALIFIERS, RACES, UNIVERSITIES } from '../src/data';
import type { DataSource } from '../src/core/types/data';

function checkSources(sources: DataSource[]) {
  expect(sources.length).toBeGreaterThan(0);
  for (const s of sources) {
    expect(s.url).toMatch(/^https?:\/\//);
    expect(s.checkedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  }
}

describe.each(Object.values(RACES))('駅伝データ $names.short', (race) => {
  it('出典と確認日がある', () => checkSources(race.sources));

  it('区間の距離・標高・日程が矛盾していない', () => {
    const total = race.sections.reduce((s, x) => s + x.distanceKm, 0);
    expect(total).toBeGreaterThan(40);
    const nos = race.days.flatMap((d) => d.sectionNos);
    expect(nos).toEqual(race.sections.map((s) => s.no));
    for (const s of race.sections) {
      expect(s.elevation[0].km).toBe(0);
      expect(s.elevation[s.elevation.length - 1].km).toBeCloseTo(s.distanceKm, 3);
      expect(s.startPoint.length).toBeGreaterThan(0);
      expect(s.endPoint.length).toBeGreaterThan(0);
      expect(s.reference.recentWinnersS.length).toBeGreaterThan(0);
    }
  });

  it('ルールセットの回数の範囲が重ならない', () => {
    const sets = [...race.ruleSets].sort((a, b) => a.editionFrom - b.editionFrom);
    for (let i = 1; i < sets.length; i++) {
      const prevTo = sets[i - 1].editionTo;
      expect(prevTo).not.toBeNull();
      expect(prevTo! < sets[i].editionFrom).toBe(true);
    }
  });
});

it('箱根5区は大きく上り、6区は大きく下る', () => {
  const climb = (no: number) => {
    const e = RACES.hakone.sections.find((s) => s.no === no)!.elevation;
    return e[e.length - 1].altitude - e[0].altitude;
  };
  expect(climb(5)).toBeGreaterThan(500);
  expect(climb(6)).toBeLessThan(-500);
});

describe.each(Object.values(QUALIFIERS))('予選会・選考会データ $names.short', (q) => {
  it('出典と形式', () => {
    checkSources(q.sources);
    expect(q.format.countedTop).toBeGreaterThan(0);
    expect(q.ruleSets.length).toBeGreaterThan(0);
  });
});

describe('記録会データ', () => {
  it('5件以上あり、それぞれ出典・時期・組がある', () => {
    expect(MEETS.length).toBeGreaterThanOrEqual(5);
    for (const m of MEETS) {
      checkSources(m.sources);
      expect(m.occurrences.length).toBeGreaterThan(0);
      expect(m.heats.length).toBeGreaterThan(0);
      for (const h of m.heats) expect(m.events).toContain(h.event);
    }
  });
});

describe('大学データ', () => {
  it('ID が重ならず、前回の箱根の順位が1から並ぶ', () => {
    expect(new Set(UNIVERSITIES.map((u) => u.id)).size).toBe(UNIVERSITIES.length);
    const ranks = UNIVERSITIES.filter((u) => u.initialRank !== undefined)
      .map((u) => u.initialRank!)
      .sort((a, b) => a - b);
    expect(ranks).toEqual(Array.from({ length: ranks.length }, (_, i) => i + 1));
    // 予選会に十分な数の関東の大学がある（第104回は15校通過）
    expect(UNIVERSITIES.filter((u) => u.region === '関東').length).toBeGreaterThanOrEqual(40);
  });
});
