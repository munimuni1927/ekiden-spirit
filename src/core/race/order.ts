/**
 * 区間オーダーの自動決定（CPU のチーム・おまかせ用）。
 */
import { BALANCE } from '../balance';
import { gradeSummary } from '../course/course';
import { flatTime } from '../runner/performance';
import type { LegCourse } from '../types/race';
import type { Ability, Runner } from '../types/runner';

const S = BALANCE.sim;

/** 坂を考えた、その区間の予想タイム（秒）。天気・調子は考えない */
export function predictLegTime(a: Ability, course: LegCourse): number {
  const vSus = course.distanceM / flatTime(a, course.distanceM / 1000);
  let t = 0;
  for (let i = 0; i < course.grades.length; i++) {
    const g = course.grades[i];
    const len = Math.min(S.gradeStepM, course.distanceM - i * S.gradeStepM);
    let gf: number;
    if (g > 0) gf = Math.max(0.55, 1 - S.uphillCoef * g * (S.upAbilityBase - S.upAbilityScale * (a.uphill / 100)));
    else gf = 1 + S.downhillCoef * Math.min(-g, S.downhillCap) * (S.downAbilityBase + S.downAbilityScale * (a.downhill / 100));
    t += len / (vSus * gf);
  }
  return t;
}

/** 区間の重要度：長くて坂が多いほど重い */
function importance(course: LegCourse): number {
  const g = gradeSummary(course);
  return course.distanceM * (1 + (g.avgUp + g.avgDown) * BALANCE.race.orderGradeWeight);
}

export function isAvailable(r: Runner): boolean {
  return !r.injury || r.injury.weeksLeft <= 0;
}

/**
 * 区間オーダーを決める。重要な区間から順に、予想タイムがいちばん良い選手を入れる。
 * weights は区間ごとの重みの倍率（箱根の往路を重視する、など）。
 * 戻り値は courses と同じ順の選手 ID。
 */
export function autoOrder(runners: readonly Runner[], courses: readonly LegCourse[], weights?: readonly number[]): string[] {
  const pool = runners.filter(isAvailable);
  if (pool.length < courses.length) throw new Error(`not enough runners: ${pool.length} < ${courses.length}`);
  const order: string[] = Array(courses.length).fill('');
  const used = new Set<string>();
  const idx = courses.map((c, i) => ({ c, i })).sort((x, y) => importance(y.c) * (weights?.[y.i] ?? 1) - importance(x.c) * (weights?.[x.i] ?? 1));
  for (const { c, i } of idx) {
    let best: Runner | null = null;
    let bestScore = Infinity;
    for (const r of pool) {
      if (used.has(r.id)) continue;
      // 平均的な選手と比べて何%速いか（相対値で比べると長い区間に強い選手が集まりすぎない）
      const score = predictLegTime(r.ability, c) / c.distanceM;
      if (score < bestScore) {
        bestScore = score;
        best = r;
      }
    }
    used.add(best!.id);
    order[i] = best!.id;
  }
  return order;
}

/** チームエントリー（例：16人）を能力順に選ぶ */
export function pickEntry(runners: readonly Runner[], size: number, distanceKm = 20): Runner[] {
  return runners
    .filter(isAvailable)
    .map((r) => ({ r, t: flatTime(r.ability, distanceKm) }))
    .sort((a, b) => a.t - b.t)
    .slice(0, size)
    .map((x) => x.r);
}
