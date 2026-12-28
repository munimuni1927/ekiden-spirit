/** 経験点の財布・必要経験点・跳ねる数字・広告ボタン・顔つきの部品。docs/ui-design.md 4-6 / 4-10 / 4-11 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { BALANCE } from '../../../core/balance';
import type { AdContext } from '../../../core/ads/ledger';
import type { AdPlacement } from '../../../core/services/ad';
import { EXP_KINDS, type ExpKind, type ExpPoints } from '../../../core/types/success';
import { Face, FaceFrame } from '../face/Face';
import type { Expression, FaceParts } from '../../lib/face';
import { animOff, cssMs, useReducedMotion } from '../../lib/motion';
import { isAnimOffByUrl } from '../../lib/router';
import { popOf, type PopItem } from '../../lib/successUi';
import { canOfferAd, showToast, useGame } from '../../store/gameStore';
import { Button } from '../Button';
import { Modal } from '../Modal';
import { ExpIcon, IconAd } from '../icons/success';

export const EXP_SHORT: Record<ExpKind, string> = { speed: '速', endurance: '持', technique: '技', mental: '心' };

// ---------------------------------------------------------------- 経験点

/** 財布：4 つ横並び。spent があれば「−24」を下に小さく出す */
export function ExpWallet({ exp, spent, className = '' }: { exp: ExpPoints; spent?: ExpPoints; className?: string }) {
  return (
    <div className={`wallet ${className}`} role="group" aria-label="経験点">
      {EXP_KINDS.map((k) => (
        <div key={k} className={`wallet__chip wallet__chip--${k}`}>
          <ExpIcon kind={k} size={16} />
          <span className="wallet__short">{EXP_SHORT[k]}</span>
          <b className="wallet__num">{exp[k]}</b>
          {spent && spent[k] > 0 && <small className="wallet__spent">−{spent[k]}</small>}
        </div>
      ))}
    </div>
  );
}

/** 必要経験点のチップ（足りないものは数字が赤で「不足」） */
export function CostChips({ cost, have }: { cost: ExpPoints; have: ExpPoints }) {
  const kinds = EXP_KINDS.filter((k) => cost[k] > 0);
  return (
    <span className="cost-chips">
      <span className="cost-chips__label">必要</span>
      {kinds.map((k) => {
        const lack = have[k] < cost[k];
        return (
          <span key={k} className={`cost-chip cost-chip--${k} ${lack ? 'is-lack' : ''}`}>
            {EXP_SHORT[k]}
            <b>{cost[k]}</b>
            {lack && <em>不足</em>}
          </span>
        );
      })}
    </span>
  );
}

// ---------------------------------------------------------------- 跳ねる数字

const MAX_POPS = 5;

/** 「スピード +5！」の列。舞台から下へ順に跳ねる。タップで飛ばせる（残りを一度に出して 600ms で消す） */
export function PopNumbers({ changes, onDone, className = '' }: { changes: { text: string; good: boolean }[]; onDone?: () => void; className?: string }) {
  const reduced = useReducedMotion();
  const items = useMemo<PopItem[]>(() => changes.map(popOf), [changes]);
  const shown = items.slice(0, MAX_POPS);
  const rest = items.length - shown.length;
  const [gone, setGone] = useState(false);
  const [skip, setSkip] = useState(false);
  const urlOff = isAnimOffByUrl();

  useEffect(() => {
    setGone(false);
    setSkip(false);
  }, [changes]);

  useEffect(() => {
    if (urlOff || gone || items.length === 0) return;
    const total = skip ? 600 : reduced ? 1200 : (shown.length - 1) * cssMs('--dur-stagger') + cssMs('--dur-pop') + cssMs('--dur-hold') + cssMs('--dur-base');
    const id = window.setTimeout(() => {
      setGone(true);
      onDone?.();
    }, total);
    return () => window.clearTimeout(id);
  }, [skip, gone, reduced, urlOff, items.length, shown.length, onDone]);

  if (items.length === 0 || gone) return null;
  const summary = items.map((i) => i.text).join('。');
  return (
    <div className={`pops ${reduced ? 'is-reduced' : ''} ${skip ? 'is-skip' : ''} ${className}`} onClick={() => setSkip(true)} aria-hidden="false">
      <span className="visually-hidden" role="status" aria-live="polite">
        {summary}
      </span>
      {shown.map((p, n) => (
        <div key={p.key} className={`pop ${p.down ? 'pop--down' : ''}`} style={{ '--n': n, '--pop-color': p.color } as CSSProperties} aria-hidden="true">
          {p.num !== null ? (
            <>
              <span className="pop__label">{p.label}</span>
              <span className="pop__num">{p.num}！</span>
            </>
          ) : (
            <span className="pop__text">{p.text}</span>
          )}
        </div>
      ))}
      {rest > 0 && (
        <div className="pop pop--more" style={{ '--n': shown.length, '--pop-color': 'var(--c-ink)' } as CSSProperties} aria-hidden="true">
          <span className="pop__text">ほか +{rest}</span>
        </div>
      )}
    </div>
  );
}

