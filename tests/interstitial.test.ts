import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/core/balance';
import { canShowInterstitial, newInterstitialClock, recordInterstitial, recordRewardedForInterstitial } from '../src/core/ads/interstitial';

const I = BALANCE.ads.interstitial;
const S = 1000;

describe('インタースティシャル広告の間隔', () => {
  it('開いた直後は出さず、afterLaunchS たてば出せる', () => {
    const c = newInterstitialClock(0);
    expect(canShowInterstitial(c, 0)).toBe(false);
    expect(canShowInterstitial(c, (I.afterLaunchS - 1) * S)).toBe(false);
    expect(canShowInterstitial(c, I.afterLaunchS * S)).toBe(true);
  });

  it('出したあとは minIntervalS あける', () => {
    const t0 = I.afterLaunchS * S;
    const c = recordInterstitial(newInterstitialClock(0), t0);
    expect(canShowInterstitial(c, t0 + (I.minIntervalS - 1) * S)).toBe(false);
    expect(canShowInterstitial(c, t0 + I.minIntervalS * S)).toBe(true);
  });

  it('リワード広告を見たあとは afterRewardedS 出さない', () => {
    const t0 = I.afterLaunchS * S + 10 * S;
    const c = recordRewardedForInterstitial(newInterstitialClock(0), t0);
    expect(canShowInterstitial(c, t0 + (I.afterRewardedS - 1) * S)).toBe(false);
    expect(canShowInterstitial(c, t0 + I.afterRewardedS * S)).toBe(true);
  });

  it('主な大会の結果（main_race_result）は、間隔に関係なく毎回出す', () => {
    const now = 10 * S;
    const c = recordRewardedForInterstitial(recordInterstitial(newInterstitialClock(0), now - S), now - S);
    expect(canShowInterstitial(c, now, 'race_result')).toBe(false);
    expect(canShowInterstitial(c, now, 'main_race_result')).toBe(true);
    expect(canShowInterstitial(newInterstitialClock(now), now, 'main_race_result')).toBe(true);
  });

  it('時計を書きかえず、新しい時計を返す', () => {
    const c = newInterstitialClock(0);
    const d = recordInterstitial(c, 5);
    expect(c.lastShownAt).toBeUndefined();
    expect(d.lastShownAt).toBe(5);
  });
});
