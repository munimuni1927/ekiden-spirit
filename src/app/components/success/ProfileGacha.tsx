/**
 * 経歴ガチャ（spec 6-17、ui-design 5-31）。育成の「選手をつくる」で、高校時代の経歴と伸び方を引く。
 * - 無料で BALANCE.success.profileFreeDraws 回。使い切ったら、広告を見るともう1回（AdBox）
 * - 無料・広告の回数を使い切ったら、経歴ガチャの券（お年玉・順位予想のごほうび。spec 6-18）でも引ける
 * - 引いた結果はぜんぶ残り、どれを使うかは選べる
 * - 途中経過はセーブ（profileGacha）に置くので、画面を出入りしても回数は戻らない
 */
import { useEffect, useMemo, useState } from 'react';
import { BALANCE } from '../../../core/balance';
import { profileRarity, profileSpecial, rollProfile } from '../../../core/success/game';
import { BACKGROUND_LABELS, BACKGROUND_NOTES, type BackgroundId, type ProfileRarity } from '../../../core/types/success';
import { GROWTH_LABELS, type GrowthType } from '../../../core/types/runner';
import type { ProfileGachaSave } from '../../../core/save/save';
import { playSe } from '../../audio/sound';
import { animOff } from '../../lib/motion';
import { Button } from '../Button';
import { SpecialChip } from '../Parts';
import { useGame } from '../../store/gameStore';
import { AdBox } from './Widgets';

export interface DrawnProfile {
  background: BackgroundId;
  growth: GrowthType;
  rarity: ProfileRarity;
  special: string | null;
}

export function drawnAt(g: ProfileGachaSave, i: number): DrawnProfile {
  const p = rollProfile(`${g.base}:gacha:${i}`);
  return { ...p, rarity: profileRarity(p.background), special: profileSpecial(p.background) };
}

const GROWTH_NOTES: Record<GrowthType, string> = { early: '1・2年で大きく伸びる', normal: '4年間まんべんなく伸びる', late: '3・4年で大きく伸びる' };

const RARITY_WORD: Record<ProfileRarity, string> = { SSR: '超レア', SR: 'レア', R: 'ちょいレア', N: 'ふつう' };

function RarityBadge({ r, big = false }: { r: ProfileRarity; big?: boolean }) {
  return <span className={`rarity rarity--${r} ${big ? 'rarity--big' : ''}`}>{r}</span>;
}

/** 1つの結果（カード） */
function ProfileCard({ p }: { p: DrawnProfile }) {
  return (
    <div className={`pgcard pgcard--${p.rarity}`}>
      <div className="pgcard__head">
        <RarityBadge r={p.rarity} />
        <small>{RARITY_WORD[p.rarity]}</small>
      </div>
      <b className="pgcard__label">{BACKGROUND_LABELS[p.background]}</b>
      <p className="pgcard__note">{BACKGROUND_NOTES[p.background]}</p>
      <div className="pgcard__row">
        <span className="pgcard__key">伸び方</span>
        <b className={`profile__growth profile__growth--${p.growth}`}>{GROWTH_LABELS[p.growth]}</b>
        <small className="profile__hint">{GROWTH_NOTES[p.growth]}</small>
      </div>
      {p.special && (
        <div className="pgcard__row">
          <span className="pgcard__key">特殊能力</span>
          <SpecialChip id={p.special} />
          <small className="profile__hint">高校時代に身につけた</small>
        </div>
      )}
    </div>
  );
}

