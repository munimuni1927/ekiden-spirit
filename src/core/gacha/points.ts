/**
 * スカウトpt のもらい方・使い方（spec 6-19）。セーブの scout を受け取って、新しい scout を返す（もとは変えない）。
 * - ログインボーナス：日本時間で1日1回。7日でひとまわり（休んでもリセットしない）。7日目は経歴ガチャの券1枚
 * - 実績：達成した実績1つにつき、ふつう 50・かくし 150（前に達成していたぶんも、はじめにまとめて）
 * - 遊んだとき：育成を終える（評価で 100〜300）・監督の1年・オンラインの公式記録（1日3回まで）・OB駅伝（1日1回まで）
 */
import { BALANCE } from '../balance';
import { jstDateKey } from '../online/cup';
import type { ScoutSave } from '../save/save';

const P = BALANCE.scout.points;

/** はじめての scout（base は乱数のもと） */
export function newScout(base: string): ScoutSave {
  return { base, pt: 0, used: {}, pity: {}, pityTaken: {} };
}

/** 古い・壊れたデータを今の形に直す */
export function normalizeScout(raw: ScoutSave | undefined, base: string): ScoutSave {
  if (!raw || typeof raw !== 'object' || typeof raw.base !== 'string') return newScout(base);
  return {
    ...raw,
    pt: Number.isFinite(raw.pt) ? Math.max(0, Math.round(raw.pt)) : 0,
    used: raw.used && typeof raw.used === 'object' ? { ...raw.used } : {},
    pity: raw.pity && typeof raw.pity === 'object' ? { ...raw.pity } : {},
    pityTaken: raw.pityTaken && typeof raw.pityTaken === 'object' ? { ...raw.pityTaken } : {},
    ...(raw.wild !== undefined ? { wild: Number.isFinite(raw.wild) ? Math.max(0, Math.round(raw.wild as number)) : 0 } : {}),
  };
}

export interface LoginBonus {
  day: string;
  /** 1〜7日目 */
  dayNo: number;
  pt: number;
  /** 経歴ガチャの券（スカウト1回券）の枚数 */
  tickets: number;
}

/** 今日のログインボーナス（受け取り済みなら null） */
export function loginBonusToday(s: ScoutSave, nowMs: number): LoginBonus | null {
  const day = jstDateKey(nowMs);
  if (s.login?.day === day) return null;
  const n = (s.login?.count ?? 0) % P.login.length;
  const pt = P.login[n];
  return { day, dayNo: n + 1, pt, tickets: pt === 0 ? 1 : 0 };
}

/** ログインボーナスを受け取る（券はセーブの gachaTickets に足すので、ここでは pt だけ） */
export function claimLogin(s: ScoutSave, b: LoginBonus): ScoutSave {
  return { ...s, pt: s.pt + b.pt, login: { day: b.day, count: (s.login?.count ?? 0) + 1 } };
}

/** 達成した実績のうち、まだ pt を払っていないぶんを払う */
export function payAchievements(s: ScoutSave, unlocked: readonly string[], defs: readonly { id: string; hidden?: boolean }[]): { scout: ScoutSave; pt: number } {
  const paid = new Set(s.achPaid ?? []);
  let pt = 0;
  for (const id of unlocked) {
    if (paid.has(id)) continue;
    const d = defs.find((x) => x.id === id);
    if (!d) continue;
    paid.add(id);
    pt += d.hidden ? P.achievementHidden : P.achievement;
  }
  if (pt === 0 && paid.size === (s.achPaid ?? []).length) return { scout: s, pt: 0 };
  return { scout: { ...s, pt: s.pt + pt, achPaid: [...paid] }, pt };
}

/** 遊んだときにもらえる pt */
export type PlayReward = { kind: 'success_end'; rank: string } | { kind: 'manager_year'; key: string } | { kind: 'online' } | { kind: 'ob' };

