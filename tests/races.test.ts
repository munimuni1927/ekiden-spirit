import { describe, expect, it } from 'vitest';
import { runEkiden } from '../src/core/race/ekidenRace';
import { buildHakoneField, editionForYear, initialHakoneStandings, pickSelectTeamMembers, resolveRuleSet, yearForEdition } from '../src/core/race/rules';
import { buildRosters, runZennihonKantoSelection, simpleEkidenEntries } from '../src/core/race/season';
import { mean, sectionStats } from '../src/core/race/stats';
import { WORLD } from '../src/data/world';

describe('ルールセットと回数', () => {
  it('開催年と回数の変換', () => {
    expect(editionForYear(WORLD.hakone.editionRule, 2027)).toBe(103);
    expect(yearForEdition(WORLD.hakone.editionRule, 104)).toBe(2028);
    expect(editionForYear(WORLD.hakoneQualifier.editionRule, 2026)).toBe(103);
  });

  it('回数に合うルールセットを選ぶ（記念大会は扱わないので、第104回からずっと24チーム）', () => {
    const teams = (ed: number) => resolveRuleSet(WORLD.hakone.ruleSets, ed).field.totalTeams;
    expect(teams(103)).toBe(21);
    expect(teams(104)).toBe(24);
    expect(teams(106)).toBe(24);
    expect(teams(108)).toBe(24);
    expect(teams(130)).toBe(24);
  });

  it('シードは前回の上位、予選会通過校はシードと重ならない', () => {
    const rs = resolveRuleSet(WORLD.hakone.ruleSets, 103);
    const prev = initialHakoneStandings(WORLD.universities);
    const field = buildHakoneField(rs, prev, [prev[0], 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k']);
    expect(field.seeds).toEqual(prev.slice(0, 10));
    expect(field.qualifiers).toHaveLength(10);
    expect(field.qualifiers).not.toContain(prev[0]);
  });

  it('連合チームは1校1人まで、出場校以外から選ぶ', () => {
    const ind = [
      { runnerId: 'a1', teamId: 'A', name: '', timeS: 1, place: 1 },
      { runnerId: 'a2', teamId: 'A', name: '', timeS: 2, place: 2 },
      { runnerId: 'b1', teamId: 'B', name: '', timeS: 3, place: 3 },
      { runnerId: 'c1', teamId: 'C', name: '', timeS: 4, place: 4 },
    ];
    const m = pickSelectTeamMembers(ind, new Set(['C']), 16, 1);
    expect(m.map((x) => x.runnerId)).toEqual(['a1', 'b1']);
  });
});

describe('全日本大学駅伝・関東地区選考会', () => {
  const rosters = buildRosters(WORLD, 'z');
  const seeds = initialHakoneStandings(WORLD.universities).slice(0, 8);

  it('選考会：4組×各校2人＝8人の合計で、上位7校が通過', () => {
    const q = runZennihonKantoSelection(WORLD, 'z', 2026, seeds, rosters);
    expect(q.heats).toHaveLength(4);
    expect(q.teams.filter((t) => t.passed)).toHaveLength(7);
    for (const t of q.teams) expect(t.counted).toHaveLength(8);
    for (const id of seeds) expect(q.teams.some((t) => t.teamId === id)).toBe(false);
    // 10000m のトップは 27〜30分くらい
    expect(q.individuals[0].timeS).toBeGreaterThan(27 * 60);
    expect(q.individuals[0].timeS).toBeLessThan(30 * 60);
  });

  it('本戦を最後まで走り、優勝タイムが近年の ±5% 以内', () => {
    const q = runZennihonKantoSelection(WORLD, 'z', 2026, seeds, rosters);
    const kanto = [...seeds, ...q.teams.filter((t) => t.passed).map((t) => t.teamId)];
    const { edition, entries } = simpleEkidenEntries({ seed: 'z', year: 2026, race: WORLD.zennihon, kantoTeams: kanto, rosters, world: WORLD });
    expect(edition).toBe(58);
    expect(entries.length).toBeGreaterThanOrEqual(22);
    const res = runEkiden({ seed: 'z', race: WORLD.zennihon, edition, teams: entries, specials: WORLD.specialsMap });
    expect(res.nextSeeds).toHaveLength(8);
    const real = mean(WORLD.zennihon.history.recentWinningTimesS.map((x) => x.timeS));
    expect(Math.abs(res.overall[0].timeS / real - 1)).toBeLessThan(0.05);
    // 区間ごとの中央値も ±7% 以内（地区代表校の力の幅が大きいので箱根より少し広く見る）
    for (const st of sectionStats(WORLD.zennihon, res)) {
      if (st.realMedianS) expect(Math.abs(st.medianS / st.realMedianS - 1)).toBeLessThan(0.07);
    }
  });
});

describe('出雲駅伝', () => {
  it('前回箱根の上位10校＋地区代表で走り、優勝タイムが近年の ±5% 以内', () => {
    const rosters = buildRosters(WORLD, 'i');
    const kanto = initialHakoneStandings(WORLD.universities).slice(0, 10);
    const { edition, entries } = simpleEkidenEntries({ seed: 'i', year: 2026, race: WORLD.izumo, kantoTeams: kanto, rosters, world: WORLD });
    expect(edition).toBe(38);
    const res = runEkiden({ seed: 'i', race: WORLD.izumo, edition, teams: entries, specials: WORLD.specialsMap });
    expect(res.days).toHaveLength(1);
    const real = mean(WORLD.izumo.history.recentWinningTimesS.map((x) => x.timeS));
    expect(Math.abs(res.overall[0].timeS / real - 1)).toBeLessThan(0.05);
  });
});
