/**
 * 育成モードのアイコン（自作のインライン SVG。ステッカー風：ベタ 1 色＋墨 2px の輪郭）。
 * docs/ui-design.md 2-4。viewBox は 24×24。
 */
import type { CSSProperties, ReactNode } from 'react';
import type { ExpKind, TrainingId } from '../../../core/types/success';

interface P {
  size?: number;
  className?: string;
  style?: CSSProperties;
}

const INK = 'var(--c-ink)';
const o = { stroke: INK, strokeWidth: 2, strokeLinejoin: 'round', strokeLinecap: 'round' } as const;

function Svg({ size = 24, className, style, children }: P & { children: ReactNode }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} style={style} fill="none" aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}

// ---- 練習
const Jog = (p: P) => (
  <Svg {...p}>
    <path d="M3 8h6l2 3h5c3 0 5 2 5 4v2H3z" fill="var(--c-brand)" {...o} />
    <path d="M3 17v2h18v-2" fill="var(--c-surface)" {...o} />
    <path d="M6 12.5h2M9 11l1.5 2" {...o} strokeWidth={1.4} />
  </Svg>
);
const Pace = (p: P) => (
  <Svg {...p}>
    <path d="M8 3h8l4 18H4z" fill="var(--c-exp-speed-soft)" {...o} />
    <path d="M12 18 16 7" {...o} stroke="var(--c-down)" />
    <circle cx="15" cy="9.5" r="1.6" fill="var(--c-myteam)" {...o} strokeWidth={1.5} />
  </Svg>
);
const Interval = (p: P) => (
  <Svg {...p}>
    <path d="M3 8h13V4l6 6-6 6v-4H3z" fill="var(--c-exp-speed)" {...o} transform="translate(0 -1)" />
    <path d="M21 17H8v-3l-6 5 6 5v-3h13z" fill="var(--c-brand)" {...o} transform="translate(0 -3)" />
  </Svg>
);
const Hill = (p: P) => (
  <Svg {...p}>
    <path d="M2 20 20 20 20 8z" fill="var(--c-field)" {...o} />
    <path d="M7 12v-8M3.5 7.5 7 4l3.5 3.5" {...o} stroke="var(--c-brand)" strokeWidth={2.6} />
  </Svg>
);
const Long = (p: P) => (
  <Svg {...p}>
    <path d="M4 21c0-6 6-5 8-8s-5-4-2-9h5c-3 4 3 5 3 9 0 6-9 4-9 8z" fill="var(--c-track)" {...o} />
    <path d="M10 18c3-3-3-5 0-8" stroke="var(--c-track-lane)" strokeWidth={1.4} strokeDasharray="2 2" />
  </Svg>
);
const Strength = (p: P) => (
  <Svg {...p}>
    <rect x="2" y="8" width="4" height="8" fill="var(--c-ink-2)" {...o} />
    <rect x="18" y="8" width="4" height="8" fill="var(--c-ink-2)" {...o} />
    <rect x="6" y="5" width="3.5" height="14" fill="var(--c-brand)" {...o} />
    <rect x="14.5" y="5" width="3.5" height="14" fill="var(--c-brand)" {...o} />
    <path d="M9.5 12h5" {...o} />
  </Svg>
);
const Rest = (p: P) => (
  <Svg {...p}>
    <path d="M14 3a8 8 0 1 0 6 12A7 7 0 0 1 14 3z" fill="var(--c-myteam)" {...o} />
    <rect x="3" y="17" width="12" height="4" rx="1.5" fill="var(--c-surface)" {...o} />
  </Svg>
);
export const IconFlag = (p: P) => (
  <Svg {...p}>
    <path d="M5 21V3" {...o} strokeWidth={2.4} />
    <path d="M5 4h14l-3 4.5 3 4.5H5z" fill="var(--c-brand)" {...o} />
  </Svg>
);

const TRAIN_ICONS: Record<TrainingId | 'meet', (p: P) => ReactNode> = {
  jog: Jog,
  pace: Pace,
  interval: Interval,
  hill: Hill,
  long: Long,
  strength: Strength,
  rest: Rest,
  meet: IconFlag,
};

