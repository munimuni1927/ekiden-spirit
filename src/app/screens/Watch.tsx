import type { Weather } from "../../core/types/race";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { QualifierViewer } from "../../core/race/viewer";
import { formatTime } from "../../core/runner/performance";
import { QUALIFIERS } from "../../data";
import type { RaceChoice } from "../../core/race/session";
import { CourseCanvas } from "../canvas/CourseCanvas";
import { Button } from "../components/Button";
import { Modal } from "../components/Modal";
import { Tabs } from "../components/Tabs";
import { FaceBox } from "../components/success/Widgets";
import { partsFromSeed } from "../lib/face";
import { companionParts, playerParts } from "../lib/successUi";
import { useGame } from "../store/gameStore";
import { LEG_KIND_LABEL, legKind } from "../lib/course";
import { useIsSide, useReducedMotion } from "../lib/motion";
import { useReady } from "../lib/ready";
import { currentParams, navigate, raceParams } from "../lib/router";
import { usePreparedEntry, hasNextDay } from "../lib/sessions";
import {
  Controls,
  DirectiveBand,
  FeedList,
  MyRunnersBand,
  PlayerControlPanel,
  Telop,
  Ticker,
} from "./watch/Panels";
import {
  EkidenTable,
  IndividualTable,
  SplitCard,
  TeamBoardTable,
} from "./watch/Tables";
import { useRaceRunner, type Speed } from "./watch/useRaceRunner";

type Tab = "rank" | "team" | "indiv" | "feed";
type CourseView = "far" | "near" | "3d";

/** 3D観戦は選んだときだけ読み込む（three.js が大きいので） */
const Race3D = lazy(() =>
  import("../three/Race3D").then((m) => ({ default: m.Race3D })),
);

/** 予選会・選考会の「先頭集団」として個人の表に出す人数（予選会 / 選考会の1組） */
const PACK_QUALIFIER = 20;
const PACK_HEATS = 40;

function qualifierData(choice: RaceChoice) {
  if (choice === "hakone-qualifier") return QUALIFIERS.hakoneQualifier;
  if (choice === "zennihon-kanto-selection")
    return QUALIFIERS.zennihonKantoSelection;
  return null;
}

function gapWords(s: number): string {
  const n = Math.round(s);
  return n < 60 ? `${n}秒` : `${Math.floor(n / 60)}分${n % 60}秒`;
}

