import { useEffect } from 'react';

/** 画面と Canvas の描画が終わったら <html data-ready="1"> を付ける（スクリーンショット用）。画面が変わったら外す */
export function useReady(ready: boolean): void {
  useEffect(() => {
    if (!ready) return;
    document.documentElement.dataset.ready = '1';
    return () => {
      delete document.documentElement.dataset.ready;
    };
  }, [ready]);
}
