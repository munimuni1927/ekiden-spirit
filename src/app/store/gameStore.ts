/**
 * 画面の状態（Zustand）。ゲームのロジックは core を呼ぶだけで、ここには書かない。
 * セーブは SaveRepository（StorageService 経由）で扱い、localStorage を直接触らない。
 */
import { create } from 'zustand';
import { pauseSoundForAd, setSoundPrefs, type Volume } from '../audio/sound';
import { BALANCE } from '../../core/balance';
import { canOfferAd, normalizeLedger, toDateKey, watchRewardedAd, type AdContext, type WatchOutcome } from '../../core/ads/ledger';
import type { RaceChoice } from '../../core/race/session';
import { defaultSave, SAVE_KEY, SaveRepository, type ObCard, type OnlineSave, type EventSave, type ProfileGachaSave, type SaveData } from '../../core/save/save';
import { applyBundle, makeBundle, type TransferBundle, type TransferMode } from '../../core/save/transfer';
import { encodeTransfer } from '../lib/transferCode';
import type { AdPlacement, InterstitialPlacement } from '../../core/services/ad';
import { canShowInterstitial, newInterstitialClock, recordInterstitial, recordRewardedForInterstitial } from '../../core/ads/interstitial';
import { SuccessGame, type RaceOutcome } from '../../core/success/game';
import { ManagerGame } from '../../core/manager/game';
import type { ManagerRaceResult } from '../../core/types/manager';
import { MANAGER_DATA } from '../../data/manager';
import type { SuccessState } from '../../core/types/success';
import { SUCCESS_DATA } from '../../data/success';
import { Capacitor } from '@capacitor/core';
import { createWebServices } from '../../platform/web/services';
import { createCapacitorServices } from '../../platform/capacitor/services';
import type { BackgroundId } from '../../core/types/success';
import type { GuideId } from '../lib/guides';
import type { GrowthType } from '../../core/types/runner';
import { applyAchEvent, applySnapshot, evaluateAchievements, normalizeAchievements, titleText, type AchEvent, type AchievementDef, type AchSnapshot } from '../../core/achievements/achievements';
import { scoreRank } from '../../core/success/game';
import { ACHIEVEMENTS, SPECIALS_MAP } from '../../data';
import { cardToEvents } from '../lib/achBackfill';
import { bannerOpen, drawCost, drawPityRunner, drawScout, isGachaCard, type GachaRunner, type ScoutData } from '../../core/gacha/scout';
import { claimLogin, endUnpaid, loginBonusToday, markEndPaid, normalizeScout, payAchievements, payPlay, payRetire, type LoginBonus, type PlayReward } from '../../core/gacha/points';
import { INTL_NAMES, NAMES, SCOUT_BANNERS, SPECIALS, UNIVERSITIES } from '../../data';
import type { ScoutSave } from '../../core/save/save';
import type { PurchaseStatus, StoreProduct } from '../../core/services/purchase';
import { clearPending, markPending, NO_PACKS, ownedPacks, paidPt, settlePurchases, spendPt, SUPPORTER_TITLE_ID, type OwnedPacks } from '../../core/shop/shop';
import { NO_AD_SERVICE, withoutCooldown } from '../../core/ads/noads';
import { SHOP } from '../../data';

/** スカウトに使うデータ（「◯◯大OB」は架空の大学から） */
const SCOUT_DATA: ScoutData = { names: NAMES, intlNames: INTL_NAMES, specials: SPECIALS, universityIds: UNIVERSITIES.map((u) => u.id) };

/** セーブのスカウトの記録（無ければ作る） */
function scoutOf(save: SaveData): ScoutSave {
  return normalizeScout(save.scout, `s${Date.now().toString(36)}`);
}

/** 実績の出来事から、遊んだときのスカウトpt を決める */
function playRewardsOf(events: AchEvent[]): PlayReward[] {
  const out: PlayReward[] = [];
  for (const e of events) {
    if (e.kind === 'success_end') out.push({ kind: 'success_end', rank: e.rank });
    else if (e.kind === 'online') out.push({ kind: 'online' });
    else if (e.kind === 'race' && e.mode === 'ob') out.push({ kind: 'ob' });
  }
  return out;
}

/** wild = スカウト万能券（どのスカウトでも。1回1枚、10回は10枚） */
export type ScoutDrawVia = 'pt' | 'ad' | 'ticket' | 'free' | 'wild';
export type ScoutDrawResult = { ok: true; drawn: GachaRunner[] } | { ok: false; reason: string };

/**
 * 広告：番号は .env の VITE_ADSENSE_CLIENT。公開版で VITE_ADSENSE_LIVE=1（.env.production）なら AdSense、それ以外は見本の広告。
 * URL に adtest=1 を付けると AdSense のテスト広告（審査前の確認用）
 */
const AD_CLIENT = (import.meta.env.VITE_ADSENSE_CLIENT as string | undefined)?.trim() || undefined;
const AD_TEST = typeof location !== 'undefined' && /[?&]adtest=1/.test(location.href);
/** AdSense の審査が通ったら .env.production の VITE_ADSENSE_LIVE を 1 にする。それまでは見本の広告（ごほうびが出ない時期を作らない） */
const AD_LIVE = import.meta.env.VITE_ADSENSE_LIVE === '1';
/**
 * アプリ版（iPhone・Android）では AdMob と端末の保存場所を使う。
 * 広告の番号は .env の VITE_ADMOB_REWARDED_ANDROID / _IOS（インタースティシャルは VITE_ADMOB_INTERSTITIAL_ANDROID / _IOS）、本物の広告は .env.production の VITE_ADMOB_LIVE=1（それまではテスト広告）
 */
