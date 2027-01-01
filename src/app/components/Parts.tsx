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
import { formatTime } from '../../core/runner/performance';
import { pbEventNear, traitsOf, type PbEvent } from '../../core/runner/traits';
import type { Runner } from '../../core/types/runner';

/** ランクバッジ（平行四辺形。S は黒地に金文字と金の三角） */
export function RankBadge({ value, rank, size = 'sm' }: { value?: number; rank?: Rank; size?: 'sm' | 'lg' | 'xl' }) {
  const r = rank ?? rankOf(value ?? 0);
  return (
    <span className={`rank-badge rank-badge--${size} rank-badge--${r.toLowerCase()}`} aria-label={`ランク${r}`}>
      <b>{r}</b>
    </span>
  );
}

/** 留学生の印（spec 6-25）。名前の横に置く。full なら「留学生」、ふつうは「留」 */
export function IntlMark({ on, full = false }: { on?: boolean; full?: boolean }) {
  if (!on) return null;
  return (
    <span className={`intl-mark ${full ? 'intl-mark--full' : ''}`} role="img" aria-label="留学生" title="留学生">
      {full ? '留学生' : '留'}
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

const PB_SHORT: Record<PbEvent, string> = { m5000: '5千', m10000: '1万', half: 'ハーフ' };
const PB_ORDER: readonly PbEvent[] = ['m5000', 'm10000', 'half'];

/**
 * 選手を選ぶときの目安：自己ベスト（大会の距離に近い種目を先頭・太字）と特徴（得意な能力・特殊能力）。
 * ボタンの中にも置けるよう、押せる部品は入れない
 */
export function RunnerFacts({
  runner,
  focusKm,
  maxSpecials = 2,
  compact = false,
  className = '',
}: {
  runner: Pick<Runner, 'ability' | 'pb' | 'specials'>;
  focusKm?: number;
  maxSpecials?: number;
  /** 1行に詰める：自己ベストは大会の距離に近い1種目、特徴は1つ */
  compact?: boolean;
  className?: string;
}) {
  const focus = focusKm ? pbEventNear(focusKm) : null;
  const events = focus ? [focus, ...PB_ORDER.filter((e) => e !== focus)] : PB_ORDER;
  const pbs = events.filter((e) => runner.pb[e] !== undefined).slice(0, compact ? 1 : 3);
  const traits = traitsOf(runner.ability).slice(0, compact ? 1 : 3);
  const sps = compact ? [] : sortSpecials(runner.specials);
  const shown = sps.slice(0, maxSpecials);
  return (
    <span className={`rfacts ${compact ? 'rfacts--compact' : ''} ${className}`}>
      <span className="rfacts__pb">
        {pbs.length === 0 ? (
          <span className="rfacts__none">{focus ? `${PB_SHORT[focus]} 記録なし` : '記録なし'}</span>
        ) : (
          pbs.map((e) => (
            <span key={e} className={e === focus ? 'is-focus' : ''}>
              <small>{PB_SHORT[e]}</small>
              {formatTime(runner.pb[e]!)}
            </span>
          ))
        )}
      </span>
      {(traits.length > 0 || shown.length > 0) && (
        <span className="rfacts__tags">
          {traits.map((t) => (
            <span key={t} className="rfacts__trait">
              {t}
            </span>
          ))}
          {shown.map((id) => {
            const d = SPECIALS_MAP.get(id);
            return d ? (
              <span key={id} className={`rfacts__sp rfacts__sp--${d.color}`}>
                {d.name}
              </span>
            ) : null;
          })}
          {sps.length > shown.length && <span className="rfacts__more">+{sps.length - shown.length}</span>}
        </span>
      )}
    </span>
  );
}
