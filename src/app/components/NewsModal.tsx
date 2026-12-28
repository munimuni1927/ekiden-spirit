/**
 * 更新内容のお知らせ（spec 6-21・ui-design 5-35）：アプリを開いたら出す。
 * 「今後表示しない」にチェックして閉じると、この端末では次の更新（お知らせの id が変わる）まで出ない。
 * チェックしなければ、アプリを開くたびに出る。観戦の画面では出さない（ほかの画面に移ったら出る）
 */
import { useState } from 'react';
import { NEWS } from '../../data';
import { navigate, useRoute } from '../lib/router';
import { useGame } from '../store/gameStore';
import { Button } from './Button';
import { Modal } from './Modal';

/** このアプリを開いているあいだに、お知らせを出すところか（読み込みずみ・まだ閉じていない・「今後表示しない」を選んでいない） */
export function useNewsPending(): boolean {
  return useGame((s) => s.loaded && !s.newsClosed && s.ui.newsHidden !== NEWS.id);
}

export function NewsModal() {
  const pending = useNewsPending();
  const route = useRoute();
  const shopOn = useGame((s) => s.shopOn);
  const [hide, setHide] = useState(false);
  const close = () => useGame.getState().closeNews(hide, NEWS.id);
  return (
    <Modal
      open={pending && route.name !== 'watch'}
      onClose={close}
      title={NEWS.title}
      actions={
        <>
          <label className="news-hide">
            <input type="checkbox" checked={hide} onChange={(e) => setHide(e.target.checked)} />
            <span>今後表示しない（次の更新まで）</span>
          </label>
          <Button variant="primary" onClick={close}>
            とじる
          </Button>
        </>
      }
    >
      <ul className="news-list">
        {NEWS.items
          .filter((it) => !it.shopOnly || shopOn)
          .map((it) => (
            <li key={it.title} className={it.tone ? `is-strong news-list--${it.tone}` : ''}>
              <b>
                {it.tag && <em className="news-tag">{it.tag}</em>}
                {it.title}
              </b>
              <span>{it.text}</span>
              {it.route && (
                <button
                  type="button"
                  className="news-go"
                  onClick={() => {
                    close();
                    navigate(it.route!);
                  }}
                >
                  見てみる
                </button>
              )}
            </li>
          ))}
      </ul>
    </Modal>
  );
}
