/**
 * ブラウザ版のサービス実装。アプリ版（Capacitor）は src/platform/capacitor に同じ形で作って差し替える。
 */
import type { AdPlacement, AdService, AdShowResult } from '../../core/services/ad';
import { MemoryStorageService, type StorageService } from '../../core/services/storage';
import { AdSenseH5AdService } from './adsense';
import type { ShareService } from '../../core/services/share';
import { WebShareService } from './share';
import type { PurchaseService } from '../../core/services/purchase';
import { MockPurchaseService } from './purchase';

/** localStorage に保存する（使えない環境ではメモリに保存） */
export class LocalStorageService implements StorageService {
  constructor(private readonly prefix = 'ekiden:') {}

  private get ls(): Storage | null {
    try {
      return typeof localStorage !== 'undefined' ? localStorage : null;
    } catch {
      return null;
    }
  }

  async get<T>(key: string): Promise<T | null> {
    const v = this.ls?.getItem(this.prefix + key);
    return v == null ? null : (JSON.parse(v) as T);
  }

  async set<T>(key: string, value: T): Promise<void> {
    this.ls?.setItem(this.prefix + key, JSON.stringify(value));
  }

  async remove(key: string): Promise<void> {
    this.ls?.removeItem(this.prefix + key);
  }

  async keys(): Promise<string[]> {
    const ls = this.ls;
    if (!ls) return [];
    const out: string[] = [];
    for (let i = 0; i < ls.length; i++) {
      const k = ls.key(i);
      if (k?.startsWith(this.prefix)) out.push(k.slice(this.prefix.length));
    }
    return out;
  }
}

/**
 * 見本の広告：何も表示せず、少し待って「最後まで見た」ことにする。
 * 開発中と、AdSense の番号（VITE_ADSENSE_CLIENT）が無い公開版で使う。
 */
export class MockAdService implements AdService {
  constructor(private readonly delayMs = 800) {}

  async isAvailable(_placement: AdPlacement): Promise<boolean> {
    return true;
  }

  async showRewarded(_placement: AdPlacement): Promise<AdShowResult> {
    await new Promise((r) => setTimeout(r, this.delayMs));
    return { completed: true };
  }
}

export interface WebServiceOptions {
  /** AdSense の番号（ca-pub-…）。無ければ見本の広告（MockAdService） */
  adClient?: string;
  /** テスト用の広告を出す */
  adTest?: boolean;
  onAdPause?(): void;
  onAdResume?(): void;
  /** お店の見本を出す（開発用）。買い切りの商品 ID */
  mockShopPacks?: readonly string[];
}

export function createWebServices(opts: WebServiceOptions = {}): { storage: StorageService; ads: AdService; share: ShareService; purchases?: PurchaseService } {
  const storage = typeof localStorage !== 'undefined' ? new LocalStorageService() : new MemoryStorageService();
  const ads =
    opts.adClient && typeof window !== 'undefined' ? new AdSenseH5AdService({ client: opts.adClient, test: opts.adTest, onPause: opts.onAdPause, onResume: opts.onAdResume }) : new MockAdService();
  return { storage, ads, share: new WebShareService(), ...(opts.mockShopPacks ? { purchases: new MockPurchaseService(opts.mockShopPacks) } : {}) };
}
