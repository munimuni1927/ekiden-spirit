/**
 * スカウト（選手ガチャ。spec 6-19・ui-design 5-33）の部品：結果のカード・引いた瞬間の演出・提供割合。
 * 演出は経歴ガチャ（pgreveal）と同じ形。10連は封筒のあと、10人を一覧で出す
 */
import { useEffect, useState } from 'react';
import { BALANCE } from '../../../core/balance';
import { GACHA_RUNNER_TYPES, GACHA_TYPE_LABELS, GACHA_TYPE_NOTES, RARITY_ORDER, rarityRates, typeRates, type GachaRunner, type ScoutBanner } from '../../../core/gacha/scout';
import { overallOf, rankOf } from '../../../core/runner/ability';
import { UNIVERSITY_MAP } from '../../../data';
import { playSe } from '../../audio/sound';
import { animOff } from '../../lib/motion';
import { ABILITY_SHORT } from '../../lib/successUi';
import { IntlMark, SpecialChips } from '../Parts';
import { useCardFace } from '../success/ObCard';
import { FaceBox } from '../success/Widgets';

const G = BALANCE.scout;
export const RARITY_WORD = { SSR: '超レア', SR: 'レア', R: 'ちょいレア', N: 'ふつう' } as const;
/** 結果のカードに出す能力 */
const SHOW_KEYS = ['speed', 'stamina', 'uphill', 'downhill'] as const;

function pct(x: number): string {
  return `${(Math.round(x * 1000) / 10).toFixed(1)}%`;
}

/** 引いた選手のカード（くわしく） */
export function ScoutRunnerCard({ d }: { d: GachaRunner }) {
  const r = d.card.runner;
  const uni = UNIVERSITY_MAP.get(r.universityId);
  const parts = useCardFace(d.card);
  const total = overallOf(r.ability);
  return (
    <div className={`pgcard pgcard--${d.rarity} nyg-card`}>
      <div className="pgcard__head">
        <span className={`rarity rarity--${d.rarity}`}>{d.rarity}</span>
        <small>{RARITY_WORD[d.rarity]}</small>
        {r.international && <span className="scout-intl">留学生</span>}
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

/** 10連の一覧の1行 */
export function ScoutRunnerRow({ d, onClick }: { d: GachaRunner; onClick?(): void }) {
  const r = d.card.runner;
  const total = overallOf(r.ability);
  return (
    <button type="button" className={`scout-row scout-row--${d.rarity}`} onClick={onClick}>
      <span className={`rarity rarity--${d.rarity}`}>{d.rarity}</span>
      <span className="scout-row__name">
        <b>
          {r.name}
          <IntlMark on={r.international} />
        </b>
        <small>
          {GACHA_TYPE_LABELS[d.type]}
          {r.international ? '・留学生' : ''}
        </small>
      </span>
      <span className="scout-row__total num">
        {rankOf(total)}
        <small>{total}</small>
      </span>
    </button>
  );
}

/** いちばん高いレア度 */
function topRarity(list: readonly GachaRunner[]) {
  return list.reduce((a, d) => (RARITY_ORDER.indexOf(d.rarity) > RARITY_ORDER.indexOf(a) ? d.rarity : a), list[0].rarity);
}

/** 引いた瞬間の演出（1人ならカード、10人なら一覧） */
export function ScoutReveal({ list, onClose }: { list: GachaRunner[]; onClose(): void }) {
  const top = topRarity(list);
  const [open, setOpen] = useState(animOff());
  const [detail, setDetail] = useState<GachaRunner | null>(null);
  useEffect(() => {
    if (open) return;
    const t = window.setTimeout(
      () => {
        setOpen(true);
        playSe(top === 'SSR' ? 'win' : top === 'SR' ? 'great' : 'up');
      },
      top === 'SSR' ? 1500 : 1000,
    );
    return () => window.clearTimeout(t);
  }, [open, top]);
  const single = list.length === 1 ? list[0] : null;
  return (
    <div
      className={`pgreveal pgreveal--${top} ${open ? 'is-open' : ''}`}
      role="dialog"
      aria-label="スカウトの結果"
      onClick={() => (!open ? setOpen(true) : detail ? setDetail(null) : single ? onClose() : undefined)}
    >
      <div className="pgreveal__rays" aria-hidden />
      {!open ? (
        <div className="pgreveal__env" aria-label="ひらいています">
          <span>スカウト</span>
        </div>
      ) : single || detail ? (
        <div className="pgreveal__card">
          <span className={`rarity rarity--${(single ?? detail)!.rarity} rarity--big`}>{(single ?? detail)!.rarity}</span>
          <ScoutRunnerCard d={(single ?? detail)!} />
          <small className="pgreveal__tap">{detail ? 'タップで一覧にもどる' : 'タップで閉じる・選手カードに入りました'}</small>
        </div>
      ) : (
        <div className="pgreveal__card scout-ten" onClick={(e) => e.stopPropagation()}>
          <span className={`rarity rarity--${top} rarity--big`}>{top}</span>
          <div className="scout-ten__list">
            {list.map((d) => (
              <ScoutRunnerRow key={d.card.id} d={d} onClick={() => setDetail(d)} />
            ))}
          </div>
          <button type="button" className="scout-ten__close" onClick={onClose}>
            閉じる（{list.length}人が選手カードに入りました）
          </button>
        </div>
      )}
    </div>
  );
}

/** 提供割合（出る確率の一覧。App Store のルールで出す） */
export function ScoutRates({ banner }: { banner: ScoutBanner }) {
  const rr = rarityRates();
  const tr = typeRates(banner);
  return (
    <div className="scout-rates">
      <h3 className="psheet__h">レア度</h3>
      <table className="scout-rates__t">
        <tbody>
          {[...RARITY_ORDER].reverse().map((r) => (
            <tr key={r}>
              <th>
                <span className={`rarity rarity--${r}`}>{r}</span>
              </th>
              <td>{RARITY_WORD[r]}</td>
              <td className="num">{pct(rr[r])}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3 className="psheet__h">タイプ</h3>
      <table className="scout-rates__t">
        <tbody>
          {GACHA_RUNNER_TYPES.filter((t) => tr[t] > 0).map((t) => (
            <tr key={t}>
              <th>{GACHA_TYPE_LABELS[t]}</th>
              <td>{GACHA_TYPE_NOTES[t]}</td>
              <td className="num">{pct(tr[t])}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="scout-rates__notes">
        <li>
          10回まとめて引くと、{G.tenMin} 以上が1人は必ず出ます（出なかったときは10人目を {G.tenMin} 以上で引き直します）
        </li>
        {banner.kind === 'limited' && (
          <li>
            このスカウトを{G.pity}回引くと、目玉の選手（{banner.featured ?? 'SSR'}）を1人もらえます
          </li>
        )}
        {banner.international && <li>留学生は、OB駅伝・オンライン駅伝のチームでは1チーム1人までです</li>}
        <li>能力・特殊能力は、レア度とタイプの中でランダムに決まります</li>
      </ul>
    </div>
  );
}
