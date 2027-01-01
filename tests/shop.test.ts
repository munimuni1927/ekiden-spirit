import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/core/balance';
import { emptyLedger, toDateKey, watchRewardedAd } from '../src/core/ads/ledger';
import { NO_AD_SERVICE, withoutCooldown } from '../src/core/ads/noads';
import { defaultSave, type SaveData } from '../src/core/save/save';
import { applyBundle, makeBundle } from '../src/core/save/transfer';
import { clearPending, markPending, mergeShop, ownedPacks, paidPt, settlePurchases, spendPt, type ShopSave } from '../src/core/shop/shop';
import { ACHIEVEMENTS, SHOP } from '../src/data';
import { problemOf, RevenueCatPurchaseService, statusOf } from '../src/platform/capacitor/purchase';

const NOW = Date.parse('2027-01-10T03:00:00.000Z');
const PT = SHOP.items.find((x) => x.kind === 'pt')!;
const NOADS = SHOP.items.find((x) => x.kind === 'noads')!;
const at = (min: number) => new Date(NOW + min * 60_000).toISOString();
const tx = (txId: string, min = 0) => ({ txId, productId: PT.id, at: at(min) });

describe('お店（spec 6-26）', () => {
  it('商品の ID は重ならず、pt の商品には量がある。称号は実績の称号と重ならない', () => {
    expect(new Set(SHOP.items.map((x) => x.id)).size).toBe(SHOP.items.length);
    for (const x of SHOP.items) expect(x.kind === 'pt' ? (x.pt ?? 0) > 0 : x.pt === undefined).toBe(true);
    expect(ACHIEVEMENTS.map((a) => a.title)).not.toContain(SHOP.supporterTitle);
  });

  it('買った pt は取引ごとに1回だけ渡す。「買う」を押した印のない取引には渡さない', () => {
    const marked = markPending(undefined, PT.id, NOW);
    const a = settlePurchases(marked, [tx('t1', 1)], SHOP.items, NOW + 60_000);
    expect(a.pt).toBe(PT.pt);
    expect(paidPt(a.shop)).toBe(PT.pt);
    expect(a.shop.pending).toBeUndefined();
    // 同じ取引をもう一度見ても増えない（次の印があっても）
    expect(settlePurchases(markPending(a.shop, PT.id, NOW), [tx('t1', 1)], SHOP.items, NOW).pt).toBe(0);
    // 入れ直した端末：前の取引が見えても、印がないので渡さない
    expect(settlePurchases(undefined, [tx('t1', 1)], SHOP.items, NOW).pt).toBe(0);
    // 印より前の取引は、その印のものではない
    expect(settlePurchases(marked, [tx('old', -60)], SHOP.items, NOW).pt).toBe(0);
  });

  it('買ったあとに落ちても、次に開いたとき渡せる。古い印は7日で消え、やめたら印も消える', () => {
    const marked = markPending(undefined, PT.id, NOW);
    expect(settlePurchases(marked, [], SHOP.items, NOW + 1000).shop.pending).toHaveLength(1);
    expect(settlePurchases(marked, [tx('t1', 30)], SHOP.items, NOW + 3 * 86_400_000).pt).toBe(PT.pt);
    expect(settlePurchases(marked, [], SHOP.items, NOW + 8 * 86_400_000).shop.pending).toBeUndefined();
    expect(clearPending(marked, PT.id).pending).toBeUndefined();
  });

  it('pt は、もらったぶんから先に使う。足りなければ何も減らない', () => {
    const shop: ShopSave = { grants: { t1: 500 }, spent: 0 };
    expect(spendPt(300, shop, 100)).toEqual({ free: 200, shop });
    const r = spendPt(30, shop, 100)!;
    expect(r.free).toBe(0);
    expect(paidPt(r.shop)).toBe(430);
    expect(spendPt(30, shop, 600)).toBeNull();
  });

  it('引き継ぎ：買った pt は両方のぶんが残り、同じコードを読み込みなおしても使った pt は戻らない', () => {
    const before: SaveData = { ...defaultSave(), shop: { grants: { t1: 500 }, spent: 0 } };
    const bundle = makeBundle(before, {}, '');
    const spent: SaveData = { ...before, shop: { grants: { t1: 500, t2: 1600 }, spent: 400 } };
    const r = applyBundle({ save: spent, cardFaces: {} }, bundle, 'replace');
    expect(paidPt(r.save.shop)).toBe(1700);
    expect(mergeShop(undefined, undefined)).toBeUndefined();
  });

  it('ストアの持ちもの：返金されたパックは使えない。entitlement がまだ無いときは買った商品から決める', () => {
    const ent = { [NOADS.id]: 'noads' };
    const info = (all: Record<string, { isActive: boolean }>) =>
      ({
        entitlements: { all, active: {} },
        allPurchasedProductIdentifiers: [NOADS.id, PT.id],
        nonSubscriptionTransactions: [
          { transactionIdentifier: 'n1', productIdentifier: NOADS.id, purchaseDate: '2027-01-10T03:00:00Z' },
          { transactionIdentifier: 'p1', productIdentifier: PT.id, purchaseDate: '2027-01-10T03:00:00Z' },
        ],
      }) as unknown as Parameters<typeof statusOf>[0];
    expect(ownedPacks(statusOf(info({ noads: { isActive: true } }), ent), SHOP.items)).toEqual({ noAds: true, supporter: false });
    expect(ownedPacks(statusOf(info({ noads: { isActive: false } }), ent), SHOP.items).noAds).toBe(false);
    expect(ownedPacks(statusOf(info({}), ent), SHOP.items).noAds).toBe(true);
    expect(statusOf(info({}), ent).purchases).toEqual([{ txId: 'p1', productId: PT.id, at: '2027-01-10T03:00:00.000Z' }]);
  });

  it('商品がとれないときは、空の一覧と理由の記号を返す（1.6 で部品が入らず、理由が分からなかったため）', async () => {
    const s = new RevenueCatPurchaseService({ apiKey: 'x', entitlements: {} });
    expect(s.problem()).toBeNull();
    expect(await s.products([PT.id])).toEqual([]);
    expect(s.problem()).toBeTruthy();
    expect(problemOf({ code: 'UNIMPLEMENTED', message: 'x' })).toBe('UNIMPLEMENTED');
    expect(problemOf(new Error('a'.repeat(99)))).toHaveLength(40);
  });

  it('広告なしパック：動画なしで受け取れるが、1日の回数は同じ', async () => {
    const now = new Date(NOW);
    const ctx = { inRace: false, inEvent: false };
    let ledger = emptyLedger(toDateKey(now));
    const limit = BALANCE.ads.dailyLimit.runner_draw;
    for (let i = 0; i < limit; i++) {
      const r = await watchRewardedAd(NO_AD_SERVICE, 'runner_draw', withoutCooldown(ledger), ctx, now);
      expect(r.ok).toBe(true);
      ledger = r.ledger;
    }
    expect((await watchRewardedAd(NO_AD_SERVICE, 'runner_draw', withoutCooldown(ledger), ctx, now)).ok).toBe(false);
  });
});
