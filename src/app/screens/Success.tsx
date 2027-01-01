/**
 * 育成モードの画面をまとめる（docs/ui-design.md 5章）。
 * ゲームの進み方は core の SuccessGame が決める。ここは「いまどの画面を出すか」だけを持つ。
 * URL：#/success?uni=<大学ID>&seed=demo&turn=<N>&view=event|ability|meet|camp|selection|ending&anim=0（スクリーンショット用）
 */
import { useCallback, useEffect, useState } from 'react';
import { autoAdvanceTo } from '../../core/success/autoplay';
import { SuccessGame, type RaceOutcome, type TeamRaceInfo } from '../../core/success/game';
import type { RaceSession } from '../../core/race/session';
import { formatTime } from '../../core/runner/performance';
import { SUCCESS_DATA } from '../../data/success';
import { Button } from '../components/Button';
import { IconCrown } from '../components/Icons';
import { GuideSheet, useGuide } from '../components/GuideSheet';
import { Modal } from '../components/Modal';
import { AdBox, ChangeChips, PopNumbers } from '../components/success/Widgets';
import { SxHeader } from '../components/success/Rows';
import { useReady } from '../lib/ready';
import { currentParams, navigate } from '../lib/router';
import { peekEntry, registerEntry, sessionKey } from '../lib/sessions';
import { RACE_NAMES } from '../lib/successUi';
import { careerRunShareRequest } from '../share/build';
import { ShareRow } from '../share/ShareRow';
import { showToast, useGame } from '../store/gameStore';
import { AbilityUp } from './success/AbilityUp';
import { Announce } from './success/Announce';
import { CampSelect } from './success/CampSelect';
import { Ending } from './success/Ending';
import { EventScene } from './success/EventScene';
import { Home } from './success/Home';
import { MeetSelect } from './success/MeetSelect';
import { PreRace } from './success/PreRace';

type View = 'home' | 'event' | 'ability' | 'meet' | 'camp' | 'selection' | 'prerace' | 'ending' | 'raceresult';
const VIEWS: View[] = ['home', 'event', 'ability', 'meet', 'camp', 'selection', 'prerace', 'ending', 'raceresult'];

// ---------------------------------------------------------------- URL からゲームを作る（スクリーンショット用）

const bootCache = new Map<string, { game: SuccessGame; view: View | null }>();

/** 保存してある状態が最初から使えるように、sessionStorage にも置く（同じ URL を開き直すと速い） */
function bootKey(uni: string, seed: string, turn: number): string {
  return `ekiden-sx-boot:${uni}:${seed}:${turn}`;
}

function bootFromUrl(): { game: SuccessGame; view: View | null } | null {
  const p = currentParams();
  const uni = p.get('uni');
  if (!uni) return null;
  const seed = p.get('seed') || 'demo';
  const turn = Math.max(0, Number(p.get('turn') ?? 0) || 0);
  const viewRaw = p.get('view') as View | null;
  const view = viewRaw && VIEWS.includes(viewRaw) ? viewRaw : null;
  const key = `${bootKey(uni, seed, turn)}:${view ?? ''}:${p.get('ev') ?? ''}`;
  const hit = bootCache.get(key);
  if (hit) return hit;
  let game: SuccessGame | null = null;
  try {
    const raw = sessionStorage.getItem(bootKey(uni, seed, turn));
    if (raw) game = SuccessGame.load(SUCCESS_DATA, JSON.parse(raw));
  } catch {
    game = null;
  }
  if (!game) {
    game = SuccessGame.create(SUCCESS_DATA, { universityId: uni, startYear: useGame.getState().save.settings.startYear, seed });
    autoAdvanceTo(game, turn);
    try {
      sessionStorage.setItem(bootKey(uni, seed, turn), JSON.stringify(game.state));
    } catch {
      // 保存できなくても動く
    }
  }
  prepareForView(game, view, p.get('ev'));
  const out = { game, view };
  bootCache.set(key, out);
  return out;
}

