/**
 * スカウトの画面（spec 6-19・ui-design 5-33、route `scout`）。
 * - 上にスカウトpt と券。ガチャの種類（常設＋今ひらいている期間限定）を切りかえる
 * - 引き方：はじめての10連（無料）・1回・10回（9回分の値段で SR 以上1人確定）。常設は広告・券でも1回
 * - 期間限定は天井（50回で目玉の SSR）。どれにも「提供割合」
 */
import { useState } from 'react';
import { BALANCE } from '../../core/balance';
import { bannerOpen, drawCost, type GachaRunner, type ScoutBanner } from '../../core/gacha/scout';
import { SCOUT_BANNERS } from '../../data';
import { playSe } from '../audio/sound';
import { Button } from '../components/Button';
import { Modal } from '../components/Modal';
import { ScoutRates, ScoutReveal, ScoutRunnerRow } from '../components/gacha/Scout';
import { SxHeader } from '../components/success/Rows';
import { AdBox } from '../components/success/Widgets';
import { useReady } from '../lib/ready';
import { navigate } from '../lib/router';
import { showToast, useGame, type ScoutDrawVia } from '../store/gameStore';

const G = BALANCE.scout;
const P = G.points;

function untilLabel(b: ScoutBanner): string {
  if (!b.to) return 'いつでも';
  const d = new Date(Date.parse(b.to) - 1 + 9 * 3600_000);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}まで`;
}

export function ScoutScreen() {
  const loaded = useGame((s) => s.loaded);
  const scout = useGame((s) => s.save.scout);
  const tickets = useGame((s) => s.save.gachaTickets ?? 0);
  const cards = useGame((s) => s.save.obCards.length);
  useGame((s) => s.rev);
  const draw = useGame((s) => s.scoutDraw);
  const pity = useGame((s) => s.scoutPity);
  useReady(loaded);
  const now = Date.now();
  const banners = SCOUT_BANNERS.filter((b) => bannerOpen(b, now));
  // はじめは期間限定を出す（はじめての10連（無料）が残っていれば常設）
  const [pick, setPick] = useState<string | null>(null);
  const defaultId = G.firstTenFree && !scout?.firstTen ? banners[0]?.id : (banners.find((b) => b.kind === 'limited')?.id ?? banners[0]?.id);
  const [reveal, setReveal] = useState<GachaRunner[] | null>(null);
  const [last, setLast] = useState<GachaRunner[]>([]);
  const [rates, setRates] = useState(false);
  const [help, setHelp] = useState(false);
  const banner = banners.find((b) => b.id === (pick ?? defaultId)) ?? banners[0];
  const pt = scout?.pt ?? 0;
  if (!banner) return null;
  const limited = banner.kind === 'limited';
  const freeTen = banner.kind === 'normal' && G.firstTenFree && !scout?.firstTen;
  const pityCount = scout?.pity?.[banner.id] ?? 0;

  const go = (count: 1 | 10, via: ScoutDrawVia) => {
    playSe('tap');
    setPick(banner.id);
    const r = draw(banner.id, count, via);
    if (!r.ok) {
      showToast(r.reason);
      return;
    }
    setLast(r.drawn);
    setReveal(r.drawn);
  };
  const takePity = () => {
    const r = pity(banner.id);
    if (!r.ok) {
      showToast(r.reason);
      return;
    }
    setLast(r.drawn);
    setReveal(r.drawn);
  };

  return (
    <div className="sx-root mg-root">
      <div className="sx-screen my-screen scout">
        <SxHeader title="スカウト" onBack={() => navigate('modes')} sub={<span className="mg-date">選手カード {cards}枚</span>} />
        <div className="scout-wallet" aria-label="持っているもの">
          <span>
            <small>スカウトpt</small>
            <b className="num">{pt.toLocaleString('ja-JP')}</b>
          </span>
          <span>
            <small>1回券</small>
            <b className="num">{tickets}</b>
          </span>
          <button type="button" className="scout-wallet__help" onClick={() => setHelp(true)}>
            ptのもらい方
          </button>
        </div>
        {banners.length > 1 && (
          <div className="scout-tabs" role="tablist" aria-label="スカウトの種類">
            {banners.map((b) => (
              <button
                key={b.id}
                type="button"
                role="tab"
                aria-selected={b.id === banner.id}
                className={`scout-tab ${b.id === banner.id ? 'is-on' : ''} ${b.kind === 'limited' ? 'scout-tab--limited' : ''}`}
                onClick={() => setPick(b.id)}
              >
                {b.kind === 'limited' && <small>期間限定</small>}
                {b.name}
              </button>
            ))}
          </div>
        )}
        <section className={`my-card scout-banner ${limited ? 'scout-banner--limited' : ''}`} style={banner.color ? ({ '--scout-c': banner.color } as React.CSSProperties) : undefined}>
          <h2 className="scout-banner__title">
            <b>{banner.name}</b>
            <small>{limited ? `期間限定・${untilLabel(banner)}` : '常設'}</small>
          </h2>
          <p className="ny-text">{banner.note}</p>
          {limited && (
            <div className="scout-pity">
              <span>
                天井まで あと <b className="num">{Math.max(0, G.pity - pityCount)}</b> 回<small>（目玉：{banner.featured}）</small>
              </span>
              <i className="scout-pity__bar" aria-hidden="true">
                <i style={{ width: `${Math.min(100, (pityCount / G.pity) * 100)}%` }} />
              </i>
              {pityCount >= G.pity && (
                <Button variant="primary" onClick={takePity}>
                  目玉の選手をもらう
                </Button>
              )}
            </div>
          )}
          <div className="scout-buy">
            {freeTen && (
              <Button variant="primary" className="scout-buy__free" onClick={() => go(10, 'free')}>
                はじめての10連 無料！
              </Button>
            )}
            <Button variant={freeTen ? undefined : 'primary'} disabled={pt < drawCost(banner, 1)} onClick={() => go(1, 'pt')}>
              1回 <small className="num">{drawCost(banner, 1)}pt</small>
            </Button>
            <Button variant={freeTen ? undefined : 'primary'} disabled={pt < drawCost(banner, 10)} onClick={() => go(10, 'pt')}>
              10回 <small className="num">{drawCost(banner, 10)}pt</small>
            </Button>
          </div>
          <small className="my-note">
            10回は9回分の値段で、{G.tenMin} 以上が1人は必ず出ます{limited ? `。期間限定は1回 ${G.cost.limited}pt（常設は ${G.cost.normal}pt）` : ''}
          </small>
          {banner.kind === 'normal' && tickets > 0 && <Button onClick={() => go(1, 'ticket')}>券で1回（のこり {tickets} 枚）</Button>}
          {banner.kind === 'normal' && <AdBox placement="runner_draw" compact ctx={{ inRace: false, inEvent: false }} onReward={() => go(1, 'ad')} />}
          <button type="button" className="scout-rates__open" onClick={() => setRates(true)}>
            提供割合
          </button>
        </section>
        {last.length > 0 && (
          <section className="my-card">
            <h2 className="my-card__title">さっき引いた選手</h2>
            <div className="scout-ten__list">
              {last.map((d) => (
                <ScoutRunnerRow key={d.card.id} d={d} onClick={() => setReveal([d])} />
              ))}
            </div>
          </section>
        )}
        {cards > 0 && <Button onClick={() => navigate('cards')}>選手カードを見る</Button>}
        {reveal && <ScoutReveal list={reveal} onClose={() => setReveal(null)} />}
        <Modal open={rates} onClose={() => setRates(false)} title={`提供割合（${banner.name}）`}>
          <ScoutRates banner={banner} />
        </Modal>
        <Modal open={help} onClose={() => setHelp(false)} title="スカウトpt のもらい方">
          <ul className="scout-help">
            <li>ログインボーナス（1日1回）：{P.login.filter((x) => x > 0).join('・')}pt、7日目は1回券</li>
            <li>
              実績を達成：1つ {P.achievement}pt（かくし実績は {P.achievementHidden}pt）
            </li>
            <li>
              育成を終える：評価に応じて {P.successEnd.other}〜{P.successEnd.S}pt
            </li>
            <li>監督モードの1年を終える：{P.managerYear}pt</li>
            <li>
              オンラインで走る：1回 {P.online}pt（1日 {P.onlinePerDay} 回まで）
            </li>
            <li>
              OB駅伝を走る：{P.ob}pt（1日 {P.obPerDay} 回まで）
            </li>
            <li>選手を引退させる（カードを消す）：{G.retireRefund}pt</li>
            <li>常設のスカウトは、動画を見ると1回引けます（1日 {BALANCE.ads.dailyLimit.runner_draw} 回まで）</li>
          </ul>
        </Modal>
      </div>
    </div>
  );
}