export function payPlay(s: ScoutSave, r: PlayReward, nowMs: number): { scout: ScoutSave; pt: number } {
  const day = jstDateKey(nowMs);
  const daily = s.daily?.day === day ? s.daily : { day, online: 0, ob: 0 };
  switch (r.kind) {
    case 'success_end': {
      const pt = P.successEnd[r.rank] ?? P.successEnd.other;
      return { scout: { ...s, pt: s.pt + pt }, pt };
    }
    case 'manager_year': {
      if ((s.mgrPaid ?? []).includes(r.key)) return { scout: s, pt: 0 };
      return { scout: { ...s, pt: s.pt + P.managerYear, mgrPaid: [...(s.mgrPaid ?? []), r.key].slice(-100) }, pt: P.managerYear };
    }
    case 'online': {
      if (daily.online >= P.onlinePerDay) return { scout: { ...s, daily }, pt: 0 };
      return { scout: { ...s, pt: s.pt + P.online, daily: { ...daily, online: daily.online + 1 } }, pt: P.online };
    }
    case 'ob': {
      if (daily.ob >= P.obPerDay) return { scout: { ...s, daily }, pt: 0 };
      return { scout: { ...s, pt: s.pt + P.ob, daily: { ...daily, ob: daily.ob + 1 } }, pt: P.ob };
    }
  }
}

/** 台帳（retired・endPaid）に残す数。古いものから消す */
const LEDGER_KEEP = 1000;

function pushLedger(list: readonly string[] | undefined, id: string): string[] {
  const next = [...(list ?? []), id];
  return next.length > LEDGER_KEEP ? next.slice(next.length - LEDGER_KEEP) : next;
}

/** 選手を引退させたときのスカウトpt（同じカードは1回だけ） */
export function payRetire(s: ScoutSave, cardId: string): { scout: ScoutSave; pt: number } {
  if ((s.retired ?? []).includes(cardId)) return { scout: s, pt: 0 };
  const pt = BALANCE.scout.retireRefund;
  return { scout: { ...s, pt: s.pt + pt, retired: pushLedger(s.retired, cardId) }, pt };
}

/** 育成を終えたごほうびをまだ払っていないカードか */
export function endUnpaid(s: ScoutSave | undefined, cardId: string): boolean {
  return !(s?.endPaid ?? []).includes(cardId);
}

/** 育成を終えたごほうびを払ったしるしを付ける（pt は実績と一緒に payPlay で払う） */
export function markEndPaid(s: ScoutSave, cardId: string): ScoutSave {
  return endUnpaid(s, cardId) ? { ...s, endPaid: pushLedger(s.endPaid, cardId) } : s;
}

/**
 * 引き継ぎ（spec 6-6）で、払ったしるし（実績・監督の年・引退・育成の終わり）を2つのセーブの和にする。
 * pt・回数は keep（残すほう）のまま。もう一方の端末でもらったごほうびを、こちらでもう一度もらえないように
 */
export function mergeScoutLedgers(keep: ScoutSave | undefined, other: ScoutSave | undefined): ScoutSave | undefined {
  if (!other) return keep;
  // 残すほうにスカウトがまだ無ければ、新しく作ってしるしだけ受けつぐ（乱数のもとは別にする）
  if (!keep) keep = newScout(`${other.base}-m`);
  const uni = (a?: string[], b?: string[]) => (a || b ? [...new Set([...(a ?? []), ...(b ?? [])])] : undefined);
  const out: ScoutSave = { ...keep };
  const achPaid = uni(keep.achPaid, other.achPaid);
  const mgrPaid = uni(keep.mgrPaid, other.mgrPaid);
  const retired = uni(keep.retired, other.retired);
  const endPaid = uni(keep.endPaid, other.endPaid);
  if (achPaid) out.achPaid = achPaid;
  if (mgrPaid) out.mgrPaid = mgrPaid;
  if (retired) out.retired = retired;
  if (endPaid) out.endPaid = endPaid;
  return out;
}
