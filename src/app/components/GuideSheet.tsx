/**
 * はじめての人向けの説明（4-11、docs/ui-design.md 5-22）。
 * 見たかどうかは UiSettings.guidesSeen（端末ごと）に残す。URL に guide=<id> を付けると、見たあとでも出す（確認・スクショ用）。
 */
import { useCallback, useEffect, useState } from 'react';
import { GUIDES, type GuideId } from '../lib/guides';
import { currentParams } from '../lib/router';
import { useGame } from '../store/gameStore';
import { Button } from './Button';
import { Modal } from './Modal';

/** auto が true のとき、まだ見ていなければ自動で開く。閉じたら「見た」にする */
export function useGuide(id: GuideId, auto = true) {
  const loaded = useGame((s) => s.loaded);
  const seen = useGame((s) => s.ui.guidesSeen.includes(id));
  const setUi = useGame((s) => s.setUi);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!auto || !loaded) return;
    if (!seen || currentParams().get('guide') === id) setOpen(true);
    // 開くのは画面に入ったときの1回だけ
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, loaded]);
  const close = useCallback(() => {
    setOpen(false);
    const list = useGame.getState().ui.guidesSeen;
    if (!list.includes(id)) void setUi({ guidesSeen: [...list, id] });
  }, [id, setUi]);
  return { open, seen, show: () => setOpen(true), close };
}

export function GuideSheet({ id, open, onClose }: { id: GuideId; open: boolean; onClose(): void }) {
  const g = GUIDES[id];
  const [i, setI] = useState(0);
  useEffect(() => {
    if (open) setI(0);
  }, [open]);
  const page = g.pages[Math.min(i, g.pages.length - 1)];
  const last = i >= g.pages.length - 1;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={g.title}
      actions={
        <div className="guide__btns">
          {i > 0 && (
            <Button className="guide__prev" onClick={() => setI(i - 1)}>
              もどる
            </Button>
          )}
          <Button variant="primary" onClick={() => (last ? onClose() : setI(i + 1))}>
            {last ? (id === 'myrun' ? '走り出す' : 'はじめる') : '次へ'}
          </Button>
        </div>
      }
    >
      <div className="guide" aria-live="polite">
        {g.pages.length > 1 && (
          <p className="guide__step">
            {i + 1} / {g.pages.length}
          </p>
        )}
        <h3 className="guide__head">{page.head}</h3>
        <ul className="guide__lines">
          {page.lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
        {g.pages.length > 1 && (
          <div className="guide__dots" aria-hidden="true">
            {g.pages.map((_, k) => (
              <i key={k} className={k === i ? 'is-on' : ''} />
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}
