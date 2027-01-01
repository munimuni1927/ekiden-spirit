/**
 * 留学生の決まり（spec 6-25）：1チームが登録できる人数・同じレースで走れる人数・走れる区間。
 * 決まりの中身は大会の JSON（ruleSets）に置く。
 */
import type { InternationalRule } from '../types/data';
import type { Runner } from '../types/runner';

export const isIntl = (r: Pick<Runner, 'international'> | undefined): boolean => r?.international === true;

/** 並び順のまま、留学生は max 人までにして size 人取る */
export function takeWithIntlMax<T>(list: readonly T[], size: number, max: number, intl: (x: T) => boolean): T[] {
  const out: T[] = [];
  let n = 0;
  for (const x of list) {
    if (out.length >= size) break;
    if (intl(x)) {
      if (n >= max) continue;
      n++;
    }
    out.push(x);
  }
  return out;
}

/** その区間を留学生が走れるか */
export function sectionOpenToIntl(rule: InternationalRule | undefined, sectionNo: number): boolean {
  return !rule?.sections || rule.sections.includes(sectionNo);
}

/** オーダーが留学生の決まりに合っているか。合っていなければ理由の文、よければ null */
export function intlOrderProblem(order: readonly (Runner | undefined)[], sectionNos: readonly number[], rule: InternationalRule | undefined): string | null {
  if (!rule) return null;
  let n = 0;
  for (let i = 0; i < order.length; i++) {
    if (!isIntl(order[i])) continue;
    n++;
    if (!sectionOpenToIntl(rule, sectionNos[i])) return `留学生が走れるのは${rule.sections!.join('区・')}区だけです`;
  }
  return n > rule.runMax ? `留学生が走れるのは1チーム${rule.runMax}人までです` : null;
}

/** 画面に出す決まりの短い文（「留学生は登録2人・出走1人まで」） */
export function intlRuleText(rule: InternationalRule | undefined): string | null {
  if (!rule) return null;
  const run = `出走${rule.runMax}人まで`;
  const head = rule.entryMax > rule.runMax ? `登録${rule.entryMax}人・${run}` : run;
  return `留学生は${head}${rule.sections ? `（${rule.sections.join('区・')}区だけ）` : ''}`;
}