/** 指定の画面が見られる状態にする（ゲームのルールは変えず、状態だけ整える） */
function prepareForView(g: SuccessGame, view: View | null, evId?: string | null): void {
  const st = g.state;
  if (view === 'event') {
    // ev= で見たいイベントを指定できる（スクショ・確認用）
    const want = evId ? g.data.events.find((e) => e.id === evId) : undefined;
    if (want) {
      st.pendingEvents.length = 0;
      st.pendingEvents.push({ eventId: want.id });
    } else if (!g.nextEvent()) {
      const ty = g.date.turnInYear;
      const def =
        g.data.events.find((e) => e.choices && !e.trigger.charId && e.trigger.turnInYear && ty >= e.trigger.turnInYear[0] && ty <= e.trigger.turnInYear[1]) ??
        g.data.events.find((e) => e.choices && !e.trigger.charId) ??
        g.data.events[0];
      st.pendingEvents.push({ eventId: def.id });
    }
    return;
  }
  // それ以外は、残っているイベントを先に片づけておく
  for (let ev = g.nextEvent(); ev; ev = g.nextEvent()) g.resolveEvent(ev.def.choices ? 0 : undefined);
  if (view === 'ability') for (const k of ['speed', 'endurance', 'technique', 'mental'] as const) st.exp[k] += 60;
}

// ---------------------------------------------------------------- 画面

export function SuccessScreen() {
  const loaded = useGame((s) => s.loaded);
  const storeGame = useGame((s) => s.game);
  const hasSave = useGame((s) => !!s.save.success);
  const adoptGame = useGame((s) => s.adoptGame);
  const resumeGame = useGame((s) => s.resumeGame);
  const [boot] = useState(() => bootFromUrl());

  useEffect(() => {
    if (boot) adoptGame(boot.game);
  }, [boot, adoptGame]);
  useEffect(() => {
    if (!boot && loaded && !storeGame) {
      if (!resumeGame()) navigate('success-new', {}, true);
    }
  }, [boot, loaded, storeGame, resumeGame]);

  const game = boot?.game ?? storeGame;
  if (!game) return <div className="sx-screen sx-blank" aria-busy="true" data-has-save={hasSave} />;
  return <SuccessGameView game={game} initialView={boot?.view ?? null} />;
}