/** 引いた瞬間の演出（封筒がゆれて開き、レア度の色の光） */
function Reveal({ p, onClose }: { p: DrawnProfile; onClose(): void }) {
  const [open, setOpen] = useState(animOff());
  useEffect(() => {
    if (open) return;
    const t = window.setTimeout(
      () => {
        setOpen(true);
        playSe(p.rarity === 'SSR' ? 'win' : p.rarity === 'SR' ? 'great' : 'up');
      },
      p.rarity === 'SSR' ? 1500 : 1000,
    );
    return () => window.clearTimeout(t);
  }, [open, p.rarity]);
  return (
    <div className={`pgreveal pgreveal--${p.rarity} ${open ? 'is-open' : ''}`} role="dialog" aria-label="経歴ガチャの結果" onClick={() => (open ? onClose() : setOpen(true))}>
      <div className="pgreveal__rays" aria-hidden />
      {!open ? (
        <div className="pgreveal__env" aria-label="ひらいています">
          <span>高校時代の経歴</span>
        </div>
      ) : (
        <div className="pgreveal__card">
          <RarityBadge r={p.rarity} big />
          <ProfileCard p={p} />
          <small className="pgreveal__tap">タップで閉じる</small>
        </div>
      )}
    </div>
  );
}

export function ProfileGacha({ gacha, onChange }: { gacha: ProfileGachaSave; onChange(g: ProfileGachaSave): void }) {
  const [reveal, setReveal] = useState<DrawnProfile | null>(null);
  const total = BALANCE.success.profileFreeDraws + gacha.bonus;
  const left = Math.max(0, total - gacha.used);
  const tickets = useGame((s) => s.save.gachaTickets ?? 0);
  const spendTicket = useGame((s) => s.spendGachaTicket);
  const drawn = useMemo(() => Array.from({ length: gacha.used }, (_, i) => drawnAt(gacha, i)), [gacha]);
  const current = drawn[gacha.pick];

  const draw = () => {
    if (left <= 0) return;
    playSe('tap');
    const next = { ...gacha, used: gacha.used + 1, pick: gacha.used };
    onChange(next);
    setReveal(drawnAt(next, next.pick));
  };

  // 券で引く（券1枚 = 1回分ふやして、すぐ引く）
  const drawWithTicket = () => {
    if (left > 0 || !spendTicket()) return;
    playSe('tap');
    const next = { ...gacha, bonus: gacha.bonus + 1, used: gacha.used + 1, pick: gacha.used };
    onChange(next);
    setReveal(drawnAt(next, next.pick));
  };

  return (
    <section className={`profile pgacha ${current ? `profile--${current.background}` : ''}`} aria-label="経歴ガチャ">
      <div className="pgacha__head">
        <b>経歴ガチャ</b>
        <span className="pgacha__left" aria-label={`のこり ${left} 回`}>
          のこり <b className="num">{left}</b> 回
          {tickets > 0 && (
            <small className="pgacha__tickets">
              ＋券 <b className="num">{tickets}</b> 枚
            </small>
          )}
        </span>
      </div>
      {current ? (
        <ProfileCard p={current} />
      ) : (
        <p className="pgacha__empty">
          高校時代の経歴と伸び方をガチャで決めよう。
          <br />
          SSR は入学時から強く、特殊能力つき！
        </p>
      )}
      {drawn.length > 1 && (
        <div className="pgacha__history" role="radiogroup" aria-label="引いた経歴から選ぶ">
          {drawn.map((d, i) => (
            <button
              key={i}
              type="button"
              role="radio"
              aria-checked={i === gacha.pick}
              className={`pgchip pgchip--${d.rarity} ${i === gacha.pick ? 'is-on' : ''}`}
              onClick={() => onChange({ ...gacha, pick: i })}
            >
              <RarityBadge r={d.rarity} />
              <span>{BACKGROUND_LABELS[d.background]}</span>
            </button>
          ))}
        </div>
      )}
      {left > 0 ? (
        <Button variant={current ? undefined : 'primary'} className="pgacha__draw" onClick={draw}>
          {current ? 'もう1回引く' : 'ガチャを引く！'}
        </Button>
      ) : tickets > 0 ? (
        <Button variant="primary" className="pgacha__draw" onClick={drawWithTicket}>
          券で引く（のこり {tickets} 枚）
        </Button>
      ) : (
        <AdBox placement="profile_draw" compact ctx={{ inRace: false, inEvent: false }} onReward={() => onChange({ ...gacha, bonus: gacha.bonus + 1 })} />
      )}
      {reveal && <Reveal p={reveal} onClose={() => setReveal(null)} />}
    </section>
  );
}
