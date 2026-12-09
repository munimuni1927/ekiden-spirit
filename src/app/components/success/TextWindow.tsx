/** テキストウィンドウ（docs/ui-design.md 4-9）：名前帯・文字送り・選択肢 */
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { animOff } from '../../lib/motion';
import { isAnimOffByUrl } from '../../lib/router';
import type { Speaker } from '../../lib/successUi';
import { TEXT_MS, useGame } from '../../store/gameStore';

/** 文字を 1 文字ずつ出す。tap() で「表示しきる」。finished が true になったら次へ進める */
export function useTypewriter(text: string, instant = false): { shown: string; rest: string; finished: boolean; skip(): void } {
  const speed = useGame((s) => s.ui.textSpeed);
  const ms = instant || isAnimOffByUrl() ? 0 : TEXT_MS[speed];
  const [n, setN] = useState(ms === 0 ? text.length : 0);
  useEffect(() => {
    if (ms === 0) {
      setN(text.length);
      return;
    }
    setN(0);
    let i = 0;
    const id = window.setInterval(() => {
      i += 1;
      setN(i);
      if (i >= text.length) window.clearInterval(id);
    }, ms);
    return () => window.clearInterval(id);
  }, [text, ms]);
  const skip = useCallback(() => setN(text.length), [text]);
  return { shown: text.slice(0, n), rest: text.slice(n), finished: n >= text.length, skip };
}

export function NameBand({ speaker, className = '' }: { speaker: Pick<Speaker, 'name' | 'sub' | 'bg' | 'fg'>; className?: string }) {
  return (
    <span className={`name-band ${className}`} style={{ '--band-bg': speaker.bg, '--band-fg': speaker.fg } as CSSProperties}>
      <span className="name-band__in">
        <b>{speaker.name}</b>
        {speaker.sub && <small>{speaker.sub}</small>}
      </span>
    </span>
  );
}

/** 本文だけのウィンドウ。タップで表示しきる → もう一度で onNext */
export function TextWindow({
  speaker,
  text,
  onNext,
  small = false,
  tools,
  className = '',
  label,
  instant = false,
}: {
  speaker?: Speaker | null;
  text: string;
  onNext?: () => void;
  small?: boolean;
  /** 右上の小さいボタン（ログ・早送り） */
  tools?: ReactNode;
  className?: string;
  label?: string;
  instant?: boolean;
}) {
  const t = useTypewriter(text, instant);
  const tap = () => {
    if (!t.finished) t.skip();
    else onNext?.();
  };
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        const el = document.activeElement as HTMLElement | null;
        if (el && el !== document.body && el !== ref.current && el.closest('button,input,textarea,select')) return;
        e.preventDefault();
        tap();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  return (
    <div className={`twin ${small ? 'twin--small' : ''} ${className}`}>
      {speaker && <NameBand speaker={speaker} className="twin__name" />}
      {tools && <div className="twin__tools">{tools}</div>}
      <div className="twin__shadow">
        <div ref={ref} className="twin__box" role="dialog" aria-label={label ?? '会話'} tabIndex={0} onClick={tap}>
          <p className="twin__text" aria-hidden="true">
            {t.shown}
            {t.rest && <span style={{ visibility: 'hidden' }}>{t.rest}</span>}
          </p>
          <p className="visually-hidden" aria-live="polite">
            {t.finished ? text : ''}
          </p>
          {onNext && t.finished && <i className="twin__next" aria-hidden="true" />}
        </div>
      </div>
    </div>
  );
}

/** 選択肢（最大 3）。出てから 300ms は押せない。選んだ選択肢が光り、他は消える */
export function Choices({ labels, onPick, picked }: { labels: string[]; onPick(i: number): void; picked: number | null }) {
  const [armed, setArmed] = useState(false);
  const [focus, setFocus] = useState(0);
  useEffect(() => {
    setArmed(false);
    const id = window.setTimeout(() => setArmed(true), animOff() ? 0 : 300);
    return () => window.clearTimeout(id);
  }, [labels]);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const n = (focus + (e.key === 'ArrowDown' ? 1 : labels.length - 1)) % labels.length;
      setFocus(n);
      refs.current[n]?.focus();
    }
  };
  return (
    <div className="choices" role="group" aria-label="選択肢" onKeyDown={onKey}>
      {labels.map((l, i) => (
        <button
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="button"
          className={`choice ${picked === i ? 'is-picked' : picked !== null ? 'is-faded' : ''}`}
          style={{ '--n': i } as CSSProperties}
          disabled={!armed || picked !== null}
          onClick={() => onPick(i)}
        >
          <span className="choice__mark" aria-hidden="true">
            ▶
          </span>
          {l}
        </button>
      ))}
    </div>
  );
}
