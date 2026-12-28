import { useEffect, useState } from 'react';
import { TOTAL_TURNS, turnDate, formatTurnDate } from '../../core/success/calendar';
import { RACES, UNIVERSITY_MAP } from '../../data';
import { Button } from '../components/Button';
import { IconChevron, IconGear } from '../components/Icons';
import { Modal } from '../components/Modal';
import { useNewsPending } from '../components/NewsModal';
import { NextRaceBar } from '../components/NextRaceBar';
import { ScreenHeader } from '../components/Parts';
import { FaceBox } from '../components/success/Widgets';
import { partsFromSeed } from '../lib/face';
import { useReady } from '../lib/ready';
import { navigate } from '../lib/router';
import { OB_MIN } from './ObEkiden';
import { totalPt, useGame } from '../store/gameStore';
import { NEWYEAR_ID, newYearVisible, otoshidamaToday, predictPhase, yamaOpen, yamaUntilLabel } from '../../core/events/newyear';
import { nowMs } from '../lib/clock';
import { BALANCE } from '../../core/balance';
import { bannerOpen } from '../../core/gacha/scout';
import type { LoginBonus } from '../../core/gacha/points';
import { ACHIEVEMENTS, PREDICT_FIELD, SCOUT_BANNERS } from '../../data';
import { normalizeAchievements } from '../../core/achievements/achievements';

/** ログインボーナス（spec 6-19）：その日はじめてモード選択を開いたら受け取って、7日の札を出す */
function LoginBonusModal() {
  const loaded = useGame((s) => s.loaded);
  // 更新内容のお知らせが出ているあいだは待つ（閉じたら出す。spec 6-21）
  const newsPending = useNewsPending();
  const [got, setGot] = useState<LoginBonus | null>(null);
  useEffect(() => {
    if (!loaded || newsPending) return;
    const b = useGame.getState().claimLoginBonus();
    if (b) setGot(b);
  }, [loaded, newsPending]);
  const days = BALANCE.scout.points.login;
  return (
    <Modal
      open={!!got}
      onClose={() => setGot(null)}
      title="ログインボーナス"
      actions={
        <Button variant="primary" onClick={() => setGot(null)}>
          受け取った！
        </Button>
      }
    >
      {got && (
        <div className="login-bonus">
          <ol className="login-bonus__days">
            {days.map((pt, i) => (
              <li key={i} className={i + 1 < got.dayNo ? 'is-done' : i + 1 === got.dayNo ? 'is-today' : ''}>
                <small>{i + 1}日目</small>
                <b>{pt > 0 ? `${pt}pt` : '1回券'}</b>
              </li>
            ))}
          </ol>
          <p className="login-bonus__got">
            {got.dayNo}日目：<b>{got.pt > 0 ? `スカウトpt +${got.pt}` : 'スカウト1回券 ×1'}</b>
          </p>
          <small className="my-note">7日でひとまわり。休んでも、つづきからもらえます</small>
        </div>
      )}
    </Modal>
  );
}

