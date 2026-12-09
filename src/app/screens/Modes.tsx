import { Button } from '../components/Button';
import { IconChevron, IconGear, IconLock } from '../components/Icons';
import { NextRaceBar } from '../components/NextRaceBar';
import { ScreenHeader } from '../components/Parts';
import { navigate } from '../lib/router';
import { useReady } from '../lib/ready';
import { showToast } from '../store/gameStore';

export function ModesScreen() {
  useReady(true);
  const locked = (name: string, sub: string) => (
    <button type="button" className="mode-locked" aria-disabled="true" onClick={() => showToast('フェーズ3で遊べるようになります')}>
      <IconLock size={20} className="mode-locked__lock" />
      <span className="mode-locked__name">{name}</span>
      <span className="chip chip--soon">準備中</span>
      <span className="visually-hidden">{sub}</span>
    </button>
  );
  return (
    <div className="screen">
      <ScreenHeader title="モードを選ぶ" back="title" />
      <main className="screen__body">
        <button type="button" className="mode-main" onClick={() => navigate('select')}>
          <span className="mode-main__stripe" aria-hidden="true" />
          <span className="mode-main__text">
            <span className="mode-main__name">大会モード（観戦）</span>
            <span className="mode-main__sub">三大駅伝と予選会を観戦</span>
          </span>
          <IconChevron size={28} />
        </button>
        <div className="mode-grid">
          {locked('サクセス', '選手を育てる')}
          {locked('選手カード', '卒業生のカード')}
        </div>
        <Button onClick={() => navigate('settings')}>
          <IconGear size={20} /> 設定
        </Button>
      </main>
      <NextRaceBar />
    </div>
  );
}
