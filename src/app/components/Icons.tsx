/** 自作のインラインSVGアイコン（外部の素材は使わない） */
import type { CSSProperties, ReactNode } from 'react';
import type { Weather } from '../../core/types/race';
import type { Condition } from '../../core/types/runner';

interface IconProps {
  size?: number;
  className?: string;
  style?: CSSProperties;
}

function Svg({ size = 24, className, style, children, viewBox = '0 0 24 24' }: IconProps & { children: ReactNode; viewBox?: string }) {
  return (
    <svg width={size} height={size} viewBox={viewBox} className={className} style={style} fill="none" aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}

const stroke = { stroke: 'currentColor', strokeWidth: 2.4, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

export const IconBack = (p: IconProps) => (
  <Svg {...p}>
    <path d="M15 5 8 12l7 7" {...stroke} />
  </Svg>
);
export const IconPlay = (p: IconProps) => (
  <Svg {...p}>
    <path d="M7 4.5v15l13-7.5z" fill="currentColor" />
  </Svg>
);
export const IconPause = (p: IconProps) => (
  <Svg {...p}>
    <rect x="6" y="4.5" width="4.2" height="15" fill="currentColor" />
    <rect x="13.8" y="4.5" width="4.2" height="15" fill="currentColor" />
  </Svg>
);
export const IconSkip = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5 5v14l9-7z" fill="currentColor" />
    <rect x="16" y="5" width="3" height="14" fill="currentColor" />
  </Svg>
);
export const IconClose = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6 6l12 12M18 6 6 18" {...stroke} />
  </Svg>
);
export const IconInfo = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="9" {...stroke} />
    <path d="M12 11v6" {...stroke} />
    <circle cx="12" cy="7.6" r="1.4" fill="currentColor" />
  </Svg>
);
export const IconLock = (p: IconProps) => (
  <Svg {...p}>
    <rect x="5" y="10.5" width="14" height="10" rx="1.5" fill="currentColor" />
    <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" {...stroke} />
  </Svg>
);
export const IconGear = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="3.2" {...stroke} />
    <path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1" {...stroke} />
  </Svg>
);
export const IconCrown = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z" fill="currentColor" />
  </Svg>
);
export const IconExternal = (p: IconProps) => (
  <Svg {...p}>
    <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" {...stroke} />
  </Svg>
);
export const IconChevron = (p: IconProps) => (
  <Svg {...p}>
    <path d="M9 5l7 7-7 7" {...stroke} />
  </Svg>
);
export const IconCheck = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5 12.5l4.5 4.5L19 7.5" {...stroke} />
  </Svg>
);

export function WeatherIcon({ sky, size = 20 }: { sky: Weather['sky']; size?: number }) {
  switch (sky) {
    case 'sunny':
      return (
        <Svg size={size}>
          <circle cx="12" cy="12" r="4.2" fill="currentColor" />
          <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1" {...stroke} />
        </Svg>
      );
    case 'cloudy':
      return (
        <Svg size={size}>
          <path d="M7 18a4 4 0 0 1-.5-7.97A5.5 5.5 0 0 1 17 9.5a4.2 4.2 0 0 1 .5 8.5z" fill="currentColor" />
        </Svg>
      );
    case 'rain':
      return (
        <Svg size={size}>
          <path d="M7 14a4 4 0 0 1-.5-7.97A5.5 5.5 0 0 1 17 5.5a4.2 4.2 0 0 1 .5 8.5z" fill="currentColor" />
          <path d="M8 17.5l-1 3M12.5 17.5l-1 3M17 17.5l-1 3" {...stroke} />
        </Svg>
      );
    case 'snow':
      return (
        <Svg size={size}>
          <path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9" {...stroke} strokeWidth={2} />
          <circle cx="12" cy="12" r="1.8" fill="currentColor" />
        </Svg>
      );
  }
}

/** 風の向き：windFromDeg は「吹いてくる方角（北=0）」なので、矢印はその反対（吹いていく向き）を指す */
export function WindArrow({ fromDeg, size = 16 }: { fromDeg: number; size?: number }) {
  return (
    <Svg size={size} style={{ transform: `rotate(${fromDeg + 180}deg)` }}>
      <path d="M12 20V5M6 11l6-6 6 6" {...stroke} />
    </Svg>
  );
}

/** 調子の矢印（⬆ ↗ → ↘ ⬇） */
const COND_ANGLE: Record<Condition, number> = { 2: -90, 1: -45, 0: 0, [-1]: 45, [-2]: 90 };
export function ConditionArrow({ cond, size = 18 }: { cond: Condition; size?: number }) {
  return (
    <Svg size={size} style={{ transform: `rotate(${COND_ANGLE[cond]}deg)` }}>
      <path d="M4 12h15M13 6l6 6-6 6" {...stroke} />
    </Svg>
  );
}

export const IconCup = (p: IconProps) => (
  <Svg {...p}>
    <path d="M7 4h10v5a5 5 0 0 1-10 0z" fill="currentColor" />
    <path d="M7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3M12 14v4M8 20h8" {...stroke} />
  </Svg>
);
/** シェア（四角から上へ出る矢印） */
export const IconShare = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 3v12M7.5 7.5 12 3l4.5 4.5" {...stroke} />
    <path d="M6 11H5v9h14v-9h-1" {...stroke} />
  </Svg>
);
