import { useEffect, useState } from 'react';
import { Button } from '../components/Button';
import { IconExternal } from '../components/Icons';
import { Modal } from '../components/Modal';
import { NextRaceBar } from '../components/NextRaceBar';
import { Card, ScreenHeader } from '../components/Parts';
import { useReady } from '../lib/ready';
import { showToast, useGame } from '../store/gameStore';

const APP_VERSION = '0.2';
/** 削除するボタンを押せるようになるまでの秒数 */
const DELETE_LOCK_S = 2;

function formatSavedAt(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function SettingsScreen() {
  const { loaded, hasSave, lastSavedAt, saveNow, clearData } = useGame();
  const [confirm, setConfirm] = useState(false);
  const [count, setCount] = useState(DELETE_LOCK_S);
  const [busy, setBusy] = useState(false);
  useReady(loaded);

  useEffect(() => {
    if (!confirm) return;
    setCount(DELETE_LOCK_S);
    const id = window.setInterval(() => setCount((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearInterval(id);
  }, [confirm]);

  const doSave = async () => {
    setBusy(true);
    await saveNow();
    setBusy(false);
    showToast('セーブしました');
  };
  const doDelete = async () => {
    await clearData();
    setConfirm(false);
    showToast('セーブデータを削除しました');
  };

  return (
    <div className="screen">
      <ScreenHeader title="設定" back="modes" />
      <main className="screen__body">
        <Card title="セーブ">
          <p className="card__text">{hasSave && lastSavedAt ? `最後のセーブ ${formatSavedAt(lastSavedAt)}` : 'まだセーブデータはありません'}</p>
          <Button loading={busy} onClick={doSave}>
            今すぐセーブ
          </Button>
        </Card>
        <Card title="データ">
          <Button variant="danger" disabled={!hasSave} onClick={() => setConfirm(true)}>
            データを削除
          </Button>
        </Card>
        <Card title="その他">
          <button type="button" className="link-row" onClick={() => showToast('公開時にプライバシーポリシーを掲載します')}>
            <span>プライバシーポリシー</span>
            <IconExternal size={20} />
          </button>
          <div className="link-row link-row--static">
            <span>バージョン</span>
            <span className="link-row__value">{APP_VERSION}</span>
          </div>
        </Card>
      </main>
      <NextRaceBar />
      <Modal
        open={confirm}
        confirm
        onClose={() => setConfirm(false)}
        title="データを削除しますか？"
        actions={
          <>
            <Button variant="danger" className="btn--solid-danger" disabled={count > 0} onClick={doDelete}>
              {count > 0 ? `削除する（${count}）` : '削除する'}
            </Button>
            <Button variant="ghost" onClick={() => setConfirm(false)}>
              やめる
            </Button>
          </>
        }
      >
        <p>セーブデータがすべて消え、元に戻せません</p>
      </Modal>
    </div>
  );
}
