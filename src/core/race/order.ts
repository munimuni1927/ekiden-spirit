/**
 * 区間オーダーの自動決定（CPU のチーム・おまかせ用）。
 */
import { BALANCE } from '../balance';
import { gradeSummary } from '../course/course';
import { flatTime } from '../runner/performance';
import type { LegCourse } from '../types/race';
import type { Ability, Runner } from '../types/runner';
import { isIntl, takeWithIntlMax } from './international';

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
 * intl は留学生の決まり（走れる人数と、区間ごとに走れるか）。無ければ制限なし。
 * 戻り値は courses と同じ順の選手 ID。
 */
export function autoOrder(runners: readonly Runner[], courses: readonly LegCourse[], weights?: readonly number[], intl?: { runMax: number; open: readonly boolean[] }): string[] {
  const pool = runners.filter(isAvailable);
  const domestic = pool.filter((r) => !isIntl(r)).length;
  const intlMax = Math.min(intl?.runMax ?? Infinity, pool.length - domestic, intl ? intl.open.filter(Boolean).length : Infinity);
  if (domestic + intlMax < courses.length) throw new Error(`not enough runners: ${domestic}+${intlMax} < ${courses.length}`);
  // 日本人だけでは区間がうまらない人数（このぶんは、留学生を走れる区間に必ず入れる）
  let must = courses.length - domestic;
  let intlUsed = 0;
  let openLeft = intl ? intl.open.filter(Boolean).length : courses.length;
  const order: string[] = Array(courses.length).fill('');
  const used = new Set<string>();
  const idx = courses.map((c, i) => ({ c, i })).sort((x, y) => importance(y.c) * (weights?.[y.i] ?? 1) - importance(x.c) * (weights?.[x.i] ?? 1));
  for (const { c, i } of idx) {
    let best: Runner | null = null;
    let bestScore = Infinity;
    const open = intl?.open[i] ?? true;
    const force = open && must > 0 && must >= openLeft;
    if (open) openLeft--;
    for (const r of pool) {
      if (used.has(r.id)) continue;
      if (isIntl(r) ? !open || intlUsed >= intlMax : force) continue;
      // 平均的な選手と比べて何%速いか（相対値で比べると長い区間に強い選手が集まりすぎない）
      const score = predictLegTime(r.ability, c) / c.distanceM;
      if (score < bestScore) {
        bestScore = score;
        best = r;
      }
    }
    used.add(best!.id);
    if (isIntl(best!)) {
      intlUsed++;
      must--;
    }
    order[i] = best!.id;
  }
  return order;
}

/** チームエントリー（例：16人）を能力順に選ぶ。intlMax は留学生の人数の上限 */
export function pickEntry(runners: readonly Runner[], size: number, distanceKm = 20, intlMax = Infinity): Runner[] {
  const sorted = runners
    .filter(isAvailable)
    .map((r) => ({ r, t: flatTime(r.ability, distanceKm) }))
    .sort((a, b) => a.t - b.t)
    .map((x) => x.r);
  return takeWithIntlMax(sorted, size, intlMax, isIntl);
}