export function TrainIcon({ id, ...p }: P & { id: TrainingId | 'meet' }) {
  const C = TRAIN_ICONS[id];
  return <>{C(p)}</>;
}

// ---- 経験点（風・楕円トラック・足あと・炎）
export function ExpIcon({ kind, size = 16, className }: { kind: ExpKind; size?: number; className?: string }) {
  const col = `var(--c-exp-${kind})`;
  return (
    <Svg size={size} className={className}>
      {kind === 'speed' && (
        <g stroke={col} strokeWidth={2.6} strokeLinecap="round">
          <path d="M3 8h11a3 3 0 1 0-3-3" />
          <path d="M3 13h16a3 3 0 1 1-3 3" />
          <path d="M3 18h8" />
        </g>
      )}
      {kind === 'endurance' && (
        <g>
          <rect x="2.5" y="6" width="19" height="12" rx="6" fill="none" stroke={col} strokeWidth={2.6} />
          <rect x="7" y="10" width="10" height="4" rx="2" fill={col} />
        </g>
      )}
      {kind === 'technique' && (
        <g fill={col}>
          <ellipse cx="8" cy="14" rx="3" ry="5" />
          <ellipse cx="16" cy="9" rx="3" ry="5" />
          <circle cx="8" cy="6.5" r="1.4" />
          <circle cx="16" cy="19.5" r="1.4" />
        </g>
      )}
      {kind === 'mental' && <path d="M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-4 3-6 1 1 1.5 2 2 3 1-3 1-6 1-9z" fill={col} />}
    </Svg>
  );
}

// ---- そのほか
export function IconWarn({ level, size = 16, className }: { level: 'mid' | 'high'; size?: number; className?: string }) {
  const fill = level === 'high' ? 'var(--c-risk-high)' : 'var(--c-risk-mid)';
  const bang = level === 'high' ? 'var(--c-on-ink)' : 'var(--c-ink)';
  return (
    <Svg size={size} className={className}>
      <path d="M12 3 22 20H2z" fill={fill} {...o} />
      <path d="M12 9.5v5" stroke={bang} strokeWidth={2.4} strokeLinecap="round" />
      <circle cx="12" cy="17" r="1.3" fill={bang} />
    </Svg>
  );
}
/** 絆の最高：襷の結び目 */
export const IconKnot = (p: P) => (
  <Svg {...p}>
    <path d="M3 5 12 11 21 5v6l-6 3 6 5H15l-3-3-3 3H3l6-5-6-3z" fill="var(--c-bond-3)" {...o} />
    <circle cx="12" cy="12" r="2.4" fill="var(--c-brand)" {...o} />
  </Svg>
);
export const IconCalendar = (p: P) => (
  <Svg {...p}>
    <path d="M3 6h18v14H3z" fill="var(--c-surface)" {...o} />
    <path d="M3 6h18v4H3z" fill="var(--c-brand)" {...o} />
    <path d="M8 3v5M16 3v5" {...o} />
    <path d="M7 14h2M11 14h2M15 14h2M7 17h2M11 17h2" {...o} strokeWidth={1.6} />
  </Svg>
);
export const IconMenu = (p: P) => (
  <Svg {...p}>
    <path d="M4 7h16M4 12h16M4 17h16" {...o} strokeWidth={2.6} />
  </Svg>
);
export const IconLog = (p: P) => (
  <Svg {...p}>
    <path d="M5 3h14v18H5z" fill="var(--c-surface)" {...o} />
    <path d="M8 8h8M8 12h8M8 16h5" {...o} strokeWidth={1.6} />
  </Svg>
);
export const IconFast = (p: P) => (
  <Svg {...p}>
    <path d="M3 5v14l9-7zM12 5v14l9-7z" fill="var(--c-surface)" {...o} />
  </Svg>
);
/** 広告：再生の三角を四角で囲む */
export const IconAd = (p: P) => (
  <Svg {...p}>
    <rect x="3" y="5" width="18" height="14" rx="2" fill="var(--c-reward-soft)" stroke="var(--c-reward)" strokeWidth={2} />
    <path d="M10 9v6l5-3z" fill="var(--c-reward)" />
  </Svg>
);
export const IconStopwatch = (p: P) => (
  <Svg {...p}>
    <circle cx="12" cy="13.5" r="7.5" fill="var(--c-surface)" {...o} />
    <path d="M9.5 2.5h5M12 6v2M12 13.5l3-3" {...o} />
  </Svg>
);
export const IconTent = (p: P) => (
  <Svg {...p}>
    <path d="M2 20 12 4l10 16z" fill="var(--c-scene-camp)" {...o} />
    <path d="M12 20l-3-6h6z" fill="var(--c-ink)" />
  </Svg>
);
export const IconPeople = (p: P) => (
  <Svg {...p}>
    <rect x="3" y="4" width="8" height="9" rx="2.5" fill="var(--c-surface)" {...o} />
    <rect x="13" y="4" width="8" height="9" rx="2.5" fill="var(--c-myteam-soft)" {...o} />
    <path d="M3 21c0-4 3-6 8-6s8 2 8 6z" fill="var(--c-brand)" {...o} />
  </Svg>
);
export const IconUp = (p: P) => (
  <Svg {...p}>
    <path d="M12 4 4 14h5v6h6v-6h5z" fill="var(--c-brand)" {...o} />
  </Svg>
);
export const IconPerson = (p: P) => (
  <Svg {...p}>
    <circle cx="12" cy="8" r="4.5" fill="var(--c-surface)" {...o} />
    <path d="M3 21c0-5 4-7 9-7s9 2 9 7z" fill="var(--c-brand)" {...o} />
  </Svg>
);

