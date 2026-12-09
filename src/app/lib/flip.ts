/**
 * 並び替えのアニメーション（FLIP）：並び替え前後の位置の差を translateY で埋めて 0 に戻す。
 * 動かしたい要素に data-flip="<一意のキー>" を付ける。
 */
import { useLayoutEffect, useRef, type RefObject } from 'react';
import { cssMs, cssVar } from './motion';

export function useFlip(container: RefObject<HTMLElement | null>, deps: unknown[], opts: { duration?: string; enabled?: boolean } = {}): void {
  const prev = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const root = container.current;
    if (!root) return;
    const els = Array.from(root.querySelectorAll<HTMLElement>('[data-flip]'));
    const after = new Map<string, number>();
    const dur = cssMs(opts.duration ?? '--dur-slow');
    const ease = cssVar('--ease-out');
    for (const el of els) {
      const key = el.dataset.flip!;
      const top = el.offsetTop;
      after.set(key, top);
      const was = prev.current.get(key);
      if (opts.enabled !== false && was !== undefined && Math.abs(was - top) > 1 && dur > 5 && typeof el.animate === 'function') {
        el.animate([{ transform: `translateY(${was - top}px)` }, { transform: 'translateY(0)' }], { duration: dur, easing: ease });
      }
    }
    prev.current = after;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