const NATIVE = Capacitor.isNativePlatform();
/**
 * お店（アプリ内課金。spec 6-26）：iPhone 版で、.env の VITE_REVENUECAT_IOS（RevenueCat の公開キー）があるときだけ。
 * 開発中は URL に shop=1 を付けると、お金の動かない見本のお店が出る
 */
const RC_KEY = NATIVE && Capacitor.getPlatform() === 'ios' ? (import.meta.env.VITE_REVENUECAT_IOS as string | undefined)?.trim() || undefined : undefined;
const MOCK_SHOP = import.meta.env.DEV && typeof location !== 'undefined' && /[?&]shop=1/.test(location.href);
/** 買い切りの商品と、RevenueCat の entitlement の ID */
const SHOP_ENTITLEMENTS: Record<string, string> = Object.fromEntries(SHOP.items.filter((x) => x.kind !== 'pt').map((x) => [x.id, x.kind]));
export const services = NATIVE
  ? createCapacitorServices(
      {
        platform: Capacitor.getPlatform() === 'ios' ? 'ios' : 'android',
        rewardedId: ((Capacitor.getPlatform() === 'ios' ? import.meta.env.VITE_ADMOB_REWARDED_IOS : import.meta.env.VITE_ADMOB_REWARDED_ANDROID) as string | undefined)?.trim() || undefined,
        interstitialId:
          ((Capacitor.getPlatform() === 'ios' ? import.meta.env.VITE_ADMOB_INTERSTITIAL_IOS : import.meta.env.VITE_ADMOB_INTERSTITIAL_ANDROID) as string | undefined)?.trim() || undefined,
        testing: !(import.meta.env.PROD && import.meta.env.VITE_ADMOB_LIVE === '1'),
        onPause: () => pauseSoundForAd(true),
        onResume: () => pauseSoundForAd(false),
      },
      RC_KEY ? { apiKey: RC_KEY, entitlements: SHOP_ENTITLEMENTS } : undefined,
    )
  : createWebServices({
      adClient: (import.meta.env.PROD && AD_LIVE) || AD_TEST ? AD_CLIENT : undefined,
      adTest: AD_TEST,
      onAdPause: () => pauseSoundForAd(true),
      onAdResume: () => pauseSoundForAd(false),
      mockShopPacks: MOCK_SHOP ? Object.keys(SHOP_ENTITLEMENTS) : undefined,
    });
const saveRepo = new SaveRepository(services.storage);
/** インタースティシャル広告の間隔を数える時計（セーブには残さない。開くたびに数えなおす） */
let interClock = newInterstitialClock(Date.now());
/** 最後にセーブした時刻（セーブデータ本体には持たないので、別のキーで保存する） */
const LAST_SAVED_KEY = 'ekiden-game/last-saved-at';
/** 見た目の設定（文字の速さなど。セーブデータの形は変えないので別のキーで保存する） */
const UI_KEY = 'ekiden-game/ui-settings';
/** 選手カードの顔の部品を決めるシード（ObCard の形は core にあるので、顔だけ別のキーで持つ） */
const FACES_KEY = 'ekiden-game/card-faces';
/** 持っている買い切りの商品（電波がないときのための控え。ストアに聞けたら書きかえる。引き継ぎコードには入れない） */
const PACKS_KEY = 'ekiden-game/packs';

export interface Toast {
  id: number;
  message: string;
  /** ach：実績の達成（画面の上に、メダルつきで出す。下のボタンを隠さないように） */
  kind?: 'ach';
}

export type TextSpeed = 'slow' | 'normal' | 'fast' | 'instant';
export interface UiSettings {
  textSpeed: TextSpeed;
  /** 演出を短くする（跳ねる数字の止まる時間を半分・メンバー発表のためを省く） */
  fastFx: boolean;
  /** 効果音・BGM・音量（端末ごと。4-10） */
  soundSe: boolean;
  soundBgm: boolean;
  soundVolume: Volume;
  /** 見終わった「はじめての説明」（4-11）。端末ごと */
  guidesSeen: GuideId[];
  /** 「今後表示しない」を選んだ更新内容のお知らせの id（spec 6-21）。端末ごと。お知らせの id が変わるとまた出る */
  newsHidden?: string;
  /** 応援パックの金のふちを、選手カードに付ける */
  goldFrame: boolean;
}
export const DEFAULT_UI: UiSettings = { textSpeed: 'normal', fastFx: false, soundSe: true, soundBgm: true, soundVolume: 'mid', guidesSeen: [], goldFrame: true };
/** テキスト 1 文字あたりの ms（ふつう = --dur-type と同じ 28ms） */
export const TEXT_MS: Record<TextSpeed, number> = { slow: 45, normal: 28, fast: 12, instant: 0 };

/** 育成モードの大会を観戦・結果画面で開いているときの目印 */
export interface SuccessRaceLink {
  choice: RaceChoice;
  season: number;
  seed: string;
  key: string;
  /** 観戦が終わって finishTeamRace を呼んだあとの結果 */
  outcome?: RaceOutcome;
}

/** 監督モードの大会を観戦・結果画面で開いているときの目印 */
export interface ManagerRaceLink {
  choice: RaceChoice;
  season: number;
  seed: string;
  key: string;
  /** 結果画面で finishRace を呼んだあとの結果 */
  result?: ManagerRaceResult;
}

