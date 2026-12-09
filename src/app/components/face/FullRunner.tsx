/**
 * 全身のランナー（5 頭身。タイトルと大会前の確認だけで使う。docs/ui-design.md 3-1）。
 * 腕は肩から肘・手首までつながった線、手は小さな楕円。走りは 2 コマを 300ms で交互に出す。
 */
import { sashColor } from '../../lib/color';
import type { FaceParts } from '../../lib/face';
import { Face } from './Face';
import { LINE } from './parts';

const SKIN_LINE = { stroke: LINE, strokeLinecap: 'round', strokeLinejoin: 'round', fill: 'none' } as const;

function Limb({ d, skin, w = 4.6 }: { d: string; skin: string; w?: number }) {
  return (
    <g>
      <path d={d} {...SKIN_LINE} strokeWidth={w + 2.6} />
      <path d={d} stroke={skin} strokeLinecap="round" strokeLinejoin="round" fill="none" strokeWidth={w} />
    </g>
  );
}

function Pose({ frame, skin, uniform }: { frame: 'a' | 'b'; skin: string; uniform: string }) {
  const a = frame === 'a';
  // 前に出る腕・脚と後ろに引く腕・脚を、コマごとに入れ替える
  const armF = a ? 'M16 11 L9 24 L17 31' : 'M16 11 L22 24 L14 20';
  const armB = a ? 'M40 11 L48 20 L43 13' : 'M40 11 L47 24 L40 31';
  const legF = a ? 'M23 48 L14 62 L19 77' : 'M23 48 L33 62 L26 76';
  const legB = a ? 'M33 48 L44 62 L52 66' : 'M33 48 L43 58 L50 52';
  const shoe = (x: number, y: number) => <ellipse cx={x} cy={y} rx={5} ry={2.8} fill="var(--c-surface)" stroke={LINE} strokeWidth={1.6} />;
  return (
    <g>
      <Limb d={armB} skin={skin} />
      <Limb d={legB} skin={skin} w={5} />
      {a ? shoe(54, 67) : shoe(52, 52)}
      {/* 胴（ユニフォーム）と襷、パンツ */}
      <path d="M14 6 L42 6 L44 34 L12 34Z" fill={uniform} stroke={LINE} strokeWidth={2.2} strokeLinejoin="round" />
      <path d="M16 6 L26 6 L44 30 L44 34 L37 34Z" fill={sashColor(uniform)} />
      <path d="M16 6 L37 34 M26 6 L44 30" stroke="var(--c-eye-white)" strokeWidth={0.9} />
      <path d="M12 34 L44 34 L46 50 L30 50 L28 44 L26 50 L10 50Z" fill="var(--c-ink-2)" stroke={LINE} strokeWidth={2.2} strokeLinejoin="round" />
      <Limb d={legF} skin={skin} w={5} />
      {a ? shoe(21, 78) : shoe(28, 77)}
      <Limb d={armF} skin={skin} />
      <ellipse cx={a ? 17.5 : 14} cy={a ? 31.5 : 20} rx={2.6} ry={2.1} fill={skin} stroke={LINE} strokeWidth={1.4} />
      <ellipse cx={a ? 43 : 40} cy={a ? 13 : 31.5} rx={2.6} ry={2.1} fill={skin} stroke={LINE} strokeWidth={1.4} />
    </g>
  );
}

export function FullRunner({ parts, uniform, height = 140, className = '' }: { parts: FaceParts; uniform: string; height?: number; className?: string }) {
  const skin = `var(--c-skin-${parts.skin})`;
  const w = height * 0.5;
  return (
    <span className={`full-runner ${className}`} style={{ width: w, height }} aria-hidden="true">
      <span className="full-runner__head" style={{ width: w * 0.86, height: w * 0.86 }}>
        <Face parts={parts} uniformColor={uniform} headOnly />
      </span>
      <svg className="full-runner__body" viewBox="-4 -4 64 92" width={w} height={w * (92 / 64)} focusable="false">
        <rect x={24} y={-4} width={8} height={9} fill={skin} stroke={LINE} strokeWidth={1.6} />
        <g className="full-runner__fr full-runner__fr--a">
          <Pose frame="a" skin={skin} uniform={uniform} />
        </g>
        <g className="full-runner__fr full-runner__fr--b">
          <Pose frame="b" skin={skin} uniform={uniform} />
        </g>
      </svg>
    </span>
  );
}
