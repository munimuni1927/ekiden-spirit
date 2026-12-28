/**
 * お店の見本（開発用。npm run dev で URL に ?shop=1 を付けたときだけ）。お金は動かない。
 * 買い切りは、開きなおすまで覚える。
 */
import type { BuyResult, PurchaseService, PurchaseStatus, StoreProduct } from '../../core/services/purchase';

export class MockPurchaseService implements PurchaseService {
  private readonly state: PurchaseStatus = { owned: [], purchases: [] };
  private seq = 0;

  constructor(
    private readonly packs: readonly string[],
    private readonly delayMs = 600,
  ) {}

  private wait(): Promise<void> {
    return new Promise((r) => setTimeout(r, this.delayMs));
  }

  private snapshot(): PurchaseStatus {
    return { owned: [...this.state.owned], purchases: [...this.state.purchases] };
  }

  async products(ids: readonly string[]): Promise<StoreProduct[]> {
    await this.wait();
    return ids.map((id) => ({ id, priceText: '￥見本' }));
  }

  async buy(productId: string): Promise<BuyResult> {
    await this.wait();
    if (this.packs.includes(productId)) {
      if (!this.state.owned.includes(productId)) this.state.owned.push(productId);
    } else {
      this.state.purchases.push({ txId: `mock-${Date.now()}-${this.seq++}`, productId, at: new Date().toISOString() });
    }
    return { ok: true, status: this.snapshot() };
  }

  async status(): Promise<PurchaseStatus> {
    return this.snapshot();
  }

  async restore(): Promise<PurchaseStatus> {
    await this.wait();
    return this.snapshot();
  }

  onChange(): void {
    // 見本では、外から変わることはない
  }
}