interface GameState {
  save: SaveData;
  loaded: boolean;
  /** 更新内容のお知らせを、このアプリを開いているあいだに閉じた（spec 6-21。閉じるまではログインボーナスを出さない） */
  newsClosed: boolean;
  closeNews(hide: boolean, id: string): void;
  hasSave: boolean;
  lastSavedAt: string | null;
  toast: Toast | null;
  ui: UiSettings;
  /** 広告を出せる（広告のコードが読めた）。false なら広告のボタンを出さない */
  adsReady: boolean;
  /** お店を出す（iPhone 版で、キーが設定してあるとき） */
  shopOn: boolean;
  /** 持っている買い切りの商品 */
  packs: OwnedPacks;
  /** ストアの商品と値段（まだ読んでいなければ null） */
  storeProducts: StoreProduct[] | null;
  loadShop(): Promise<void>;
  /** 商品を買う。結果はお知らせ（トースト）で出す */
  buyItem(id: string): Promise<void>;
  /** 前に買った買い切りの商品を戻す */
  restoreShop(): Promise<void>;
  /** カード ID → 顔のシード */
  cardFaces: Record<string, string>;
  /** 育成中のゲーム本体（SuccessGame は state を直接書きかえるので、rev で再描画する） */
  game: SuccessGame | null;
  rev: number;
  successRace: SuccessRaceLink | null;
  /** 監督モードのゲーム本体 */
  manager: ManagerGame | null;
  managerRace: ManagerRaceLink | null;
  load(): Promise<void>;
  setRaceSpeed(speed: 1 | 4 | 16): Promise<void>;
  saveNow(): Promise<void>;
  clearData(): Promise<void>;
  showToast(message: string, kind?: Toast['kind']): void;
  setUi(patch: Partial<UiSettings>): Promise<void>;
  /** 新しく育成を始める */
  newGame(opts: { universityId: string; seed: string; playerName: string; faceSeed?: string; background?: BackgroundId; growth?: GrowthType }): SuccessGame;
  /** 保存してある育成を続ける。なければ false */
  resumeGame(): boolean;
  /** URL などで作ったゲームを差し込む（保存はしない） */
  adoptGame(game: SuccessGame): void;
  /** 画面を再描画し、育成の途中経過を自動セーブする */
  commit(): void;
  /** 引き継ぎコードを作る（セーブ全体と選手カードの顔） */
  exportTransfer(): Promise<string>;
  /** 引き継ぎの包みを読み込む。足したカードの枚数を返す */
  importTransfer(bundle: TransferBundle, mode: TransferMode): Promise<number>;
  /** 育成を終えて選手カードを保存し、途中データを消す */
  finishGame(): ObCard | null;
  /** 選手カードを消す（引退）。もどったスカウトpt を返す（前に引退させたことのあるカードは 0） */
  deleteCard(id: string): Promise<number>;
  setSuccessRace(link: SuccessRaceLink | null): void;
  /** 監督モードを新しく始める */
  newManager(opts: { universityId: string; seed: string; years: number | null }): ManagerGame;
  /** 保存してある監督モードを続ける。なければ false */
  resumeManager(): boolean;
  /** 監督モードを再描画して自動セーブ */
  commitManager(): void;
  /** 監督モードのデータを消す */
  clearManager(): void;
  setManagerRace(link: ManagerRaceLink | null): void;
  /** OB駅伝の観戦中の大会（結果画面で戦績に残すため） */
  obRaceKey: string | null;
  /** OB駅伝のお試し（見本のチーム）のときは戦績に残さない */
  obTrial: boolean;
  setObRaceKey(key: string | null, trial?: boolean): void;
  /** OB駅伝の結果を戦績に残す（同じ大会は1回だけ） */
  recordObResult(key: string, rank: number, timeS: number): void;
  /** オンライン駅伝の身分・登録したチームを保存する（無しなら消す） */
  setOnline(next: OnlineSave | undefined): void;
  /** 自分で決めたチーム名（マイページ）。空なら消す */
  setTeamName(name: string | undefined): void;
  /** 経歴ガチャの途中経過を保存する（undefined で消す） */
  setProfileGacha(g: ProfileGachaSave | undefined): void;
  /** 経歴ガチャの券を増やす（お年玉・順位予想のごほうび） */
  addGachaTickets(n: number): void;
  /** スカウト万能券を増やす（順位予想のごほうび） */
  addWildTickets(n: number): void;
  /** 経歴ガチャの券を1枚使う。券が無ければ false */
  spendGachaTicket(): boolean;
  /** 期間限定のイベントの記録を書きかえる */
  patchEvent(id: string, patch: Partial<EventSave>): void;
  /**
   * スカウトを引く（spec 6-19）。via：pt（スカウトpt）・ad（広告を見たあと。常設の1回だけ）・ticket（経歴ガチャの券1枚。常設の1回だけ）・
   * free（はじめての10連。常設だけ）。引いた選手は選手カードに入れる
   */
  scoutDraw(bannerId: string, count: 1 | 10, via: ScoutDrawVia): ScoutDrawResult;
  /** 期間限定のスカウトの天井：目玉の SSR をもらう */
  scoutPity(bannerId: string): ScoutDrawResult;
  /** 今日のログインボーナスを受け取る（受け取り済みなら null） */
  claimLoginBonus(): LoginBonus | null;
  /** 監督モードの1年を終えた（ふり返りを閉じた）ときのスカウトpt。key は「シード:年」 */
  payManagerYear(key: string): void;
  adRemaining(placement: AdPlacement): { limit: number; used: number };
  watchAd(placement: AdPlacement, ctx: AdContext): Promise<WatchOutcome>;
  /**
   * 画面の切れ目（大会の結果画面を出るとき）にインタースティシャル広告を出す。間隔のルールで出さないときや、
   * 出せないときはすぐに返る。返ってから次の画面へ進む
   */
  adBreak(placement: InterstitialPlacement): Promise<void>;
  /** 実績（spec 6-13）：出来事を数えて、セーブから数え直し、達成したら知らせる */
  trackAch(events: AchEvent[]): void;
  /** つける称号（実績の ID）。undefined で外す */
  setTitle(id: string | undefined): void;
}

