/**
 * 広告のインターフェース。
 * 実装：見本は MockAdService、ブラウザ版の本番は AdSenseH5AdService（src/platform/web/adsense.ts）、
 * アプリ版は AdMobAdService（src/platform/capacitor/services.ts）。
 *
 * ルール：
 * - 広告はプレイヤーがボタンを押したときだけ出す（canOfferAd が true のときだけボタンを表示）
 * - レース中・イベントの途中では絶対に出さない
 * - 報酬は completed: true（最後まで再生された通知）を受けてから渡す
 */
export type AdPlacement = 'exp_boost' | 'stamina_recover' | 'meet_bonus' | 'ending_bonus';

export interface AdShowResult {
  /** 最後まで再生された */
  completed: boolean;
  /** 途中で閉じた・読み込めなかったなどの理由 */
  reason?: 'closed' | 'unavailable' | 'error';
}

export interface AdService {
  /** その広告を今出せるか（在庫の有無など。回数制限は ads/ledger.ts で見る） */
  isAvailable(placement: AdPlacement): Promise<boolean>;
  /** リワード広告を表示する。プレイヤーのボタン操作からだけ呼ぶ */
  showRewarded(placement: AdPlacement): Promise<AdShowResult>;
}
