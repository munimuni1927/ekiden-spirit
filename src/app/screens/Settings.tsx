import { useEffect, useState } from 'react';
import { Button } from '../components/Button';
import { IconExternal } from '../components/Icons';
import { Modal } from '../components/Modal';
import { NextRaceBar } from '../components/NextRaceBar';
import { Card, ScreenHeader } from '../components/Parts';
import { Tabs } from '../components/Tabs';
import { BALANCE } from '../../core/balance';
import { normalizeLedger, toDateKey } from '../../core/ads/ledger';
import { useReady } from '../lib/ready';
import { navigate } from '../lib/router';
import { paidPt } from '../../core/shop/shop';
import { showToast, useGame, type TextSpeed } from '../store/gameStore';
import { TransferCard } from './settings/Transfer';
import { playSe, type Volume } from '../audio/sound';
import { APP_VERSION } from '../lib/version';
import { APP_STORE_URL, appLinkKind } from '../lib/appLink';

const AD_NAMES: Record<string, string> = {
  exp_boost: '練習・大会のあと（経験点ボーナス）',
  stamina_recover: '体力の回復',
  meet_bonus: '記録会のあと（経験点ボーナス）',
  ending_bonus: '4年間の終了（ボーナス）',
  profile_draw: '経歴ガチャをもう1回',
  runner_draw: 'スカウトを1回',
};

/** 削除するボタンを押せるようになるまでの秒数 */
const DELETE_LOCK_S = 2;

function formatSavedAt(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function SettingsScreen() {
  const { loaded, hasSave, lastSavedAt, saveNow, clearData, ui, setUi, save, shopOn } = useGame();
  const ledger = normalizeLedger(save.adLedger, toDateKey(new Date()));
  const [confirm, setConfirm] = useState(false);
  const [count, setCount] = useState(DELETE_LOCK_S);
  const [busy, setBusy] = useState(false);
  useReady(loaded);
  const appKind = appLinkKind();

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
        <Card title="引き継ぎ（PC ⇄ 携帯）">
          <TransferCard />
        </Card>
        {appKind && (
          <Card title="アプリ版（iPhone）">
            <p className="card__text">App Store で iPhone 版を配信しています（無料）。上の「引き継ぎ」で引き継ぎコードを作って、アプリで読み込めば、このブラウザの続きから遊べます。</p>
            <a className="link-row" href={APP_STORE_URL} target="_blank" rel="noopener">
              <span>App Storeで見る</span>
              <IconExternal size={20} />
            </a>
          </Card>
        )}
        {shopOn && (
          <Card title="ショップ">
            <p className="card__text">広告なしパック・応援パック・スカウトpt。買ったパックの復元もここから</p>
            <Button onClick={() => navigate('shop', { from: 'settings' })}>ショップを開く</Button>
          </Card>
        )}
        <Card title="音">
          <div className="setting-row">
            <span className="setting-row__label">効果音</span>
            <Tabs<'on' | 'off'>
              label="効果音"
              options={[
                { id: 'on', label: 'オン' },
                { id: 'off', label: 'オフ' },
              ]}
              value={ui.soundSe ? 'on' : 'off'}
              onChange={(v) => void setUi({ soundSe: v === 'on' })}
            />
          </div>
          <div className="setting-row">
            <span className="setting-row__label">BGM</span>
            <Tabs<'on' | 'off'>
              label="BGM"
              options={[
                { id: 'on', label: 'オン' },
                { id: 'off', label: 'オフ' },
              ]}
              value={ui.soundBgm ? 'on' : 'off'}
              onChange={(v) => void setUi({ soundBgm: v === 'on' })}
            />
          </div>
          <div className="setting-row">
            <span className="setting-row__label">音量</span>
            <Tabs<Volume>
              label="音量"
              options={[
                { id: 'low', label: '小' },
                { id: 'mid', label: '中' },
                { id: 'high', label: '大' },
              ]}
              value={ui.soundVolume}
              onChange={(v) => {
                void setUi({ soundVolume: v }).then(() => playSe('result'));
              }}
            />
            <small className="muted">音はすべてこのゲームのために作った合成音です。携帯のマナーモードでは鳴らないことがあります</small>
          </div>
        </Card>
        <Card title="表示と説明">
          <div className="setting-row">
            <span className="setting-row__label">テキストの速さ</span>
            <Tabs<TextSpeed>
              label="テキストの速さ"
              options={[
                { id: 'slow', label: '遅い' },
                { id: 'normal', label: 'ふつう' },
                { id: 'fast', label: '速い' },
                { id: 'instant', label: '一瞬' },
              ]}
              value={ui.textSpeed}
              onChange={(v) => void setUi({ textSpeed: v })}
            />
          </div>
          <div className="setting-row">
            <span className="setting-row__label">演出を短くする</span>
            <Tabs<'on' | 'off'>
              label="演出を短くする"
              options={[
                { id: 'off', label: 'オフ' },
                { id: 'on', label: 'オン' },
              ]}
              value={ui.fastFx ? 'on' : 'off'}
              onChange={(v) => void setUi({ fastFx: v === 'on' })}
            />
            <small className="muted">跳ねる数字の止まる時間を半分に、メンバー発表のためを省きます</small>
          </div>
          <div className="setting-row">
            <span className="setting-row__label">はじめての説明</span>
            <Button
              className="btn--small"
              disabled={ui.guidesSeen.length === 0}
              onClick={() => {
                void setUi({ guidesSeen: [] });
                showToast('育成・監督・自分で走るときに、説明をもう一度出します');
              }}
            >
              もう一度見る
            </Button>
          </div>
        </Card>
        <Card title="データ">
          <Button variant="danger" disabled={!hasSave} onClick={() => setConfirm(true)}>
            データを削除
          </Button>
        </Card>
        <Card title="広告（ごほうび）">
          <ul className="ad-count">
            {Object.entries(BALANCE.ads.dailyLimit).map(([k, limit]) => (
              <li key={k}>
                <span>{AD_NAMES[k] ?? k}</span>
                <b>今日あと {Math.max(0, limit - (ledger.counts[k as keyof typeof ledger.counts] ?? 0))}回</b>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="その他">
          <a className="link-row" href="./privacy.html" target="_blank" rel="noopener">
            <span>プライバシーポリシー</span>
            <IconExternal size={20} />
          </a>
          <a className="link-row" href="./terms.html" target="_blank" rel="noopener">
            <span>利用規約</span>
            <IconExternal size={20} />
          </a>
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
        <p>セーブデータがすべて消え、元に戻せません{paidPt(save.shop) > 0 ? `（買ったスカウトpt ${paidPt(save.shop).toLocaleString('ja-JP')}pt は残ります）` : ''}</p>
      </Modal>
    </div>
  );
}