let toastSeq = 0;
/** 買いものの途中（ストアの知らせと二重に渡さない・続けて押させない） */
let buying = false;
/** 広告の 1 日の上限（core/balance.ts の値） */
const BALANCE_LIMIT = BALANCE.ads.dailyLimit;
const G_SCOUT = BALANCE.scout;

function stateOf(g: SuccessGame): SuccessState {
  return g.state;
}

/** 実績の知らせを、ほかの知らせ（カードを保存しました など）のあとに出すまでの待ち（ms） */
const ACH_TOAST_DELAY_MS = 1600;

/** セーブから数え直す数（実績の snapshot） */
function snapshotOf(save: SaveData): AchSnapshot {
  return {
    // 選手ガチャで引いたカードは、育成の実績（カードの枚数・特殊能力の図鑑）に数えない
    cards: save.obCards.filter((c) => !isGachaCard(c)).length,
    specials: save.obCards.filter((c) => !isGachaCard(c)).flatMap((c) => c.runner.specials),
    obPlays: save.obEkiden?.plays ?? 0,
    // 期間限定の種目（山上り）は「オールラウンダー」の数に入れない
    onlineKinds: Object.keys(save.online?.bests ?? {}).filter((k) => k !== 'yama').length,
    scout: save.scout
      ? {
          draws: [...Object.values(save.scout.used), ...Object.values(save.scout.pityTaken)].reduce((a, b) => a + b, 0),
          login: save.scout.login?.count ?? 0,
          pity: Object.values(save.scout.pityTaken).reduce((a, b) => a + b, 0),
          intl: save.obCards.filter((c) => c.runner.international).length,
        }
      : undefined,
  };
}

/** 出来事とセーブの数を実績に入れて、新しく達成したものを返す */
function withAchievements(save: SaveData, events: AchEvent[], payPlayEvents = true): { save: SaveData; unlocked: AchievementDef[]; pt: number } {
  let a = normalizeAchievements(save.achievements);
  for (const e of events) a = applyAchEvent(a, e);
  a = applySnapshot(a, snapshotOf(save));
  const r = evaluateAchievements(a, ACHIEVEMENTS, new Date().toISOString());
  // スカウトpt（spec 6-19）：遊んだとき（育成の終わり・オンライン・OB駅伝）と、達成した実績（前に達成していたぶんも）
  const before = save.scout;
  let scout = scoutOf(save);
  let pt = 0;
  for (const p of payPlayEvents ? playRewardsOf(events) : []) {
    const x = payPlay(scout, p, Date.now());
    scout = x.scout;
    pt += x.pt;
  }
  const paid = payAchievements(scout, Object.keys(r.save.unlocked), ACHIEVEMENTS);
  scout = paid.scout;
  pt += paid.pt;
  const next: SaveData = { ...save, achievements: r.save };
  if (before || pt > 0 || events.length > 0) next.scout = scout;
  return { save: next, unlocked: r.unlocked, pt };
}

function achToastText(got: AchievementDef[]): string {
  if (got.length === 1) return `実績「${got[0].name}」を達成！ 称号「${got[0].title}」を手に入れた`;
  return `実績を${got.length}こ達成！（「${got[0].name}」ほか。マイページの実績で見られます）`;
}

/** 育成を終えたときの実績の出来事 */
function successEndEvent(g: SuccessGame): AchEvent {
  const st = g.state;
  return {
    kind: 'success_end',
    rank: scoreRank(g.finalScore()),
    background: st.background,
    specials: st.player.specials.map((id) => ({ id, color: SPECIALS_MAP.get(id)?.color ?? '' })),
    pb: st.player.pb,
    records: st.records.map((r) => ({ raceId: r.raceId, detail: r.detail, marks: r.marks })),
    recordsSet: (st.recordsSet ?? []).map((r) => ({ id: r.id })),
    selected: Object.values(st.world ?? {}).filter((w) => w.selected).length,
  };
}

/** ストアの記録をゲームに入れる：買い切りの持ちものと、まだ渡していないスカウトpt。渡した pt を返す */
function applyPurchases(status: PurchaseStatus): number {
  const packs = ownedPacks(status, SHOP.items);
  useGame.setState({ packs });
  void services.storage.set(PACKS_KEY, packs);
  const old = useGame.getState().save;
  if (!old.shop?.pending) return 0;
  const r = settlePurchases(old.shop, status.purchases, SHOP.items, Date.now());
  const save: SaveData = { ...old, shop: r.shop };
  useGame.setState({ save, rev: useGame.getState().rev + 1, hasSave: true });
  void saveRepo.save(save);
  return r.pt;
}

