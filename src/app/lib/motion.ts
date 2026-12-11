import { useSyncExternalStore } from 'react';
import { isAnimOffByUrl } from './router';

const REDUCE = '(prefers-reduced-motion: reduce)';

/** 動きを減らす設定、または URL の anim=0 のとき true */
export function animOff(): boolean {
  return isAnimOffByUrl() || (typeof matchMedia !== 'undefined' && matchMedia(REDUCE).matches);
}

function subscribeMq(query: string) {
  return (cb: () => void) => {
    const mq = matchMedia(query);
    mq.addEventListener('change', cb);
    return () => mq.removeEventListener('change', cb);
  };
}

export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribeMq(REDUCE), () => animOff(), () => false);
}

const WIDE = '(min-width: 900px)';
/** PC 幅（900px 以上） */
export function useIsWide(): boolean {
  return useSyncExternalStore(subscribeMq(WIDE), () => matchMedia(WIDE).matches, () => false);
}

/** 横並びの画面（PC、または携帯を横にしたとき）。観戦は左に3D、右に順位 */
export const SIDE = '(min-width: 900px), (orientation: landscape) and (max-height: 600px)';
export function useIsSide(): boolean {
  return useSyncExternalStore(subscribeMq(SIDE), () => matchMedia(SIDE).matches, () => false);
}

/** CSS 変数（トークン）の値を読む */
export function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** CSS 変数の px 値（rem はルートの文字サイズで換算） */
export function cssPx(name: string): number {
  const v = cssVar(name);
  const n = parseFloat(v);
  if (v.endsWith('rem')) return n * parseFloat(getComputedStyle(document.documentElement).fontSize);
  return n;
}

/** CSS 変数の ms 値 */
export function cssMs(name: string): number {
  const v = cssVar(name);
  return v.endsWith('ms') ? parseFloat(v) : parseFloat(v) * 1000;
}
