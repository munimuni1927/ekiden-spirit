/**
 * 世界大会の強さの確認：npx vite-node scripts/calibrate-world.ts [回数]
 * 日本は架空の代表3人で走らせ、優勝タイム・団体の合計・日本の順位を実際の大会と比べる。
 */
import { formatTime } from '../src/core/runner/performance';
import { RaceSession, type RaceChoice } from '../src/core/race/session';
import { WORLD } from '../src/data/world';

const N = Number(process.argv[2] ?? 8);
for (const choice of ['world-student', 'world-champs'] as RaceChoice[]) {
  const data = choice === 'world-student' ? WORLD.worldStudent! : WORLD.worldChamps!;
  const winners: number[] = [];
  const medians: number[] = [];
  const japanBest: number[] = [];
  const topTeams: number[] = [];
  const secondTeams: number[] = [];
  const japanTeamRanks: number[] = [];
  for (let i = 0; i < N; i++) {
    const s = new RaceSession({ world: WORLD, choice, season: 2027, seed: `cal-${i}` });
    s.prepare();
    s.start().skipToEnd();
    const r = s.qualifierResult()!;
    const ind = r.individuals;
    winners.push(ind[0].timeS);
    medians.push(ind[Math.floor(ind.length / 2)].timeS);
    japanBest.push(ind.find((x) => x.teamId === data.japan.id)!.place);
    const ranked = r.teams.filter((t) => t.totalS !== null);
    topTeams.push(ranked[0].totalS!);
    secondTeams.push(ranked[1]?.totalS ?? 0);
    japanTeamRanks.push(r.teams.find((t) => t.teamId === data.japan.id)?.rank ?? 0);
  }
  const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
  const ref = data.reference.map((x) => x.individualWinnerS ?? 0).filter((x) => x > 0);
  console.log(`\n== ${data.names.short}（${N}回）`);
  console.log(`優勝タイム 平均 ${formatTime(avg(winners))}（実際 ${ref.map((x) => formatTime(x)).join(' / ')}）  幅 ${formatTime(Math.min(...winners))}〜${formatTime(Math.max(...winners))}`);
  console.log(`中央値（真ん中の順位） 平均 ${formatTime(avg(medians))}`);
  console.log(`日本の最上位 ${japanBest.join(',')} 位`);
  if (data.format.countedTop > 1) {
    console.log(`団体1位の合計 平均 ${formatTime(avg(topTeams))}（実際 ${data.reference[0].topTeamTotalS ? formatTime(data.reference[0].topTeamTotalS) : '-'}）  2位 ${formatTime(avg(secondTeams))}`);
    console.log(`日本の団体順位 ${japanTeamRanks.join(',')}`);
  }
}
