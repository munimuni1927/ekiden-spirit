/**
 * アプリ版（Capacitor：iPhone・Android）のサービス実装。ブラウザ版（src/platform/web）と同じ形。
 * - セーブ：Capacitor の Preferences（端末のアプリ用の保存場所。WebView の localStorage は OS に消されることがあるため）
 * - 広告：AdMob のリワード広告（@capacitor-community/admob）
 */
import { Preferences } from '@capacitor/preferences';
import type { AdPlacement, AdService, AdShowResult, InterstitialPlacement } from '../../core/services/ad';
import type { StorageService } from '../../core/services/storage';
import type { ShareService } from '../../core/services/share';
import { CapacitorShareService } from './share';
import type { PurchaseService } from '../../core/services/purchase';
import { RevenueCatPurchaseService, type RevenueCatOptions } from './purchase';

/** Preferences に保存する。キーの頭に prefix を付けて、ほかのデータと混ざらないようにする */
export class PreferencesStorageService implements StorageService {
  constructor(private readonly prefix = 'ekiden:') {}

  async get<T>(key: string): Promise<T | null> {
    const { value } = await Preferences.get({ key: this.prefix + key });
    return value == null ? null : (JSON.parse(value) as T);
  }

  async set<T>(key: string, value: T): Promise<void> {
    await Preferences.set({ key: this.prefix + key, value: JSON.stringify(value) });
  }

  async remove(key: string): Promise<void> {
    await Preferences.remove({ key: this.prefix + key });
  }

  async keys(): Promise<string[]> {
    const { keys } = await Preferences.keys();
    return keys.filter((k) => k.startsWith(this.prefix)).map((k) => k.slice(this.prefix.length));
  }
}

/** Google が公開しているテスト用のリワード広告の番号（本物の番号が無いとき・審査前に使う） */
export const ADMOB_TEST_REWARDED = { android: 'ca-app-pub-3940256099942544/5224354917', ios: 'ca-app-pub-3940256099942544/1712485313' } as const;
/** Google が公開しているテスト用のインタースティシャル広告の番号 */
export const ADMOB_TEST_INTERSTITIAL = { android: 'ca-app-pub-3940256099942544/1033173712', ios: 'ca-app-pub-3940256099942544/4411468910' } as const;

export interface AdMobOptions {
  platform: 'android' | 'ios';
  /** リワード広告ユニットの番号（ca-app-pub-…/…）。無ければテスト広告 */
  rewardedId?: string;
  /** インタースティシャル広告ユニットの番号（ca-app-pub-…/…）。無ければテスト広告 */
  interstitialId?: string;
  /** true のあいだはテスト広告（本物の広告を自分で押すと AdMob の規約違反になるため、開発中はかならず true） */
  testing: boolean;
  onPause?(): void;
  onResume?(): void;
}

type AdMobModule = typeof import('@capacitor-community/admob');

/** アプリが前面に来てから追跡の確認を出すまでの待ち（ミリ秒）。すぐ聞くと iOS が画面を出さずに無視することがあるため */
const TRACKING_ASK_DELAY_MS = 600;

/**
 * iPhone の追跡の許可（App Tracking Transparency）を聞く。
 * iOS はアプリが前面で動いている（active）ときしか確認の画面を出さず、起動の直後だと黙って無視して「未定」のまま返すことがある。
 * そこで active になってから少し待って聞き、それでも未定なら、次にアプリが前面に来たときにもう一度聞く。
 * 一度答えたら（許可・拒否・設定でオフ）iOS は二度と画面を出さないので、何もしない。
 */
async function askTrackingWhenActive(AdMob: AdMobModule['AdMob']): Promise<void> {
  try {
    const { App } = await import('@capacitor/app');
    let asking = false;
    const ask = async (): Promise<boolean> => {
      if (asking) return false;
      asking = true;
      try {
        if ((await AdMob.trackingAuthorizationStatus()).status !== 'notDetermined') return true;
        if (!(await App.getState()).isActive) return false;
        await new Promise((r) => setTimeout(r, TRACKING_ASK_DELAY_MS));
        await AdMob.requestTrackingAuthorization();
        return (await AdMob.trackingAuthorizationStatus()).status !== 'notDetermined';
      } catch {
        return true; // 古い iOS など：聞けないので、あきらめる
      } finally {
        asking = false;
      }
    };
    if (await ask()) return;
    const handle = await App.addListener('appStateChange', ({ isActive }) => {
      if (!isActive) return;
      void ask().then((done) => {
        if (done) void handle.remove();
      });
    });
  } catch {
    // App プラグインが使えないときは何もしない
  }
}

/**
 * AdMob のリワード広告。
 * 起動時に初期化と同意の確認（ヨーロッパなどで必要な UMP の同意画面）をして、広告を1本読み込んでおく。
 * 最後まで見て Rewarded が来たときだけ completed: true を返す。
 */
export class AdMobAdService implements AdService {
  private mod: AdMobModule | null = null;
  private ready: Promise<boolean>;
  private loaded = false;
  private loading: Promise<boolean> | null = null;
  private showing = false;
  private interLoaded = false;
  private interLoading: Promise<boolean> | null = null;

  constructor(private readonly opts: AdMobOptions) {
    this.ready = this.init();
  }

  private get adId(): string {
    return this.opts.testing || !this.opts.rewardedId ? ADMOB_TEST_REWARDED[this.opts.platform] : this.opts.rewardedId;
  }

  private get interstitialAdId(): string {
    return this.opts.testing || !this.opts.interstitialId ? ADMOB_TEST_INTERSTITIAL[this.opts.platform] : this.opts.interstitialId;
  }

