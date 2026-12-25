/**
 * シェアのシート（spec 6-13、ui-design 5-27）：画像を作って見せ、「シェアする」「画像を保存」「Xで投稿」を出す。
 * 画像を作る部分（images.ts）は重いので、開いたときに import() で読み込む。
 */
import { Capacitor } from '@capacitor/core';
import { useEffect, useState } from 'react';
import { Button } from '../components/Button';
import { Modal } from '../components/Modal';
import { services, showToast } from '../store/gameStore';
import { GAME_URL } from './draw';
import type { CardShareData, ResultShareData, ShareWho } from './images';

export type ShareRequest = { kind: 'result'; data: ResultShareData; text: string; fileName: string } | { kind: 'card'; data: CardShareData; text: string; fileName: string };

const SHARE_URL = `https://${GAME_URL}/`;

export function ShareSheet({ req, who, onClose }: { req: ShareRequest | null; who: ShareWho; onClose(): void }) {
  const [blob, setBlob] = useState<Blob | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!req) return;
    let alive = true;
    let made: string | null = null;
    setBlob(null);
    setUrl(null);
    setError(false);
    void (async () => {
      try {
        const m = await import('./images');
        const b = req.kind === 'result' ? await m.makeResultImage(req.data, who) : await m.makeCardImage(req.data, who);
        if (!alive) return;
        made = URL.createObjectURL(b);
        setBlob(b);
        setUrl(made);
      } catch {
        if (alive) setError(true);
      }
    })();
    return () => {
      alive = false;
      if (made) URL.revokeObjectURL(made);
    };
    // 開くたびに1回だけ作る
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [req]);

  const canShare = services.share.canShareFiles();
  const native = Capacitor.isNativePlatform();

  const share = async () => {
    if (!blob || !req) return;
    setBusy(true);
    const r = await services.share.shareImage(blob, { fileName: req.fileName, text: req.text, url: SHARE_URL });
    setBusy(false);
    if (r === 'saved') showToast('画像を保存しました');
    else if (r === 'failed') showToast('シェアできませんでした');
  };
  const save = async () => {
    if (!blob || !req) return;
    const r = await services.share.saveImage(blob, req.fileName);
    if (r === 'saved') showToast('画像を保存しました');
    else if (r === 'failed') showToast('保存できませんでした');
  };
  // パソコンなど共有シートが無いとき：X の投稿画面を開く（画像は保存したものを自分で付ける）
  const postX = () => {
    if (!req) return;
    const q = new URLSearchParams({ text: req.text, url: SHARE_URL });
    window.open(`https://x.com/intent/post?${q.toString()}`, '_blank', 'noopener');
  };

  return (
    <Modal
      open={req !== null}
      onClose={onClose}
      title="シェア"
      actions={
        <>
          {canShare && (
            <Button variant="primary" disabled={!blob} loading={busy} onClick={() => void share()}>
              シェアする
            </Button>
          )}
          {!native && (
            <Button variant={canShare ? 'secondary' : 'primary'} disabled={!blob} onClick={() => void save()}>
              画像を保存
            </Button>
          )}
          {!native && !canShare && (
            <Button disabled={!blob} onClick={postX}>
              Xの投稿画面を開く
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            閉じる
          </Button>
        </>
      }
    >
      <div className="share-preview">
        {url ? <img src={url} alt="シェアする画像" /> : error ? <p>画像を作れませんでした</p> : <div className="skeleton share-preview__wait" aria-label="画像を作っています" />}
      </div>
      {!native && !canShare && <small className="my-note">パソコンでは、画像を保存してから投稿に付けてください</small>}
    </Modal>
  );
}
