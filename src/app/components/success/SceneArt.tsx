/** イベントの背景：ベタ塗りと墨の線だけの簡単な場面の絵（色はトークンのみ） */
import type { ReactNode } from 'react';

export type SceneKind = 'ground' | 'dorm' | 'office' | 'camp' | 'night';

const INK = { stroke: 'var(--c-ink)', strokeWidth: 2 } as const;
const SHADE = { fill: 'var(--c-ink)', fillOpacity: 0.1 } as const;
const W = 390;
const H = 520;

function Cloud({ x, y, w = 70 }: { x: number; y: number; w?: number }) {
  return <rect x={x} y={y} width={w} height={20} rx={10} fill="var(--c-sky-cloud)" />;
}

function art(scene: SceneKind): ReactNode {
  switch (scene) {
    case 'ground':
      return (
        <>
          <Cloud x={30} y={40} />
          <Cloud x={250} y={70} w={90} />
          <Cloud x={150} y={20} w={50} />
          {/* 観客席 */}
          <rect x={0} y={190} width={W} height={50} fill="var(--c-surface-2)" {...INK} />
          {Array.from({ length: 13 }, (_, i) => (
            <line key={i} x1={i * 30 + 10} y1={190} x2={i * 30 + 10} y2={240} stroke="var(--c-line)" strokeWidth={2} />
          ))}
          <rect x={0} y={240} width={W} height={34} fill="var(--c-field)" {...INK} />
          {/* トラック */}
          <rect x={0} y={274} width={W} height={H - 274} fill="var(--c-track)" {...INK} />
          {[316, 358, 400, 442].map((y) => (
            <line key={y} x1={0} y1={y} x2={W} y2={y} stroke="var(--c-track-lane)" strokeWidth={3} />
          ))}
        </>
      );
    case 'dorm':
      return (
        <>
          <rect x={0} y={330} width={W} height={H - 330} fill="var(--c-ink)" fillOpacity={0.14} {...INK} />
          {/* 窓 */}
          <rect x={40} y={50} width={120} height={140} fill="var(--c-sky)" {...INK} strokeWidth={4} />
          <line x1={100} y1={50} x2={100} y2={190} {...INK} strokeWidth={3} />
          <line x1={40} y1={120} x2={160} y2={120} {...INK} strokeWidth={3} />
          <Cloud x={52} y={64} w={36} />
          {/* ロッカーの列 */}
          {[0, 1, 2, 3].map((i) => (
            <g key={i}>
              <rect x={210 + i * 42} y={80} width={40} height={130} fill="var(--c-surface)" {...INK} />
              <rect x={236 + i * 42} y={140} width={6} height={14} fill="var(--c-ink)" />
            </g>
          ))}
          {/* ちゃぶ台 */}
          <rect x={120} y={290} width={150} height={16} fill="var(--c-brand-soft)" {...INK} />
          <rect x={136} y={306} width={10} height={30} fill="var(--c-ink)" />
          <rect x={244} y={306} width={10} height={30} fill="var(--c-ink)" />
        </>
      );
    case 'office':
      return (
        <>
          <rect x={0} y={340} width={W} height={H - 340} {...SHADE} fillOpacity={0.16} {...INK} />
          {/* ホワイトボード */}
          <rect x={30} y={50} width={190} height={120} fill="var(--c-surface)" {...INK} strokeWidth={4} />
          <polyline points="50,140 90,110 120,125 160,80 200,95" fill="none" stroke="var(--c-record)" strokeWidth={3} />
          <line x1={50} y1={70} x2={130} y2={70} stroke="var(--c-ink-2)" strokeWidth={3} />
          {/* ブラインドの窓 */}
          <rect x={260} y={50} width={100} height={130} fill="var(--c-sky)" {...INK} strokeWidth={4} />
          {[78, 104, 130, 156].map((y) => (
            <line key={y} x1={260} y1={y} x2={360} y2={y} stroke="var(--c-ink)" strokeWidth={2} />
          ))}
          {/* 机 */}
          <rect x={90} y={300} width={210} height={18} fill="var(--c-brand-soft)" {...INK} />
          <rect x={104} y={318} width={12} height={60} fill="var(--c-ink)" />
          <rect x={274} y={318} width={12} height={60} fill="var(--c-ink)" />
        </>
      );
    case 'camp':
      return (
        <>
          <circle cx={310} cy={70} r={30} fill="var(--c-award)" {...INK} />
          <polygon points="0,260 90,120 190,260" fill="var(--c-field)" {...INK} />
          <polygon points="120,260 250,90 390,260" fill="var(--c-field)" {...INK} />
          <polygon points="250,90 224,130 250,122 276,134" fill="var(--c-surface)" {...INK} strokeWidth={1.5} />
          <rect x={0} y={260} width={W} height={H - 260} fill="var(--c-field)" fillOpacity={0.7} {...INK} />
          {/* 道 */}
          <polygon points={`150,260 240,260 390,400 390,${H} 0,${H} 0,380`} fill="var(--c-surface-2)" {...INK} />
          <line x1={195} y1={275} x2={300} y2={400} stroke="var(--c-ink-3)" strokeWidth={3} strokeDasharray="14 12" />
        </>
      );
    case 'night':
      return (
        <>
          <circle cx={300} cy={80} r={30} fill="var(--c-award)" />
          <circle cx={312} cy={72} r={26} fill="var(--c-scene-night)" />
          {[
            [40, 50],
            [110, 100],
            [190, 40],
            [230, 120],
            [70, 160],
            [350, 170],
          ].map(([x, y]) => (
            <rect key={`${x}-${y}`} x={x} y={y} width={5} height={5} fill="var(--c-on-ink)" />
          ))}
          <rect x={0} y={300} width={W} height={H - 300} fill="var(--c-ink)" fillOpacity={0.35} />
          <rect x={20} y={200} width={90} height={100} fill="var(--c-ink)" fillOpacity={0.5} stroke="var(--c-on-ink)" strokeWidth={2} />
          <rect x={44} y={228} width={18} height={22} fill="var(--c-award)" />
          <rect x={72} y={228} width={18} height={22} fill="var(--c-award)" />
          <rect x={290} y={220} width={80} height={80} fill="var(--c-ink)" fillOpacity={0.5} stroke="var(--c-on-ink)" strokeWidth={2} />
          <rect x={312} y={246} width={16} height={20} fill="var(--c-award)" />
        </>
      );
  }
}

export function SceneArt({ scene }: { scene: SceneKind }) {
  return (
    <svg className="scene-art" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
      {art(scene)}
    </svg>
  );
}
