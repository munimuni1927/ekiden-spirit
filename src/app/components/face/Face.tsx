/**
 * 顔（胸像）の SVG。<Face parts expression uniformColor size />
 * 頭の縦が長く、首と肩が体につながる胸像。手は描かない（docs/ui-design.md 3章）。
 */
import { useId, type CSSProperties, type ReactNode } from 'react';
import { sashColor } from '../../lib/color';
import type { Expression, FaceParts } from '../../lib/face';
import { Brow, CONTOURS, Eye, Hair, HairBack, LINE, LINE_SOFT, Mouth, Nose } from './parts';

export interface FaceProps {
  parts: FaceParts;
  expression?: Expression;
  /** 調子（2〜-2） */
  cond?: number;
  stamina?: number;
  injured?: boolean;
  /** 大学カラー（ユニフォーム） */
  uniformColor?: string;
  /** px。省略すると親の幅に合わせる */
  size?: number;
  className?: string;
  /** 体（肩・ユニフォーム）を描かない */
  headOnly?: boolean;
}

interface Look {
  narrow: boolean;
  wink: boolean;
  brows: number | null;
  mouth: number | null;
  cheek: boolean;
  sweat: boolean;
  bandage: boolean;
}

function lookOf(p: FaceProps): Look {
  const l: Look = { narrow: false, wink: false, brows: null, mouth: null, cheek: false, sweat: false, bandage: false };
  const { cond = 0, stamina, injured, expression } = p;
  if (injured) {
    l.wink = true;
    l.mouth = 4;
    l.bandage = true;
    return l;
  }
  if (expression) {
    if (expression === 'smile') {
      l.mouth = 0;
      l.cheek = true;
    } else if (expression === 'angry') {
      l.brows = 2;
      l.mouth = 4;
    } else if (expression === 'surprised') {
      l.mouth = 5;
      l.brows = 1;
    } else if (expression === 'sad') {
      l.brows = 3;
      l.mouth = 3;
    } else l.mouth = 1;
    return l;
  }
  if (cond >= 2) {
    l.narrow = true;
    l.mouth = 2;
    l.cheek = true;
  } else if (cond === 1) {
    l.mouth = 0;
    l.cheek = true;
  } else if (cond === -1) {
    l.brows = 3;
    l.mouth = 1;
  } else if (cond <= -2) {
    l.brows = 3;
    l.mouth = 3;
    l.sweat = true;
  }
  if (stamina !== undefined && stamina <= 29) {
    l.brows = 3;
    l.mouth = 3;
    l.sweat = true;
  }
  return l;
}

const skinVar = (n: number) => `var(--c-skin-${n})`;
const hairVar = (n: number) => `var(--c-hair-${n})`;
const BODY = 'M8 100 L13 90 Q19 81 35 78 L65 78 Q81 81 87 90 L92 100Z';

