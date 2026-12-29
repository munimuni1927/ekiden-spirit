import { Fragment, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { formatGap, formatTime } from '../../core/runner/performance';
import { playSe } from '../audio/sound';
import type { QualifierResult } from '../../core/race/qualifier';
import type { RaceChoice, RaceSession } from '../../core/race/session';
import type { EkidenResult, SectionResult } from '../../core/types/race';
import { Button } from '../components/Button';
import { IconCheck, IconCrown, IconShare } from '../components/Icons';
import { ColorMark, IntlMark, UniPill } from '../components/Parts';
import { Tabs } from '../components/Tabs';
import { cssMs } from '../lib/motion';
import { isAnimOffByUrl, currentParams, navigate, raceParams } from '../lib/router';
import { useReady } from '../lib/ready';
import { applyTeam, dropEntry, runToEnd, usePreparedEntry } from '../lib/sessions';
import { makeTeamInfo, teamWord, type TeamInfo } from '../lib/teams';
import { useGame } from '../store/gameStore';
import { submitOnlineRun, useOnline } from '../store/onlineStore';
import { OnlineResultBox } from './Online';
import { kmText } from '../lib/format';
import { resultShareRequest, shareWho } from '../share/build';
import { ShareRow } from '../share/ShareRow';
import { ShareSheet, type ShareRequest } from '../share/ShareSheet';
import { turnDate } from '../../core/success/calendar';

type Tab = 'overall' | 'awards' | 'mine' | 'indiv';

/** 紙吹雪の数 */
const CONFETTI_COUNT = 40;
/** 紙吹雪を出している時間（ms） */
const CONFETTI_MS = 2200;
/** 動きを減らす設定のときの静止表示の長さ（ms） */
const SHOW_REDUCED_MS = 1200;
/** 予選会の通過発表：行が出る間隔（ms）。通過ライン付近は長くする */
const REVEAL_MS = 400;
const REVEAL_NEAR_BORDER_MS = 1200;
/** 結果画面を出るたびにインタースティシャル広告を出す大会（3分の間隔のルールなし。オンラインも同じ。spec 6-12） */
const MAIN_RACES: readonly RaceChoice[] = ['hakone-qualifier', 'izumo', 'zennihon', 'hakone', 'online-solo'];

/** 実績に数えた大会（同じ結果画面を開きなおしても2回数えない） */
const ACH_TRACKED = new Set<string>();

function prefersReduced(): boolean {
  return typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function ResultScreen() {
  const p = raceParams(currentParams());
  const { entry, ready } = usePreparedEntry(p.choice, p.season, p.seed);
  const session = entry.session;
  const [finished, setFinished] = useState(false);
  const [tabRaw, setTab] = useState<Tab | null>(null);
  const [showing, setShowing] = useState(false);
  const [announce, setAnnounce] = useState(0);
  const [confetti, setConfetti] = useState(false);
  const [shareReq, setShareReq] = useState<ShareRequest | null>(null);

  // 最後まで走らせて結果を出す（読み込み中を出してから）
  useEffect(() => {
    if (!ready) return;
    const id = window.setTimeout(() => {
      applyTeam(entry, p.team);
      runToEnd(entry);
      setFinished(true);
    }, 30);
    return () => window.clearTimeout(id);
  }, [ready, entry, p.team]);

  const info = useMemo(() => (finished ? makeTeamInfo(session) : null), [finished, session]);
  const ekiden: EkidenResult | null = useMemo(() => (finished ? session.ekidenResult() : null), [finished, session]);
  const qual: QualifierResult | null = useMemo(() => (finished ? session.qualifierResult() : null), [finished, session]);
  const myTeamId = session.myTeamId;

  // ---- 優勝・通過の演出の条件
  const winner = ekiden?.overall.find((t) => t.rank === 1) ?? null;
  const myOverall = ekiden?.overall.find((t) => t.teamId === myTeamId) ?? null;
  const myQual = qual?.teams.find((t) => t.teamId === myTeamId) ?? null;
  const seedCount = ekiden?.nextSeeds.length ?? 0;
  const iGotSeed = !!ekiden && !!myTeamId && ekiden.nextSeeds.includes(myTeamId);
  const celebrate = (winner?.teamId === myTeamId && !!winner) || !!myQual?.passed || iGotSeed;
  const showKind: 'win' | 'pass' | null = ekiden && winner ? 'win' : myQual?.passed ? 'pass' : null;

  const total = qual?.teams.length ?? 0;
  const skipAnim = isAnimOffByUrl();
  const reduced = prefersReduced();

  useEffect(() => {
    if (!finished) return;
    if (skipAnim || !showKind) {
      setShowing(false);
      setAnnounce(total);
      return;
    }
    setShowing(true);
    setAnnounce(0);
    const id = window.setTimeout(() => setShowing(false), reduced ? SHOW_REDUCED_MS : cssMs('--dur-show'));
    return () => window.clearTimeout(id);
  }, [finished, skipAnim, showKind, reduced, total]);

  // 予選会の通過発表：1位から順に行を出す（通過ライン付近はゆっくり）
  useEffect(() => {
    if (!qual || showing || announce >= total || skipAnim) return;
    const border = qual.passingTeams;
    const near = announce + 1 >= border - 1 && announce + 1 <= border + 1;
    const id = window.setTimeout(() => setAnnounce((a) => a + 1), reduced ? 0 : near ? REVEAL_NEAR_BORDER_MS : REVEAL_MS);
    return () => window.clearTimeout(id);
  }, [qual, showing, announce, total, skipAnim, reduced]);

  // 結果が出たときの音（自チームが優勝・通過・シードならファンファーレ）
  useEffect(() => {
    if (finished) playSe(celebrate ? 'win' : 'result');
  }, [finished]); // eslint-disable-line react-hooks/exhaustive-deps

  // 自チームが優勝・通過・シード獲得したときだけ、紙吹雪を2秒
  useEffect(() => {
    if (!finished || !celebrate || skipAnim || reduced) return;
    setConfetti(true);
    const id = window.setTimeout(() => setConfetti(false), CONFETTI_MS);
    return () => window.clearTimeout(id);
  }, [finished, celebrate, skipAnim, reduced]);

  useReady(finished && !showing && !!info);

  const solo = session.solo;
  // 個人種目のトラックは 0.1 秒まで
  const tenths = solo?.event.surface === 'track';
  const tabs: { id: Tab; label: string }[] = solo
    ? [{ id: 'indiv', label: '順位' }]
    : qual
      ? [
          { id: 'overall', label: 'チーム' },
          { id: 'indiv', label: '個人上位' },
        ]
      : [
          { id: 'overall', label: '総合' },
          { id: 'awards', label: '区間賞' },
          { id: 'mine', label: '自チーム' },
        ];
  const tab: Tab = tabRaw && tabs.some((t) => t.id === tabRaw) ? tabRaw : tabs[0].id;

  // 結果画面を出るときは、ボタンの行き先へ進む前にインタースティシャル広告をはさむ（間隔のルールで出ないことが多い。spec 6-12）。
  // 広告を待つあいだにもう一度押されないように、ボタンを止める
  const [leaving, setLeaving] = useState(false);
  const leave = (go: () => void) => () => {
    if (leaving) return;
    setLeaving(true);
    void useGame
      .getState()
      .adBreak(MAIN_RACES.includes(p.choice) || fromOnline || !!solo ? 'main_race_result' : 'race_result')
      .then(go)
      .finally(() => setLeaving(false));
  };

  const again = () => {
    dropEntry(entry.key);
    navigate(session.ekidenData ? 'order' : 'watch', { race: p.choice, season: p.season, team: myTeamId });
  };
  const toSelect = () => navigate('select', { race: p.choice, season: p.season, team: myTeamId });
  // 育成モードから来たとき：ボタンは「つづける」だけ。大会の結果を育成に反映してから「あなたの走り」へ
  const successLink = useGame((st) => st.successRace);
  const successGame = useGame((st) => st.game);
  const fromSuccess = !!successLink && successLink.key === entry.key && !!successGame;
  const goBackToSuccess = () => {
    if (!successLink || !successGame) return;
    const outcome = successGame.finishTeamRace();
    useGame.getState().commit();
    useGame.getState().setSuccessRace({ ...successLink, outcome });
    navigate('success', { view: 'raceresult' });
  };

  // 監督モードから来たとき：結果を監督モードに反映してから監督室へ
  const managerLink = useGame((st) => st.managerRace);
  const managerGame = useGame((st) => st.manager);
  const fromManager = !!managerLink && managerLink.key === entry.key && !!managerGame;
  const goBackToManager = () => {
    if (!managerLink || !managerGame) return;
    const result = managerGame.raceDone ? managerGame.state.results[managerGame.state.results.length - 1] : managerGame.finishRace();
    useGame.getState().commitManager();
    useGame.getState().setManagerRace({ ...managerLink, result });
    navigate('manager', { view: 'raceresult' });
  };

  // OB駅伝から来たとき：結果を戦績に残す
  const obKey = useGame((st) => st.obRaceKey);
  const fromOb = !!obKey && obKey === entry.key;
  const obTrial = useGame((st) => st.obTrial);
  useEffect(() => {
    if (!fromOb || obTrial || !ekiden || !myTeamId) return;
    const mine = ekiden.overall.find((t) => t.teamId === myTeamId);
    if (mine && mine.rank !== null && mine.rank !== undefined) useGame.getState().recordObResult(entry.key, mine.rank, mine.timeS);
  }, [fromOb, obTrial, ekiden, myTeamId, entry.key]);

  // オンライン駅伝から来たとき：オーダーと指示をサーバーに送り、再現したタイムを公式記録にする
  const onlineRun = useOnline((st) => st.run);
  const fromOnline = !!onlineRun && onlineRun.key === entry.key;
  useEffect(() => {
    if (finished && fromOnline) void submitOnlineRun(session, entry.viewer);
  }, [finished, fromOnline, session, entry]);

  // 実績（spec 6-13）：育成・監督・大会モードの結果を数える（OB駅伝は戦績に残すとき、オンラインは公式記録が届いたときに数える）
  useEffect(() => {
    if (!finished || fromOb || fromOnline || solo || !myTeamId || ACH_TRACKED.has(entry.key)) return;
    ACH_TRACKED.add(entry.key);
    const link = fromSuccess ? successLink : fromManager ? managerLink : null;
    useGame.getState().trackAch([
      {
        kind: 'race',
        mode: fromSuccess ? 'success' : fromManager ? 'manager' : 'free',
        race: p.choice,
        rank: myOverall?.rank ?? myQual?.rank ?? null,
        passed: !!myQual?.passed,
        seasonKey: link ? `${link.seed}:${link.season}` : undefined,
      },
    ]);
  }, [finished, fromOb, fromOnline, solo, myTeamId, entry.key, fromSuccess, fromManager, successLink, managerLink, p.choice, myOverall, myQual]);

  if (!finished || !info) {
    return (
      <div className="result">
        <div className="result__head">
          <h1 className="panel-title">{session.title || '結果'}</h1>
        </div>
        <div className="result__body" aria-busy="true">
          <div className="skeletons" aria-label="読み込み中">
            <div className="skeleton skeleton--tall" />
            <div className="skeleton" />
            <div className="skeleton" />
          </div>
        </div>
      </div>
    );
  }

  // ---- シェア（spec 6-13）：自分のチームの結果を画像に
  const modeLabel =
    fromSuccess && successGame
      ? `育成モード ${turnDate(successGame.state.turn, successGame.state.startYear).year}年目`
      : fromManager
        ? '監督モード'
        : fromOb
          ? 'OB駅伝'
          : solo
            ? 'オンライン 個人種目'
            : fromOnline
              ? 'オンライン駅伝'
              : '大会モード';
  const makeShare = () =>
    resultShareRequest({
      session,
      ekiden,
      qual,
      myTeamId,
      info,
      modeLabel,
      meRunnerId: fromSuccess && successGame ? successGame.state.player.id : null,
      official: fromOnline ? onlineRun?.result : null,
    });
  const openShare = () => {
    const req = makeShare();
    if (req) setShareReq(req);
  };

  // ---- 見出しと優勝カード
  const winnerInfo = winner ? info(winner.teamId) : null;
  const dayWinners = ekiden && ekiden.days.length > 1 ? ekiden.days.map((d) => ({ label: d.label, t: d.teams.find((x) => x.rank === 1) })) : [];
  const qualTop = qual?.teams.find((t) => t.rank === 1) ?? null;
  const qualTopInfo = qualTop ? info(qualTop.teamId) : null;

  return (
    <div className="result">
      {showing && showKind && (
        <ShowOverlay
          kind={showKind}
          team={showKind === 'win' ? (winnerInfo as TeamInfo) : info(myTeamId!)}
          timeS={showKind === 'win' ? (winner?.timeS ?? 0) : (myQual?.totalS ?? 0)}
          reduced={reduced}
          onSkip={() => setShowing(false)}
        />
      )}
      {confetti && <Confetti color={myTeamId ? info(myTeamId).color : ''} />}
      <div className="result__head">
        <h1 className="panel-title">{`${session.title} ${qual ? '結果' : '総合結果'}`}</h1>
        {myTeamId && (
          <button type="button" className="share-btn" onClick={openShare} aria-label="結果を画像でシェア">
            <IconShare size={18} />
            <span className="share-btn__label">シェア</span>
          </button>
        )}
        {winner && winnerInfo && (
          <div className="winner">
            <span className="winner__band" aria-hidden="true" />
            <IconCrown size={28} className="winner__crown" />
            <div className="winner__main">
              <span className="winner__label">優勝</span>
              <UniPill team={winnerInfo} my={winner.teamId === myTeamId} surface="paper" />
              <span className="winner__name">{winnerInfo.name}</span>
            </div>
            <span className="winner__time">{formatTime(winner.timeS)}</span>
          </div>
        )}
        {dayWinners.length > 0 && (
          <ul className="day-winners">
            {dayWinners.map((d) =>
              d.t ? (
                <li key={d.label}>
                  <span>{d.label}優勝</span> <b>{info(d.t.teamId).name}</b>
                </li>
              ) : null,
            )}
          </ul>
        )}
        {ekiden && myTeamId && <MyLegsBrief res={ekiden} session={session} myTeamId={myTeamId} />}
        {qual && qualTop && qualTopInfo && (
          <div className="winner">
            <span className="winner__band" aria-hidden="true" />
            <IconCrown size={28} className="winner__crown" />
            <div className="winner__main">
              <span className="winner__label">1位</span>
              <UniPill team={qualTopInfo} my={qualTop.teamId === myTeamId} />
              <span className="winner__name">{solo ? (qual.individuals[0]?.name ?? '') : qualTopInfo.name}</span>
            </div>
            <span className="winner__time">{qualTop.totalS !== null ? formatTime(qualTop.totalS, tenths) : ''}</span>
          </div>
        )}
        {myQual && solo && (
          // オンラインの個人種目：自分の選手の順位とタイム
          <p className={`my-verdict ${myQual.rank === 1 ? 'is-ok' : ''}`}>
            {session.runnerName(solo.myRunnerId ?? '')} {myQual.rank ?? '－'}位 {myQual.totalS !== null ? formatTime(myQual.totalS, tenths) : ''}
          </p>
        )}
        {myQual && session.worldData && !solo && (
          // 世界大会：通過はない。団体（3人の合計）か国別の順位とメダル
          <p className={`my-verdict ${myQual.rank !== null && myQual.rank <= 3 ? 'is-ok' : ''}`}>
            {info(myTeamId!).name}は {session.worldData.format.countedTop > 1 ? '団体' : '国別'} {myQual.rank ?? '－'}位
            {myQual.rank !== null && myQual.rank <= 3 && session.worldData.format.countedTop > 1 ? ` ${['金', '銀', '銅'][myQual.rank - 1]}メダル！` : ''}
          </p>
        )}
        {myQual && !session.worldData && (
          <p className={`my-verdict ${myQual.passed ? 'is-ok' : 'is-ng'}`}>
            {info(myTeamId!).name}は {myQual.rank ?? '－'}位 {myQual.passed ? '通過！' : '通過ならず'}
          </p>
        )}
        {myTeamId && <ShareRow make={makeShare} image={false} />}
      </div>

      <div className="result__body">
        {tabs.length > 1 && <Tabs<Tab> label="結果の種類" options={tabs} value={tab} onChange={setTab} />}
        <div className="result__list">
          {ekiden && tab === 'overall' && <OverallTable res={ekiden} info={info} myTeamId={myTeamId} />}
          {ekiden && tab === 'awards' && <AwardsTable res={ekiden} session={session} info={info} />}
          {ekiden && tab === 'mine' && myTeamId && <MyTeamTab res={ekiden} session={session} myTeamId={myTeamId} info={info} overall={myOverall} seedCount={seedCount} iGotSeed={iGotSeed} />}
          {qual && tab === 'overall' && <QualifierTable res={qual} info={info} myTeamId={myTeamId} announce={announce} onShowAll={() => setAnnounce(total)} />}
          {qual && tab === 'indiv' && (
            <table className="rank-table rank-table--indiv">
              <thead>
                <tr>
                  <th scope="col" className="c-rank">
                    順
                  </th>
                  <th scope="col" className="c-pill">
                    {teamWord()}
                  </th>
                  <th scope="col" className="c-team">
                    走者
                  </th>
                  <th scope="col" className="c-gap">
                    タイム
                  </th>
                </tr>
              </thead>
              <tbody>
                {qual.individuals.slice(0, solo ? qual.individuals.length : 30).map((r) => (
                  <tr key={r.runnerId} className={`rank-row ${r.teamId === myTeamId ? 'is-my' : ''}`} aria-current={r.teamId === myTeamId ? 'true' : undefined}>
                    <td className="c-rank">
                      <span className="rank-num">{r.place}</span>
                    </td>
                    <td className="c-pill">
                      <UniPill team={info(r.teamId)} my={r.teamId === myTeamId} />
                    </td>
                    <td className="c-team">
                      <span className="team-name">
                        {r.name}
                        <IntlMark on={session.runner(r.runnerId)?.international} />
                      </span>
                    </td>
                    <td className="c-gap">{formatTime(r.timeS, tenths)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <ShareSheet req={shareReq} who={shareWho(useGame.getState().save)} onClose={() => setShareReq(null)} />
      <div className="result__actions">
        {fromOnline && onlineRun && <OnlineResultBox run={onlineRun} onRetry={() => void submitOnlineRun(session, entry.viewer)} />}
        {fromSuccess ? (
          <Button variant="primary" disabled={leaving} onClick={leave(goBackToSuccess)}>
            つづける
          </Button>
        ) : fromManager ? (
          <Button variant="primary" disabled={leaving} onClick={leave(goBackToManager)}>
            監督室にもどる
          </Button>
        ) : fromOnline || solo ? (
          // オンライン（個人種目は読み込みなおしたあとも、大会選択には行けないのでここ）
          <>
            <Button disabled={leaving} onClick={leave(() => navigate('modes'))}>
              モード選択へ
            </Button>
            <Button
              variant="primary"
              disabled={onlineRun?.sending || leaving}
              onClick={leave(() => {
                useOnline.getState().setRun(null);
                navigate('online');
              })}
            >
              オンライン駅伝にもどる
            </Button>
          </>
        ) : fromOb ? (
          <>
            <Button disabled={leaving} onClick={leave(() => navigate('modes'))}>
              モード選択へ
            </Button>
            <Button
              variant="primary"
              disabled={leaving}
              onClick={leave(() => {
                useGame.getState().setObRaceKey(null);
                navigate('ob');
              })}
            >
              OB駅伝にもどる
            </Button>
          </>
        ) : (
          <>
            <Button disabled={leaving} onClick={leave(again)}>
              もう一度観る
            </Button>
            <Button variant="primary" disabled={leaving} onClick={leave(toSelect)}>
              大会選択へ
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

/** PC の結果画面の左列：自チームの区間ごとの成績を短く（スマホでは「自チーム」タブがあるので出さない） */
function MyLegsBrief({ res, session, myTeamId }: { res: EkidenResult; session: RaceSession; myTeamId: string }) {
  const rows: SectionResult[] = res.days.flatMap((d) => d.sections).filter((s) => s.teamId === myTeamId);
  if (rows.length === 0) return null;
  return (
    <section className="legs-brief" aria-label="自チームの区間成績">
      <h2 className="legs-brief__title">自チームの区間成績</h2>
      <ul>
        {rows.map((r) => (
          <li key={r.sectionNo} className={r.rank === 1 ? 'is-first' : ''}>
            <b>{r.sectionNo}区</b>
            <span className="legs-brief__name">
              {r.name}
              <IntlMark on={session.runner(r.runnerId)?.international} />
            </span>
            <span className="legs-brief__time">{formatTime(r.timeS)}</span>
            <span className="legs-brief__rank">{r.rank ?? '－'}位</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ------------------------------------------------------------------ 総合

function OverallTable({ res, info, myTeamId }: { res: EkidenResult; info: (id: string) => TeamInfo; myTeamId: string | null }) {
  const winnerS = res.overall.find((t) => t.rank === 1)?.timeS ?? res.overall[0]?.timeS ?? 0;
  const seeds = res.nextSeeds.length;
  return (
    <table className="rank-table rank-table--result">
      <thead>
        <tr>
          <th scope="col" className="c-rank">
            順
          </th>
          <th scope="col" className="c-mark">
            <span className="visually-hidden">色</span>
          </th>
          <th scope="col" className="c-team">
            {teamWord()}
          </th>
          <th scope="col" className="c-time">
            タイム
          </th>
          <th scope="col" className="c-gap">
            差
          </th>
        </tr>
      </thead>
      <tbody>
        {res.overall.map((t) => {
          const i = info(t.teamId);
          const my = t.teamId === myTeamId;
          return (
            <Fragment key={t.teamId}>
              <tr className={`rank-row ${my ? 'is-my' : ''}`} aria-current={my ? 'true' : undefined}>
                <td className="c-rank">
                  <span className="rank-num">{t.rank ?? 'OP'}</span>
                </td>
                <td className="c-mark">
                  <ColorMark color={i.color} />
                </td>
                <td className="c-team">
                  <span className="team-name">
                    {i.name}
                    {my && <span className="my-chip">MY</span>}
                  </span>
                </td>
                <td className="c-time">{formatTime(t.timeS)}</td>
                <td className="c-gap">{t.rank === 1 ? <span className="gap-top">TOP</span> : formatGap(t.timeS - winnerS)}</td>
              </tr>
              {seeds > 0 && t.rank === seeds && (
                <tr className="border-row" aria-hidden="true">
                  <td colSpan={5}>
                    <div className="border-line">
                      <span className="border-line__label">シード権</span>
                    </div>
                  </td>
                </tr>
              )}
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}

// ------------------------------------------------------------------ 区間賞

function AwardsTable({ res, session, info }: { res: EkidenResult; session: RaceSession; info: (id: string) => TeamInfo }) {
  const all = res.days.flatMap((d) => d.sections);
  const sections = session.ekidenData!.sections;
  return (
    <ul className="award-list">
      {sections.map((sec) => {
        const mine = all.filter((x) => x.sectionNo === sec.no);
        const w = mine.find((x) => x.rank === 1) ?? [...mine].sort((a, b) => a.timeS - b.timeS)[0];
        if (!w) return null;
        return (
          <li key={sec.no} className={`award-row ${w.isSectionRecord ? 'is-record' : ''}`}>
            <span className="award-row__sec">
              <b>{sec.no}区</b>
              <small>{kmText(sec.distanceKm)}</small>
            </span>
            <span className="award-row__who">
              <span className="award-row__name">
                {w.name}
                <IntlMark on={session.runner(w.runnerId)?.international} />
              </span>
              <UniPill team={info(w.teamId)} />
            </span>
            <span className="award-row__time">
              {formatTime(w.timeS)}
              {w.isSectionRecord && <span className="badge-record">区間新</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

// ------------------------------------------------------------------ 自チーム

function MyTeamTab({
  res,
  session,
  myTeamId,
  info,
  overall,
  seedCount,
  iGotSeed,
}: {
  res: EkidenResult;
  session: RaceSession;
  myTeamId: string;
  info: (id: string) => TeamInfo;
  overall: { rank: number | null; timeS: number } | null;
  seedCount: number;
  iGotSeed: boolean;
}) {
  const rows: SectionResult[] = res.days.flatMap((d) => d.sections).filter((s) => s.teamId === myTeamId);
  const sections = session.ekidenData!.sections;
  return (
    <div className="mine">
      <div className="mine__sum">
        <UniPill team={info(myTeamId)} my />
        <span className="mine__rank">
          総合 <b>{overall?.rank ?? '－'}</b>位
        </span>
        <span className="mine__time">{overall ? formatTime(overall.timeS) : ''}</span>
        {seedCount > 0 && (
          <span className={`mine__seed ${iGotSeed ? 'is-ok' : 'is-ng'}`}>
            {iGotSeed ? <IconCheck size={18} /> : null}
            {iGotSeed ? 'シード権 獲得' : 'シード権 なし'}
          </span>
        )}
      </div>
      <ul className="award-list">
        {rows.map((r) => {
          const sec = sections.find((s) => s.no === r.sectionNo);
          return (
            <li key={r.sectionNo} className={`award-row ${r.isSectionRecord ? 'is-record' : ''}`}>
              <span className="award-row__sec">
                <b>{r.sectionNo}区</b>
                <small>{sec ? kmText(sec.distanceKm) : ''}</small>
              </span>
              <span className="award-row__who">
                <span className="award-row__name">
                  {r.name}
                  <IntlMark on={session.runner(r.runnerId)?.international} />
                </span>
              </span>
              <span className="award-row__time">
                {formatTime(r.timeS)}
                {r.isSectionRecord && <span className="badge-record">区間新</span>}
              </span>
              <span className={`award-row__rank ${r.rank === 1 ? 'is-first' : ''}`}>
                {r.rank === 1 && <IconCrown size={16} />}
                {r.rank ?? '－'}位
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// ------------------------------------------------------------------ 予選会

function QualifierTable({ res, info, myTeamId, announce, onShowAll }: { res: QualifierResult; info: (id: string) => TeamInfo; myTeamId: string | null; announce: number; onShowAll(): void }) {
  return (
    <>
      {announce < res.teams.length && (
        <Button className="btn--small show-all" onClick={onShowAll}>
          すべて表示
        </Button>
      )}
      <table className="rank-table rank-table--result">
        <thead>
          <tr>
            <th scope="col" className="c-rank">
              順
            </th>
            <th scope="col" className="c-mark">
              <span className="visually-hidden">色</span>
            </th>
            <th scope="col" className="c-team">
              {teamWord()}
            </th>
            <th scope="col" className="c-time">
              合計
            </th>
            <th scope="col" className="c-gap">
              <span className="visually-hidden">通過</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {res.teams.map((t, n) => {
            const i = info(t.teamId);
            const my = t.teamId === myTeamId;
            const shown = n < announce;
            const flash = my && n === announce - 1 ? (t.passed ? 'flash-up' : 'flash-down') : '';
            return (
              <Fragment key={t.teamId}>
                <tr className={`rank-row ${my ? 'is-my' : ''} ${shown ? '' : 'is-hidden'} ${flash}`} aria-current={my ? 'true' : undefined} aria-hidden={!shown}>
                  <td className="c-rank">
                    <span className="rank-num">{t.rank ?? '－'}</span>
                  </td>
                  <td className="c-mark">
                    <ColorMark color={i.color} />
                  </td>
                  <td className="c-team">
                    <span className="team-name">
                      {i.name}
                      {my && <span className="my-chip">MY</span>}
                    </span>
                  </td>
                  <td className="c-time">{t.totalS !== null ? formatTime(t.totalS) : '－'}</td>
                  <td className="c-gap">{t.passed && <span className="chip chip--pass">通過</span>}</td>
                </tr>
                {t.rank === res.passingTeams && (
                  <tr className="border-row" aria-hidden="true">
                    <td colSpan={5}>
                      <div className="border-line">
                        <span className="border-line__label">通過ライン {res.passingTeams}位</span>
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </>
  );
}

// ------------------------------------------------------------------ 優勝・通過の演出

function ShowOverlay({ kind, team, timeS, reduced, onSkip }: { kind: 'win' | 'pass'; team: TeamInfo; timeS: number; reduced: boolean; onSkip(): void }) {
  return (
    <div
      className={`show ${reduced ? 'show--reduced' : ''}`}
      role="button"
      tabIndex={0}
      aria-label="演出をスキップ"
      onClick={onSkip}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onSkip()}
    >
      {!reduced && <span className="show__band" aria-hidden="true" />}
      <span className="show__word">{kind === 'win' ? '優勝' : '予選通過'}</span>
      <span className="show__team">{team.name}</span>
      {timeS > 0 && <span className="show__time">{formatTime(timeS)}</span>}
    </div>
  );
}

/** 紙吹雪（大学カラーと自チームの黄色の小さな四角、CSS のみ） */
function Confetti({ color }: { color: string }) {
  const pieces = useMemo(
    () =>
      Array.from({ length: CONFETTI_COUNT }, (_, i) => ({
        left: (i * 37) % 100,
        delay: ((i * 53) % 100) / 100,
        color: i % 2 === 0 ? 'var(--c-myteam)' : color,
        spin: (i * 71) % 360,
      })),
    [color],
  );
  return (
    <span className="confetti" aria-hidden="true">
      {pieces.map((c, i) => (
        <i key={i} style={{ left: `${c.left}%`, animationDelay: `${c.delay}s`, background: c.color, '--spin': `${c.spin}deg` } as CSSProperties} />
      ))}
    </span>
  );
}
