/**
 * UI なしで箱根駅伝（予選会→本戦）を1本走らせて結果を表示する。
 *   npm run sim:hakone -- [seed] [year]
 */
import { formatTime } from '../src/core/runner/performance';
import { runHakoneSeason, SELECT_TEAM_ID } from '../src/core/race/season';
import { WORLD } from '../src/data/world';
import { UNIVERSITY_MAP } from '../src/data';

const seed = process.argv[2] ?? 'demo';
const year = Number(process.argv[3] ?? 2027);
const t0 = performance.now();
const s = runHakoneSeason(WORLD, { seed, year });
const ms = performance.now() - t0;
const name = (id: string) => (id === SELECT_TEAM_ID ? '連合・選抜' : UNIVERSITY_MAP.get(id)?.short ?? id);

console.log(`第${s.edition}回 箱根駅伝（seed=${seed}）  計算 ${ms.toFixed(0)}ms`);
console.log('\n--- 予選会 ---');
for (const t of s.qualifier.teams.slice(0, s.qualifier.passingTeams + 3)) {
  console.log(`${String(t.rank).padStart(2)} ${name(t.teamId).padEnd(6, '　')} ${t.totalS ? formatTime(t.totalS) : '-'} ${t.passed ? '通過' : ''}`);
}
console.log(`個人1位 ${formatTime(s.qualifier.individuals[0].timeS)}`);

console.log('\n--- 総合 ---');
for (const t of s.result.overall) {
  const days = s.result.days.map((d) => formatTime(d.teams.find((x) => x.teamId === t.teamId)!.timeS)).join(' / ');
  console.log(`${String(t.rank ?? 'OP').padStart(2)} ${name(t.teamId).padEnd(6, '　')} ${formatTime(t.timeS)}  (${days})`);
}
console.log('\n--- 区間賞 / 区間の中央値（実際の中央値） ---');
for (const sec of WORLD.hakone.sections) {
  const rows = s.result.days.flatMap((d) => d.sections).filter((x) => x.sectionNo === sec.no && x.rank !== null);
  rows.sort((a, b) => a.timeS - b.timeS);
  const med = rows[Math.floor(rows.length / 2)].timeS;
  const realWin = sec.reference.recentWinnersS.reduce((a, b) => a + b.timeS, 0) / sec.reference.recentWinnersS.length;
  console.log(
    `${sec.no}区 ${sec.distanceKm}km  区間賞 ${formatTime(rows[0].timeS)}（実際 ${formatTime(realWin)}）  中央値 ${formatTime(med)}（実際 ${sec.reference.medianS ? formatTime(sec.reference.medianS) : '-'}）`,
  );
}
const ev = s.result.days.flatMap((d) => d.events);
console.log(`\nイベント数 ${ev.length}  ブレーキ ${ev.filter((e) => e.type === 'brake').length}  繰り上げ ${ev.filter((e) => e.type === 'kuriage').length}  区間新 ${ev.filter((e) => e.type === 'sectionRecord').length}`);
