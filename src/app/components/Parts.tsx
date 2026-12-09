/** 小さな部品：ランクバッジ・能力バー・特殊能力チップ・大学ピル・画面見出し・調子 */
import type { ReactNode } from 'react';
import { BALANCE } from '../../core/balance';
import { rankOf } from '../../core/runner/ability';
import { ABILITY_LABELS, CONDITION_LABELS, type Ability, type Condition, type Rank } from '../../core/types/runner';
import { SPECIALS_MAP } from '../../data';
import { teamChipStyle, type Surface } from '../lib/color';
import type { TeamInfo } from '../lib/teams';
import { IconButton } from './Button';
import { ConditionArrow, IconBack } from './Icons';
import { navigate, type RouteName } from '../lib/router';

/** ランクバッジ（平行四辺形。S は黒地に金文字と金の三角） */
export function RankBadge({ value, rank, size = 'sm' }: { value?: number; rank?: Rank; size?: 'sm' | 'lg' | 'xl' }) {
  const r = rank ?? rankOf(value ?? 0);
  return (
    <span className={`rank-badge rank-badge--${size} rank-badge--${r.toLowerCase()}`} aria-label={`ランク${r}`}>
      <b>{r}</b>
    </span>
  );
}

/** 能力バー：ラベル → ランクバッジ → バー（ランクの境目に目盛り）→ 数値 */
export function AbilityBar({ label, value }: { label: string; value: number }) {
  const r = rankOf(value).toLowerCase();
  const max = BALANCE.stat.max;
  return (
    <div className="ability-bar">
      <span className="ability-bar__label">{label}</span>
      <RankBadge value={value} />
      <span className="ability-bar__track" role="img" aria-label={`${label} ${value}`}>
        <span className="ability-bar__fill" style={{ width: `${(value / max) * 100}%`, background: `var(--c-rank-${r}-bg)` }} />
        {BALANCE.rankThresholds
          .filter(([, min]) => min > 0)
          .map(([k, min]) => (
            <i key={k} className="ability-bar__tick" style={{ left: `${(min / max) * 100}%` }} />
          ))}
      </span>
      <span className="ability-bar__value">{value}</span>
    </div>
  );
}

export function AbilityList({ ability, keys }: { ability: Ability; keys: readonly (keyof Ability)[] }) {
  return (
    <div className="ability-list">
      {keys.map((k) => (
        <AbilityBar key={k} label={ABILITY_LABELS[k]} value={ability[k]} />
      ))}
    </div>
  );
}


const SPECIAL_MARK = { gold: '★', blue: '◆', red: '▼' } as const;
const SPECIAL_ORDER = { gold: 0, blue: 1, red: 2 } as const;

/** 特殊能力を 金→青→赤 の順に並べる */
export function sortSpecials(ids: readonly string[]): string[] {
  return [...ids].sort((a, b) => (SPECIAL_ORDER[SPECIALS_MAP.get(a)?.color ?? 'blue'] ?? 1) - (SPECIAL_ORDER[SPECIALS_MAP.get(b)?.color ?? 'blue'] ?? 1));
}

export function SpecialChip({ id, onTap }: { id: string; onTap?(name: string, description: string): void }) {
  const def = SPECIALS_MAP.get(id);
  if (!def) return null;
  return (
    <button
      type="button"
      className={`sp-chip sp-chip--${def.color}`}
      onClick={(e) => {
        e.stopPropagation();
        onTap?.(def.name, def.description);
      }}
    >
      <span aria-hidden="true">{SPECIAL_MARK[def.color]}</span>
      {def.name}
    </button>
  );
}

/** 特殊能力チップの列。入りきらない分は「+n」にまとめる */
export function SpecialChips({
  ids,
  max = 3,
  onTap,
  onMore,
}: {
  ids: readonly string[];
  max?: number;
  onTap?(name: string, description: string): void;
  onMore?(): void;
}) {
  const sorted = sortSpecials(ids);
  const shown = max >= sorted.length ? sorted : sorted.slice(0, max);
  const rest = sorted.length - shown.length;
  return (
    <div className="sp-chips">
      {shown.map((id) => (
        <SpecialChip key={id} id={id} onTap={onTap} />
      ))}
      {rest > 0 && (
        <button
          type="button"
          className="sp-chip sp-chip--more"
          onClick={(e) => {
            e.stopPropagation();
            onMore?.();
          }}
        >
          +{rest}
        </button>
      )}
    </div>
  );
}

/** 大学カラーのピル（自チームは MY チップを右に付ける） */
export function UniPill({ team, my = false, surface = 'paper' as Surface }: { team: TeamInfo; my?: boolean; surface?: Surface }) {
  return (
    <span className="uni-pill-wrap">
      <span className="uni-pill" style={teamChipStyle(team.color, surface)}>
        {team.short}
      </span>
      {my && <span className="my-chip">MY</span>}
    </span>
  );
}

/** 表の行の左端の色の印 */
export function ColorMark({ color }: { color: string }) {
  return <span className="color-mark" style={{ background: color }} aria-hidden="true" />;
}

export function ConditionLabel({ cond }: { cond: Condition }) {
  return (
    <span className={`cond cond--${cond === 2 ? 'p2' : cond === 1 ? 'p1' : cond === 0 ? '0' : cond === -1 ? 'm1' : 'm2'}`} aria-label={CONDITION_LABELS[cond]}>
      <ConditionArrow cond={cond} size={16} />
      {CONDITION_LABELS[cond]}
    </span>
  );
}

/** 見出し帯付きのカード */
export function Card({ title, children, className = '' }: { title?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`card ${className}`}>
      {title && (
        <h2 className="band-title">
          {title}
        </h2>
      )}
      {children}
    </section>
  );
}

/** 画面見出し（襷カットの帯）と「戻る」 */
export function ScreenHeader({ title, back, right, sub }: { title: string; back?: RouteName; right?: ReactNode; sub?: ReactNode }) {
  return (
    <header className="screen-header">
      <div className="screen-header__row">
        {back && (
          <IconButton label="戻る" className="screen-header__back" onClick={() => navigate(back)}>
            <IconBack />
          </IconButton>
        )}
        <h1 className="screen-header__title">{title}</h1>
        {right}
      </div>
      {sub && <div className="screen-header__sub">{sub}</div>}
    </header>
  );
}
