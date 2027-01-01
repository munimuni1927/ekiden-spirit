/**
 * ショップ（アプリ内課金。spec 6-26・ui-design 5-39、route `shop`）。iPhone 版だけ。
 * - 買い切りのパック（広告なし・応援）と、スカウトpt。値段はストアから受け取った文字をそのまま出す
 * - 「買ったパックを復元」（機種変更・入れ直し）
 * - 応援パックを持っていれば、称号と金のふちの切りかえ
 */
import { useEffect, useState } from 'react';
import { normalizeAchievements } from '../../core/achievements/achievements';
import { paidPt, SUPPORTER_TITLE_ID, type ShopItem } from '../../core/shop/shop';
import { SHOP } from '../../data';
import { Button } from '../components/Button';
import { IconExternal } from '../components/Icons';
import { SxHeader } from '../components/success/Rows';
import { Tabs } from '../components/Tabs';
import { useReady } from '../lib/ready';
import { currentParams, navigate } from '../lib/router';
import { services, showToast, totalPt, useGame } from '../store/gameStore';

const PACKS = SHOP.items.filter((x) => x.kind !== 'pt');
const PTS = SHOP.items.filter((x) => x.kind === 'pt');

export function ShopScreen() {
  const loaded = useGame((s) => s.loaded);
  const save = useGame((s) => s.save);
  const shopOn = useGame((s) => s.shopOn);
  const packs = useGame((s) => s.packs);
  const products = useGame((s) => s.storeProducts);
  const goldFrame = useGame((s) => s.ui.goldFrame);
  const { loadShop, buyItem, restoreShop, setUi, setTitle } = useGame.getState();
  /** 買っている商品の ID（restore = 復元中） */
  const [busy, setBusy] = useState<string | null>(null);
  useReady(loaded);
  useEffect(() => {
    if (shopOn) void loadShop();
  }, [shopOn, loadShop]);

  const from = currentParams().get('from');
  const back = () => navigate(from === 'scout' ? 'scout' : from === 'settings' ? 'settings' : 'modes');
  const priceOf = (id: string) => products?.find((p) => p.id === id)?.priceText;
  const owned = (x: ShopItem) => (x.kind === 'noads' ? packs.noAds : x.kind === 'supporter' ? packs.supporter : false);
  const run = async (key: string, f: () => Promise<void>) => {
    setBusy(key);
    await f();
    setBusy(null);
  };
  const buyButton = (x: ShopItem) => {
    const price = priceOf(x.id);
    return (
      <Button variant="primary" className="shop-buy" loading={busy === x.id} disabled={!price || busy !== null} onClick={() => void run(x.id, () => buyItem(x.id))}>
        {price ?? (products ? '準備中' : '…')}
      </Button>
    );
  };
  const paid = paidPt(save.shop);
  const wearing = normalizeAchievements(save.achievements).title === SUPPORTER_TITLE_ID;

  return (
    <div className="sx-root mg-root">
      <div className="sx-screen my-screen shop">
        <SxHeader title="ショップ" onBack={back} />
        {!shopOn ? (
          <section className="my-card">
            <p className="my-line">ショップは iPhone のアプリ版だけで開いています</p>
          </section>
        ) : (
          <>
            {products && products.length === 0 && (
              <section className="my-card">
                <p className="my-line">いまショップを開けません。通信のよいところで、もう一度ためしてください</p>
                {services.purchases?.problem?.() && <p className="mg-note">お問い合わせのときは、この記号を伝えてください：{services.purchases.problem()}</p>}
                <Button onClick={() => void run('load', loadShop)} loading={busy === 'load'}>
                  読み込みなおす
                </Button>
              </section>
            )}
            <section className="my-card">
              <h2 className="my-card__title">
                パック<small>買い切り（1回だけ）</small>
              </h2>
              {PACKS.map((x) => (
                <div key={x.id} className={`shop-pack shop-pack--${x.kind}`}>
                  <div className="shop-pack__head">
                    <b>{x.name}</b>
                    {owned(x) ? <span className="shop-pack__own">購入ずみ</span> : buyButton(x)}
                  </div>
                  <p className="shop-pack__text">{x.text}</p>
                  {x.kind === 'supporter' && packs.supporter && (
                    <div className="shop-pack__set">
                      <span>カードの金のふち</span>
                      <Tabs<'on' | 'off'>
                        label="カードの金のふち"
                        options={[
                          { id: 'on', label: 'オン' },
                          { id: 'off', label: 'オフ' },
                        ]}
                        value={goldFrame ? 'on' : 'off'}
                        onChange={(v) => void setUi({ goldFrame: v === 'on' })}
                      />
                      <span>称号「{SHOP.supporterTitle}」</span>
                      <Button
                        className="btn--small"
                        onClick={() => {
                          setTitle(wearing ? undefined : SUPPORTER_TITLE_ID);
                          showToast(wearing ? '称号を外しました' : `称号「${SHOP.supporterTitle}」をつけました`);
                        }}
                      >
                        {wearing ? '外す' : 'つける'}
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </section>

            <section className="my-card">
              <h2 className="my-card__title">
                スカウトpt<small>いま {totalPt(save).toLocaleString('ja-JP')}pt</small>
              </h2>
              <ul className="shop-pts">
                {PTS.map((x) => (
                  <li key={x.id}>
                    <span className="shop-pts__name">
                      <i className="scout-coin" aria-hidden="true">
                        pt
                      </i>
                      <b className="num">{x.pt!.toLocaleString('ja-JP')}</b>
                    </span>
                    {buyButton(x)}
                  </li>
                ))}
              </ul>
              <ul className="shop-notes">
                <li>スカウト（選手ガチャ）に使えます。何が出るかの割合は、スカウトの画面の「提供割合」で見られます</li>
                <li>
                  買った pt の残り：<b className="num">{paid.toLocaleString('ja-JP')}pt</b>（期限なし。もらった pt から先に使います）
                </li>
                <li>pt はこの端末のセーブに入ります。アプリを消すと戻せないので、機種変更の前に設定の「引き継ぎ」をしてください</li>
              </ul>
            </section>

            <section className="my-card">
              <h2 className="my-card__title">買いもののこと</h2>
              <ul className="shop-notes">
                <li>代金は App Store（Apple ID）で払います。18歳未満の人は、保護者の人といっしょに決めてください</li>
                <li>機種変更・入れ直しをしたときは、下のボタンでパックが戻ります（お金はかかりません）</li>
              </ul>
              <Button loading={busy === 'restore'} disabled={busy !== null} onClick={() => void run('restore', restoreShop)}>
                買ったパックを復元
              </Button>
              <a className="link-row" href="./tokushoho.html" target="_blank" rel="noopener">
                <span>特定商取引法にもとづく表記</span>
                <IconExternal size={20} />
              </a>
              <a className="link-row" href="./terms.html" target="_blank" rel="noopener">
                <span>利用規約</span>
                <IconExternal size={20} />
              </a>
              <a className="link-row" href="./privacy.html" target="_blank" rel="noopener">
                <span>プライバシーポリシー</span>
                <IconExternal size={20} />
              </a>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