/** 変化の一覧（跳ねる数字が消えたあとも残る小さな要約） */
export function ChangeChips({ changes }: { changes: { text: string; good: boolean }[] }) {
  if (changes.length === 0) return null;
  return (
    <ul className="change-chips">
      {changes.map((c, i) => (
        <li key={i} className={c.good ? 'is-good' : 'is-bad'}>
          {c.text}
        </li>
      ))}
    </ul>
  );
}

// ---------------------------------------------------------------- 広告（ごほうび）

const AD_LABEL: Record<AdPlacement, { title: string; reward: string }> = {
  exp_boost: { title: '動画を見て', reward: `次の練習の経験点 ${BALANCE.ads.expBoostMultiplier}倍` },
  stamina_recover: { title: '動画を見て', reward: `体力 +${BALANCE.ads.staminaRecover} 回復` },
  meet_bonus: { title: '動画を見て', reward: `経験点 +${BALANCE.ads.meetBonusExp}（4種すべて）` },
  ending_bonus: { title: '動画を見て', reward: `ボーナス経験点 +${BALANCE.ads.meetBonusExp * 2}（4種すべて）` },
  profile_draw: { title: '動画を見て', reward: '経歴ガチャをもう1回' },
  runner_draw: { title: '動画を見て', reward: 'スカウトを1回引く' },
};

/**
 * ごほうび広告の枠。canOfferAd が true で、今日の回数が残っているときだけ出す（無効の見た目でも出さない）。
 * 押してすぐ広告は流さず、確認シートを出してから AdService を呼ぶ。
 */
export function AdBox({ placement, ctx, onReward, compact = false, className = '' }: { placement: AdPlacement; ctx: AdContext; onReward(): void; compact?: boolean; className?: string }) {
  const adRemaining = useGame((s) => s.adRemaining);
  const watchAd = useGame((s) => s.watchAd);
  const ledger = useGame((s) => s.save.adLedger);
  const adsReady = useGame((s) => s.adsReady);
  // 広告なしパック（spec 6-26）：確認も動画も出さず、押したらすぐ受け取る
  const noAds = useGame((s) => s.packs.noAds);
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const rem = useMemo(() => adRemaining(placement), [adRemaining, placement, ledger]);
  const left = rem.limit - rem.used;
  if ((!adsReady && !noAds) || !canOfferAd(ctx) || left <= 0) return null;
  const info = AD_LABEL[placement];

  const go = async () => {
    setBusy(true);
    const out = await watchAd(placement, ctx);
    setBusy(false);
    setAsk(false);
    if (out.ok) onReward();
    else if (out.reason === 'not-completed') showToast('最後まで再生されなかったので、ごほうびはありません');
    else if (out.reason === 'limit') showToast('いまは続けて見られません。少し待ってからどうぞ');
    else showToast('いま広告を出せません');
  };

  return (
    <div className={`ad-box ${compact ? 'ad-box--compact' : ''} ${className}`}>
      <span className="ad-box__head">ごほうび</span>
      <button type="button" className="ad-btn" disabled={busy} onClick={() => (noAds ? void go() : setAsk(true))}>
        <span className="ad-btn__tag">{noAds ? 'もらう' : '▶広告'}</span>
        <span className="ad-btn__text">
          <span className="ad-btn__title">{noAds ? '広告なしで' : info.title} </span>
          {info.reward}
        </span>
      </button>
      <span className="ad-box__left">今日あと {left}回</span>
      <Modal
        open={ask}
        confirm
        onClose={() => !busy && setAsk(false)}
        title="動画広告を見ますか？"
        actions={
          <>
            <Button className="btn--reward" loading={busy} onClick={go}>
              <IconAd size={20} /> 見る
            </Button>
            <Button variant="ghost" disabled={busy} onClick={() => setAsk(false)}>
              やめる
            </Button>
          </>
        }
      >
        <p>動画広告（約30秒）を見ると、ごほうび「{info.reward}」がもらえます。最後まで見たときだけです</p>
      </Modal>
    </div>
  );
}

// ---------------------------------------------------------------- 顔つきの部品

/** 顔枠つきの胸像 */
export function FaceBox({
  parts,
  uniform,
  size,
  tone = 'ally',
  ring,
  thick,
  expression,
  cond,
  stamina,
  injured,
  mark,
}: {
  parts: FaceParts;
  uniform: string;
  size: 'xl' | 'lg' | 'md' | 'sm' | 'xs';
  tone?: 'me' | 'ally' | 'other';
  ring?: string;
  thick?: boolean;
  expression?: Expression;
  cond?: number;
  stamina?: number;
  injured?: boolean;
  mark?: ReactNode;
}) {
  return (
    <FaceFrame tone={tone} size={size} ring={ring} thick={thick} mark={mark}>
      <Face parts={parts} uniformColor={uniform} expression={expression} cond={cond} stamina={stamina} injured={injured} />
    </FaceFrame>
  );
}

/** 大きい数字が 0 から目標までカウントアップする（整数で刻む） */
export function CountUp({ to, ms = 1200, className = '' }: { to: number; ms?: number; className?: string }) {
  const [v, setV] = useState(animOff() ? to : 0);
  const raf = useRef(0);
  useEffect(() => {
    if (animOff()) {
      setV(to);
      return;
    }
    const t0 = performance.now();
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / ms);
      setV(Math.round(to * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
  }, [to, ms]);
  return <span className={className}>{v.toLocaleString('ja-JP')}</span>;
}
