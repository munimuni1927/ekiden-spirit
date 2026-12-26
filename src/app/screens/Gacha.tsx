/**
 * 選手ガチャの画面（spec 6-19・ui-design 5-33、route `gacha`）。いつでも開ける。
 * 入り口：モード選択の「選手カード」（カードが無いとき）・選手カードの画面・オンラインの「まだ走れません」・新春イベントの山上り
 */
import { RunnerGachaCard } from '../components/gacha/RunnerGacha';
import { SxHeader } from '../components/success/Rows';
import { Button } from '../components/Button';
import { useReady } from '../lib/ready';
import { navigate } from '../lib/router';
import { useGame } from '../store/gameStore';

export function GachaScreen() {
  const loaded = useGame((s) => s.loaded);
  const cards = useGame((s) => s.save.obCards.length);
  useReady(loaded);
  return (
    <div className="sx-root mg-root">
      <div className="sx-screen my-screen">
        <SxHeader title="選手ガチャ" onBack={() => navigate('modes')} sub={<span className="mg-date">選手カード {cards}枚</span>} />
        <RunnerGachaCard />
        {cards > 0 && <Button onClick={() => navigate('cards')}>選手カードを見る</Button>}
      </div>
    </div>
  );
}
