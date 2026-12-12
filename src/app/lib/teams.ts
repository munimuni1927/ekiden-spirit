import type { RaceSession } from '../../core/race/session';
import { resolveRuleSet } from '../../core/race/rules';
import { SELECT_TEAM_ID } from '../../core/race/season';
import { UNIVERSITY_MAP } from '../../data';
import { cssVar } from './motion';
import { currentParams } from './router';

export interface TeamInfo {
  id: string;
  name: string;
  short: string;
  color: string;
  isSelect: boolean;
}

/** 連合・選抜チームの名前（大会のルールデータから） */
export function selectTeamName(session: RaceSession): string {
  const race = session.ekidenData;
  if (race) {
    const n = resolveRuleSet(race.ruleSets, session.edition).field.selectTeam?.name;
    if (n) return n;
  }
  return '連合チーム';
}

/** チーム ID から表示用の情報を引く関数を作る */
export function makeTeamInfo(session: RaceSession): (id: string) => TeamInfo {
  const cache = new Map<string, TeamInfo>();
  return (id) => {
    let t = cache.get(id);
    if (!t) {
      if (id === SELECT_TEAM_ID) {
        const name = selectTeamName(session);
        t = { id, name, short: name.length <= 4 ? name : name.slice(0, 4), color: cssVar('--c-ink-2') || '#555b68', isSelect: true };
      } else {
        // オンライン駅伝のほかの人のチーム・名前をつけたOBチームは、そのレースのデータ（world.corporates）を先に見る
        const u = session.world.corporates?.find((c) => c.id === id) ?? UNIVERSITY_MAP.get(id);
        t = { id, name: u?.name ?? id, short: u?.short ?? id, color: u?.color ?? (cssVar('--c-ink-2') || '#555b68'), isSelect: false };
      }
      cache.set(id, t);
    }
    return t;
  };
}

/** 表の見出し：ニューイヤー駅伝（実業団）は「チーム」、ほかは「大学」 */
export function teamWord(): string {
  const race = currentParams().get('race') ?? '';
  if (race.startsWith('world-')) return '国';
  return race === 'newyear' || race === 'online-solo' ? 'チーム' : '大学';
}
