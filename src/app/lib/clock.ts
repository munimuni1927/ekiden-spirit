/**
 * 今の時刻（期間限定のイベントの判定に使う）。
 * 開発中（npm run dev）だけ、localStorage の `ekiden:debugNow`（ISO の時刻）で時計をずらして確かめられる。
 * 本番のビルドでは、いつも本当の時刻。
 */
const DEBUG_KEY = 'ekiden:debugNow';

export function nowMs(): number {
  if (import.meta.env.DEV) {
    try {
      const v = window.localStorage.getItem(DEBUG_KEY);
      const t = v ? Date.parse(v) : NaN;
      if (Number.isFinite(t)) return t;
    } catch {
      // 読めなければ本当の時刻
    }
  }
  return Date.now();
}
