/** 留学生は1チーム1人まで（spec 6-19）：OB駅伝・オンライン駅伝のチームの選び方で使う */
import type { ObCard } from '../../core/save/save';

/** えらんだ ID のうち、留学生は先の1人だけ残す */
export function oneIntl(ids: string[], cards: readonly ObCard[]): string[] {
  let seen = false;
  return ids.filter((id) => {
    const c = cards.find((x) => x.id === id);
    if (!c?.runner.international) return true;
    if (seen) return false;
    seen = true;
    return true;
  });
}

/** id の選手を足しても、留学生が1人をこえないか */
export function canAddIntl(cur: readonly string[], id: string, cards: readonly ObCard[]): boolean {
  const c = cards.find((x) => x.id === id);
  if (!c?.runner.international) return true;
  return !cur.some((x) => cards.find((y) => y.id === x)?.runner.international);
}
