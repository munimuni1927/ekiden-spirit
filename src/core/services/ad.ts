/**
 * 広告のインターフェース。
 * 実装：見本は MockAdService、ブラウザ版の本番は AdSenseH5AdService（src/platform/web/adsense.ts）、
 * アプリ版は AdMobAdService（src/platform/capacitor/services.ts）。
 *
 * ルール：
 * - リワード広告はプレイヤーがボタンを押したときだけ出す（canOfferAd が true のときだけボタンを表示）
 * - インタースティシャル広告（ごほうび無し）は、大会の結果画面を出るときだけ。間隔は ads/interstitial.ts（spec 6-12）
 * - レース中・イベントの途中では絶対に出さない
 * - 報酬は completed: true（最後まで再生された通知）を受けてから渡す
 */
export type AdPlacement = 'exp_boost' | 'stamina_recover' | 'meet_bonus' | 'ending_bonus' | 'profile_draw' | 'runner_draw';

/**
 * インタースティシャル広告を出す場所。
 * main_race_result = 主な大会（箱根の予選会・出雲・全日本・箱根・オンラインの駅伝と個人種目）の結果。間隔のルールなしで毎回出す
 */
export type InterstitialPlacement = 'race_result' | 'main_race_result';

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
  /**
   * インタースティシャル広告を出し、閉じられるまで待つ。出せなかったとき（在庫が無い・準備中）はすぐに shown: false で返る。
   * 無い実装では出さない
   */
  showInterstitial?(placement: InterstitialPlacement): Promise<{ shown: boolean }>;
}