export const useGame = create<GameState>((set, get) => ({
  save: defaultSave(),
  loaded: false,
  newsClosed: false,
  closeNews(hide, id) {
    set({ newsClosed: true });
    if (hide) void get().setUi({ newsHidden: id });
  },
  hasSave: false,
  lastSavedAt: null,
  toast: null,
  ui: DEFAULT_UI,
  adsReady: false,
  shopOn: !!services.purchases,
  packs: NO_PACKS,
  storeProducts: null,
  cardFaces: {},
  game: null,
  rev: 0,
  successRace: null,
  manager: null,
  managerRace: null,
  obRaceKey: null,
  obTrial: false,

  async load() {
    const save = await saveRepo.load();
    const hasSave = (await services.storage.get<unknown>(SAVE_KEY)) !== null;
    const lastSavedAt = await services.storage.get<string>(LAST_SAVED_KEY);
    const ui = { ...DEFAULT_UI, ...((await services.storage.get<Partial<UiSettings>>(UI_KEY)) ?? {}) };
    const cardFaces = (await services.storage.get<Record<string, string>>(FACES_KEY)) ?? {};
    // 実績：今のセーブ（カード・OB駅伝・オンラインの記録）から数え直す。新しく達成したものがあるときだけ保存する
    // 実績を入れる前のセーブ（achievements が無い）は、今ある選手カードの成果を1回だけ数える
    // 前のカードを数え直す出来事では、遊んだときのスカウトpt は払わない（実績のぶんだけ）
    const ach = withAchievements(save, save.achievements ? [] : save.obCards.filter((c) => !isGachaCard(c)).flatMap(cardToEvents), false);
    set({ save: ach.save, hasSave, lastSavedAt, ui, cardFaces, loaded: true });
    if (hasSave && (ach.unlocked.length > 0 || !save.achievements || ach.pt > 0)) void saveRepo.save(ach.save);
    // 1.5 にする前に達成していた実績のスカウトpt（はじめの1回）
    if (hasSave && ach.pt > 0 && ach.unlocked.length === 0) window.setTimeout(() => get().showToast(`これまでの実績のごほうび：スカウトpt +${ach.pt}`, 'ach'), ACH_TOAST_DELAY_MS);
    if (hasSave && ach.unlocked.length > 0) window.setTimeout(() => get().showToast(achToastText(ach.unlocked), 'ach'), ACH_TOAST_DELAY_MS);
    void services.ads.isAvailable('exp_boost').then((adsReady) => set({ adsReady }));
    applyUi(ui);
    const shop = services.purchases;
    if (shop) {
      set({ packs: { ...NO_PACKS, ...((await services.storage.get<Partial<OwnedPacks>>(PACKS_KEY)) ?? {}) } });
      const apply = (s: PurchaseStatus) => {
        const pt = applyPurchases(s);
        if (pt > 0) get().showToast(`買ったスカウトpt +${pt.toLocaleString('ja-JP')} が届きました`);
      };
      shop.onChange((s) => {
        // 買っている途中は buyItem が渡す
        if (!buying) apply(s);
      });
      void shop.status().then((s) => s && !buying && apply(s));
    }
  },

  async loadShop() {
    if (!services.purchases) return;
    set({ storeProducts: await services.purchases.products(SHOP.items.map((x) => x.id)) });
  },

  async buyItem(id) {
    const shop = services.purchases;
    const item = SHOP.items.find((x) => x.id === id);
    if (!shop || !item || buying) return;
    buying = true;
    try {
      if (item.kind === 'pt') {
        // 買ったあと pt を渡す前にアプリが落ちても、次に開いたとき渡せるように、先に印を保存する
        const save: SaveData = { ...get().save, shop: markPending(get().save.shop, id, Date.now()) };
        set({ save, hasSave: true });
        await saveRepo.save(save);
      }
      const r = await shop.buy(id);
      if (r.ok) {
        const pt = applyPurchases(r.status);
        if (item.kind !== 'pt') get().showToast(`「${item.name}」を買いました。ありがとうございます！`);
        else get().showToast(pt > 0 ? `スカウトpt +${pt.toLocaleString('ja-JP')}。ありがとうございます！` : '買いものを受け付けました。スカウトpt はまもなく届きます');
        return;
      }
      if (r.reason === 'cancelled') {
        if (item.kind === 'pt') {
          const save: SaveData = { ...get().save, shop: clearPending(get().save.shop, id) };
          set({ save });
          await saveRepo.save(save);
        }
        return;
      }
      get().showToast(r.reason === 'pending' ? '承認を待っています。承認されると届きます' : '買えませんでした。通信のよいところで、もう一度ためしてください');
    } finally {
      buying = false;
    }
  },

  async restoreShop() {
    const s = await services.purchases?.restore();
    if (!s) {
      get().showToast('復元できませんでした。通信のよいところで、もう一度ためしてください');
      return;
    }
    applyPurchases(s);
    const { noAds, supporter } = get().packs;
    get().showToast(noAds || supporter ? '買ったパックを復元しました' : '復元できるパックはありませんでした');
  },

  async setRaceSpeed(speed) {
    const save = { ...get().save, settings: { ...get().save.settings, raceSpeed: speed } };
    set({ save });
    await saveRepo.save(save);
    set({ hasSave: true });
  },

  async saveNow() {
    const now = new Date().toISOString();
    await saveRepo.save(get().save);
    await services.storage.set(LAST_SAVED_KEY, now);
    set({ hasSave: true, lastSavedAt: now });
  },

  async exportTransfer() {
    const { save, cardFaces } = get();
    return encodeTransfer(makeBundle(save, cardFaces, new Date().toISOString()));
  },

  async importTransfer(bundle, mode) {
    const { save: cur, cardFaces: curFaces } = get();
    const next = applyBundle({ save: cur, cardFaces: curFaces }, bundle, mode);
    const now = new Date().toISOString();
    await saveRepo.save(next.save);
    await services.storage.set(FACES_KEY, next.cardFaces);
    await services.storage.set(LAST_SAVED_KEY, now);
    // 置きかえたときは、動いている育成・監督を捨てて、新しいセーブから読み直す
    const reset = mode === 'replace' ? { game: null, manager: null, managerRace: null, successRace: null, obRaceKey: null, obTrial: false } : {};
    set({ save: next.save, cardFaces: next.cardFaces, hasSave: true, lastSavedAt: now, rev: get().rev + 1, ...reset });
    return next.addedCards;
  },

  async clearData() {
    await saveRepo.clear();
    await services.storage.remove(LAST_SAVED_KEY);
    // 買ったスカウトpt は、データを消しても残す
    const shop = get().save.shop;
    const save: SaveData = { ...defaultSave(), ...(shop ? { shop } : {}) };
    if (shop) await saveRepo.save(save);
    set({ save, hasSave: !!shop, lastSavedAt: null, game: null });
  },

  showToast(message, kind) {
    set({ toast: { id: ++toastSeq, message, ...(kind ? { kind } : {}) } });
  },

  async setUi(patch) {
    const ui = { ...get().ui, ...patch };
    set({ ui });
    applyUi(ui);
    await services.storage.set(UI_KEY, ui);
  },

  newGame(opts) {
    const game = SuccessGame.create(SUCCESS_DATA, {
      universityId: opts.universityId,
      startYear: get().save.settings.startYear,
      seed: opts.seed,
      playerName: opts.playerName,
      background: opts.background,
      growth: opts.growth,
    });
    if (opts.faceSeed) game.state.faceSeed = opts.faceSeed;
    set({ game });
    // 経歴ガチャは使い切ったので消す（commit がセーブを書く）
    if (get().save.profileGacha) {
      const save: SaveData = { ...get().save };
      delete save.profileGacha;
      set({ save });
    }
    get().trackAch([{ kind: 'enter', universityId: opts.universityId }]);
    get().commit();
    return game;
  },

  resumeGame() {
    const st = get().save.success;
    if (!st) return false;
    if (get().game) return true;
    set({ game: SuccessGame.load(SUCCESS_DATA, st) });
    return true;
  },

  adoptGame(game) {
    set({ game, rev: get().rev + 1 });
  },

  commit() {
    const g = get().game;
    if (!g) return;
    const save: SaveData = { ...get().save, success: stateOf(g) };
    set({ save, rev: get().rev + 1, hasSave: true });
    void saveRepo.save(save);
  },

  finishGame() {
    const g = get().game;
    if (!g) return null;
    const card = g.makeObCard(new Date().toISOString());
    const old = get().save;
    const already = old.obCards.some((c) => c.id === card.id);
    // 結果の画面に戻ってもう一度終えても、ごほうび（スカウトpt・実績の数）は1回だけ（引退させたあとでも）
    const fresh = !already && endUnpaid(old.scout, card.id);
    const base: SaveData = { ...old, obCards: already ? old.obCards : [...old.obCards, card] };
    delete base.success;
    if (fresh) base.scout = markEndPaid(scoutOf(old), card.id);
    // 実績：同じカードを2回数えない
    const ach = withAchievements(base, fresh ? [successEndEvent(g)] : []);
    const save = ach.save;
    const ptText = ach.pt > 0 ? `スカウトpt +${ach.pt}` : '';
    if (ach.unlocked.length > 0) window.setTimeout(() => get().showToast(`${achToastText(ach.unlocked)}${ptText ? `（${ptText}）` : ''}`, 'ach'), ACH_TOAST_DELAY_MS);
    else if (ptText) window.setTimeout(() => get().showToast(`育成おつかれさま！ ${ptText}`, 'ach'), ACH_TOAST_DELAY_MS);
    const cardFaces = { ...get().cardFaces, [card.id]: g.state.faceSeed };
    set({ save, cardFaces, rev: get().rev + 1, hasSave: true });
    void saveRepo.save(save);
    void services.storage.set(FACES_KEY, cardFaces);
    return card;
  },

  async deleteCard(id) {
    const old = get().save;
    const had = old.obCards.some((c) => c.id === id);
    const save: SaveData = { ...old, obCards: old.obCards.filter((c) => c.id !== id) };
    // 引退させるとスカウトpt が少しもどる（spec 6-19。同じカードは1回だけ）
    const r = had ? payRetire(scoutOf(old), id) : null;
    if (r) save.scout = r.scout;
    set({ save });
    await saveRepo.save(save);
    return r?.pt ?? 0;
  },

  setSuccessRace(link) {
    set({ successRace: link });
  },

  newManager(opts) {
    const manager = ManagerGame.create(MANAGER_DATA, { ...opts, startYear: get().save.settings.startYear });
    set({ manager });
    get().trackAch([{ kind: 'enter', universityId: opts.universityId }]);
    get().commitManager();
    return manager;
  },

  resumeManager() {
    const st = get().save.manager;
    if (!st) return false;
    if (get().manager) return true;
    set({ manager: ManagerGame.load(MANAGER_DATA, st) });
    return true;
  },

  commitManager() {
    const g = get().manager;
    if (!g) return;
    const save: SaveData = { ...get().save, manager: g.state };
    set({ save, rev: get().rev + 1, hasSave: true });
    void saveRepo.save(save);
  },

  clearManager() {
    const save: SaveData = { ...get().save };
    delete save.manager;
    set({ save, manager: null, managerRace: null, rev: get().rev + 1 });
    void saveRepo.save(save);
  },

  setManagerRace(link) {
    set({ managerRace: link });
  },

  setObRaceKey(key, trial = false) {
    set({ obRaceKey: key, obTrial: !!key && trial });
  },

  recordObResult(key, rank, timeS) {
    const old = get().save;
    const rec = old.obEkiden ?? { plays: 0, bestRank: null, bestTimeS: null, history: [] };
    if (rec.history.some((h) => h.key === key)) return;
    const next = {
      plays: rec.plays + 1,
      bestRank: rec.bestRank === null ? rank : Math.min(rec.bestRank, rank),
      bestTimeS: rec.bestTimeS === null ? timeS : Math.min(rec.bestTimeS, timeS),
      history: [{ key, rank, timeS, at: new Date().toISOString() }, ...rec.history].slice(0, 10),
    };
    const save: SaveData = { ...old, obEkiden: next };
    set({ save, rev: get().rev + 1, hasSave: true });
    void saveRepo.save(save);
    get().trackAch([{ kind: 'race', mode: 'ob', race: 'newyear', rank }]);
  },

  setOnline(next) {
    const save: SaveData = { ...get().save };
    if (next) save.online = next;
    else delete save.online;
    set({ save, rev: get().rev + 1, hasSave: true });
    void saveRepo.save(save);
  },

  setProfileGacha(g) {
    const save: SaveData = { ...get().save };
    if (g) save.profileGacha = g;
    else delete save.profileGacha;
    set({ save, rev: get().rev + 1 });
    void saveRepo.save(save);
  },

  addWildTickets(n) {
    if (n <= 0) return;
    const old = get().save;
    const s = scoutOf(old);
    const save: SaveData = { ...old, scout: { ...s, wild: (s.wild ?? 0) + n } };
    set({ save, rev: get().rev + 1, hasSave: true });
    void saveRepo.save(save);
  },

  addGachaTickets(n) {
    if (n <= 0) return;
    const save: SaveData = { ...get().save, gachaTickets: (get().save.gachaTickets ?? 0) + n };
    set({ save, rev: get().rev + 1, hasSave: true });
    void saveRepo.save(save);
  },

  spendGachaTicket() {
    const left = get().save.gachaTickets ?? 0;
    if (left <= 0) return false;
    const save: SaveData = { ...get().save, gachaTickets: left - 1 };
    set({ save, rev: get().rev + 1, hasSave: true });
    void saveRepo.save(save);
    return true;
  },

  scoutDraw(bannerId, count, via) {
    const old = get().save;
    const banner = SCOUT_BANNERS.find((b) => b.id === bannerId);
    const now = Date.now();
    if (!banner || !bannerOpen(banner, now)) return { ok: false, reason: 'このスカウトの期間は終わりました' };
    let scout = scoutOf(old);
    let tickets = old.gachaTickets ?? 0;
    let shop = old.shop;
    if (old.obCards.length + count > G_SCOUT.cardLimit) return { ok: false, reason: `選手カードは${G_SCOUT.cardLimit}枚までです。選手カードの画面で、いらない選手を引退させてください` };
    if (via === 'free') {
      if (banner.kind !== 'normal' || count !== 10 || scout.firstTen || !G_SCOUT.firstTenFree) return { ok: false, reason: '無料の10連は使いました' };
      scout = { ...scout, firstTen: true };
    } else if (via === 'wild') {
      if ((scout.wild ?? 0) < count) return { ok: false, reason: 'スカウト万能券が足りません' };
      scout = { ...scout, wild: (scout.wild ?? 0) - count };
    } else if (via === 'ad' || via === 'ticket') {
      if (banner.kind !== 'normal' || count !== 1) return { ok: false, reason: '広告・券で引けるのは、常設のスカウトの1回だけです' };
      if (via === 'ticket') {
        if (tickets <= 0) return { ok: false, reason: '券がありません' };
        tickets--;
      }
    } else {
      const cost = drawCost(banner, count);
      // もらった pt から先に使い、足りないぶんを買った pt から
      const paid = spendPt(scout.pt, shop, cost);
      if (!paid) return { ok: false, reason: 'スカウトpt が足りません' };
      scout = { ...scout, pt: paid.free };
      shop = paid.shop;
    }
    const start = scout.used[banner.id] ?? 0;
    const drawn = drawScout(SCOUT_DATA, banner, scout.base, start, count, new Date(now).toISOString());
    scout = { ...scout, used: { ...scout.used, [banner.id]: start + count } };
    if (banner.kind === 'limited') scout = { ...scout, pity: { ...scout.pity, [banner.id]: (scout.pity[banner.id] ?? 0) + count } };
    const have = new Set(old.obCards.map((c) => c.id));
    const add = drawn.map((d) => d.card).filter((c) => !have.has(c.id));
    const save: SaveData = { ...old, gachaTickets: tickets, scout, ...(shop ? { shop } : {}), obCards: [...old.obCards, ...add] };
    const cardFaces = { ...get().cardFaces };
    for (const c of add) cardFaces[c.id] = c.faceSeed ?? c.id;
    set({ save, cardFaces, rev: get().rev + 1, hasSave: true });
    void saveRepo.save(save);
    void services.storage.set(FACES_KEY, cardFaces);
    // 実績（スカウトの区分）：超レアの数。引いた人数などはセーブから数える
    const ssr = drawn.filter((d) => d.rarity === 'SSR').length;
    get().trackAch([{ kind: 'event', add: [...Array<string>(ssr).fill('scout.ssr'), ...(count === 10 && ssr >= 2 ? ['scout.ssrTen'] : [])] }]);
    return { ok: true, drawn };
  },

  scoutPity(bannerId) {
    const old = get().save;
    const banner = SCOUT_BANNERS.find((b) => b.id === bannerId);
    if (!banner || banner.kind !== 'limited') return { ok: false, reason: '天井のないスカウトです' };
    let scout = scoutOf(old);
    if (!bannerOpen(banner, Date.now())) return { ok: false, reason: 'このスカウトの期間は終わりました' };
    if ((scout.pity[banner.id] ?? 0) < G_SCOUT.pity) return { ok: false, reason: 'まだ天井に届いていません' };
    if (old.obCards.length + 1 > G_SCOUT.cardLimit) return { ok: false, reason: `選手カードは${G_SCOUT.cardLimit}枚までです` };
    const n = scout.pityTaken[banner.id] ?? 0;
    const d = drawPityRunner(SCOUT_DATA, banner, scout.base, n, new Date().toISOString());
    scout = { ...scout, pity: { ...scout.pity, [banner.id]: (scout.pity[banner.id] ?? 0) - G_SCOUT.pity }, pityTaken: { ...scout.pityTaken, [banner.id]: n + 1 } };
    const has = old.obCards.some((c) => c.id === d.card.id);
    const save: SaveData = { ...old, scout, obCards: has ? old.obCards : [...old.obCards, d.card] };
    const cardFaces = { ...get().cardFaces, [d.card.id]: d.card.faceSeed ?? d.card.id };
    set({ save, cardFaces, rev: get().rev + 1, hasSave: true });
    void saveRepo.save(save);
    void services.storage.set(FACES_KEY, cardFaces);
    get().trackAch([{ kind: 'event', add: ['scout.ssr'] }]);
    return { ok: true, drawn: [d] };
  },

  claimLoginBonus() {
    const old = get().save;
    const scout = scoutOf(old);
    const b = loginBonusToday(scout, Date.now());
    if (!b) return null;
    const save: SaveData = { ...old, scout: claimLogin(scout, b), gachaTickets: (old.gachaTickets ?? 0) + b.tickets };
    set({ save, rev: get().rev + 1, hasSave: true });
    void saveRepo.save(save);
    get().trackAch([]);
    return b;
  },

  payManagerYear(key) {
    const old = get().save;
    const r = payPlay(scoutOf(old), { kind: 'manager_year', key }, Date.now());
    if (r.pt <= 0) return;
    const save: SaveData = { ...old, scout: r.scout };
    set({ save, rev: get().rev + 1, hasSave: true });
    void saveRepo.save(save);
    get().showToast(`スカウトpt +${r.pt}（監督の1年）`);
  },

  patchEvent(id, patch) {
    const old = get().save;
    const save: SaveData = { ...old, events: { ...(old.events ?? {}), [id]: { ...(old.events?.[id] ?? {}), ...patch } } };
    set({ save, rev: get().rev + 1, hasSave: true });
    void saveRepo.save(save);
  },

  setTeamName(name) {
    const save: SaveData = { ...get().save };
    const n = name?.trim();
    if (n) save.teamName = n;
    else delete save.teamName;
    set({ save, rev: get().rev + 1, hasSave: true });
    void saveRepo.save(save);
  },

  adRemaining(placement) {
    const ledger = normalizeLedger(get().save.adLedger, toDateKey(new Date()));
    const limit = (BALANCE_LIMIT[placement] ?? 0) as number;
    return { limit, used: ledger.counts[placement] ?? 0 };
  },

  async watchAd(placement, ctx) {
    const now = new Date();
    const ledger = normalizeLedger(get().save.adLedger, toDateKey(now));
    // 広告なしパック：動画を出さずに受け取る（1日の回数は同じ）
    const noAds = get().packs.noAds;
    const out = await watchRewardedAd(noAds ? NO_AD_SERVICE : services.ads, placement, noAds ? withoutCooldown(ledger) : ledger, ctx, now);
    if (out.ok) {
      interClock = recordRewardedForInterstitial(interClock, Date.now());
      const save = { ...get().save, adLedger: out.ledger };
      set({ save });
      void saveRepo.save(save);
    }
    return out;
  },

  trackAch(events) {
    const r = withAchievements(get().save, events);
    set({ save: r.save, rev: get().rev + 1, hasSave: true });
    void saveRepo.save(r.save);
    if (r.unlocked.length > 0) window.setTimeout(() => get().showToast(`${achToastText(r.unlocked)}${r.pt > 0 ? `（スカウトpt +${r.pt}）` : ''}`, 'ach'), ACH_TOAST_DELAY_MS);
  },

  setTitle(id) {
    const a = normalizeAchievements(get().save.achievements);
    if (id && (a.unlocked[id] || (id === SUPPORTER_TITLE_ID && get().packs.supporter))) a.title = id;
    else delete a.title;
    const save: SaveData = { ...get().save, achievements: a };
    set({ save, rev: get().rev + 1, hasSave: true });
    void saveRepo.save(save);
  },

  async adBreak(placement) {
    if (get().packs.noAds || !services.ads.showInterstitial || !canShowInterstitial(interClock, Date.now(), placement)) return;
    try {
      const { shown } = await services.ads.showInterstitial(placement);
      if (shown) interClock = recordInterstitial(interClock, Date.now());
    } catch {
      // 広告で失敗しても、ゲームは先へ進める
    }
  },
}));

export { canOfferAd };

/** 使えるスカウトpt（もらったぶん＋買ったぶん） */
export function totalPt(save: SaveData): number {
  return (save.scout?.pt ?? 0) + paidPt(save.shop);
}

/** つけている称号の文字（応援パックの称号も。無ければ null） */
export function myTitle(save: SaveData, packs: OwnedPacks): string | null {
  const a = normalizeAchievements(save.achievements);
  if (a.title === SUPPORTER_TITLE_ID) return packs.supporter ? SHOP.supporterTitle : null;
  return titleText(a, ACHIEVEMENTS);
}

/** 設定を <html> に反映する（演出を短くする = data-fast-fx）。音の設定もここで渡す */
export function applyUi(ui: UiSettings): void {
  if (typeof document === 'undefined') return;
  setSoundPrefs({ se: ui.soundSe, bgm: ui.soundBgm, volume: ui.soundVolume });
  if (ui.fastFx) document.documentElement.setAttribute('data-fast-fx', '');
  else document.documentElement.removeAttribute('data-fast-fx');
}

export function showToast(message: string): void {
  useGame.getState().showToast(message);
}