export function Face(props: FaceProps) {
  const { parts, uniformColor = '#4f6bc6', size, className } = props;
  const clipId = `bust${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const look = lookOf(props);
  const skin = skinVar(parts.skin);
  const neck = `color-mix(in srgb, ${skin} 88%, #000)`;
  const hair = hairVar(parts.hairColor);
  const sash = sashColor(uniformColor);
  const style: CSSProperties | undefined = size ? { width: size, height: size } : undefined;
  const browType = look.brows ?? parts.brows;
  const mouthType = look.mouth ?? parts.mouth;
  const eyeY = 48;
  const browY = eyeY - 7;
  const outfitFill = parts.outfit === 'coach' ? 'var(--c-ink-2)' : uniformColor;
  const contour = CONTOURS[parts.contour] ?? CONTOURS[0];

  const eye = (side: 1 | -1) => (
    <g transform={`translate(${50 + side * 9} ${eyeY}) scale(${side} 1)`}>
      <Eye type={parts.eyes} narrow={look.narrow} closed={look.wink && side === -1} />
    </g>
  );
  const brow = (side: 1 | -1) => (
    <g transform={`translate(${50 + side * 9} ${browY}) scale(${side} 1)`}>
      <Brow type={browType} hair={hair} />
    </g>
  );

  return (
    <svg className={className} style={style} viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      <defs>
        <clipPath id={clipId}>
          <path d={BODY} />
        </clipPath>
        <clipPath id={`${clipId}h`}>
          <path d={contour} />
        </clipPath>
      </defs>
      {parts.hair >= 10 && <HairBack index={parts.hair} fill={hair} />}
      {/* 体：首→肩・ユニフォーム */}
      {!props.headOnly && (
        <g>
          <rect x={43} y={66} width={14} height={18} fill={neck} stroke={LINE} strokeWidth={2} />
          <path d={BODY} fill={outfitFill} stroke={LINE} strokeWidth={2.5} strokeLinejoin="round" />
          {parts.outfit === 'runner' && (
            <g clipPath={`url(#${clipId})`}>
              <path d="M22 76 L38 76 L96 100 L78 100Z" fill={sash} />
              <path d="M22 76 L78 100 M38 76 L96 100" stroke="var(--c-eye-white)" strokeWidth={1} />
            </g>
          )}
          <path d="M39 78 L50 93 L61 78Z" fill={neck} stroke={LINE} strokeWidth={2} strokeLinejoin="round" />
          {parts.outfit === 'coach' && <path d="M50 93 L50 100" stroke={LINE} strokeWidth={2} />}
          {parts.outfit === 'manager' && <path d="M39 78 L50 91 L44 79Z M61 78 L50 91 L56 79Z" fill="var(--c-eye-white)" stroke={LINE} strokeWidth={1.5} strokeLinejoin="round" />}
        </g>
      )}
      {/* 耳（必ず描く） */}
      {[1, -1].map((s) => (
        <g key={s}>
          <ellipse cx={50 + s * 27.5} cy={50} rx={4.5} ry={6.5} fill={skin} stroke={LINE} strokeWidth={2} />
          <path d={`M${50 + s * 28.5} 47 Q${50 + s * 31} 50 ${50 + s * 28.5} 53`} stroke={LINE_SOFT} strokeWidth={1.4} fill="none" strokeLinecap="round" />
        </g>
      ))}
      {/* 頭 */}
      <path d={contour} fill={skin} stroke={LINE} strokeWidth={2.5} strokeLinejoin="round" />
      {/* 前髪の下の影（ベタ 1 段） */}
      <g clipPath={`url(#${clipId}h)`}>
        <g transform="translate(0 3.5)">
          <Hair index={parts.hair} fill={neck} shade />
        </g>
      </g>
      {look.cheek && (
        <g fill="var(--c-cheek)">
          <circle cx={33} cy={58} r={5} />
          <circle cx={67} cy={58} r={5} />
        </g>
      )}
      {eye(-1)}
      {eye(1)}
      {brow(-1)}
      {brow(1)}
      {parts.elder && <path d="M35 54.5 Q40 56.5 45 54.5 M55 54.5 Q60 56.5 65 54.5" stroke={LINE_SOFT} strokeWidth={1.2} fill="none" strokeLinecap="round" />}
      <Nose type={parts.nose} />
      <Mouth type={mouthType} />
      {parts.glasses && (
        <g fill="none" stroke={LINE} strokeWidth={1.5}>
          <rect x={33} y={42.5} width={16} height={11} rx={3.5} />
          <rect x={51} y={42.5} width={16} height={11} rx={3.5} />
          <path d="M49 47 L51 47" />
        </g>
      )}
      <Hair index={parts.hair} fill={hair} />
      {look.sweat && <path d="M74 24 C71 29 70 32 74 34 C78 32 77 29 74 24Z" fill="var(--c-sweat)" stroke={LINE} strokeWidth={1.2} strokeLinejoin="round" />}
      {look.bandage && (
        <g transform="rotate(-20 62 58)">
          <rect x={57} y={55} width={10} height={5.5} fill="var(--c-eye-white)" stroke={LINE_SOFT} strokeWidth={1} />
        </g>
      )}
    </svg>
  );
}

/** 顔枠：いつも角丸の四角（円形にしない）。tone＝役割の地、ring＝絆の枠色など */
export function FaceFrame({
  tone = 'ally',
  size = 'md',
  ring,
  thick,
  className = '',
  children,
  mark,
}: {
  tone?: 'me' | 'ally' | 'other';
  size?: 'xl' | 'lg' | 'md' | 'sm' | 'xs';
  /** 枠の色（CSS 変数名）。絆の段階など */
  ring?: string;
  thick?: boolean;
  className?: string;
  children: ReactNode;
  /** 右下に付ける印（絆最高の結び目など） */
  mark?: ReactNode;
}) {
  const style = ring ? ({ '--ring': `var(${ring})` } as CSSProperties) : undefined;
  return (
    <span className={`face-frame face-frame--${tone} face-frame--${size} ${thick ? 'is-thick' : ''} ${ring ? 'has-ring' : ''} ${className}`} style={style}>
      {children}
      {mark && <span className="face-frame__mark">{mark}</span>}
    </span>
  );
}
