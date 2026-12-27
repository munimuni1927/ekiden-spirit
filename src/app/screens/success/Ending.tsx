/** 4年間の終了・総合評価（docs/ui-design.md 5-9）。タップで次へ、どこからでも飛ばせる */
import { useEffect, useMemo, useRef, useState } from 'react';
import { formatTime } from '../../../core/runner/performance';
import type { SuccessGame } from '../../../core/success/game';
import { turnDate } from '../../../core/success/calendar';
import { ABILITY_KEYS } from '../../../core/types/runner';
import type { ObCard } from '../../../core/save/save';
import { Button } from '../../components/Button';
import { IconCrown } from '../../components/Icons';
import { RankBadge, SpecialChips } from '../../components/Parts';
import { AbilityRow } from '../../components/success/Rows';
import { ObCardView } from '../../components/success/ObCard';
import { AdBox, CountUp } from '../../components/success/Widgets';
import { animOff } from '../../lib/motion';
import { useReady } from '../../lib/ready';
import { navigate } from '../../lib/router';
import { ABILITY_SHORT, evalRank } from '../../lib/successUi';
import { showToast, useGame } from '../../store/gameStore';
import { cardShareRequest, shareWho } from '../../share/build';
import { ShareSheet, type ShareRequest } from '../../share/ShareSheet';
import { IconShare } from '../../components/Icons';
import { partsFromSeed } from '../../lib/face';

export function Ending({ game, initialStep = 0 }: { game: SuccessGame; initialStep?: number }) {
  const [step, setStep] = useState(initialStep);
  const [card, setCard] = useState<ObCard | null>(null);
  const [shake, setShake] = useState(false);
  const [shareReq, setShareReq] = useState<ShareRequest | null>(null);
  const finishGame = useGame((s) => s.finishGame);
  const done = useRef(false);
  const score = game.finalScore();
  const rank = evalRank(score);
  useReady(true);

  // カードの完成：選手カードを保存して、途中データを消す
  useEffect(() => {
    if (step < 3 || done.current) return;
    done.current = true;
    const c = finishGame() ?? game.makeObCard(new Date().toISOString());
    setCard(c);
    showToast('選手カードに保存しました');
  }, [step, finishGame, game]);

  // 4年間のしめくくりに、カードのシェアを1回だけ自分から出す（閉じれば下のボタンからいつでも出せる）
  const autoShared = useRef(false);
  useEffect(() => {
    if (!card || autoShared.current) return;
    const t = window.setTimeout(
      () => {
        autoShared.current = true;
        setShareReq(cardShareRequest(card, partsFromSeed(card.faceSeed ?? game.state.faceSeed)));
      },
      animOff() ? 300 : 1400,
    );
    return () => window.clearTimeout(t);
  }, [card, game]);

  // 総合評価の判子で 1 回揺れる
  useEffect(() => {
    if (step !== 2 || animOff()) return;
    const a = window.setTimeout(() => setShake(true), 520);
    const b = window.setTimeout(() => setShake(false), 760);
    return () => {
      window.clearTimeout(a);
      window.clearTimeout(b);
    };
  }, [step]);

  const byYear = useMemo(() => {
    const out: { year: number; items: { text: string; crown: boolean }[] }[] = [1, 2, 3, 4].map((y) => ({ year: y, items: [] }));
    for (const r of game.state.records) {
      const y = turnDate(r.turn, game.state.startYear).year;
      // 卒業後（世界選手権）は 5 枚目のカード
      if (!out[y - 1]) out.push({ year: y, items: [] });
      out[y - 1].items.push({
        text: `${r.name} ${r.detail} ${r.rank ? `${r.rank}位` : ''} ${formatTime(r.timeS)}`.trim(),
        crown: r.marks.includes('区間賞') || r.marks.includes('金メダル'),
      });
    }
    return out;
  }, [game]);

  const next = () => setStep((s) => Math.min(3, s + 1));
  const p = game.state.player;

  return (
    <div className={`ending ending--step${step} ${shake ? 'is-shake' : ''}`}>
      {step === 0 && (
        <section className="ending__recap">
          <h1 className="ending__title">4年間のふり返り</h1>
          {byYear.map((y, i) => (
            <div key={y.year} className="yearcard" style={{ '--n': i } as React.CSSProperties}>
              <b className="yearcard__y">{y.year > 4 ? '卒業後' : `${y.year}年目`}</b>
              <ul>
                {y.items.length === 0 && <li className="yearcard__none">記録なし</li>}
                {y.items.map((it, k) => (
                  <li key={k} className={it.crown ? 'is-award' : ''}>
                    {it.crown && <IconCrown size={16} />}
                    {it.text}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}

      {step === 1 && (
        <section className="ending__abilities">
          <h1 className="ending__title">最終能力</h1>
          <div className="ending__rows">
            {ABILITY_KEYS.map((k) => (
              <AbilityRow key={k} k={k} value={p.ability[k]} compact />
            ))}
          </div>
          {p.specials.length > 0 && <SpecialChips ids={p.specials} max={30} />}
        </section>
      )}

      {step >= 2 && (
        <section className="ending__rating">
          <p className="ending__label">総合評価</p>
          <span className="ending__rank" aria-label={`総合評価 ${rank}`}>
            <RankBadge rank={rank} size="xl" />
          </span>
          <p className="ending__score">
            <CountUp to={score} className="num" />
            <small>点</small>
          </p>
        </section>
      )}

      {step === 2 && (
        <ul className="ending__sum" aria-label="最終能力のまとめ">
          {ABILITY_KEYS.map((k) => (
            <li key={k} className="ending__sumitem">
              <small>{ABILITY_SHORT[k]}</small>
              <RankBadge value={p.ability[k]} />
            </li>
          ))}
        </ul>
      )}

      {step >= 3 && card && (
        <section className="ending__card">
          <h2 className="band-title">選手カード</h2>
          <div className="ending__cardwrap">
            <ObCardView card={card} />
          </div>
          <button type="button" className="share-btn share-btn--inline share-btn--big" onClick={() => setShareReq(cardShareRequest(card, partsFromSeed(card.faceSeed ?? game.state.faceSeed)))}>
            <IconShare size={22} />
            この選手を画像でシェア
          </button>
        </section>
      )}

      {step >= 3 && (
        <AdBox
          className="ending__ad"
          placement="ending_bonus"
          ctx={{ inRace: false, inEvent: false }}
          onReward={() => {
            game.grantAdReward('ending_bonus');
            showToast('ボーナス経験点をもらった！');
          }}
        />
      )}

      <ShareSheet req={shareReq} who={shareWho(useGame.getState().save)} onClose={() => setShareReq(null)} />
      <div className="ending__foot">
        {step < 3 ? (
          <>
            <Button variant="primary" onClick={next}>
              つぎへ
            </Button>
            <Button variant="ghost" onClick={() => setStep(3)}>
              飛ばす
            </Button>
          </>
        ) : (
          <>
            <Button variant="primary" onClick={() => navigate('title')}>
              タイトルへ
            </Button>
            <Button onClick={() => navigate('cards')}>選手カード一覧へ</Button>
          </>
        )}
      </div>
    </div>
  );
}
