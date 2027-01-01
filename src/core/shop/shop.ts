/**
 * お店（アプリ内課金。spec 6-26）のきまり。純粋な TypeScript（ストアとのやりとりは PurchaseService）。
 *
 * 有償のスカウトpt は、もらった pt（ScoutSave.pt）と分けて数える：
 * - grants：取引 ID → 渡した pt。同じ取引には2回渡さない
 * - spent：使った合計。残り = grants の合計 − spent
 * 使うときは、もらった pt から先に使う（買った pt を長く残す）。
 *
 * pending：「買う」を押した印。買ったあと pt を渡す前にアプリが落ちた・保護者の承認を待っているときに、次に開いたとき渡す。
 * 印のない取引には渡さない（入れ直した端末で「復元」をしても、使い終わった pt がもう一度増えないように）。
 */
import type { PurchaseStatus, StorePurchase } from '../services/purchase';

export type ShopItemKind = 'noads' | 'supporter' | 'pt';

export interface ShopItem {
  /** ストアの商品 ID */
  id: string;
  kind: ShopItemKind;
  name: string;
  text: string;
  /** スカウトpt の量（kind = pt だけ） */
  pt?: number;
}

export interface ShopSave {
  grants: Record<string, number>;
  spent: number;
  pending?: { productId: string; at: string }[];
}

/** 持っている買い切りの商品（端末ごとに覚える。引き継ぎコードには入れない） */
export interface OwnedPacks {
  noAds: boolean;
  supporter: boolean;
}

export const NO_PACKS: OwnedPacks = { noAds: false, supporter: false };

/** 応援パックの称号の ID（実績の ID と重ならない） */
export const SUPPORTER_TITLE_ID = 'shop-supporter';

/** 「買う」を押した時刻と、ストアの記録の時刻のずれを許す幅（端末の時計のずれのぶん） */
const CLOCK_SLACK_MS = 10 * 60_000;
/** 押した印を残す日数（保護者の承認を待つ間。Apple の承認の期限は 24 時間） */
const PENDING_KEEP_MS = 7 * 86_400_000;

export function normalizeShop(raw: ShopSave | undefined): ShopSave {
  const grants: Record<string, number> = {};
  if (raw?.grants && typeof raw.grants === 'object') for (const [k, v] of Object.entries(raw.grants)) if (Number.isFinite(v) && v > 0) grants[k] = Math.round(v);
  const out: ShopSave = { grants, spent: Number.isFinite(raw?.spent) ? Math.max(0, Math.round(raw!.spent)) : 0 };
  if (Array.isArray(raw?.pending) && raw.pending.length > 0) out.pending = raw.pending;
  return out;
}

/** 買ったスカウトpt の残り */
export function paidPt(shop: ShopSave | undefined): number {
  const s = normalizeShop(shop);
  return Math.max(0, Object.values(s.grants).reduce((a, b) => a + b, 0) - s.spent);
}

/** cost pt を払う。もらった pt（free）から先に使い、足りないぶんを買った pt から。足りなければ null */
export function spendPt(free: number, shop: ShopSave | undefined, cost: number): { free: number; shop: ShopSave | undefined } | null {
  if (free + paidPt(shop) < cost) return null;
  const fromFree = Math.min(free, cost);
  const rest = cost - fromFree;
  if (rest === 0) return { free: free - fromFree, shop };
  const s = normalizeShop(shop);
  return { free: free - fromFree, shop: { ...s, spent: s.spent + rest } };
}

/** 「買う」を押した印をつける */
export function markPending(shop: ShopSave | undefined, productId: string, nowMs: number): ShopSave {
  const s = normalizeShop(shop);
  return { ...s, pending: [...(s.pending ?? []), { productId, at: new Date(nowMs).toISOString() }] };
}

/** 印を1つ消す（やめたとき。いちばん新しいもの） */
export function clearPending(shop: ShopSave | undefined, productId: string): ShopSave {
  const s = normalizeShop(shop);
  const list = [...(s.pending ?? [])];
  const i = list.map((p) => p.productId).lastIndexOf(productId);
  if (i >= 0) list.splice(i, 1);
  const { pending: _drop, ...rest } = s;
  return list.length > 0 ? { ...rest, pending: list } : rest;
}

/** 印のある取引に pt を渡す。渡した合計を返す */
export function settlePurchases(shop: ShopSave | undefined, purchases: readonly StorePurchase[], items: readonly ShopItem[], nowMs: number): { shop: ShopSave; pt: number } {
  const s = normalizeShop(shop);
  const pending = (s.pending ?? []).filter((p) => nowMs - Date.parse(p.at) < PENDING_KEEP_MS);
  const grants = { ...s.grants };
  let pt = 0;
  for (const p of [...purchases].sort((a, b) => a.at.localeCompare(b.at))) {
    if (grants[p.txId]) continue;
    const item = items.find((x) => x.id === p.productId && x.kind === 'pt');
    if (!item?.pt) continue;
    const i = pending.findIndex((q) => q.productId === p.productId && Date.parse(p.at) >= Date.parse(q.at) - CLOCK_SLACK_MS);
    if (i < 0) continue;
    pending.splice(i, 1);
    grants[p.txId] = item.pt;
    pt += item.pt;
  }
  const next: ShopSave = { grants, spent: s.spent };
  if (pending.length > 0) next.pending = pending;
  return { shop: next, pt };
}

/** 持っている買い切りの商品 */
export function ownedPacks(status: PurchaseStatus, items: readonly ShopItem[]): OwnedPacks {
  const has = (kind: ShopItemKind) => items.some((x) => x.kind === kind && status.owned.includes(x.id));
  return { noAds: has('noads'), supporter: has('supporter') };
}

/**
 * 引き継ぎ（セーブをまるごと置きかえる）で、2つの端末の買った pt を合わせる。
 * 渡した取引は和、使った合計は多いほう（同じコードを読み込みなおしても、使った pt は戻らない）
 */
export function mergeShop(a: ShopSave | undefined, b: ShopSave | undefined): ShopSave | undefined {
  if (!a && !b) return undefined;
  const x = normalizeShop(a);
  const y = normalizeShop(b);
  const out: ShopSave = { grants: { ...x.grants, ...y.grants }, spent: Math.max(x.spent, y.spent) };
  // 押した印は、この端末（a）のものだけ
  if (x.pending) out.pending = x.pending;
  return out;
}
