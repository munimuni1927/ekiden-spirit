/**
 * スカウトの画面（spec 6-19・ui-design 5-33、route `scout`）。
 * - 上にスカウトpt と券。ガチャの種類（常設＋今ひらいている期間限定）を切りかえる
 * - 引き方：はじめての10連（無料）・1回・10回（9回分の値段で SR 以上1人確定）。常設は広告・券でも1回
 * - 留学生・期間限定は天井（50回で目玉の SSR）。どれにも「提供割合」
 */
import { useState } from 'react';
import { BALANCE } from '../../core/balance';
import { bannerOpen, drawCost, hasPity, RARITY_ORDER, rarityRates, type GachaRunner, type ScoutBanner } from '../../core/gacha/scout';
import { SCOUT_BANNERS } from '../../data';
import { playSe } from '../audio/sound';
import { Button } from '../components/Button';
import { Modal } from '../components/Modal';
import { ScoutRates, ScoutReveal, ScoutRunnerRow } from '../components/gacha/Scout';
import { SxHeader } from '../components/success/Rows';
import { AdBox } from '../components/success/Widgets';
import { useReady } from '../lib/ready';
import { currentParams, navigate } from '../lib/router';
import { showToast, totalPt, useGame, type ScoutDrawVia } from '../store/gameStore';

const G = BALANCE.scout;
const P = G.points;

