/**
 * ブラウザ版のサービス実装。アプリ版（Capacitor）は src/platform/capacitor に同じ形で作って差し替える。
 */
import type { AdPlacement, AdService, AdShowResult } from '../../core/services/ad';
import { MemoryStorageService, type StorageService } from '../../core/services/storage';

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
 * 開発用のモック広告：何も表示せず、少し待って「最後まで見た」ことにする。
 * フェーズ5で本番の広告 SDK を使う実装に差し替える。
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

export function createWebServices(): { storage: StorageService; ads: AdService } {
  const storage = typeof localStorage !== 'undefined' ? new LocalStorageService() : new MemoryStorageService();
  return { storage, ads: new MockAdService() };
}
