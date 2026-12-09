import type { CSSProperties } from 'react';
import { navigate } from '../lib/router';
import { useReady } from '../lib/ready';

/** 5色の点（大学カラー風の装飾）。色は大学データではなくトークンのランク色を借りる */
const DOTS = ['--c-rank-f-bg', '--c-rank-a-bg', '--c-rank-d-bg', '--c-rank-c-bg', '--c-rank-e-bg'];

export function TitleScreen() {
  useReady(true);
  return (
    <button type="button" className="title-screen" aria-label="スタート" onClick={() => navigate('modes')}>
      <span className="title-screen__band" aria-hidden="true" />
      <span className="title-screen__dots" aria-hidden="true">
        {DOTS.map((c, i) => (
          <i key={c} style={{ background: `var(${c})`, animationDelay: `${i * -0.35}s`, '--i': i } as CSSProperties} />
        ))}
      </span>
      <span className="title-screen__head">
        <span className="title-screen__name">駅伝育成ゲーム</span>
        <span className="title-screen__en">EKIDEN (仮)</span>
      </span>
      <span className="title-screen__tap">
        <span className="title-screen__tap-text">タップしてスタート</span>
      </span>
      <span className="title-screen__foot">v0.2　© 架空の大学のみ登場</span>
    </button>
  );
}
