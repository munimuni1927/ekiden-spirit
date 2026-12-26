/**
 * 選手ガチャ（spec 6-19・ui-design 5-33）。いつでも引ける。育成をしていない人でも、引いた選手カードで個人種目・OB駅伝などに出られる。
 * - 1人 freeDraws 回は無料。そのあとは経歴ガチャの券1枚か、広告1回でもう1回
 * - 引いた選手はふつうの選手カードとして持ち物に入る
 * - 演出は経歴ガチャ（pgreveal）と同じ形
 */
import { useEffect, useState } from 'react';
import { BALANCE } from '../../../core/balance';
import { gachaFreeLeft, GACHA_TYPE_LABELS, GACHA_TYPE_NOTES, isGachaCard, type GachaRunner } from '../../../core/gacha/runnerGacha';
import { yamaOpen } from '../../../core/events/newyear';
import { overallOf, rankOf } from '../../../core/runner/ability';
import { UNIVERSITY_MAP } from '../../../data';
import { playSe } from '../../audio/sound';
import { animOff } from '../../lib/motion';
import { navigate } from '../../lib/router';
import { ABILITY_SHORT } from '../../lib/successUi';
import { useGame } from '../../store/gameStore';
import { Button } from '../Button';
import { SpecialChips } from '../Parts';
import { useCardFace } from '../success/ObCard';
import { AdBox, FaceBox } from '../success/Widgets';

const G = BALANCE.runnerGacha;
const RARITY_WORD = { SSR: '超レア', SR: 'レア', R: 'ちょいレア', N: 'ふつう' } as const;
/** 結果のカードに出す能力 */
const SHOW_KEYS = ['speed', 'stamina', 'uphill', 'downhill'] as const;

/** 引いた選手のカード */
function GachaRunnerCard({ d }: { d: GachaRunner }) {
  const r = d.card.runner;
  const uni = UNIVERSITY_MAP.get(r.universityId);
  const parts = useCardFace(d.card);
  const total = overallOf(r.ability);
  return (
    <div className={`pgcard pgcard--${d.rarity} nyg-card`}>
      <div className="pgcard__head">
        <span className={`rarity rarity--${d.rarity}`}>{d.rarity}</span>
        <small>{RARITY_WORD[d.rarity]}</small>
      </div>
      <div className="nyg-card__who">
        <FaceBox parts={parts} uniform={uni?.color ?? '#555b68'} size="md" tone="me" />
        <span>
          <b className="pgcard__label">{r.name}</b>
          <small>
            {uni?.short ?? ''}大OB・総合 {rankOf(total)}（{total}）
          </small>
        </span>
      </div>
      <div className="pgcard__row">
        <span className="pgcard__key">タイプ</span>
        <b>{GACHA_TYPE_LABELS[d.type]}</b>
        <small className="profile__hint">{GACHA_TYPE_NOTES[d.type]}</small>
      </div>
      <dl className="nyg-card__ab">
        {SHOW_KEYS.map((k) => (
          <div key={k}>
            <dt>{ABILITY_SHORT[k]}</dt>
            <dd className="num">
              {rankOf(r.ability[k])}
              <small>{r.ability[k]}</small>
            </dd>
          </div>
        ))}
      </dl>
      {r.specials.length > 0 && <SpecialChips ids={r.specials} max={5} />}
    </div>
  );
}

/** 引いた瞬間の演出（経歴ガチャと同じ形） */
function Reveal({ d, onClose }: { d: GachaRunner; onClose(): void }) {
  const [open, setOpen] = useState(animOff());
  useEffect(() => {
    if (open) return;
    const t = window.setTimeout(
      () => {
        setOpen(true);
        playSe(d.rarity === 'SSR' ? 'win' : d.rarity === 'SR' ? 'great' : 'up');
      },
      d.rarity === 'SSR' ? 1500 : 1000,
    );
    return () => window.clearTimeout(t);
  }, [open, d.rarity]);
  return (
    <div className={`pgreveal pgreveal--${d.rarity} ${open ? 'is-open' : ''}`} role="dialog" aria-label="選手ガチャの結果" onClick={() => (open ? onClose() : setOpen(true))}>
      <div className="pgreveal__rays" aria-hidden />
      {!open ? (
        <div className="pgreveal__env" aria-label="ひらいています">
          <span>選手ガチャ</span>
        </div>
      ) : (
        <div className="pgreveal__card">
          <span className={`rarity rarity--${d.rarity} rarity--big`}>{d.rarity}</span>
          <GachaRunnerCard d={d} />
          <small className="pgreveal__tap">タップで閉じる・選手カードに入りました</small>
        </div>
      )}
    </div>
  );
}

export function RunnerGachaCard() {
  const g = useGame((s) => s.save.runnerGacha);
  const tickets = useGame((s) => s.save.gachaTickets ?? 0);
  const myCards = useGame((s) => s.save.obCards.length);
  const gachaCards = useGame((s) => s.save.obCards.filter(isGachaCard).length);
  const draw = useGame((s) => s.drawRunnerGacha);
  const addBonus = useGame((s) => s.addRunnerGachaBonus);
  const [reveal, setReveal] = useState<GachaRunner | null>(null);
  const [last, setLast] = useState<GachaRunner | null>(null);
  const left = gachaFreeLeft(g?.used ?? 0, g?.bonus ?? 0);
  const yama = yamaOpen(Date.now());

  const go = (useTicket: boolean) => {
    playSe('tap');
    const d = draw(useTicket);
    if (!d) return;
    setLast(d);
    setReveal(d);
  };

  return (
    <section className="my-card nyg">
      <h2 className="my-card__title">
        選手ガチャ
        <small>{(g?.used ?? 0) === 0 ? `はじめの${G.freeDraws}回は無料` : `引いた選手 ${gachaCards}人`}</small>
      </h2>
      <p className="ny-text">
        {myCards === 0 ? '育成をしていなくても大丈夫！' : ''}
        ガチャで引いた選手は選手カードに入り、オンラインの個人種目やOB駅伝、オンライン駅伝のチームに使えます。SSR は総合 A の強い選手！
      </p>
      {last && <GachaRunnerCard d={last} />}
      {left > 0 ? (
        <Button variant="primary" onClick={() => go(false)}>
          {(g?.used ?? 0) === 0 ? '選手ガチャを引く！（無料）' : 'もう1回引く！'}
        </Button>
      ) : tickets > 0 ? (
        <Button variant="primary" onClick={() => go(true)}>
          券で引く（のこり {tickets} 枚）
        </Button>
      ) : (
        <AdBox placement="runner_draw" compact ctx={{ inRace: false, inEvent: false }} onReward={addBonus} />
      )}
      {gachaCards > 0 && (
        <Button onClick={() => navigate('online', yama ? { tab: 'solo', kind: 'yama' } : { tab: 'solo' })}>{yama ? '引いた選手で山上りを走る' : '引いた選手でオンラインの個人種目を走る'}</Button>
      )}
      <small className="my-note">無料の回数のあとは、動画を見るともう1回。経歴ガチャの券があれば、券1枚でも1回引けます</small>
      {reveal && <Reveal d={reveal} onClose={() => setReveal(null)} />}
    </section>
  );
}
