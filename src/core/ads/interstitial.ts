/**
 * インタースティシャル広告（画面の切れ目に出る、ごほうびの無い広告）を出してよいかのルール。表示そのものはしない。
 * 出す場所は大会の結果画面を出るときだけ（レース中・イベントの途中には出さない）。間隔は balance.ts の ads.interstitial。
 * 時刻は端末のミリ秒（Date.now()）で受け取る。セーブには残さず、アプリ・ページを開くたびに数えなおす。
 */
import { BALANCE } from '../balance';

export interface InterstitialClock {
  /** アプリ・ページを開いた時刻 */
  startedAt: number;
  /** 前にインタースティシャルを出した時刻 */
  lastShownAt?: number;
  /** 前にリワード広告を見た時刻 */
  lastRewardedAt?: number;
}

export function newInterstitialClock(now: number): InterstitialClock {
  return { startedAt: now };
}

/** いまインタースティシャル広告を出してよいか */
export function canShowInterstitial(clock: InterstitialClock, now: number): boolean {
  const I = BALANCE.ads.interstitial;
  const since = (t: number) => (now - t) / 1000;
  if (since(clock.startedAt) < I.afterLaunchS) return false;
  if (clock.lastShownAt !== undefined && since(clock.lastShownAt) < I.minIntervalS) return false;
  if (clock.lastRewardedAt !== undefined && since(clock.lastRewardedAt) < I.afterRewardedS) return false;
  return true;
}

export function recordInterstitial(clock: InterstitialClock, now: number): InterstitialClock {
  return { ...clock, lastShownAt: now };
}

export function recordRewardedForInterstitial(clock: InterstitialClock, now: number): InterstitialClock {
  return { ...clock, lastRewardedAt: now };
}
