/**
 * アプリ版（Capacitor）だけで動かすこと。ブラウザ版では何もしない。
 * - サービスワーカーは使わない（アプリの中に全部入っているため）
 * - 画面のふち：viewport-fit=cover を外して、時計の帯・ノッチ・下のボタンの帯にゲームが重ならないようにする
 * - Android の「戻る」ボタン：前の画面にもどる。タイトル画面ならアプリを閉じずに裏へ回す
 */
import { Capacitor } from '@capacitor/core';

export const isNativeApp = (): boolean => Capacitor.isNativePlatform();

export function setupNativeApp(): void {
  if (!isNativeApp()) return;
  document.documentElement.classList.add('is-native');
  const vp = document.querySelector('meta[name="viewport"]');
  vp?.setAttribute('content', 'width=device-width, initial-scale=1');
  void import('@capacitor/app').then(({ App }) => {
    void App.addListener('backButton', () => {
      const h = window.location.hash;
      if (h === '' || h === '#' || h === '#/' || h.startsWith('#/?')) void App.minimizeApp();
      else window.history.back();
    });
  });
}