  private async init(): Promise<boolean> {
    try {
      const mod = await import('@capacitor-community/admob');
      const { AdMob, AdmobConsentStatus } = mod;
      await AdMob.initialize({ initializeForTesting: this.opts.testing });
      // 同意の確認（必要な地域だけ画面が出る）
      try {
        const info = await AdMob.requestConsentInfo();
        if (info.isConsentFormAvailable && info.status === AdmobConsentStatus.REQUIRED) await AdMob.showConsentForm();
      } catch {
        // 同意の確認に失敗しても、広告を読み込めるかは AdMob 側が決める
      }
      // iPhone：追跡の許可（断られても、追跡しない広告が出る）
      if (this.opts.platform === 'ios') await askTrackingWhenActive(AdMob);
      this.mod = mod;
      void this.preload();
      void this.preloadInterstitial();
      return true;
    } catch {
      return false;
    }
  }

  /** 広告を1本読み込んでおく（読み込み済みなら何もしない） */
  private preload(): Promise<boolean> {
    if (!this.mod) return Promise.resolve(false);
    if (this.loaded) return Promise.resolve(true);
    if (this.loading) return this.loading;
    const { AdMob } = this.mod;
    this.loading = AdMob.prepareRewardVideoAd({ adId: this.adId, isTesting: this.opts.testing })
      .then(() => (this.loaded = true))
      .catch(() => false)
      .finally(() => (this.loading = null));
    return this.loading;
  }

  /** インタースティシャル広告を1本読み込んでおく（読み込み済みなら何もしない） */
  private preloadInterstitial(): Promise<boolean> {
    if (!this.mod) return Promise.resolve(false);
    if (this.interLoaded) return Promise.resolve(true);
    if (this.interLoading) return this.interLoading;
    const { AdMob } = this.mod;
    this.interLoading = AdMob.prepareInterstitial({ adId: this.interstitialAdId, isTesting: this.opts.testing })
      .then(() => (this.interLoaded = true))
      .catch(() => false)
      .finally(() => (this.interLoading = null));
    return this.interLoading;
  }

  /**
   * インタースティシャル広告。読み込み済みのときだけ出し、閉じられるまで待つ。
   * 読み込めていなければ待たずに shown: false で返し、次のために読み込みを始める（結果画面からの移動を止めないため）
   */
  async showInterstitial(_placement: InterstitialPlacement): Promise<{ shown: boolean }> {
    if (this.showing || !this.mod || !this.interLoaded) {
      void this.preloadInterstitial();
      return { shown: false };
    }
    const { AdMob, InterstitialAdPluginEvents } = this.mod;
    this.showing = true;
    this.interLoaded = false;
    this.opts.onPause?.();
    const handles: { remove(): Promise<void> }[] = [];
    try {
      let finish: (shown: boolean) => void = () => undefined;
      const closed = new Promise<boolean>((resolve) => (finish = resolve));
      handles.push(await AdMob.addListener(InterstitialAdPluginEvents.Dismissed, () => finish(true)));
      handles.push(await AdMob.addListener(InterstitialAdPluginEvents.FailedToShow, () => finish(false)));
      AdMob.showInterstitial().catch(() => finish(false));
      return { shown: await closed };
    } catch {
      return { shown: false };
    } finally {
      for (const h of handles) void h.remove();
      this.showing = false;
      this.opts.onResume?.();
      void this.preloadInterstitial();
    }
  }

  async isAvailable(_placement: AdPlacement): Promise<boolean> {
    return this.ready;
  }

  async showRewarded(_placement: AdPlacement): Promise<AdShowResult> {
    if (this.showing) return { completed: false, reason: 'unavailable' };
    if (!(await this.ready) || !this.mod) return { completed: false, reason: 'unavailable' };
    if (!(await this.preload())) return { completed: false, reason: 'unavailable' };
    const { AdMob, RewardAdPluginEvents } = this.mod;
    this.showing = true;
    this.opts.onPause?.();
    let rewarded = false;
    const handles = [
      await AdMob.addListener(RewardAdPluginEvents.Rewarded, () => {
        rewarded = true;
      }),
    ];
    try {
      let finish: (r: AdShowResult) => void = () => undefined;
      const closed = new Promise<AdShowResult>((resolve) => (finish = resolve));
      handles.push(await AdMob.addListener(RewardAdPluginEvents.Dismissed, () => finish(rewarded ? { completed: true } : { completed: false, reason: 'closed' })));
      handles.push(await AdMob.addListener(RewardAdPluginEvents.FailedToShow, () => finish({ completed: false, reason: 'error' })));
      this.loaded = false;
      // 出せなかったときは Dismissed が来ないので、ここで終える
      AdMob.showRewardVideoAd().catch(() => finish({ completed: false, reason: 'error' }));
      return await closed;
    } catch {
      return { completed: false, reason: 'error' };
    } finally {
      for (const h of handles) void h.remove();
      this.showing = false;
      this.opts.onResume?.();
      void this.preload();
    }
  }
}

/** shop：RevenueCat の設定。無ければ（キーが未設定・Android）お店を出さない */
export function createCapacitorServices(opts: AdMobOptions, shop?: RevenueCatOptions): { storage: StorageService; ads: AdService; share: ShareService; purchases?: PurchaseService } {
  return { storage: new PreferencesStorageService(), ads: new AdMobAdService(opts), share: new CapacitorShareService(), ...(shop ? { purchases: new RevenueCatPurchaseService(shop) } : {}) };
}
