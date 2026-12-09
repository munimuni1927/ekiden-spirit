/**
 * セーブの保存先のインターフェース。
 * ブラウザ版は localStorage（src/platform/web）、アプリ版は Capacitor の Preferences などに差し替える。
 * アプリ版の保存は非同期なので、最初から Promise で統一している。
 */
export interface StorageService {
  get<T>(key: string): Promise<T | null>;
  set<T>(key: string, value: T): Promise<void>;
  remove(key: string): Promise<void>;
  keys(): Promise<string[]>;
}

/** メモリ上だけに保存する実装（テスト用・保存できない環境の予備） */
export class MemoryStorageService implements StorageService {
  private readonly map = new Map<string, string>();

  async get<T>(key: string): Promise<T | null> {
    const v = this.map.get(key);
    return v === undefined ? null : (JSON.parse(v) as T);
  }

  async set<T>(key: string, value: T): Promise<void> {
    this.map.set(key, JSON.stringify(value));
  }

  async remove(key: string): Promise<void> {
    this.map.delete(key);
  }

  async keys(): Promise<string[]> {
    return [...this.map.keys()];
  }
}
