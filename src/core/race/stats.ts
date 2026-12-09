/**
 * 結果の集計（区間ごとの区間賞・中央値など）。バランス確認とテストで使う。
 */
import type { EkidenData } from '../types/data';
import type { EkidenResult } from '../types/race';

export interface SectionStat {
  sectionNo: number;
  winnerS: number;
  medianS: number;
  /** 実際の大会の値（データにあれば） */
  realWinnerS?: number;
  realMedianS?: number;
}

export function median(xs: readonly number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const n = s.length;
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
}

export function mean(xs: readonly number[]): number {
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

/** 区間ごとの区間賞と中央値（順位がつくチームだけで数える） */
export function sectionStats(race: EkidenData, result: EkidenResult): SectionStat[] {
  const rows = result.days.flatMap((d) => d.sections).filter((s) => s.rank !== null);
  return race.sections.map((sec) => {
    const times = rows.filter((r) => r.sectionNo === sec.no).map((r) => r.timeS);
    const w = sec.reference.recentWinnersS;
    return {
      sectionNo: sec.no,
      winnerS: Math.min(...times),
      medianS: median(times),
      realWinnerS: w.length > 0 ? mean(w.map((x) => x.timeS)) : undefined,
      realMedianS: sec.reference.medianS,
    };
  });
}
