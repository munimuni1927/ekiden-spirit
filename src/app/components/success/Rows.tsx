/** 能力の行（docs/ui-design.md 4-8）と、育成の画面見出し */
import type { ReactNode } from 'react';
import { BALANCE } from '../../../core/balance';
import { rankOf } from '../../../core/runner/ability';
import { ABILITY_LABELS, type Ability } from '../../../core/types/runner';
import type { ExpPoints } from '../../../core/types/success';
import { IconButton } from '../Button';
import { IconBack } from '../Icons';
import { RankBadge } from '../Parts';
import { CostChips } from './Widgets';

export function SxHeader({ title, onBack, right, sub }: { title: string; onBack?: () => void; right?: ReactNode; sub?: ReactNode }) {
  return (
    <header className="screen-header sx-header">
      <div className="screen-header__row">
        {onBack && (
          <IconButton label="戻る" className="screen-header__back" onClick={onBack}>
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

const MAX = BALANCE.stat.max;

/** 能力の 1 行。planned があれば「→ 新しいバッジ＋数値」を出し、バーに予定分を重ねる */
export function AbilityRow({
  k,
  value,
  planned,
  cost,
  have,
  canPlus,
  canMinus,
  onPlus,
  onMinus,
  compact = false,
}: {
  k: keyof Ability;
  value: number;
  planned?: number;
  cost?: ExpPoints;
  have?: ExpPoints;
  canPlus?: boolean;
  canMinus?: boolean;
  onPlus?(): void;
  onMinus?(): void;
  compact?: boolean;
}) {
  const after = planned ?? value;
  const changed = after !== value;
  const rank = rankOf(value).toLowerCase();
  return (
    <div className={`arow ${compact ? 'arow--compact' : ''} ${changed ? 'is-changed' : ''}`}>
      <div className="arow__top">
        <span className="arow__name">{ABILITY_LABELS[k]}</span>
        <RankBadge value={value} size="lg" />
        <b className="arow__val">{value}</b>
        {changed && (
          <>
            <span className="arow__arrow" aria-hidden="true">
              →
            </span>
            <RankBadge value={after} size="lg" />
            <b className="arow__val arow__val--new">{after}</b>
          </>
        )}
        <span className="arow__bar" role="img" aria-label={`${ABILITY_LABELS[k]} ${value}${changed ? `から${after}` : ''}`}>
          <i className="arow__fill" style={{ width: `${(value / MAX) * 100}%`, background: `var(--c-rank-${rank}-bg)` }} />
          {changed && <i className="arow__plan" style={{ left: `${(value / MAX) * 100}%`, width: `${((after - value) / MAX) * 100}%` }} />}
          {BALANCE.rankThresholds
            .filter(([, min]) => min > 0)
            .map(([key, min]) => (
              <i key={key} className="arow__tick" style={{ left: `${(min / MAX) * 100}%` }} />
            ))}
        </span>
      </div>
      {!compact && (
        <div className="arow__bottom">
          {cost && have ? <CostChips cost={cost} have={have} /> : <span />}
          <span className="arow__btns">
            <button type="button" className="btn btn--small arow__btn" aria-label={`${ABILITY_LABELS[k]}を1下げる`} disabled={!canMinus} onClick={onMinus}>
              −
            </button>
            <button type="button" className="btn btn--small arow__btn" aria-label={`${ABILITY_LABELS[k]}を1上げる`} disabled={!canPlus} onClick={onPlus}>
              ＋
            </button>
          </span>
        </div>
      )}
    </div>
  );
}