export function WatchScreen() {
  const p = raceParams(currentParams());
  const { entry, ready } = usePreparedEntry(p.choice, p.season, p.seed);
  // 育成モードから来たときは、自分の選手を操作できる
  const sLink = useGame((s) => s.successRace);
  const sGame = useGame((s) => s.game);
  const fromSuccess = !!(sLink && sLink.key === entry.key && sGame);
  const R = useRaceRunner(entry, ready, {
    startT: p.t,
    team: p.team,
    controlRunnerId: fromSuccess ? sGame!.state.player.id : null,
  });
  const session = entry.session;
  // PC・携帯の横向きは、左に3D（コース）、右に指示と順位
  const side = useIsSide();
  const reduced = useReducedMotion();
  // 3D が観戦のメイン（URL の view=far|near|3d で最初の表示を選べる。スクショ用）
  const [view, setView] = useState<CourseView>(() => {
    const q = currentParams().get("view");
    return q === "far" || q === "near" ? q : "3d";
  });
  // 3D の天気を URL の sky=rain|snow|cloudy|sunny（と temp=気温）で変えて見られる（スクショ用）
  const [skyQ] = useState(() => {
    const q = currentParams();
    const sky = q.get("sky");
    const temp = q.get("temp");
    return {
      sky: (sky === "rain" ||
      sky === "snow" ||
      sky === "cloudy" ||
      sky === "sunny"
        ? sky
        : null) as Weather["sky"] | null,
      temp:
        temp !== null && Number.isFinite(Number(temp)) ? Number(temp) : null,
    };
  });
  const [tabRaw, setTab] = useState<Tab | null>(null);
  const [confirmSkip, setConfirmSkip] = useState(false);
  const [drawn, setDrawn] = useState(-1);

  const { viewer, snap, info } = R;
  const kind =
    viewer?.kind ??
    (session.ekidenData
      ? "ekiden"
      : p.choice === "hakone-qualifier"
        ? "qualifier"
        : "heats");
  const isEkiden = kind === "ekiden";
  const q = qualifierData(p.choice);
  const myTeamId = R.myTeamId;
  const myInfo = myTeamId ? info(myTeamId) : null;
  // 育成モードから来たとき：指示帯の左に走っている自チームの選手の顔
  const runnerId = snap?.myRow?.runnerId ?? null;
  const companion =
    fromSuccess && runnerId ? sGame!.companionOfRunner(runnerId) : null;
  const companionDef = companion ? sGame!.companionDef(companion) : undefined;
  const face =
    fromSuccess && sGame && myInfo && runnerId ? (
      <FaceBox
        parts={
          runnerId === sGame.state.player.id
            ? playerParts(sGame)
            : companionDef
              ? companionParts(companionDef)
              : partsFromSeed(runnerId)
        }
        uniform={myInfo.color}
        size="sm"
        tone={runnerId === sGame.state.player.id ? "me" : "other"}
      />
    ) : undefined;

  // ---- タブ
  const tabs: { id: Tab; label: string }[] = isEkiden
    ? [
        { id: "rank", label: "順位" },
        { id: "feed", label: "実況" },
      ]
    : [
        { id: "team", label: "チーム" },
        { id: "indiv", label: "個人" },
        { id: "feed", label: "実況" },
      ];
  const available = tabs;
  const noBoardYet = kind === "heats" && (snap?.board?.rows.length ?? 0) === 0;
  const tab: Tab =
    tabRaw && available.some((t) => t.id === tabRaw)
      ? tabRaw
      : noBoardYet && available.some((t) => t.id === "indiv")
        ? "indiv"
        : (available[0]?.id ?? "rank");

  // ---- コース図の補助情報
  const markers = useMemo(
    () =>
      viewer instanceof QualifierViewer
        ? viewer.sim.splitsKm.map((km) => ({ km, label: `${km}km` }))
        : [],
    [viewer],
  );
  const estimated = session.ekidenData
    ? session.ekidenData.sections.some((s) => s.elevationEstimated)
    : (q?.course?.elevationEstimated ?? false);
  const countedTop = q?.format.countedTop ?? 10;

  const ariaLabel = useMemo(() => {
    if (!viewer || !snap) return "コース図。読み込み中";
    const row = snap.myRow;
    let s = "コース図。";
    if (isEkiden && row && row.sectionNo !== null) {
      const seg = viewer.course.segments.find(
        (x) => x.sectionNo === row.sectionNo,
      );
      s += `${row.sectionNo}区、${seg ? LEG_KIND_LABEL[legKind(seg.elevation)] : ""}。`;
    }
    if (snap.myRank !== null) {
      s += `自チームは ${snap.myRank}位`;
      if (isEkiden && row)
        s += row.gapS > 0.05 ? `、トップと${gapWords(row.gapS)}差` : "、トップ";
    }
    return s;
  }, [viewer, snap, isEkiden]);

  // ---- 描画の準備ができたら（スクリーンショット用の目印）
  useReady(
    ready &&
      !!viewer &&
      !!snap &&
      R.snapId > 0 &&
      (view === "3d" || drawn >= R.snapId),
  );

  // ---- キーボード：1・2・3 で速度、スペースで一時停止
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (confirmSkip || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest("input,select,textarea")) return;
      if (e.key === "1" || e.key === "2" || e.key === "3")
        R.setSpeed(([1, 4, 16] as Speed[])[Number(e.key) - 1]);
      else if (e.key === " " && !t?.closest("button,[role=tab]")) {
        e.preventDefault();
        R.togglePlay();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [R, confirmSkip]);

  const goResult = () =>
    navigate("result", { race: p.choice, season: p.season, team: myTeamId });
  const done = !!snap?.done;
  const paused = R.started && !R.playing && !done && R.countdown === null;
  const gradeOf = (id: string | null) =>
    id ? (session.runner(id)?.grade ?? null) : null;
  const borderLabel = isEkiden
    ? "ここまでシード"
    : `通過ライン ${viewer?.borderRank ?? ""}位`;

  // ---- 表の中身
  const standings = snap?.standings ?? [];
  const pack = standings.slice(
    0,
    kind === "heats" ? PACK_HEATS : PACK_QUALIFIER,
  );
  const board = snap?.board ?? null;
  const rankTable = snap ? (
    <EkidenTable
      rows={standings}
      info={info}
      myTeamId={myTeamId}
      gradeOf={gradeOf}
      changes={snap.changes}
      relays={snap.relays}
      nowMs={snap.nowMs}
      borderRank={viewer?.borderRank ?? null}
      borderLabel={borderLabel}
      flipSlow={R.speed < 16}
    />
  ) : (
    <Skeleton />
  );
  const teamPanel = snap ? (
    <>
      {kind === "qualifier" && (
        <SplitCard
          splits={snap.splits}
          info={info}
          myTeamId={myTeamId}
          borderRank={viewer?.borderRank ?? 0}
          borderLabel={borderLabel}
        />
      )}
      <TeamBoardTable
        rows={board?.rows ?? []}
        info={info}
        myTeamId={myTeamId}
        borderRank={viewer?.borderRank ?? 0}
        borderLabel={borderLabel}
        empty={
          kind === "qualifier"
            ? "最初の通過地点（5km）を過ぎると順位が出ます"
            : "最初の組が終わると順位が出ます"
        }
      />
    </>
  ) : (
    <Skeleton />
  );
  const indivPanel = snap ? (
    <IndividualTable rows={pack} info={info} myTeamId={myTeamId} />
  ) : (
    <Skeleton />
  );
  const feedPanel = (
    <FeedList
      feed={snap?.feed ?? []}
      speed={R.speed}
      srText={snap?.srText ?? ""}
    />
  );

  const panelFor = (t: Tab) =>
    t === "rank"
      ? rankTable
      : t === "team"
        ? teamPanel
        : t === "indiv"
          ? indivPanel
          : feedPanel;

  const band =
    myInfo &&
    (snap?.control ? (
      <PlayerControlPanel
        face={face}
        team={myInfo}
        row={snap.myRow}
        rank={snap.myRank}
        st={snap.control}
        playing={R.playing}
        onCommand={R.command}
      />
    ) : isEkiden ? (
      <DirectiveBand
        face={face}
        team={myInfo}
        row={snap?.myRow ?? null}
        rank={snap?.myRank ?? null}
        playing={R.playing}
        flash={R.flash}
        onDirective={R.directive}
      />
    ) : (
      <MyRunnersBand
        team={myInfo}
        standings={standings}
        myTeamId={myTeamId!}
        rank={snap?.myRank ?? null}
        label={
          kind === "qualifier"
            ? "上位10人の合計で争います"
            : (viewer?.dayLabel ?? "")
        }
      />
    ));

  return (
    <div
      className={`watch ${side ? "watch--side" : ""}`}
      data-kind={kind}
      data-view={view}
    >
      <div className="watch__panel">
        <Telop viewer={viewer} t={snap?.t ?? 0} />
        <Ticker item={snap?.feed[0]} onOpen={() => setTab("feed")} />
        <div className="course">
          {view === "3d" && viewer && info ? (
            <Suspense
              fallback={
                <div className="race3d race3d--loading">3Dを準備中…</div>
              }
            >
              <Race3D
                key={`${viewer.title}:${viewer.dayLabel}`}
                course={viewer.course}
                live={R.live}
                myTeamId={myTeamId}
                myRunnerId={fromSuccess ? sGame!.state.player.id : null}
                teamInfo={info}
                weather={
                  viewer.weather && (skyQ.sky || skyQ.temp !== null)
                    ? {
                        ...viewer.weather,
                        sky: skyQ.sky ?? viewer.weather.sky,
                        tempC: skyQ.temp ?? viewer.weather.tempC,
                      }
                    : (viewer.weather ?? null)
                }
                ariaLabel={ariaLabel}
                sash={isEkiden}
                clockStart={viewer.clockStart}
                winTitle={
                  !isEkiden
                    ? "トップでゴール"
                    : viewer.dayLabel
                      ? hasNextDay(entry)
                        ? `${viewer.dayLabel}優勝`
                        : "総合優勝"
                      : "優勝"
                }
              />
            </Suspense>
          ) : (
            <CourseCanvas
              course={viewer?.course ?? null}
              live={R.live}
              kind={kind}
              myTeamId={myTeamId}
              teamInfo={ready ? info : null}
              markers={markers}
              countedTop={countedTop}
              wide={side}
              view={view === "3d" ? "far" : view}
              noRipple={reduced}
              ariaLabel={ariaLabel}
              loadingText="コースを準備中…"
              onDrawn={setDrawn}
            />
          )}
          {viewer && !R.started && R.countdown === null && (
            <div className="course__overlay">
              <Button
                variant="primary"
                className="course__start"
                onClick={R.start}
              >
                スタート
              </Button>
            </div>
          )}
          {R.myTurn && (
            <div
              className="course__overlay"
              role="dialog"
              aria-label="あなたの出番"
            >
              <div className="myturn">
                <p className="myturn__title">あなたの出番！</p>
                <p className="myturn__text">
                  {!isEkiden
                    ? "あなたの組がスタート。"
                    : snap?.control && snap.control.bondBoost > 0
                      ? "絆のタスキを受けとった！体が軽い。"
                      : "タスキを受けとった。"}
                  <br />
                  ペースと仕掛けどころは自分で決めよう。
                </p>
                <Button variant="primary" onClick={R.goMyTurn}>
                  走り出す
                </Button>
              </div>
            </div>
          )}
          {R.countdown !== null && (
            <div className="course__overlay" aria-live="assertive">
              <span key={R.countdown} className="countdown">
                {R.countdown}
              </span>
            </div>
          )}
        </div>
        <div className="course-strip">
          <span className="course-strip__note">
            {paused ? (
              <span className="paused-label">一時停止中</span>
            ) : estimated ? (
              "標高は推定"
            ) : (
              ""
            )}
          </span>
          <Tabs<CourseView>
            onPanel
            label="コース図の表示"
            options={[
              { id: "3d", label: "3D" },
              { id: "far", label: "全体" },
              { id: "near", label: "付近" },
            ]}
            value={view}
            onChange={setView}
          />
        </div>
      </div>

      <div className="watch__body">
        {band}
        <Tabs<Tab>
          label="表示の切り替え"
          options={tabs}
          value={tab}
          onChange={setTab}
        />
        <div className="watch__scroll" role="tabpanel">
          {panelFor(tab)}
        </div>
      </div>

      <Controls
        playing={R.playing}
        done={done}
        hasNext={!!snap?.hasNext}
        speed={R.speed}
        onTogglePlay={R.togglePlay}
        onSpeed={R.setSpeed}
        onSkip={() => setConfirmSkip(true)}
        onNextDay={R.nextDay}
        onResult={goResult}
      />

      <Modal
        open={confirmSkip}
        confirm
        onClose={() => setConfirmSkip(false)}
        title="結果へ進みますか？"
        actions={
          <>
            <Button
              variant="primary"
              onClick={() => {
                setConfirmSkip(false);
                R.skipToResult(p.choice, p.season);
              }}
            >
              最後まで進める
            </Button>
            <Button variant="ghost" onClick={() => setConfirmSkip(false)}>
              やめる
            </Button>
          </>
        }
      >
        <p>
          レースを最後まで進めます{snap ? `（いま ${formatTime(snap.t)}）` : ""}
        </p>
      </Modal>
    </div>
  );
}

function Skeleton() {
  return (
    <div className="skeletons" aria-busy="true" aria-label="読み込み中">
      <div className="skeleton" />
      <div className="skeleton" />
      <div className="skeleton" />
    </div>
  );
}
