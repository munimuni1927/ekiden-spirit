/** 選手カード（docs/ui-design.md 5-10）：上は大学カラーの斜め帯＋評価バッジ、顔、名前、点数、得意な能力、区間賞の数 */
import type { CSSProperties } from 'react';
import type { ObCard } from '../../../core/save/save';
import { ABILITY_KEYS } from '../../../core/types/runner';
import { UNIVERSITY_MAP } from '../../../data';
import { textOn } from '../../lib/color';
import { partsFromSeed } from '../../lib/face';
import { ABILITY_SHORT, evalRank } from '../../lib/successUi';
import { useGame } from '../../store/gameStore';
import { IconCrown } from '../Icons';
import { IntlMark, RankBadge } from '../Parts';
import { FaceBox } from './Widgets';

export function cardAwards(card: ObCard): number {
  return card.achievements.filter((a) => a.includes('区間賞')).length;
}

export function useCardFace(card: ObCard) {
  // faceSeed が入っているカードはそれを使う（古いカードだけ、別に保存した顔の種を読む）
  const stored = useGame((s) => s.cardFaces[card.id]);
  const seed = card.faceSeed ?? stored ?? card.runner.id;
  return partsFromSeed(seed);
}

export function ObCardView({ card, onClick }: { card: ObCard; onClick?(): void }) {
  const uni = UNIVERSITY_MAP.get(card.runner.universityId);
  const color = uni?.color ?? '#555b68';
  const rank = evalRank(card.overallScore);
  const top = [...ABILITY_KEYS].sort((a, b) => card.runner.ability[b] - card.runner.ability[a]).slice(0, 2);
  const awards = cardAwards(card);
  const parts = useCardFace(card);
  const body = (
    <>
      <span className="obcard__band" style={{ background: color, color: textOn(color) } as CSSProperties}>
        <b>{uni?.short ?? ''}大</b>
        <RankBadge rank={rank} size="lg" />
      </span>
      <span className="obcard__face">
        <FaceBox parts={parts} uniform={color} size="lg" tone="me" />
      </span>
      <b className="obcard__name">
        {card.runner.name}
        <IntlMark on={card.runner.international} />
      </b>
      <span className="obcard__score">{card.overallScore.toLocaleString('ja-JP')}点</span>
      <span className="obcard__abs">
        {top.map((k) => (
          <span key={k}>
            <RankBadge value={card.runner.ability[k]} />
            <small>{ABILITY_SHORT[k]}</small>
          </span>
        ))}
      </span>
      <span className="obcard__awards">
        {awards > 0 ? (
          <>
            <IconCrown size={18} /> ×{awards}
          </>
        ) : (
          <small>区間賞なし</small>
        )}
      </span>
    </>
  );
  const gold = useGame((s) => s.packs.supporter && s.ui.goldFrame);
  const cls = `obcard ${rank === 'S' ? 'is-s' : ''} ${gold ? 'is-gold' : ''}`;
  return onClick ? (
    <button type="button" className={cls} onClick={onClick} aria-label={`${card.runner.name} 評価${rank}${card.runner.international ? ' 留学生' : ''}`}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  );
}
