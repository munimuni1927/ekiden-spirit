/**
 * セーブの引き継ぎ（PC ⇄ 携帯）。セーブ全体を「引き継ぎの包み」にして書き出し、別の端末で読み込む。
 * 文字列（引き継ぎコード）への変換・圧縮はブラウザの機能を使うので app 側（src/app/lib/transferCode.ts）。
 * ここは包みの形・中身の確認・今のデータとの合わせ方だけ（サーバーは使わない）。
 */
import { BALANCE } from '../balance';
import { mergeAchievements, normalizeAchievements } from '../achievements/achievements';
import { migrateSave, type SaveData } from './save';
import { mergeScoutLedgers } from '../gacha/points';
import { mergeShop } from '../shop/shop';

export const TRANSFER_APP = 'ekiden-game';
export const TRANSFER_VERSION = 1;

export interface TransferBundle {
  app: typeof TRANSFER_APP;
  v: number;
  /** 書き出した日時（ISO） */
  at: string;
  save: SaveData;
  /** 選手カードの顔のシード（カードid → シード） */
  cardFaces: Record<string, string>;
}

/** 読み込む前に見せる中身のまとめ */
export interface TransferSummary {
  cards: number;
  /** 育成モードの途中（何年目） */
  successYear: number | null;
  successName: string | null;
  /** 監督モードの途中（何年目） */
  managerYear: number | null;
  obPlays: number;
}

/**
 * 読み込み方
 * - addCards：今のデータはそのままで、選手カード（と顔）だけ足す（同じカードは足さない）
 * - replace：セーブをまるごと置きかえる（広告の回数だけは、この端末の分を残す）
 */
export type TransferMode = 'addCards' | 'replace';

export function makeBundle(save: SaveData, cardFaces: Record<string, string>, at: string): TransferBundle {
  return { app: TRANSFER_APP, v: TRANSFER_VERSION, at, save, cardFaces: { ...cardFaces } };
}

export function summarizeSave(save: SaveData): TransferSummary {
  const perYear = BALANCE.success.turnsPerYear;
  return {
    cards: save.obCards.length,
    successYear: save.success ? Math.min(4, Math.floor(save.success.turn / perYear) + 1) : null,
    successName: save.success?.player.name ?? null,
    managerYear: save.manager ? Math.floor(save.manager.turn / perYear) + 1 : null,
    obPlays: save.obEkiden?.plays ?? 0,
  };
}

/** 読み込んだもの（JSON を戻した値）が引き継ぎの包みか確かめる。古いセーブの形は今の形に直す */
export function readBundle(raw: unknown): { ok: true; bundle: TransferBundle } | { ok: false; reason: string } {
  if (!raw || typeof raw !== 'object') return { ok: false, reason: '引き継ぎコードではありません' };
  const r = raw as Partial<TransferBundle>;
  if (r.app !== TRANSFER_APP) return { ok: false, reason: 'このゲームの引き継ぎコードではありません' };
  if (typeof r.v !== 'number' || r.v > TRANSFER_VERSION) return { ok: false, reason: '新しい版で作られたコードです。ゲームを新しくしてから読み込んでください' };
  if (!r.save || typeof r.save !== 'object' || typeof (r.save as { version?: unknown }).version !== 'number') return { ok: false, reason: 'セーブデータが入っていません' };
  const faces: Record<string, string> = {};
  if (r.cardFaces && typeof r.cardFaces === 'object') for (const [k, v] of Object.entries(r.cardFaces)) if (typeof v === 'string') faces[k] = v;
  return { ok: true, bundle: { app: TRANSFER_APP, v: r.v, at: typeof r.at === 'string' ? r.at : '', save: migrateSave(r.save), cardFaces: faces } };
}

/** 包みを今のデータに合わせる */
export function applyBundle(
  current: { save: SaveData; cardFaces: Record<string, string> },
  bundle: TransferBundle,
  mode: TransferMode,
): { save: SaveData; cardFaces: Record<string, string>; addedCards: number } {
  if (mode === 'replace') {
    const save: SaveData = { ...bundle.save, adLedger: current.save.adLedger };
    if (!save.adLedger) delete save.adLedger;
    // 実績はどちらの端末で達成したものも消さない
    const ach = mergedAchievements(current.save, bundle.save);
    if (ach) save.achievements = ach;
    // スカウトの払ったしるしも合わせる（どちらかの端末でもらった実績のptなどを、もう一度もらえないように）
    const scout = mergeScoutLedgers(bundle.save.scout, current.save.scout);
    if (scout) save.scout = scout;
    // 買ったスカウトpt は、どちらの端末のぶんも消さない。使ったぶんは戻らない
    const shop = mergeShop(current.save.shop, bundle.save.shop);
    if (shop) save.shop = shop;
    return { save, cardFaces: { ...bundle.cardFaces }, addedCards: bundle.save.obCards.length };
  }
  const have = new Set(current.save.obCards.map((c) => c.id));
  const add = bundle.save.obCards.filter((c) => !have.has(c.id));
  const cardFaces = { ...current.cardFaces };
  for (const c of add) if (bundle.cardFaces[c.id] && !cardFaces[c.id]) cardFaces[c.id] = bundle.cardFaces[c.id];
  const save: SaveData = { ...current.save, obCards: [...current.save.obCards, ...add] };
  const ach = mergedAchievements(current.save, bundle.save);
  if (ach) save.achievements = ach;
  const scout = mergeScoutLedgers(current.save.scout, bundle.save.scout);
  if (scout) save.scout = scout;
  return { save, cardFaces, addedCards: add.length };
}

/** 2つのセーブの実績を合わせる（どちらにも無ければ undefined） */
function mergedAchievements(a: SaveData, b: SaveData) {
  if (!a.achievements && !b.achievements) return undefined;
  return mergeAchievements(normalizeAchievements(a.achievements), normalizeAchievements(b.achievements));
}
