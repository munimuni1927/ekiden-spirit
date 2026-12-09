/**
 * 育成モードの暦。1ターン＝半月で、4月前半が 0。4年で 96 ターン。
 * 大会・記録会の日程はデータ（dateRule / occurrences）から決める。
 */
import { BALANCE } from '../balance';
import type { DateRule, MeetData, MeetOccurrence } from '../types/data';
import type { TurnDate } from '../types/success';

const S = BALANCE.success;

export const TOTAL_TURNS = S.turnsPerYear * S.years;

export function turnDate(turn: number, startYear: number): TurnDate {
  const year = Math.floor(turn / S.turnsPerYear) + 1;
  const turnInYear = turn % S.turnsPerYear;
  const m0 = Math.floor(turnInYear / 2); // 0 = 4月
  return {
    year,
    season: startYear + year - 1,
    month: ((m0 + 3) % 12) + 1,
    half: (turnInYear % 2) as 0 | 1,
    turnInYear,
  };
}

/** 月と前半・後半から、その年の何ターン目か */
export function turnInYearOf(month: number, half: 0 | 1): number {
  const m0 = (month - 4 + 12) % 12;
  return m0 * 2 + half;
}

export function halfOfDateRule(rule: DateRule): 0 | 1 {
  if (rule.half !== undefined) return rule.half;
  if (rule.day !== undefined) return rule.day <= 15 ? 0 : 1;
  return 0;
}

export function halfOfOccurrence(o: MeetOccurrence): 0 | 1 {
  return (o.weekOfMonth ?? 1) <= 2 ? 0 : 1;
}

export function formatTurnDate(d: TurnDate): string {
  return `${d.year}年目 ${d.month}月${d.half === 0 ? '前半' : '後半'}`;
}

/** 夏合宿の月 */
export const CAMP_MONTH = 8;

export function isCampTurn(d: TurnDate): boolean {
  return d.month === CAMP_MONTH;
}

/** そのターンに開かれる記録会（と、その回のデータ） */
export function meetsAt(meets: readonly MeetData[], d: TurnDate): { meet: MeetData; occurrence: MeetOccurrence; index: number }[] {
  const out: { meet: MeetData; occurrence: MeetOccurrence; index: number }[] = [];
  for (const meet of meets) {
    meet.occurrences.forEach((o, index) => {
      if (o.month === d.month && halfOfOccurrence(o) === d.half) out.push({ meet, occurrence: o, index });
    });
  }
  return out;
}
