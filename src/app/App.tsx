import { useEffect } from 'react';
import { installSound, setBgm } from './audio/sound';
import type { Theme } from './audio/music';
import { NewsModal } from './components/NewsModal';
import { ToastHost } from './components/Toast';
import { isAnimOffByUrl, useRoute } from './lib/router';
import { CardsScreen } from './screens/Cards';
import { ManagerScreen } from './screens/Manager';
import { ManagerNewScreen } from './screens/ManagerNew';
import { ObEkidenScreen } from './screens/ObEkiden';
import { OnlineScreen } from './screens/Online';
import { MyPageScreen } from './screens/MyPage';
import { AchievementsScreen } from './screens/Achievements';
import { ModesScreen } from './screens/Modes';
import { NewYearScreen } from './screens/NewYear';
import { ScoutScreen } from './screens/Scout';
import { ShopScreen } from './screens/Shop';
import { OrderScreen } from './screens/Order';
import { ResultScreen } from './screens/Result';
import { SelectScreen } from './screens/Select';
import { SettingsScreen } from './screens/Settings';
import { SuccessScreen } from './screens/Success';
import { SuccessNewScreen } from './screens/SuccessNew';
import { TitleScreen } from './screens/Title';
import { WatchScreen } from './screens/Watch';
import { useGame } from './store/gameStore';

/** 画面ごとのBGM（観戦はどのモードでもレースの曲） */
const BGM_OF: Partial<Record<string, Theme>> = { watch: 'race', success: 'success', 'success-new': 'success' };

let soundInstalled = false;

/** 駅伝育成ゲーム：フェーズ2（大会モード＝観戦）の画面。ハッシュで画面を切り替える */
export function App() {
  const route = useRoute();
  const load = useGame((s) => s.load);

  useEffect(() => {
    void load();
  }, [load]);

  // 音（最初のタップで鳴らせるようにする。BGM は画面ごと）
  useEffect(() => {
    if (soundInstalled) return;
    soundInstalled = true;
    installSound();
  }, []);
  useEffect(() => {
    setBgm(BGM_OF[route.name] ?? 'menu');
  }, [route.name]);

  // anim=0 のときは CSS のアニメーション・遷移をすべて切る
  useEffect(() => {
    document.documentElement.dataset.anim = isAnimOffByUrl() ? 'off' : 'on';
    document.documentElement.dataset.screen = route.name;
  }, [route.key, route.name]);

  let screen;
  switch (route.name) {
    case 'modes':
      screen = <ModesScreen />;
      break;
    case 'select':
      screen = <SelectScreen />;
      break;
    case 'order':
      screen = <OrderScreen />;
      break;
    case 'watch':
      screen = <WatchScreen />;
      break;
    case 'result':
      screen = <ResultScreen />;
      break;
    case 'settings':
      screen = <SettingsScreen />;
      break;
    case 'success':
      screen = <SuccessScreen />;
      break;
    case 'success-new':
      screen = <SuccessNewScreen />;
      break;
    case 'cards':
      screen = <CardsScreen />;
      break;
    case 'manager':
      screen = <ManagerScreen />;
      break;
    case 'manager-new':
      screen = <ManagerNewScreen />;
      break;
    case 'ob':
      screen = <ObEkidenScreen />;
      break;
    case 'online':
      screen = <OnlineScreen />;
      break;
    case 'mypage':
      screen = <MyPageScreen />;
      break;
    case 'achievements':
      screen = <AchievementsScreen />;
      break;
    case 'event':
      screen = <NewYearScreen />;
      break;
    case 'scout':
      screen = <ScoutScreen />;
      break;
    case 'shop':
      screen = <ShopScreen />;
      break;
    default:
      screen = <TitleScreen />;
  }

  return (
    <div className="app" data-screen={route.name}>
      <div key={route.key} className="app__screen">
        {screen}
      </div>
      <ToastHost aboveControls={route.name === 'watch'} />
      <NewsModal />
    </div>
  );
}
