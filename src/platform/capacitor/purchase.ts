/**
 * iPhone 版のアプリ内課金（RevenueCat。spec 6-26）。App Store の買いものを RevenueCat のプラグインで扱う。
 * - 利用者の ID は RevenueCat が作る匿名の ID のまま（名前・メールアドレス・オンラインの ID は渡さない）
 * - 使うときにだけプラグインを読み込む
 */
import type { CustomerInfo, PurchasesStoreProduct } from '@revenuecat/purchases-capacitor';
import type { BuyResult, PurchaseService, PurchaseStatus, StoreProduct } from '../../core/services/purchase';

type RcModule = typeof import('@revenuecat/purchases-capacitor');

/** 買い切りの商品と、RevenueCat の entitlement（権利）の名前 */
export interface RevenueCatOptions {
  /** RevenueCat の公開キー（appl_…）。アプリに入れてよい値 */
  apiKey: string;
  /** 商品 ID → entitlement の ID */
  entitlements: Record<string, string>;
}

/**
 * 今の持ちものに直す。買い切りは entitlement を見る（返金されると外れる）。
 * RevenueCat の画面で entitlement をまだ作っていないときは、買った商品の一覧から決める（買ったのに使えない、を防ぐ）
 */
export function statusOf(info: Pick<CustomerInfo, 'entitlements' | 'allPurchasedProductIdentifiers' | 'nonSubscriptionTransactions'>, entitlements: Record<string, string>): PurchaseStatus {
  const owned = Object.entries(entitlements)
    .filter(([productId, ent]) => {
      const e = info.entitlements.all[ent];
      return e ? e.isActive : info.allPurchasedProductIdentifiers.includes(productId);
    })
    .map(([productId]) => productId);
  const purchases = info.nonSubscriptionTransactions
    .filter((t) => !(t.productIdentifier in entitlements))
    .map((t) => ({ txId: t.transactionIdentifier, productId: t.productIdentifier, at: new Date(t.purchaseDate).toISOString() }));
  return { owned, purchases };
}

/** 失敗の理由を短い記号に。UNIMPLEMENTED はアプリに課金の部品が入っていない（npm run check:ios で確かめる） */
export function problemOf(e: unknown): string {
  const code = (e as { code?: unknown } | null)?.code;
  if (typeof code === 'string' || typeof code === 'number') return String(code).slice(0, 40);
  return (e instanceof Error ? e.message : String(e)).slice(0, 40) || 'ERROR';
}

export class RevenueCatPurchaseService implements PurchaseService {
  private ready: Promise<RcModule> | null = null;
  private store = new Map<string, PurchasesStoreProduct>();
  private listeners: ((s: PurchaseStatus) => void)[] = [];
  private lastProblem: string | null = null;

  constructor(private readonly opts: RevenueCatOptions) {}

  private rc(): Promise<RcModule> {
    this.ready ??= (async () => {
      const m = await import('@revenuecat/purchases-capacitor');
      await m.Purchases.configure({ apiKey: this.opts.apiKey });
      await m.Purchases.addCustomerInfoUpdateListener((info) => {
        const s = statusOf(info, this.opts.entitlements);
        for (const cb of this.listeners) cb(s);
      });
      return m;
    })().catch((e) => {
      // 次に使うときに、もう一度ためす
      this.ready = null;
      throw e;
    });
    return this.ready;
  }

  async products(ids: readonly string[]): Promise<StoreProduct[]> {
    try {
      const { Purchases, PRODUCT_CATEGORY } = await this.rc();
      const { products } = await Purchases.getProducts({ productIdentifiers: [...ids], type: PRODUCT_CATEGORY.NON_SUBSCRIPTION });
      for (const p of products) this.store.set(p.identifier, p);
      // ストアとはつながったのに、商品が1つも無い
      this.lastProblem = products.length > 0 ? null : 'NO_PRODUCTS';
      return products.map((p) => ({ id: p.identifier, priceText: p.priceString }));
    } catch (e) {
      this.lastProblem = problemOf(e);
      return [];
    }
  }

  problem(): string | null {
    return this.lastProblem;
  }

  async buy(productId: string): Promise<BuyResult> {
    try {
      const { Purchases } = await this.rc();
      if (!this.store.has(productId)) await this.products([productId]);
      const product = this.store.get(productId);
      if (!product) return { ok: false, reason: 'error' };
      const { customerInfo } = await Purchases.purchaseStoreProduct({ product });
      return { ok: true, status: statusOf(customerInfo, this.opts.entitlements) };
    } catch (e) {
      const { PURCHASES_ERROR_CODE } = await import('@revenuecat/purchases-capacitor');
      const err = e as { code?: string; userCancelled?: boolean | null; data?: { userCancelled?: boolean } };
      if (err.userCancelled || err.data?.userCancelled || err.code === PURCHASES_ERROR_CODE.PURCHASE_CANCELLED_ERROR) return { ok: false, reason: 'cancelled' };
      if (err.code === PURCHASES_ERROR_CODE.PAYMENT_PENDING_ERROR) return { ok: false, reason: 'pending' };
      return { ok: false, reason: 'error' };
    }
  }

  async status(): Promise<PurchaseStatus | null> {
    try {
      const { Purchases } = await this.rc();
      return statusOf((await Purchases.getCustomerInfo()).customerInfo, this.opts.entitlements);
    } catch {
      return null;
    }
  }

  async restore(): Promise<PurchaseStatus | null> {
    try {
      const { Purchases } = await this.rc();
      return statusOf((await Purchases.restorePurchases()).customerInfo, this.opts.entitlements);
    } catch {
      return null;
    }
  }

  onChange(cb: (s: PurchaseStatus) => void): void {
    this.listeners.push(cb);
  }
}
