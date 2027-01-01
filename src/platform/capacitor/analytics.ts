/**
 * アプリ版（iPhone・Android）のアクセス解析：Firebase の Google アナリティクス（@capacitor-firebase/analytics）。main.tsx から呼ぶ。
 * - AdMob とリンクして、広告の収益と「遊んでいる人の数・続けて遊ぶ割合」をいっしょに見るため（docs/spec.md の 6-23）
 * - 起動・遊んだ時間・広告の表示などは Firebase が自分で数える。こちらから送るのは「どの画面を開いたか」だけ
 * - 画面は URL の #/（ハッシュ）で切りかえている（app/lib/router.ts）。送るのは画面の名前だけで、?seed=… などのクエリは送らない
 * - プラグインの JS（@capacitor-firebase/analytics）は import しない。ブラウザ用の中身が Firebase の JS 一式を読み込んで、
 *   Web 版のファイルが大きくなるため。アプリの中の Firebase（iOS・Android の SDK）を名前で直接よぶ
 * - 設定ファイル（GoogleService-Info.plist・google-services.json）が無いアプリでは Firebase が動かないが、遊ぶのには困らない
 */
import { registerPlugin } from '@capacitor/core';
import type { FirebaseAnalyticsPlugin } from '@capacitor-firebase/analytics';

/** 画面の名前に使える形（router.ts の RouteName：success-new など） */
const NAME = /^[a-z][a-z-]{0,31}$/;

/** #/success?seed=… → success。空・#/・形のおかしいものは title */
export function screenNameOf(hash: string): string {
  const name = hash.replace(/^#\/?/, '').split('?')[0];
  return name && NAME.test(name) ? name : 'title';
}

export function startNativeAnalytics(): void {
  const firebase = registerPlugin<FirebaseAnalyticsPlugin>('FirebaseAnalytics');
  let last = '';
  const send = (): void => {
    const name = screenNameOf(window.location.hash);
    // 同じ画面のまま、クエリだけ変わったときは数えない
    if (name === last) return;
    last = name;
    firebase.setCurrentScreen({ screenName: name, screenClassOverride: name }).catch(() => {
      // 送れなくても、ふつうに遊べる
    });
  };
  send();
  window.addEventListener('hashchange', send);
}
