import { describe, expect, it } from 'vitest';
import { RaceSession } from '../src/core/race/session';
import { generateRoster } from '../src/core/teams/generate';
import { CORPORATES, OB_TEAM } from '../src/data';
import { WORLD } from '../src/data/world';

/** OB チーム：強い大学の4年生を元にした12人（選手カードの代わり） */
function obRunners() {
  return generateRoster(WORLD.universities[0], 'ob-test', WORLD.names, WORLD.specials, 12).map((r, i) => ({ ...r, id: `ob-card-${i}`, universityId: OB_TEAM.id }));
}

describe('OB駅伝（ニューイヤー駅伝）', () => {
  it('データ：7区間100km、架空の実業団39チーム', () => {
    const race = WORLD.newyear!;
    expect(race.sections).toHaveLength(7);
    expect(Math.round(race.sections.reduce((s, x) => s + x.distanceKm, 0) * 10) / 10).toBe(100);
    expect(CORPORATES).toHaveLength(39);
    expect(new Set(CORPORATES.map((c) => c.id)).size).toBe(39);
    expect(race.sources.length).toBeGreaterThan(0);
  });

  it('OBチーム＋実業団39チームの40チームで走り、同じシードなら同じ結果', { timeout: 120_000 }, () => {
    const run = () => {
      const s = new RaceSession({
        world: WORLD,
        choice: 'newyear',
        season: 2026,
        seed: 'ob-test',
        overrides: { rosters: new Map([[OB_TEAM.id, obRunners()]]), hakoneStandings: [], zennihonStandings: [], myTeamId: OB_TEAM.id },
      });
      s.prepare();
      expect(s.myTeamId).toBe(OB_TEAM.id);
      expect(s.myOrder()).toHaveLength(7);
      expect(s.teams()).toHaveLength(40);
      s.start().skipToEnd();
      return s.ekidenResult()!;
    };
    const a = run();
    const b = run();
    expect(a.overall).toHaveLength(40);
    expect(a.overall.find((t) => t.teamId === OB_TEAM.id)).toBeDefined();
    expect(a.overall.map((t) => t.timeS)).toEqual(b.overall.map((t) => t.timeS));
    // 優勝タイムは実際（4時間44分〜4時間48分）の ±4% くらい
    const win = a.overall[0].timeS;
    expect(win).toBeGreaterThan(17040 * 0.96);
    expect(win).toBeLessThan(17252 * 1.04);
  });
});
