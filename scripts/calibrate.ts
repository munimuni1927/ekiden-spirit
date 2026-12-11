/**
 * バランス確認：大会を何本か走らせて、区間賞・中央値・優勝タイムを実際の大会と比べる。
 *   npx vite-node scripts/calibrate.ts [hakone|zennihon|izumo|newyear] [本数]
 */
import { formatTime } from '../src/core/runner/performance';
import { mean, sectionStats } from '../src/core/race/stats';
import { buildRosters, runHakoneSeason, simpleEkidenEntries } from '../src/core/race/season';
import { runEkiden } from '../src/core/race/ekidenRace';
import { initialHakoneStandings } from '../src/core/race/rules';
import { generateRoster } from '../src/core/teams/generate';
import { WORLD } from '../src/data/world';
import type { EkidenData } from '../src/core/types/data';
import type { EkidenResult } from '../src/core/types/race';

const raceId = (process.argv[2] ?? 'hakone') as 'hakone' | 'zennihon' | 'izumo' | 'newyear';
const n = Number(process.argv[3] ?? 5);
const race: EkidenData = WORLD[raceId]!;

const results: EkidenResult[] = [];
for (let i = 0; i < n; i++) {
  const seed = `cal-${i}`;
  if (raceId === 'hakone') {
    results.push(runHakoneSeason(WORLD, { seed, year: 2027 }).result);
  } else if (raceId === 'newyear') {
    // 架空の実業団39チーム（OBチームなし）
    const rosters = new Map((WORLD.corporates ?? []).map((c) => [c.id, generateRoster(c, `${seed}:corp`, WORLD.names, WORLD.specials, 16)]));
    const { edition, entries } = simpleEkidenEntries({ seed, year: 2027, race, kantoTeams: [...rosters.keys()], rosters, world: WORLD });
    results.push(runEkiden({ seed, race, edition, teams: entries, specials: WORLD.specialsMap }));
  } else {
    const rosters = buildRosters(WORLD, seed);
    const kanto = initialHakoneStandings(WORLD.universities).slice(0, raceId === 'izumo' ? 10 : 15);
    const { edition, entries } = simpleEkidenEntries({ seed, year: 2026, race, kantoTeams: kanto, rosters, world: WORLD });
    results.push(runEkiden({ seed, race, edition, teams: entries, specials: WORLD.specialsMap }));
  }
}

console.log(`${race.names.short}  ${n}本の平均（比率 = シミュ ÷ 実際）`);
const all = results.map((r) => sectionStats(race, r));
for (let i = 0; i < race.sections.length; i++) {
  const sec = race.sections[i];
  const w = mean(all.map((s) => s[i].winnerS));
  const m = mean(all.map((s) => s[i].medianS));
  const rw = all[0][i].realWinnerS;
  const rm = all[0][i].realMedianS;
  console.log(
    `${String(sec.no).padStart(2)}区 ${String(sec.distanceKm).padStart(4)}km  区間賞 ${formatTime(w)} / ${rw ? formatTime(rw) : '-'} (${rw ? (w / rw).toFixed(3) : '-'})  中央値 ${formatTime(m)} / ${rm ? formatTime(rm) : '-'} (${rm ? (m / rm).toFixed(3) : '-'})`,
  );
}
const win = mean(results.map((r) => r.overall[0].timeS));
const realWin = mean(race.history.recentWinningTimesS.map((x) => x.timeS));
console.log(`優勝タイム ${formatTime(win)} / ${formatTime(realWin)} (${(win / realWin).toFixed(3)})`);
const ev = results.flatMap((r) => r.days.flatMap((d) => d.events));
console.log(
  `1本あたり  ブレーキ ${(ev.filter((e) => e.type === 'brake').length / n).toFixed(1)}  繰り上げ ${(ev.filter((e) => e.type === 'kuriage').length / n).toFixed(1)}  区間新 ${(ev.filter((e) => e.type === 'sectionRecord').length / n).toFixed(1)}`,
);
