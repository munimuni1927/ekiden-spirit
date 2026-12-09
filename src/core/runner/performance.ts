import { BALANCE } from '../balance';
import type { Ability, Condition } from '../types/runner';

const P = BALANCE.performance;

/** スピードから出る 5000m の基準タイム（秒、平坦・無風・普通の調子） */
export function base5000Time(speed: number): number {
  return P.time5000Base - P.time5000PerSpeed * speed;
}

/** スタミナから出る、距離が伸びたときの落ち方（リーゲルの指数） */
export function riegelK(stamina: number): number {
  return P.riegelBase - P.riegelPerStamina * stamina;
}

/**
 * 平坦なコースを均等なペースで走ったときの予想タイム（秒）。
 * レースの「基本ペース」の元になる。
 */
export function flatTime(ability: Pick<Ability, 'speed' | 'stamina'>, distanceKm: number): number {
  return base5000Time(ability.speed) * Math.pow(distanceKm / 5, riegelK(ability.stamina));
}

export function conditionSpeedMul(c: Condition): number {
  return P.conditionSpeed[c] ?? 1;
}

/** 秒 → "1:02:03" / "28:15" / "28:15.3" */
export function formatTime(totalS: number, withTenths = false): string {
  const sign = totalS < 0 ? '-' : '';
  let s = Math.abs(totalS);
  if (!withTenths) s = Math.round(s);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const secStr = withTenths ? sec.toFixed(1).padStart(4, '0') : String(Math.floor(sec)).padStart(2, '0');
  if (h > 0) return `${sign}${h}:${String(m).padStart(2, '0')}:${secStr}`;
  return `${sign}${m}:${secStr}`;
}

/** タイム差の表示（+1:23） */
export function formatGap(gapS: number): string {
  if (gapS <= 0.05) return '-';
  return `+${formatTime(gapS)}`;
}
