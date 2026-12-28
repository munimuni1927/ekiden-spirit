/**
 * セーブデータの形と読み書き。StorageService を通して保存する（localStorage を直接触らない）。
 */
import type { AdRewardLedger } from '../ads/ledger';
import type { AchievementSave } from '../achievements/achievements';
import type { StorageService } from '../services/storage';
import type { Runner } from '../types/runner';
import type { SuccessState } from '../types/success';
import type { ManagerState } from '../types/manager';
import type { SoloEventId } from '../race/solo';
import type { ShopSave } from '../shop/shop';

export const SAVE_VERSION = 1;
export const SAVE_KEY = 'ekiden-game/save';

export interface ObCard {
  id: string;
  createdAt: string;
  runner: Runner;
  overallScore: number;
  achievements: string[];
  /** 顔の絵を決めるシード */
  faceSeed?: string;
}

export interface Settings {
  /** ゲーム内の開始年度（入学年度） */
  startYear: number;
  soundOn: boolean;
  raceSpeed: 1 | 4 | 16;
}

export interface SaveData {
  version: number;
  settings: Settings;
  obCards: ObCard[];
  adLedger?: AdRewardLedger;
  /** 育成モードの途中データ */
  success?: SuccessState;
  /** 監督モードの途中データ */
  manager?: ManagerState;
  /** OB駅伝（ニューイヤー駅伝）の戦績 */
  obEkiden?: ObEkidenRecord;
  /** オンライン駅伝（spec 6-9）の身分と、最後に登録したチーム */
  online?: OnlineSave;
  /** 自分で決めたチーム名（マイページ。OB駅伝のチーム名、オンライン駅伝のチーム名・個人種目の名前に使う） */
  teamName?: string;
  /** 実績・称号・図鑑（spec 6-13） */
  achievements?: AchievementSave;
  /** 引いている途中の経歴ガチャ（spec 6-17）。育成を始めると消す。画面を出入りしても回数が戻らないようにセーブに置く */
  profileGacha?: ProfileGachaSave;
  /** 経歴ガチャの券（お年玉・順位予想のごほうび。spec 6-18）。経歴ガチャ・選手ガチャの無料・広告の回数を使い切ったあと、1枚で1回引ける。育成を始めても消えない */
  gachaTickets?: number;
  /** 期間限定のイベントの記録（イベントの ID → 中身。spec 6-18） */
  events?: Record<string, EventSave>;
  /** スカウト（選手ガチャ）とスカウトpt（spec 6-19） */
  scout?: ScoutSave;
  /** 買ったスカウトpt の記録（アプリ内課金。spec 6-26）。もらった pt（scout.pt）とは分けて数える */
  shop?: ShopSave;
}

/** スカウト（選手ガチャ）とスカウトpt の記録（spec 6-19） */
export interface ScoutSave {
  /** 乱数のもと（i 回目の結果は `${base}:${バナーID}:${i}`） */
  base: string;
  /** スカウトpt */
  pt: number;
  /** バナーごとの引いた回数（次に引くのは used 回目） */
  used: Record<string, number>;
  /** 期間限定のバナーの天井のカウント（もらうと pity 回へる）と、もらった目玉の選手の数 */
  pity: Record<string, number>;
  pityTaken: Record<string, number>;
  /** はじめての10連（無料）を使った */
  firstTen?: boolean;
  /** ログインボーナス：最後に受け取った日（日本時間の YYYY-MM-DD）と、受け取った回数（7日でひとまわり） */
  login?: { day: string; count: number };
  /** スカウトpt を払った実績の ID */
  achPaid?: string[];
  /** 今日の、遊んでもらった回数（日が変わると数え直す） */
  daily?: { day: string; online: number; ob: number };
  /** スカウトpt を払った監督モードの年（`${シード}:${年}`） */
  mgrPaid?: string[];
  /** 引退でスカウトpt をもどしたカードの ID（同じカードを引き継ぎなどで戻して、何度ももらえないように） */
  retired?: string[];
  /** 育成を終えたごほうびを払ったカードの ID（結果の画面に戻って、2回もらえないように） */
  endPaid?: string[];
  /** スカウト万能券（どのスカウトでも1回引ける。順位予想のごほうび） */
  wild?: number;
}

