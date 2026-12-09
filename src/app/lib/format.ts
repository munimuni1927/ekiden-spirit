import { formatGap, formatTime } from '../../core/runner/performance';

/** 経過時間 2:13:45（時間は常に付ける） */
export function clockText(totalS: number): string {
  const s = Math.max(0, Math.floor(totalS));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h}:${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/** 先頭との差。TOP は1位だけ（同タイムの2位以下は +0:00） */
export function gapText(gapS: number, rank?: number): string {
  if (gapS <= 0.05) return rank === undefined || rank <= 1 ? 'TOP' : '+0:00';
  return formatGap(gapS);
}

/** ペース 3:02（/km は列見出しに書く） */
export function paceText(p: number | null): string {
  if (p === null || !Number.isFinite(p)) return '';
  const s = Math.round(p);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** 予想タイムの差 -0:42 / +0:15 */
export function deltaText(sec: number): string {
  return `${sec < 0 ? '-' : '+'}${formatTime(Math.abs(sec))}`;
}

export function kmText(km: number): string {
  return `${Math.round(km * 10) / 10}km`;
}
