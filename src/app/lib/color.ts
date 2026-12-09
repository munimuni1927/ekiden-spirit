/**
 * 大学カラーの見え方を決める（docs/ui-design.md 6章）。表示の直前に計算する。
 */
import type { CSSProperties } from 'react';
import { cssVar } from './motion';

function parseHex(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function luminance(rgb: [number, number, number]): number {
  const [r, g, b] = rgb.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const pa = parseHex(a);
  const pb = parseHex(b);
  if (!pa || !pb) return 21;
  const la = luminance(pa);
  const lb = luminance(pb);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** 大学カラーの上に置く文字色（白か墨のうちコントラストの高い方） */
export function textOn(color: string): string {
  const ink = cssVar('--c-ink') || '#16181d';
  return contrast(color, '#ffffff') >= contrast(color, ink) ? '#ffffff' : ink;
}

export type Surface = 'paper' | 'panel';

/** 大学カラーが置き場所の地に近いときは薄い枠を付ける */
export function needsOutline(color: string, surface: Surface): boolean {
  const bg = surface === 'panel' ? cssVar('--c-bc') : cssVar('--c-surface');
  const bg2 = surface === 'panel' ? cssVar('--cv-bg') : cssVar('--c-paper');
  return contrast(color, bg) < 1.5 || contrast(color, bg2) < 1.5;
}

/** 黄色系（自チームの印と見分けにくい）か */
export function clashesWithMyTeam(color: string): boolean {
  return contrast(color, cssVar('--c-myteam') || '#ffd43b') < 1.5;
}

export function teamChipStyle(color: string, surface: Surface = 'paper'): CSSProperties {
  const style: CSSProperties = { background: color, color: textOn(color) };
  if (needsOutline(color, surface)) {
    style.boxShadow =
      surface === 'panel'
        ? 'inset 0 0 0 1px color-mix(in srgb, var(--c-on-bc) 60%, transparent)'
        : 'inset 0 0 0 1px color-mix(in srgb, var(--c-ink) 40%, transparent)';
  }
  return style;
}

function toHex(rgb: [number, number, number]): string {
  return '#' + rgb.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
}

/** 2色を割合で混ぜる（t = b の割合 0〜1） */
export function mixColor(a: string, b: string, t: number): string {
  const pa = parseHex(a);
  const pb = parseHex(b);
  if (!pa || !pb) return a;
  return toHex([pa[0] + (pb[0] - pa[0]) * t, pa[1] + (pb[1] - pa[1]) * t, pa[2] + (pb[2] - pa[2]) * t]);
}

/** 襷の色（docs/ui-design.md 3-4）：大学カラーが暗いなら白を45%、明るいなら墨を35%混ぜる */
export function sashColor(uniColor: string): string {
  const ink = cssVar('--c-ink') || '#16181d';
  return contrast(uniColor, '#ffffff') >= 4.5 ? mixColor(uniColor, '#ffffff', 0.45) : mixColor(uniColor, ink, 0.35);
}

/** 色から最も近いトークン番号（1始まり）を選ぶ（仲間の顔の肌・髪の指定を、トークンの色に寄せる） */
export function nearestToken(prefix: string, count: number, hex: string): number {
  const p = parseHex(hex);
  if (!p) return 1;
  let best = 1;
  let bestD = Infinity;
  for (let i = 1; i <= count; i++) {
    const q = parseHex(cssVar(`${prefix}-${i}`));
    if (!q) continue;
    const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}