function SuccessGameView({ game, initialView }: { game: SuccessGame; initialView: View | null }) {
  useGame((s) => s.rev);
  const commit = useGame((s) => s.commit);
  const link = useGame((s) => s.successRace);
  const setLink = useGame((s) => s.setSuccessRace);
  const saveNow = useGame((s) => s.saveNow);

  const route = useCallback((): View => {
    if (game.state.finished) return 'ending';
    if (game.nextEvent()) return 'event';
    if (game.needsCampChoice) return 'camp';
    return 'home';
  }, [game]);

  const [view, setView] = useState<View>(() => {
    if (initialView) return initialView;
    if (currentParams().get('view') === 'raceresult' && useGame.getState().successRace?.outcome) return 'raceresult';
    return route();
  });
  const [loading, setLoading] = useState<string | null>(null);
  const [race, setRace] = useState<{ session: RaceSession; info: TeamRaceInfo } | null>(null);
  const [menu, setMenu] = useState(false);
  const guide = useGuide('success', view === 'home');
  useReady(!loading && (view !== 'selection' || race !== null));

  const withLoading = useCallback((msg: string, fn: () => void) => {
    setLoading(msg);
    window.setTimeout(() => {
      try {
        fn();
      } finally {
        setLoading(null);
      }
    }, 50);
  }, []);

  /** 次のターンへ（大会の計算が入ることがあるので読み込み中を出す） */
  const advanceTurn = useCallback(() => {
    withLoading('次へ進めています…', () => {
      const r = game.advance();
      commit();
      const t = r.changes.filter((c) => c.text.length > 0).slice(0, 2);
      if (t.length > 0) showToast(t.map((c) => c.text).join('／'));
      setRace(null);
      setView(route());
    });
  }, [game, commit, route, withLoading]);

  /** 行動のあと：残っているイベントを見てから次のターンへ */
  const afterAction = useCallback(() => {
    setLink(null);
    if (game.nextEvent()) setView('event');
    else advanceTurn();
  }, [game, setLink, advanceTurn]);

  /** イベントが全部終わったとき：行動のあとなら次のターンへ、ターンの始めなら育成メインへ */
  const eventsDone = useCallback(() => {
    if (game.state.finished) setView('ending');
    else if (game.acted) advanceTurn();
    else setView(route());
  }, [game, advanceTurn, route]);

  const startRace = useCallback(() => {
    withLoading('大会の準備中…（出場校とメンバーを決めています）', () => {
      const r = game.prepareTeamRace();
      if (!r) return;
      commit();
      setRace(r);
      setView('selection');
    });
  }, [game, commit, withLoading]);

  // URL で選考の画面を直接開いたとき
  useEffect(() => {
    if (initialView === 'selection' || initialView === 'prerace') startRaceInit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  function startRaceInit() {
    withLoading('大会の準備中…（出場校とメンバーを決めています）', () => {
      const r = game.prepareTeamRace();
      if (!r) {
        setView('home');
        return;
      }
      setRace(r);
      setView(initialView === 'prerace' ? 'prerace' : 'selection');
    });
  }

  const runWatch = useCallback(
    (r: { session: RaceSession; info: TeamRaceInfo }) => {
      const season = game.date.season;
      const seed = `success-${game.state.seed}-${game.state.turn}`;
      registerEntry(r.info.choice, season, seed, r.session);
      setLink({ choice: r.info.choice, season, seed, key: sessionKey(r.info.choice, season, seed) });
      navigate('watch', { race: r.info.choice, season, seed, team: r.info.myTeamId });
    },
    [game, setLink],
  );

  const spectate = useCallback(() => {
    if (race) runWatch(race);
    else
      withLoading('大会の準備中…', () => {
        const r = game.prepareTeamRace();
        if (r) {
          setRace(r);
          runWatch(r);
        }
      });
  }, [race, runWatch, game, withLoading]);

  const raceKind = game.currentRace?.participation ?? null;
  const raceChoice = game.teamRaceChoice();

  let body;
  switch (view) {
    case 'event':
      // ターンが変わったら作り直す（イベントのあとに次のターンもイベントで始まると、空の画面のまま止まっていた）
      body = <EventScene key={game.state.turn} game={game} onDone={eventsDone} />;
      break;
    case 'ability':
      body = <AbilityUp game={game} onBack={() => setView('home')} />;
      break;
    case 'meet':
      body = <MeetSelect game={game} onBack={() => setView('home')} afterAction={afterAction} />;
      break;
    case 'camp':
      body = <CampSelect game={game} onDone={() => setView(route())} />;
      break;
    case 'selection':
      body = race ? (
        <Announce game={game} session={race.session} info={race.info} onGo={() => setView('prerace')} onSpectate={() => runWatch(race)} onTrain={() => setView('home')} />
      ) : (
        <div className="sx-screen sx-blank" aria-busy="true" />
      );
      break;
    case 'prerace':
      body = race ? (
        <PreRace game={game} session={race.session} info={race.info} onRun={() => runWatch(race)} onBack={() => setView('selection')} />
      ) : (
        <div className="sx-screen sx-blank" aria-busy="true" />
      );
      break;
    case 'ending':
      body = <Ending game={game} initialStep={Number(currentParams().get('step') ?? 0) || 0} />;
      break;
    case 'raceresult':
      body = <RaceResultView game={game} outcome={link?.outcome ?? null} afterAction={afterAction} />;
      break;
    default:
      body = (
        <Home
          key={game.state.turn}
          game={game}
          raceChoice={raceChoice}
          raceInfoKind={raceKind}
          loading={loading !== null}
          onAbility={() => setView('ability')}
          onMeet={() => setView('meet')}
          onRace={startRace}
          onSpectate={spectate}
          onMenu={() => setMenu(true)}
          afterAction={afterAction}
        />
      );
  }

  return (
    <div className="sx-root" data-view={view}>
      {body}
      {loading && (
        <div className="sx-loading" role="status" aria-live="polite">
          <span className="sx-loading__dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <b>{loading}</b>
        </div>
      )}
      <Modal open={menu} onClose={() => setMenu(false)} title="メニュー">
        <div className="menu-list">
          <Button
            onClick={async () => {
              await saveNow();
              setMenu(false);
              showToast('セーブしました（毎ターン自動でもセーブされます）');
            }}
          >
            セーブする
          </Button>
          <Button
            onClick={() => {
              setMenu(false);
              guide.show();
            }}
          >
            遊び方
          </Button>
          <Button onClick={() => navigate('settings')}>設定</Button>
          <Button onClick={() => navigate('title')}>タイトルへ</Button>
        </div>
      </Modal>
      <GuideSheet id="success" open={guide.open} onClose={guide.close} />
    </div>
  );
}

// ---------------------------------------------------------------- 大会のあと：あなたの走り

function RaceResultView({ game, outcome, afterAction }: { game: SuccessGame; outcome: RaceOutcome | null; afterAction(): void }) {
  const commit = useGame((s) => s.commit);
  const [extra, setExtra] = useState<{ text: string; good: boolean }[]>([]);
  useReady(true);
  const rec = outcome?.record ?? null;
  const name = outcome ? RACE_NAMES(game.university.region) : null;
  const award = rec?.marks.includes('区間賞');
  const changes = [...(outcome?.changes ?? []), ...extra];
  const link = useGame((s) => s.successRace);
  const share = () => (rec ? careerRunShareRequest(rec, link ? (peekEntry(link.key)?.session ?? null) : null, game.state.player, `育成モード ${game.date.year}年目`) : null);
  return (
    <div className="sx-screen raceres">
      <SxHeader title="あなたの走り" />
      <section className={`runcard ${award ? 'is-award' : ''}`}>
        {rec ? (
          <>
            <span className="runcard__name">{rec.name}</span>
            <div className="runcard__main">
              <span className="runcard__sect">{rec.detail}</span>
              <span className="runcard__rank">
                {rec.rank ?? '-'}
                <small>位</small>
              </span>
              <span className="runcard__time num">{formatTime(rec.timeS)}</span>
            </div>
            {award && (
              <span className="runcard__crown">
                <IconCrown size={22} /> 区間賞
              </span>
            )}
            {rec.marks
              .filter((m) => m !== '区間賞')
              .map((m) => (
                <span key={m} className="chip chip--record">
                  {m}
                </span>
              ))}
          </>
        ) : (
          <>
            <span className="runcard__name">{name ? (game.teamRaceChoice() ? RACE_NAMES(game.university.region)[game.teamRaceChoice()!] : '大会') : '大会'}</span>
            <p className="runcard__watch">応援おつかれさま。次は自分が走れるように練習しよう</p>
          </>
        )}
        {outcome?.teamRank != null && (
          <p className="runcard__team">
            チーム {outcome.teamRank}位{outcome.teamPassed === true ? '　通過！' : outcome.teamPassed === false ? '　通過ならず' : ''}
          </p>
        )}
      </section>
      {rec && <ShareRow make={share} />}
      <div className="raceres__pops">
        <PopNumbers changes={changes} />
      </div>
      <ChangeChips changes={changes} />
      <AdBox
        placement="exp_boost"
        ctx={{ inRace: false, inEvent: false }}
        onReward={() => {
          const ch = game.grantAdReward('exp_boost');
          commit();
          setExtra(ch);
        }}
      />
      <div className="raceres__next">
        <Button variant="primary" onClick={afterAction}>
          育成にもどる
        </Button>
      </div>
    </div>
  );
}