/** 期間限定のイベント（新春イベント）の記録 */
export interface EventSave {
  /** 箱嶺の順位予想：1位・2位・3位の大学 ID と、予想した日時（ISO） */
  predict?: { picks: string[]; at: string };
  /** 「みんなの予想」に送った予想（1〜3位を , でつないだもの）。今の予想とちがえば送りなおす */
  predictSent?: string;
  /** 答え合わせを見た（このあとは予想を変えられない） */
  predictSeen?: boolean;
  /** 順位予想の答え（サーバーから受け取った実際の総合順位）。一度受け取ったら取っておく */
  predictTop?: string[];
  /** 順位予想のごほうびを受け取った */
  predictRewarded?: boolean;
  /** お年玉を受け取った日（日本時間の YYYY-MM-DD） */
  otoshidama?: string[];
}

/** 経歴ガチャの途中経過。i 回目の結果は rollProfile(`${base}:${i}`) で決まる */
export interface ProfileGachaSave {
  /** 乱数のもと */
  base: string;
  /** 引いた回数 */
  used: number;
  /** 広告で増えた回数 */
  bonus: number;
  /** 選んでいる結果の番号（0 から） */
  pick: number;
}

/** オンラインの自己ベストを数える種目（駅伝と個人の7種目） */
export type OnlineBestKind = 'ekiden' | SoloEventId;

export interface OnlineBest {
  timeS: number;
  /** 個人種目：走った選手の名前 */
  runner?: string;
  at: string;
}

export interface OnlineSave {
  /** プレイヤーID（20字）と鍵（32字）。端末で作るランダムの文字 */
  pid: string;
  secret: string;
  /** 最後に登録したチーム名とカード（組みなおすときのはじめの選び） */
  teamName?: string;
  cardIds?: string[];
  /** 非表示にしたプレイヤー（ランキングで名前を隠し、相手にも選ばれない） */
  blocked: string[];
  /** 公式記録の自己ベスト（週をまたいで、この端末に残す） */
  bests?: Partial<Record<OnlineBestKind, OnlineBest>>;
}

export interface ObEkidenRecord {
  plays: number;
  /** いちばん良い順位とタイム */
  bestRank: number | null;
  bestTimeS: number | null;
  /** 直近の結果（新しい順に最大10件） */
  history: { key: string; rank: number; timeS: number; at: string }[];
}

export function defaultSave(): SaveData {
  return {
    version: SAVE_VERSION,
    settings: { startYear: 2027, soundOn: true, raceSpeed: 4 },
    obCards: [],
  };
}

/** 古いバージョンのセーブを今の形に直す。直せないものは初期データにする */
export function migrateSave(raw: unknown): SaveData {
  if (!raw || typeof raw !== 'object') return defaultSave();
  const r = raw as Partial<SaveData>;
  if (typeof r.version !== 'number') return defaultSave();
  // バージョンが上がったら、ここに順番に変換を足していく
  const base = defaultSave();
  return {
    ...base,
    ...r,
    settings: { ...base.settings, ...(r.settings ?? {}) },
    obCards: Array.isArray(r.obCards) ? r.obCards : [],
    version: SAVE_VERSION,
  };
}

export class SaveRepository {
  constructor(private readonly storage: StorageService) {}

  async load(): Promise<SaveData> {
    try {
      return migrateSave(await this.storage.get<unknown>(SAVE_KEY));
    } catch {
      return defaultSave();
    }
  }

  async save(data: SaveData): Promise<void> {
    await this.storage.set(SAVE_KEY, { ...data, version: SAVE_VERSION });
  }

  async clear(): Promise<void> {
    await this.storage.remove(SAVE_KEY);
  }
}