// ---- 合宿地の絵（96px、ベタの図形。実在の場所・写真は使わない）
export function CampArt({ id }: { id: string }) {
  const sea = id === 'seaside';
  const lake = id === 'lakeside';
  const mount = id === 'mountain';
  return (
    <svg className="camp-art" viewBox="0 8 96 56" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <rect y="-20" width="96" height="84" fill="var(--c-sky)" />
      {!sea && !lake && !mount && (
        <g>
          <path d="M0 64V40L24 14l22 26 14-14 36 38v14z" fill="var(--c-scene-camp)" {...o} />
          <path d="M24 14l-6 8h12zM60 26l-5 6h10z" fill="var(--c-sky-cloud)" {...o} strokeWidth={1.5} />
        </g>
      )}
      {mount && (
        <g>
          <path d="M0 64V44C14 30 24 40 36 30s24-6 36 6 16 4 24 8v16z" fill="var(--c-scene-camp)" {...o} />
          <path d="M0 58C20 48 30 60 48 52s32-4 48 4" fill="none" stroke="var(--c-track)" strokeWidth={4} strokeLinecap="round" />
          <path d="M0 58C20 48 30 60 48 52s32-4 48 4" fill="none" stroke="var(--c-track-lane)" strokeWidth={1.2} strokeDasharray="3 3" />
        </g>
      )}
      {lake && (
        <g>
          <rect y="36" width="96" height="28" fill="var(--c-field)" {...o} />
          <ellipse cx="48" cy="48" rx="26" ry="9" fill="var(--c-sky)" {...o} />
          <path d="M10 36v-12l6-8 6 8v12zM76 36V22l6-8 6 8v14z" fill="var(--c-scene-camp)" {...o} />
        </g>
      )}
      {sea && (
        <g>
          <rect y="34" width="96" height="30" fill="var(--c-exp-speed)" />
          <path d="M0 34h96" {...o} />
          <circle cx="72" cy="20" r="9" fill="var(--c-myteam)" {...o} />
          <path d="M0 50c8-4 16 4 24 0s16-4 24 0 16 4 24 0 16-4 24 0" stroke="var(--c-sky-cloud)" strokeWidth={2} fill="none" />
        </g>
      )}
    </svg>
  );
}
