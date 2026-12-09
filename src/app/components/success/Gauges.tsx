/** 体力ゲージ（10 個の斜めの区切り）と調子メーター（5 マス）。docs/ui-design.md 4-3 / 4-4 */
import type { CSSProperties } from 'react';
import { CONDITION_LABELS, type Condition } from '../../../core/types/runner';
import { COND_KEY } from '../../lib/successUi';

/** 体力ゲージ。cost = 練習で減る予定、gain = 休養で増える予定（どちらも体力の点数） */
export function StaminaGauge({ value, cost = 0, gain = 0, max = 100, label = true }: { value: number; cost?: number; gain?: number; max?: number; label?: boolean }) {
  const tone = value >= 60 ? 'high' : value >= 30 ? 'mid' : 'low';
  const seg = max / 10;
  const costFrom = Math.max(0, value - cost);
  const gainTo = Math.min(max, value + gain);
  const segs = Array.from({ length: 10 }, (_, i) => {
    const lo = i * seg;
    const hi = lo + seg;
    const fill = Math.max(0, Math.min(1, (value - lo) / seg));
    // 減る予定：costFrom〜value のうち、この区切りに重なる範囲（右端＝今の値）
    const cA = Math.max(lo, costFrom);
    const cB = Math.min(hi, value);
    const costOn = cost > 0 && cB > cA;
    // 増える予定：value〜gainTo のうち、この区切りに重なる範囲
    const gA = Math.max(lo, value);
    const gB = Math.min(hi, gainTo);
    const gainOn = gain > 0 && gB > gA;
    return { i, fill, costOn, costLeft: ((cA - lo) / seg) * 100, costW: ((cB - cA) / seg) * 100, gainOn, gainLeft: ((gA - lo) / seg) * 100, gainW: ((gB - gA) / seg) * 100 };
  });
  return (
    <div className="hp" role="meter" aria-label="体力" aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}>
      {label && <span className="hp__label">体力</span>}
      <span className={`hp__segs hp__segs--${tone}`}>
        {segs.map((s) => (
          <i key={s.i} className="hp__seg" style={{ '--i': s.i } as CSSProperties}>
            <b style={{ width: `${s.fill * 100}%` }} />
            {s.costOn && <u className="hp__cost" style={{ left: `${s.costLeft}%`, width: `${s.costW}%` }} />}
            {s.gainOn && <u className="hp__gain" style={{ left: `${s.gainLeft}%`, width: `${s.gainW}%` }} />}
          </i>
        ))}
      </span>
      <span className="hp__num">
        {Math.round(value)}/{max}
      </span>
    </div>
  );
}

/** 調子メーター。小さい版は 8×8 のマスで文字だけ残す */
export function CondMeter({ cond, small = false, label = true }: { cond: Condition; small?: boolean; label?: boolean }) {
  const on = cond + 3;
  const k = COND_KEY[cond];
  return (
    <span className={`cond-meter cond-meter--${k} ${small ? 'cond-meter--sm' : ''}`} role="img" aria-label={`調子 ${CONDITION_LABELS[cond]}`}>
      {label && !small && <span className="cond-meter__title">調子</span>}
      <span className="cond-meter__cells">
        {[1, 2, 3, 4, 5].map((n) => (
          <i key={n} className={n <= on ? 'is-on' : ''} style={{ '--i': n } as CSSProperties} />
        ))}
      </span>
      <span className="cond-meter__text">{CONDITION_LABELS[cond]}</span>
    </span>
  );
}
