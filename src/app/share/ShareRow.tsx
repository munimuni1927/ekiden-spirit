/**
 * 走り終わったあとのシェア（spec 6-27、ui-design 5-40）：「Xで共有」と「画像でシェア」。
 * - Xで共有：X の投稿画面を、文とアドレスを入れて開く（X の決まりで画像は渡せない）
 * - 画像でシェア：シェアのシート（画像と文を、端末の共有シートから X などに渡す）
 */
import { useState } from 'react';
import { IconShare } from '../components/Icons';
import { services, useGame } from '../store/gameStore';
import { shareWho } from './build';
import { SHARE_URL } from './draw';
import { ShareSheet, type ShareRequest } from './ShareSheet';

/** 順位とタイムのすぐ下に置く。make は押したときに呼ぶ */
export function ShareRow({ make }: { make(): ShareRequest | null }) {
  const [req, setReq] = useState<ShareRequest | null>(null);
  const postX = () => {
    const r = make();
    if (r) services.share.postToX(r.text, SHARE_URL);
  };
  return (
    <div className="share-row">
      <button type="button" className="x-btn" onClick={postX}>
        Xで共有
      </button>
      <button type="button" className="x-btn x-btn--image" onClick={() => setReq(make())}>
        <IconShare size={18} />
        画像でシェア
      </button>
      <ShareSheet req={req} who={shareWho(useGame.getState().save)} onClose={() => setReq(null)} />
    </div>
  );
}
