/**
 * 箱根駅伝を UI なしで最後まで動かすテストと、区間タイムが実際の大会と大きくずれていないかの確認。
 */
import { describe, expect, it } from 'vitest';
import { runHakoneSeason, SELECT_TEAM_ID, type HakoneSeasonResult } from '../src/core/race/season';
import { mean, sectionStats } from '../src/core/race/stats';
import { WORLD } from '../src/data/world';

// 何本か走らせて平均で比べる（1本だけだと偶然のぶれが大きい）
const SEEDS = ['t-0', 't-1', 't-2'];
const runs: HakoneSeasonResult[] = SEEDS.map((seed) => runHakoneSeason(WORLD, { seed, year: 2027 }));

describe('箱根駅伝（第103回・2027年）を最後まで走る', () => {
  const s = runs[0];

  it('第103回はシード10＋予選会10＋関東学生連合（オープン参加）の21チーム', () => {
    expect(s.edition).toBe(103);
    expect(s.field.seeds).toHaveLength(10);
    expect(s.field.qualifiers).toHaveLength(10);
    expect(s.entries).toHaveLength(21);
    const select = s.result.overall.find((t) => t.teamId === SELECT_TEAM_ID)!;
    expect(select.rank).toBeNull();
    expect(s.result.overall.filter((t) => t.rank !== null)).toHaveLength(20);
  });

  it('往路・復路・総合の結果と、次回のシード10校が出る', () => {
    expect(s.result.days.map((d) => d.dayId)).toEqual(['ouro', 'fukuro']);
    expect(s.result.nextSeeds).toHaveLength(10);
    expect(s.result.nextSeeds).not.toContain(SELECT_TEAM_ID);
    for (const t of s.result.overall) {
      const sum = s.result.days.reduce((a, d) => a + d.teams.find((x) => x.teamId === t.teamId)!.timeS, 0);
      expect(t.timeS).toBeCloseTo(sum, 6);
    }
  });

  it('全区間に全チームの区間記録があり、区間順位は1から順につく', () => {
    const secs = s.result.days.flatMap((d) => d.sections);
    expect(secs).toHaveLength(21 * 10);
    for (let no = 1; no <= 10; no++) {
      const ranks = secs.filter((x) => x.sectionNo === no && x.rank !== null).map((x) => x.rank!);
      expect([...ranks].sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    }
  });

  it('復路は往路の差でスタートし、10分以上の遅れは一斉スタート（10分）になる', () => {
    const ouro = s.result.days[0].teams;
    const leader = Math.min(...ouro.map((t) => t.timeS));
    const fukuro = s.result.days[1];
    for (const t of ouro) {
      const gap = t.timeS - leader;
      expect(fukuro.startOffsets[t.teamId]).toBeCloseTo(gap >= 600 ? 600 : gap, 6);
    }
    expect(fukuro.teams).toHaveLength(21);
  });

  it('予選会：上位10人の合計で順位がつき、10校が通過', () => {
    const q = s.qualifier;
    expect(q.teams.filter((t) => t.passed)).toHaveLength(10);
    for (const t of q.teams.filter((x) => x.totalS !== null)) expect(t.counted).toHaveLength(10);
    expect(q.splits.length).toBeGreaterThan(0);
    // 個人1位はハーフで 59〜63分くらい
    expect(q.individuals[0].timeS).toBeGreaterThan(58 * 60);
    expect(q.individuals[0].timeS).toBeLessThan(64 * 60);
  });

  it('同じシードなら同じ結果になる', () => {
    const again = runHakoneSeason(WORLD, { seed: 't-0', year: 2027 });
    expect(again.result.overall).toEqual(s.result.overall);
  });
});

describe('区間タイムが実際の大会と大きくずれていない', () => {
  const stats = runs.map((r) => sectionStats(WORLD.hakone, r.result));

  for (let i = 0; i < WORLD.hakone.sections.length; i++) {
    const sec = WORLD.hakone.sections[i];
    it(`${sec.no}区（${sec.distanceKm}km）の区間賞と中央値が実際の ±5% 以内`, () => {
      const winner = mean(stats.map((s) => s[i].winnerS));
      const med = mean(stats.map((s) => s[i].medianS));
      const realWinner = stats[0][i].realWinnerS!;
      expect(Math.abs(winner / realWinner - 1)).toBeLessThan(0.05);
      if (stats[0][i].realMedianS) expect(Math.abs(med / stats[0][i].realMedianS! - 1)).toBeLessThan(0.05);
    });
  }

  it('総合優勝タイムが近年の優勝タイムの ±4% 以内', () => {
    const win = mean(runs.map((r) => r.result.overall[0].timeS));
    const real = mean(WORLD.hakone.history.recentWinningTimesS.map((x) => x.timeS));
    expect(Math.abs(win / real - 1)).toBeLessThan(0.04);
  });

  it('5区（山上り）は同じくらいの距離の平地の区間より遅く、6区（山下り）は速い', () => {
    const avg = (no: number) => mean(stats.map((s) => s.find((x) => x.sectionNo === no)!.medianS));
    expect(avg(5)).toBeGreaterThan(avg(4) * 1.08);
    expect(avg(6)).toBeLessThan(avg(7) * 0.96);
  });
});

describe('年度ごとのルールの切り替え', () => {
  it('第104回（2028年）も記念大会にしない：予選会13校通過＋連合の24チームで、関東の大学だけ（2026-12-25 決定）', () => {
    const s = runHakoneSeason(WORLD, { seed: 'm', year: 2028 });
    expect(s.edition).toBe(104);
    expect(s.qualifier.passingTeams).toBe(13);
    expect(s.field.qualifiers).toHaveLength(13);
    expect(s.entries).toHaveLength(24);
    const region = new Map(WORLD.universities.map((u) => [u.id, u.region]));
    for (const id of [...s.field.seeds, ...s.field.qualifiers]) expect(region.get(id)).toBe('関東');
  });

  it('どの回の予選会も関東の大学だけ', () => {
    for (const rs of WORLD.hakoneQualifier.ruleSets) expect(rs.eligibleRegion).toBe('関東');
  });

  it('第105回（2029年）は予選会13校通過＋連合の24チーム', () => {
    const s = runHakoneSeason(WORLD, { seed: 'n', year: 2029 });
    expect(s.edition).toBe(105);
    expect(s.entries).toHaveLength(24);
  });
});
