/**
 * アクセス解析（Vercel Web Analytics）。ブラウザの公開版（Vercel でビルドした版）だけで動かす。main.tsx から呼ぶ。
 * - Cookie を使わない。どの画面がどれくらい開かれたかを、Vercel のダッシュボードで見る
 * - 画面は URL の #/（ハッシュ）で切りかえている（app/lib/router.ts）。Vercel の自動の数え方はハッシュを見ないので止めて、
 *   画面が変わるたびに「/success」のような道にして自分で送る
 * - 送るのは画面の名前だけ。?race=hakone&seed=… のようなクエリ（育成のシードなど）は送らない
 * - アプリ版（Capacitor）・手元の npm run dev / preview では読み込まない（main.tsx と vite.config.ts で分ける）
 */
import { inject, pageview } from '@vercel/analytics';

/** 画面の名前に使える形（router.ts の RouteName：success-new など） */
const NAME = /^[a-z][a-z-]{0,31}$/;

/** #/success?seed=… → /success。タイトル画面（#/ や空）と、形のおかしいものは / */
export function analyticsPath(hash: string): string {
  const name = hash.replace(/^#\/?/, '').split('?')[0];
  return name && name !== 'title' && NAME.test(name) ? `/${name}` : '/';
}

/** 送る直前の URL を「サイト＋画面の道」だけにする（ハッシュ・クエリを落とす） */
export function analyticsUrl(url: string): string {
  try {
    const u = new URL(url);
    return u.origin + (u.hash ? analyticsPath(u.hash) : u.pathname);
  } catch {
    return url;
  }
}

export function startAnalytics(): void {
  // スクリプトと送り先の道は、Vercel がビルドのときに渡す設定（vite.config.ts）。空なら決まりの /_vercel/insights/
  const config = (import.meta.env.VITE_VERCEL_OBSERVABILITY_CLIENT_CONFIG as string | undefined) || undefined;
  inject(
    {
      mode: 'production',
      disableAutoTrack: true,
      beforeSend: (event) => ({ ...event, url: analyticsUrl(event.url) }),
    },
    config,
  );
  let last = '';
  const send = (): void => {
    const path = analyticsPath(window.location.hash);
    // 同じ画面のまま、クエリだけ変わったときは数えない
    if (path === last) return;
    last = path;
    pageview({ route: path, path });
  };
  send();
  window.addEventListener('hashchange', send);
}