export function ModesScreen() {
  const loaded = useGame((s) => s.loaded);
  const save = useGame((s) => s.save);
  const achGot = Object.keys(normalizeAchievements(save.achievements).unlocked).length;
  const cardFaces = useGame((s) => s.cardFaces);
  const [confirm, setConfirm] = useState(false);
  useReady(loaded);

  const st = save.success && !save.success.finished ? save.success : null;
  const ending = save.success?.finished ? save.success : null;
  const last = save.obCards[save.obCards.length - 1];
  // 右端の胸像：続きがあればその選手、なければ最新の選手カード
  const face = st
    ? { parts: partsFromSeed(st.faceSeed), color: UNIVERSITY_MAP.get(st.universityId)?.color }
    : last
      ? { parts: partsFromSeed(last.faceSeed ?? cardFaces[last.id] ?? last.runner.id), color: UNIVERSITY_MAP.get(last.runner.universityId)?.color }
      : null;
  const resumeText = st
    ? st.turn >= TOTAL_TURNS
      ? 'つづきから 卒業後（世界選手権）'
      : `つづきから ${formatTurnDate(turnDate(st.turn, st.startYear))}`
    : ending
      ? 'つづきから 4年間の終わり'
      : '選手を育てて、三大駅伝を走ろう';

  const start = () => navigate(st || ending ? 'success' : 'success-new');
  // スカウト（spec 6-19）：はじめての10連が残っているか・開催中の期間限定
  const scoutFree = BALANCE.scout.firstTenFree && !save.scout?.firstTen;
  const scoutLimited = SCOUT_BANNERS.find((b) => b.kind === 'limited' && bannerOpen(b, Date.now()));
  const mg = save.manager;
  const mgText = mg ? (mg.finished ? 'つづきから まとめ' : `つづきから ${turnDate(mg.turn, mg.startYear).year}年目`) : 'チームを率いて三大駅伝へ';
  // 新春イベントの帯（spec 6-18）：いちばんやることがあるものを出す
  const now = nowMs();
  const nyEv = save.events?.[NEWYEAR_ID] ?? {};
  const nyPhase = predictPhase(now);
  const nyGift = otoshidamaToday(now, nyEv.otoshidama ?? []) !== null;
  const nySub = nyGift
    ? '今日のお年玉を受け取ろう'
    : nyPhase === 'open' && !nyEv.predict
      ? `${PREDICT_FIELD.raceName}の順位予想 受付中`
      : nyPhase === 'revealed' && nyEv.predict && !nyEv.predictSeen
        ? '順位予想の答え合わせ'
        : yamaOpen(Date.now())
          ? `山上りタイムアタック ${yamaUntilLabel()}`
          : `${PREDICT_FIELD.raceName}の順位予想`;
  return (
    <div className="screen">
      <ScreenHeader title="モードを選ぶ" back="title" />
      <LoginBonusModal />
      <main className="screen__body screen__body--center">
        {newYearVisible(now) && (
          <button type="button" className="ny-banner" onClick={() => navigate('event')}>
            <span className="ny-banner__mark" aria-hidden="true">
              新春
            </span>
            <span className="ny-banner__text">
              <b>新春イベント開催中</b>
              <small>{nySub}</small>
            </span>
            {(nyGift || (nyPhase === 'open' && !nyEv.predict)) && <i className="ny-banner__dot" aria-label="新しいお知らせ" />}
            <IconChevron size={20} />
          </button>
        )}
        <button type="button" className="mode-main mode-main--success" onClick={start}>
          <span className="mode-main__stripe" aria-hidden="true" />
          <span className="mode-main__text">
            <span className="mode-main__name">育成モード</span>
            <span className="mode-main__sub">{resumeText}</span>
          </span>
          {face ? <FaceBox parts={face.parts} uniform={face.color ?? '#4f6bc6'} size="lg" tone="me" /> : <IconChevron size={28} />}
        </button>
        {(st || ending) && (
          <button type="button" className="mode-restart" onClick={() => setConfirm(true)}>
            最初からはじめる
          </button>
        )}
        <button type="button" className="mode-main mode-main--manager" onClick={() => navigate(mg ? 'manager' : 'manager-new')}>
          <span className="mode-main__stripe" aria-hidden="true" />
          <span className="mode-main__text">
            <span className="mode-main__name">監督モード</span>
            <span className="mode-main__sub">{mgText}</span>
          </span>
          <IconChevron size={28} />
        </button>
        <button type="button" className="mode-scout" onClick={() => navigate('scout')}>
          <span className="mode-scout__mark" aria-hidden="true">
            スカウト
          </span>
          <span className="mode-scout__text">
            <b>{scoutFree ? 'はじめての10連 無料！' : scoutLimited ? `${scoutLimited.name} 開催中` : '選手をスカウトしよう'}</b>
            <small>
              スカウトpt <b className="num">{totalPt(save).toLocaleString('ja-JP')}</b>
            </small>
          </span>
          {scoutFree && <i className="ny-banner__dot" aria-label="無料で引けます" />}
          <IconChevron size={20} />
        </button>
        <div className="mode-grid">
          <button type="button" className="mode-card" onClick={() => navigate('select')}>
            <i className="mode-card__stripe" aria-hidden="true" />
            <span className="mode-card__name">大会モード</span>
            <span className="mode-card__sub">三大駅伝を観戦</span>
          </button>
          <button type="button" className="mode-card" onClick={() => navigate('cards')}>
            <i className="mode-card__stripe" aria-hidden="true" />
            <span className="mode-card__name">選手カード</span>
            <span className="mode-card__sub">{save.obCards.length}枚</span>
          </button>
          <button type="button" className={`mode-card mode-card--ob ${save.obCards.length < OB_MIN ? 'is-locked' : ''}`} onClick={() => navigate('ob')}>
            <i className="mode-card__stripe" aria-hidden="true" />
            <span className="mode-card__name">OB駅伝</span>
            <span className="mode-card__sub">{save.obCards.length >= OB_MIN ? `${RACES.newyear.names.short}に挑む` : `カードあと${OB_MIN - save.obCards.length}枚で挑戦`}</span>
          </button>
          <button type="button" className={`mode-card mode-card--online ${save.obCards.length === 0 ? 'is-locked' : ''}`} onClick={() => navigate('online')}>
            <i className="mode-card__stripe" aria-hidden="true" />
            <span className="mode-card__name">オンライン駅伝</span>
            <span className="mode-card__sub">
              {save.online?.teamName ? `${save.online.teamName}で週の大会へ` : save.obCards.length < OB_MIN ? '個人種目はカード1枚から' : 'みんなのOBチームと走る'}
            </span>
          </button>
          <div className="mode-mini">
            <button type="button" className="mode-card mode-card--mypage" onClick={() => navigate('mypage')}>
              <span className="mode-card__name">マイページ</span>
            </button>
            <button type="button" className="mode-card mode-card--mypage mode-card--ach" onClick={() => navigate('achievements')}>
              <span className="mode-card__name">実績</span>
              <span className="mode-card__sub">
                {achGot}/{ACHIEVEMENTS.length}
              </span>
            </button>
            <button type="button" className="mode-card mode-card--settings" onClick={() => navigate('settings')}>
              <span className="mode-card__name">
                <IconGear size={20} /> 設定
              </span>
            </button>
          </div>
        </div>
      </main>
      <NextRaceBar />
      <Modal
        open={confirm}
        confirm
        onClose={() => setConfirm(false)}
        title="最初からはじめますか？"
        actions={
          <>
            <Button
              variant="primary"
              onClick={() => {
                setConfirm(false);
                navigate('success-new');
              }}
            >
              はじめる
            </Button>
            <Button variant="ghost" onClick={() => setConfirm(false)}>
              やめる
            </Button>
          </>
        }
      >
        <p>いまの育成は、新しく始めると消えます</p>
      </Modal>
    </div>
  );
}