function untilLabel(b: ScoutBanner): string {
  if (!b.to) return 'いつでも';
  const d = new Date(Date.parse(b.to) - 1 + 9 * 3600_000);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}まで`;
}

/** のこり日数（「あと3日」。最後の日は「今日まで」） */
function daysLeft(b: ScoutBanner, now: number): string {
  if (!b.to) return 'いつでも引ける';
  const d = Math.ceil((Date.parse(b.to) - now) / 86_400_000);
  return d <= 1 ? '今日まで！' : `あと${d}日`;
}

const PCT = (x: number) => `${Math.round(x * 1000) / 10}%`;

export function ScoutScreen() {
  const loaded = useGame((s) => s.loaded);
  const scout = useGame((s) => s.save.scout);
  const tickets = useGame((s) => s.save.gachaTickets ?? 0);
  const cards = useGame((s) => s.save.obCards.length);
  useGame((s) => s.rev);
  const draw = useGame((s) => s.scoutDraw);
  const pity = useGame((s) => s.scoutPity);
  useGame((s) => s.save.adLedger);
  const adRem = useGame((s) => s.adRemaining)('runner_draw');
  const adLeft = adRem.limit - adRem.used;
  useReady(loaded);
  const now = Date.now();
  const banners = SCOUT_BANNERS.filter((b) => bannerOpen(b, now));
  // はじめは期間限定を出す（はじめての10連（無料）が残っていれば常設）
  // URL の banner=<id> で、はじめに出すガチャを選べる（ストアのスクリーンショット用）
  const [pick, setPick] = useState<string | null>(() => currentParams().get('banner'));
  const defaultId = G.firstTenFree && !scout?.firstTen ? banners[0]?.id : (banners.find((b) => b.kind === 'limited')?.id ?? banners[0]?.id);
  const [reveal, setReveal] = useState<GachaRunner[] | null>(null);
  const [last, setLast] = useState<GachaRunner[]>([]);
  const [rates, setRates] = useState(false);
  const [help, setHelp] = useState(false);
  const banner = banners.find((b) => b.id === (pick ?? defaultId)) ?? banners[0];
  // もらった pt ＋ 買った pt
  const pt = useGame((s) => totalPt(s.save));
  const shopOn = useGame((s) => s.shopOn);
  const wild = scout?.wild ?? 0;
  if (!banner) return null;
  const limited = banner.kind === 'limited';
  const withPity = hasPity(banner);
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

  const one = drawCost(banner, 1);
  const ten = drawCost(banner, 10);
  const rr = rarityRates();
  const bannerStyle = { '--scout-c': banner.color ?? 'var(--c-ink)' } as React.CSSProperties;

  return (
    <div className="sx-root mg-root">
      <div className="sx-screen my-screen scout">
        <SxHeader title="スカウト" onBack={() => navigate('modes')} />
        <div className="scout-wallet" aria-label="持っているもの">
          <span className="scout-wallet__pt">
            <i className="scout-coin" aria-hidden="true">
              pt
            </i>
            <span>
              <small>スカウトpt</small>
              <b className="num">{pt.toLocaleString('ja-JP')}</b>
            </span>
          </span>
          <span className="scout-wallet__sub">
            <small>1回券</small>
            <b className="num">
              {tickets}
              <i>枚</i>
            </b>
            {wild > 0 && <small className="scout-wallet__wild">万能券 {wild}枚</small>}
          </span>
          <span className="scout-wallet__sub">
            <small>選手カード</small>
            <b className="num">
              {cards}
              <i>/{G.cardLimit}</i>
            </b>
          </span>
          <button type="button" className="scout-wallet__help" onClick={() => setHelp(true)} aria-label="スカウトpt のもらい方">
            ？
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
                className={`scout-tab ${b.id === banner.id ? 'is-on' : ''}`}
                style={{ '--scout-c': b.color ?? 'var(--c-ink)' } as React.CSSProperties}
                onClick={() => setPick(b.id)}
              >
                <small>{b.kind === 'limited' ? `期間限定・${untilLabel(b)}` : 'いつでも'}</small>
                <span>{b.name}</span>
              </button>
            ))}
          </div>
        )}
        <section className="scout-hero" style={bannerStyle}>
          <div className="scout-hero__band">
            <span className="scout-hero__kind">{limited ? '期間限定' : '常設'}</span>
            <h2 className="scout-hero__name">{banner.name}</h2>
            <span className="scout-hero__left">{daysLeft(banner, now)}</span>
          </div>
          <div className="scout-hero__body">
            <p className="scout-hero__note">{banner.note}</p>
            {banner.featured && (
              <p className="scout-hero__feat">
                <b>目玉</b>
                <span>{banner.featured}</span>
              </p>
            )}
            <button type="button" className="scout-odds" onClick={() => setRates(true)} aria-label="提供割合を見る">
              {[...RARITY_ORDER].reverse().map((r) => (
                <span key={r} className="scout-odds__r">
                  <span className={`rarity rarity--${r}`}>{r}</span>
                  <b className="num">{PCT(rr[r])}</b>
                </span>
              ))}
              <span className="scout-odds__more">提供割合 ›</span>
            </button>
          </div>
        </section>

        {withPity && (
          <section className={`scout-pity ${pityCount >= G.pity ? 'is-full' : ''}`} style={bannerStyle}>
            <div className="scout-pity__head">
              <b>天井</b>
              <span className="num">
                <b>{Math.min(pityCount, G.pity)}</b> / {G.pity}回
              </span>
            </div>
            <i className="scout-pity__bar" aria-hidden="true">
              <i style={{ width: `${Math.min(100, (pityCount / G.pity) * 100)}%` }} />
            </i>
            {pityCount >= G.pity ? (
              <Button variant="primary" onClick={takePity}>
                目玉の選手をもらう！
              </Button>
            ) : (
              <small>あと {G.pity - pityCount} 回引くと、目玉の SSR が必ずもらえます</small>
            )}
          </section>
        )}

        {wild > 0 && (
          <section className="scout-wild">
            <p className="scout-wild__head">
              <b>スカウト万能券</b>
              <span className="num">のこり {wild} 枚</span>
            </p>
            <small>どのスカウトでも1枚で1回引けます（留学生・期間限定も）</small>
            <div className="scout-wild__btns">
              <Button variant="primary" onClick={() => go(1, 'wild')}>
                万能券で1回
              </Button>
              {wild >= 10 && (
                <Button variant="primary" onClick={() => go(10, 'wild')}>
                  万能券で10回
                </Button>
              )}
            </div>
          </section>
        )}

        <section className="scout-buy" style={bannerStyle}>
          {freeTen && (
            <button type="button" className="scout-buy__btn scout-buy__btn--free" onClick={() => go(10, 'free')}>
              <span className="scout-buy__ribbon">はじめての人だけ</span>
              <b>10連スカウト 無料！</b>
              <small>{G.tenMin} 以上が1人は必ず出る</small>
            </button>
          )}
          <button type="button" className="scout-buy__btn" disabled={pt < one} onClick={() => go(1, 'pt')}>
            <b>1回</b>
            <span className="scout-buy__price num">
              <i className="scout-coin" aria-hidden="true">
                pt
              </i>
              {one}
            </span>
            <small>{pt < one ? `あと ${one - pt}pt` : '1人スカウト'}</small>
          </button>
          <button type="button" className="scout-buy__btn scout-buy__btn--ten" disabled={pt < ten} onClick={() => go(10, 'pt')}>
            <span className="scout-buy__ribbon">1回分おトク</span>
            <b>10回</b>
            <span className="scout-buy__price num">
              <i className="scout-coin" aria-hidden="true">
                pt
              </i>
              {ten}
            </span>
            <small>{pt < ten ? `あと ${ten - pt}pt` : `${G.tenMin} 以上1人確定`}</small>
          </button>
          {withPity && (
            <p className="scout-buy__note">
              {banner.name}は1回 {one}pt（{SCOUT_BANNERS[0].name}は {G.cost.normal}pt）。広告・券は{SCOUT_BANNERS[0].name}で使えます
            </p>
          )}
        </section>

        {shopOn && (
          <Button className="scout-shop" onClick={() => navigate('shop', { from: 'scout' })}>
            スカウトpt を買う（ショップ）
          </Button>
        )}

        {banner.kind === 'normal' && (tickets > 0 || adLeft > 0) && (
          <section className="scout-free">
            <h3 className="scout-free__title">ptを使わずに引く</h3>
            {tickets > 0 && <Button onClick={() => go(1, 'ticket')}>券で1回引く（のこり {tickets} 枚）</Button>}
            <AdBox placement="runner_draw" compact ctx={{ inRace: false, inEvent: false }} onReward={() => go(1, 'ad')} />
          </section>
        )}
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
        {cards > 0 && <Button onClick={() => navigate('cards')}>選手カードを見る（{cards}枚）</Button>}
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
