import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { ErrorBoundary } from './app/components/ErrorBoundary';
import './app/styles/tokens.css';
import './app/styles.css';
import './app/styles/success.css';
import './app/styles/manager.css';
import './app/styles/online.css';
import { isNativeApp, setupNativeApp } from './platform/capacitor/app';

// 起動できたことを index.html の見張りに知らせる
(window as unknown as { __ekidenBooted?: boolean }).__ekidenBooted = true;

// アプリ版（iPhone・Android）だけの準備
setupNativeApp();

// ブラウザの公開版だけ：サービスワーカーを登録して、ホーム画面に置けて電波がなくても開けるようにする（pwa/sw.template.js）
if (import.meta.env.PROD && !isNativeApp() && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // 登録できなくても、ふつうに遊べる
    });
  });
}

// ブラウザの公開版（Vercel でビルドした版）だけ：アクセス解析（Vercel Web Analytics。src/platform/web/analytics.ts）
if (import.meta.env.PROD && import.meta.env.VITE_ANALYTICS === '1' && !isNativeApp()) {
  void import('./platform/web/analytics')
    .then((m) => m.startAnalytics())
    .catch(() => {
      // 読み込めなくても、ふつうに遊べる
    });
}

// アプリ版（iPhone・Android）だけ：Firebase のアクセス解析に、開いた画面の名前を送る（src/platform/capacitor/analytics.ts）
if (isNativeApp()) {
  void import('./platform/capacitor/analytics')
    .then((m) => m.startNativeAnalytics())
    .catch(() => {
      // 読み込めなくても、ふつうに遊べる
    });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
