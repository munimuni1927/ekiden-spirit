/**
 * ブラウザ版の本番広告：Google AdSense の「H5 ゲーム向け広告（Ad Placement API）」のリワード広告。
 * https://developers.google.com/ad-placement （adBreak / adConfig）
 *
 * - 広告のコード（adsbygoogle.js）は、この形で作ったときに1回だけ読み込む
 * - 出せる広告があるかは、実際に adBreak を呼ぶまで分からない。無ければ adBreakDone が「viewed 以外」で返るので unavailable にする
 * - 広告ブロックなどでコードが読めないとき、isAvailable は false（画面に広告ボタンを出さない）
 * - プレイヤーが「見る」を押したときだけ呼ぶ（AdBox の確認 → watchAd → showRewarded）
 * - インタースティシャル（type: 'next'）は大会の結果画面を出るときだけ（spec 6-12）。Google 側でも回数をしぼるので、出ないことも多い
 */
import type { AdPlacement, AdService, AdShowResult, InterstitialPlacement } from '../../core/services/ad';

interface PlacementInfo {
  breakStatus?: string;
}
interface RewardBreakOptions {
  type: 'reward';
  name: string;
  beforeAd?(): void;
  afterAd?(): void;
  beforeReward(showAdFn: () => void): void;
  adDismissed(): void;
  adViewed(): void;
  adBreakDone(info: PlacementInfo): void;
}
interface NextBreakOptions {
  type: 'next';
  name: string;
  beforeAd?(): void;
  afterAd?(): void;
  adBreakDone(info: PlacementInfo): void;
}
type AdBreakOptions = RewardBreakOptions | NextBreakOptions;
interface AdConfigOptions {
  preloadAdBreaks?: 'on' | 'auto';
  sound?: 'on' | 'off';
  onReady?(): void;
}
type AdsWindow = Window & {
  adsbygoogle?: unknown[];
  adBreak?(o: AdBreakOptions): void;
  adConfig?(o: AdConfigOptions): void;
};

export interface AdSenseOptions {
  /** ca-pub-XXXXXXXXXXXXXXXX */
  client: string;
  /** テスト用の広告を出す（data-adbreak-test="on"）。開発中・審査前の確認用 */
  test?: boolean;
  /** 広告の前後で呼ぶ（BGM を止める・戻す） */
  onPause?(): void;
  onResume?(): void;
}

/** 準備ができるまで待つ最長の時間（これを過ぎたら「出せない」扱い） */
const READY_TIMEOUT_MS = 6000;
/** インタースティシャルの返事を待つ最長の時間。返事が無くても画面の移動を止めない */
const NEXT_TIMEOUT_MS = 4000;

export class AdSenseH5AdService implements AdService {
  private ready: Promise<boolean>;

  constructor(private readonly opts: AdSenseOptions) {
    this.ready = this.load();
  }

  private load(): Promise<boolean> {
    const w = window as AdsWindow;
    return new Promise<boolean>((resolve) => {
      let done = false;
      const finish = (v: boolean) => {
        if (done) return;
        done = true;
        resolve(v);
      };
      w.adsbygoogle = w.adsbygoogle || [];
      w.adBreak = w.adConfig = (o: AdBreakOptions | AdConfigOptions) => {
        w.adsbygoogle!.push(o);
      };
      const s = document.createElement('script');
      s.async = true;
      s.crossOrigin = 'anonymous';
      s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(this.opts.client)}`;
      s.setAttribute('data-ad-client', this.opts.client);
      if (this.opts.test) s.setAttribute('data-adbreak-test', 'on');
      s.onerror = () => finish(false);
      document.head.appendChild(s);
      w.adConfig!({ preloadAdBreaks: 'on', sound: 'on', onReady: () => finish(true) });
      window.setTimeout(() => finish(false), READY_TIMEOUT_MS);
    });
  }

  async isAvailable(_placement: AdPlacement): Promise<boolean> {
    return this.ready;
  }

  async showInterstitial(placement: InterstitialPlacement): Promise<{ shown: boolean }> {
    if (!(await this.ready)) return { shown: false };
    const w = window as AdsWindow;
    return new Promise<{ shown: boolean }>((resolve) => {
      let started = false;
      let done = false;
      const finish = (shown: boolean) => {
        if (done) return;
        done = true;
        resolve({ shown });
      };
      w.adBreak!({
        type: 'next',
        name: placement,
        beforeAd: () => {
          started = true;
          this.opts.onPause?.();
        },
        afterAd: () => this.opts.onResume?.(),
        adBreakDone: (info) => finish(info?.breakStatus === 'viewed' || info?.breakStatus === 'dismissed'),
      });
      // 広告が始まらないまま返事が来ないときは、出なかったことにして先へ進める
      window.setTimeout(() => {
        if (!started) finish(false);
      }, NEXT_TIMEOUT_MS);
    });
  }

  async showRewarded(placement: AdPlacement): Promise<AdShowResult> {
    if (!(await this.ready)) return { completed: false, reason: 'unavailable' };
    const w = window as AdsWindow;
    return new Promise<AdShowResult>((resolve) => {
      let viewed = false;
      let dismissed = false;
      w.adBreak!({
        type: 'reward',
        name: placement,
        beforeAd: () => this.opts.onPause?.(),
        afterAd: () => this.opts.onResume?.(),
        // プレイヤーは確認の画面で「見る」を押しているので、すぐに出す
        beforeReward: (showAdFn) => showAdFn(),
        adDismissed: () => {
          dismissed = true;
        },
        adViewed: () => {
          viewed = true;
        },
        adBreakDone: (info) => {
          if (viewed) resolve({ completed: true });
          else if (dismissed) resolve({ completed: false, reason: 'closed' });
          else resolve({ completed: false, reason: info?.breakStatus === 'error' ? 'error' : 'unavailable' });
        },
      });
    });
  }
}
