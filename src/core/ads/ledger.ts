/**
 * 広告の回数管理と報酬のルール（広告の表示そのものはしない）。
 * 1日の上限回数・前回見た時刻はセーブデータ（AdRewardLedger）に保存する。
 */
import { BALANCE } from '../balance';
import type { AdPlacement, AdService } from '../services/ad';

export interface AdRewardLedger {
  /** カウントしている日（YYYY-MM-DD）。日付が変わったらリセット */
  date: string;
  counts: Partial<Record<AdPlacement, number>>;
  /** 前回見た時刻（ISO 文字列） */
  lastWatchedAt?: string;
}

/** 広告ボタンを出してよい場面か。レース中・イベント中は false */
export interface AdContext {
  inRace: boolean;
  inEvent: boolean;
}

export function canOfferAd(ctx: AdContext): boolean {
  return !ctx.inRace && !ctx.inEvent;
}

export function emptyLedger(date: string): AdRewardLedger {
  return { date, counts: {} };
}

/** 日付が変わっていたらカウントをリセットした台帳を返す */
export function normalizeLedger(ledger: AdRewardLedger | undefined, date: string): AdRewardLedger {
  if (!ledger || ledger.date !== date) return emptyLedger(date);
  return ledger;
}

export function remainingToday(ledger: AdRewardLedger, placement: AdPlacement, date: string): number {
  const l = normalizeLedger(ledger, date);
  const limit = BALANCE.ads.dailyLimit[placement] ?? 0;
  return Math.max(0, limit - (l.counts[placement] ?? 0));
}

/** 今その広告を見られるか（上限・連続視聴の間隔） */
export function canWatch(ledger: AdRewardLedger, placement: AdPlacement, now: Date): boolean {
  const date = toDateKey(now);
  if (remainingToday(ledger, placement, date) <= 0) return false;
  if (ledger.lastWatchedAt) {
    const elapsed = (now.getTime() - new Date(ledger.lastWatchedAt).getTime()) / 1000;
    if (elapsed < BALANCE.ads.cooldownS) return false;
  }
  return true;
}

export function recordWatch(ledger: AdRewardLedger, placement: AdPlacement, now: Date): AdRewardLedger {
  const date = toDateKey(now);
  const l = normalizeLedger(ledger, date);
  return {
    date,
    counts: { ...l.counts, [placement]: (l.counts[placement] ?? 0) + 1 },
    lastWatchedAt: now.toISOString(),
  };
}

export function toDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export type AdReward =
  | { kind: 'expMultiplier'; multiplier: number }
  | { kind: 'stamina'; amount: number; injuryWeeksReduce: number }
  | { kind: 'meetBonusExp'; amount: number }
  | { kind: 'endingBonus' }
  | { kind: 'profileDraw' }
  | { kind: 'runnerDraw' };

/** 広告の種類ごとの報酬（数値は balance.ts） */
export function rewardFor(placement: AdPlacement): AdReward {
  const A = BALANCE.ads;
  switch (placement) {
    case 'exp_boost':
      return { kind: 'expMultiplier', multiplier: A.expBoostMultiplier };
    case 'stamina_recover':
      return { kind: 'stamina', amount: A.staminaRecover, injuryWeeksReduce: A.injuryWeeksReduce };
    case 'meet_bonus':
      return { kind: 'meetBonusExp', amount: A.meetBonusExp };
    case 'ending_bonus':
      return { kind: 'endingBonus' };
    case 'profile_draw':
      return { kind: 'profileDraw' };
    case 'runner_draw':
      return { kind: 'runnerDraw' };
  }
}

export type WatchOutcome = { ok: true; reward: AdReward; ledger: AdRewardLedger } | { ok: false; reason: 'not-allowed-now' | 'limit' | 'unavailable' | 'not-completed'; ledger: AdRewardLedger };

/**
 * 広告を見て報酬をもらう一連の流れ。
 * 最後まで再生された（completed）ときだけ報酬と回数の記録を返す。
 */
export async function watchRewardedAd(service: AdService, placement: AdPlacement, ledger: AdRewardLedger, ctx: AdContext, now: Date): Promise<WatchOutcome> {
  if (!canOfferAd(ctx)) return { ok: false, reason: 'not-allowed-now', ledger };
  if (!canWatch(ledger, placement, now)) return { ok: false, reason: 'limit', ledger };
  if (!(await service.isAvailable(placement))) return { ok: false, reason: 'unavailable', ledger };
  const res = await service.showRewarded(placement);
  if (!res.completed) return { ok: false, reason: res.reason === 'unavailable' || res.reason === 'error' ? 'unavailable' : 'not-completed', ledger };
  return { ok: true, reward: rewardFor(placement), ledger: recordWatch(ledger, placement, now) };
}
