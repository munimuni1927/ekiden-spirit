/**
 * 広告なしパック（spec 6-26）を持っているときの広告：何も出さずに、すぐ「見た」ことにする。
 * 1日の回数は ads/ledger.ts がいつもどおり数える。続けて見られない時間（cooldownS）だけは無くす。
 */
import type { AdService } from '../services/ad';
import type { AdRewardLedger } from './ledger';

export const NO_AD_SERVICE: AdService = {
  isAvailable: async () => true,
  showRewarded: async () => ({ completed: true }),
};

export function withoutCooldown(ledger: AdRewardLedger): AdRewardLedger {
  const { lastWatchedAt: _drop, ...rest } = ledger;
  return rest;
}
