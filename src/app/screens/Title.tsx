import { useMemo, type CSSProperties } from 'react';
import { Rng } from '../../core/rng';
import { UNIVERSITIES } from '../../data';
import { FullRunner } from '../components/face/FullRunner';
import { partsFromSeed } from '../lib/face';
import { useReady } from '../lib/ready';
import { isAnimOffByUrl, navigate } from '../lib/router';
import { APP_VERSION } from '../lib/version';
import { APP_STORE_URL, appLinkKind } from '../lib/appLink';

/** 帯の上を走るランナーの数 */
const RUNNERS = 3;

export function TitleScreen() {
  useReady(true);
  // ランナーの大学カラーと顔は毎回変える（画面確認のときは固定）。乱数は Rng を使う
  const runners = useMemo(() => {
    const rng = Rng.fromSeed(isAnimOffByUrl() ? 'title-fixed' : `title-${Date.now()}`);
    return Array.from({ length: RUNNERS }, (_, i) => ({
      parts: partsFromSeed(`title:${rng.int(0, 99999)}:${i}`),
      color: rng.pick(UNIVERSITIES).color,
    }));
  }, []);
  // Web版だけ、右上に App Store への案内（spec 6-22）
  const appKind = useMemo(appLinkKind, []);
  return (
    <div className="title-wrap">
      <button type="button" className="title-screen" aria-label="スタート" onClick={() => navigate('modes')}>
        <span className="title-screen__band" aria-hidden="true" />
        <span className="title-screen__runners" aria-hidden="true">
          {runners.map((r, i) => (
            <i key={i} className="title-screen__runner" style={{ animationDelay: `${i * -1.5}s`, '--i': i } as CSSProperties}>
              <FullRunner parts={r.parts} uniform={r.color} height={120} />
            </i>
          ))}
        </span>
        <span className="title-screen__head">
          <span className="title-screen__name">爆走！駅伝部</span>
          <span className="title-screen__sub">〜大学駅伝育成〜</span>
        </span>
        <span className="title-screen__tap">
          <span className="title-screen__tap-text">タップしてスタート</span>
        </span>
        <span className="title-screen__foot">v{APP_VERSION}　© 架空の大学のみ登場</span>
      </button>
      {/* 画面全体がボタンなので、リンクはその外に重ねる */}
      {appKind && (
        <a className="title-app" href={APP_STORE_URL} target="_blank" rel="noopener">
          <small>{appKind === 'ios' ? 'アプリ版（無料）' : 'iPhone版 配信中'}</small>
          <b>App Storeで入手</b>
        </a>
      )}
      <nav className="title-legal" aria-label="規約">
        <a href="./privacy.html" target="_blank" rel="noopener">
          プライバシーポリシー
        </a>
        <a href="./terms.html" target="_blank" rel="noopener">
          利用規約
        </a>
      </nav>
    </div>
  );
}
