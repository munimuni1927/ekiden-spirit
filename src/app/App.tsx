import { useEffect } from 'react';
import { ToastHost } from './components/Toast';
import { isAnimOffByUrl, useRoute } from './lib/router';
import { CardsScreen } from './screens/Cards';
import { ManagerScreen } from './screens/Manager';
import { ManagerNewScreen } from './screens/ManagerNew';
import { ObEkidenScreen } from './screens/ObEkiden';
import { ModesScreen } from './screens/Modes';
import { OrderScreen } from './screens/Order';
import { ResultScreen } from './screens/Result';
import { SelectScreen } from './screens/Select';
import { SettingsScreen } from './screens/Settings';
import { SuccessScreen } from './screens/Success';
import { SuccessNewScreen } from './screens/SuccessNew';
import { TitleScreen } from './screens/Title';
import { WatchScreen } from './screens/Watch';
import { useGame } from './store/gameStore';

/** 駅伝育成ゲーム：フェーズ2（大会モード＝観戦）の画面。ハッシュで画面を切り替える */
export function App() {
  const route = useRoute();
  const load = useGame((s) => s.load);

  useEffect(() => {
    void load();
  }, [load]);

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
    default:
      screen = <TitleScreen />;
  }

  return (
    <div className="app" data-screen={route.name}>
      <div key={route.key} className="app__screen">
        {screen}
      </div>
      <ToastHost aboveControls={route.name === 'watch'} />
    </div>
  );
}
