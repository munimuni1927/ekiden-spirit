/**
 * アプリ内課金のインターフェース（spec 6-26）。
 * 実装：iPhone 版は RevenueCatPurchaseService（src/platform/capacitor/purchase.ts）、開発中の見本は MockPurchaseService（src/platform/web/purchase.ts）。
 * サービスが無い（undefined）とき＝ブラウザ版・Android・キーが未設定のときは、お店を出さない。
 *
 * ルール：
 * - 買う・復元は、プレイヤーがボタンを押したときだけ呼ぶ
 * - 値段はストアから受け取った文字（priceText）をそのまま出す。コードには書かない
 * - スカウトpt は「取引 ID」ごとに1回だけ渡す（core/shop/shop.ts）
 */

/** ストアに登録してある商品 */
export interface StoreProduct {
  id: string;
  /** 値段（例「￥480」）。ストアが国に合わせて作った文字 */
  priceText: string;
}

/** 消費型（スカウトpt）の1回の取引 */
export interface StorePurchase {
  /** 取引 ID（同じ買いものを2回渡さないための目印） */
  txId: string;
  productId: string;
  /** 買った日時（ISO） */
  at: string;
}

/** ストアから見た、今の持ちもの */
export interface PurchaseStatus {
  /** 使える買い切りの商品 ID（返金されたものは入らない） */
  owned: string[];
  /** 消費型の取引（このストアの利用者のこれまでのぶん） */
  purchases: StorePurchase[];
}

export type BuyResult =
  | { ok: true; status: PurchaseStatus }
  /** cancelled：やめた、pending：保護者の承認待ちなど、error：失敗 */
  | { ok: false; reason: 'cancelled' | 'pending' | 'error' };

export interface PurchaseService {
  /** 商品と値段。ストアから返ってきたものだけ */
  products(ids: readonly string[]): Promise<StoreProduct[]>;
  /** 商品がとれなかった理由（調べるための短い記号。お店が開けないときに小さく出す）。とれていれば null */
  problem?(): string | null;
  buy(productId: string): Promise<BuyResult>;
  /** 今の持ちもの。電波がないなどで分からないときは null */
  status(): Promise<PurchaseStatus | null>;
  /** 前に買った買い切りの商品を戻す（機種変更・入れ直し）。失敗したら null */
  restore(): Promise<PurchaseStatus | null>;
  /** ストアから変化の知らせ（承認された・返金された）が来たとき */
  onChange(cb: (s: PurchaseStatus) => void): void;
}
