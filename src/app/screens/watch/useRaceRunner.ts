/**
 * レース観戦の進行役。ビューア（core）を requestAnimationFrame で進め、順位表・実況・コース図用の状態を作る。
 * ゲームの計算は core のビューアがやる。ここは「いつ・どれだけ進めるか」と「画面に出す形に直す」だけ。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { playSe } from '../../audio/sound';
import { describeEvent, isNotable } from '../../../core/commentary/commentary';
import { Rng } from '../../../core/rng';
import { HeatsViewer, QualifierViewer, type LiveStanding, type RaceViewer } from '../../../core/race/viewer';
import { formatTime } from '../../../core/runner/performance';
import type { ControlState, Directive, RaceEvent, RunnerCommand } from '../../../core/types/race';
import { COMMENTARY } from '../../../data';
import type { CanvasLive } from '../../canvas/CourseCanvas';
import { animOff, cssMs } from '../../lib/motion';
import { advanceDay, applyTeam, ensureStarted, hasNextDay, runToEnd, type SessionEntry } from '../../lib/sessions';
import { makeTeamInfo, type TeamInfo } from '../../lib/teams';
import { navigate } from '../../lib/router';
import { showToast, useGame } from '../../store/gameStore';

/**
 * 再生の速さ（1秒間に進めるレースの秒数）。3D で何が起きているか分かる速さにする。
 * - cruise：ふだん。highlight：見どころ（自チームの中継の前後・抜いた抜かれた・スパート・ゴール前）
 * - control：育成モードで自分が走っているとき
 * - relay：自チーム・先頭のタスキ渡し（中継所の手前 RELAY_SLOW_BEFORE_KM と、渡したあと RELAY_SLOW_AFTER_S）。スロー再生
 * 保存する値（1 / 4 / 16）は前のままで、名前は「じっくり／ふつう／早送り」
 */
export const SPEED_RATES: Record<Speed, { cruise: number; highlight: number; control: number; relay: number }> = {
  1: { cruise: 6, highlight: 6, control: 6, relay: 2 },
  4: { cruise: 30, highlight: 8, control: 12, relay: 3 },
  16: { cruise: 120, highlight: 20, control: 40, relay: 4 },
};
/**
 * 駅伝は区間が長いほど速く進める：1区間を「ふつう」のふだんの速さでおよそ SECTION_CRUISE_S 秒で見られるように
 * （見どころ・タスキ渡しのスローを入れて1分くらい）。箱根（約21km）で約2.9倍、出雲・全日本はほぼそのまま。
 * じっくり・育成で自分が走っているときは変えない
 */
const SECTION_CRUISE_S = 45;
/** 区間の時間の見積もりに使うペース（秒/km） */
const PACE_GUESS_S_PER_KM = 180;
export function rateScale(v: RaceViewer, speed: Speed): number {
  if (v.kind !== 'ekiden' || speed === 1 || v.course.segments.length === 0) return 1;
  const km = v.course.totalKm / v.course.segments.length;
  return Math.max(1, (km * PACE_GUESS_S_PER_KM) / (SPEED_RATES[4].cruise * SECTION_CRUISE_S));
}
/** タスキ渡しのスロー：中継所の手前（km）と、渡したあと（レース内の秒） */
const RELAY_SLOW_BEFORE_KM = 0.06;
const RELAY_SLOW_AFTER_S = 8;
export const SPEED_LABEL: Record<Speed, string> = { 1: 'じっくり', 4: 'ふつう', 16: '早送り' };
/** 自チームの出来事（抜いた・スパートなど）のあと、見どころとしてゆっくりにする長さ（レース内の秒） */
const HIGHLIGHT_EVENT_S = 45;
/** 中継所・ゴールの手前・中継の直後で、見どころにする距離（km） */
const HIGHLIGHT_BEFORE_KM = 0.5;
const HIGHLIGHT_AFTER_KM = 0.3;
/** 先頭がゴールの手前これだけに来たら、見どころにする（km） */
const HIGHLIGHT_FINISH_KM = 1.0;
/** カウントダウン（3・2・1）の1つあたり（ms） */
const COUNT_STEP_MS = 600;
/** 実況を残す最大行数 */
const FEED_MAX = 200;
/** 順位変動の ▲▼ を出しておく時間（ms） */
const DELTA_SHOW_MS = 3000;
/** 画面の更新間隔（ms）。コース図は毎フレーム描くので、ここは表のための間隔 */
const UI_INTERVAL_MS = 100;
/** 中継中（襷を渡している最中）の表示時間（レース内の秒） */
const RELAY_SHOW_S = 3;

export type Speed = 1 | 4 | 16;
export type FeedKind = 'normal' | 'record' | 'top' | 'brake' | 'my' | 'directive';

export interface FeedItem {
  id: number;
  t: number;
  text: string;
  kind: FeedKind;
}

export interface RankChange {
  /** 正が順位アップ */
  delta: number;
  until: number;
  flashDir: 'up' | 'down' | null;
  flashUntil: number;
  flashAt: number;
}

export interface BoardRow {
  teamId: string;
  rank: number;
  totalS: number | null;
  /** 前の地点・組からの変動（正が順位アップ）。なければ null */
  delta: number | null;
}

export interface SplitBoard {
  atKm: number;
  label: string;
  rows: BoardRow[];
}

export interface Snap {
  t: number;
  done: boolean;
  dayLabel: string;
  standings: LiveStanding[];
  /** 予選会・選考会のチーム順位 */
  board: { label: string; rows: BoardRow[]; borderRank: number } | null;
  splits: SplitBoard[];
  changes: Map<string, RankChange>;
  /** 襷を渡している最中のチーム → 次の区間 */
  relays: Map<string, number>;
  nowMs: number;
  feed: FeedItem[];
  srText: string;
  myRank: number | null;
  myRow: LiveStanding | null;
  /** 自分の選手（育成モード）が走っているときの状態 */
  control: ControlState | null;
  /** 見どころでゆっくり再生している */
  highlight: boolean;
  /** 自チームの区間数ぶんのうち残り何日あるか */
  hasNext: boolean;
}

function kindOf(e: RaceEvent, my: string | null): FeedKind {
  if (e.type === 'sectionRecord') return 'record';
  if ((e.type === 'relay' && e.rank === 1) || (e.type === 'finish' && e.rank === 1)) return 'top';
  if (e.type === 'brake') return 'brake';
  if (e.type === 'directive' || e.type === 'command' || e.type === 'bondRelay') return 'directive';
  if ('teamId' in e && e.teamId === my) return 'my';
  return 'normal';
}

/** 見どころになる自チームの出来事（抜いた・抜かれた・スパート・ブレーキ・絆リレー・先頭が変わった） */
function isMyHighlight(e: RaceEvent, my: string | null, rankOf: Map<string, number>): boolean {
  switch (e.type) {
    case 'pass':
      return e.teamId === my || e.passedTeamId === my || (rankOf.get(e.passedTeamId) ?? 99) === 1;
    case 'spurt':
    case 'brake':
    case 'bondRelay':
      return e.teamId === my;
    default:
      return false;
  }
}

/** 自チーム（いなければ先頭）が中継所・ゴールの近くにいる、または先頭がゴール前 */
function nearHighlight(v: RaceViewer, myRow: LiveStanding | null, st: LiveStanding[]): boolean {
  const segs = v.course.segments;
  if (segs.length === 0) return false;
  const lead = st.find((s) => !s.finished) ?? null;
  const total = v.course.totalKm;
  if (lead && total - lead.posKm <= HIGHLIGHT_FINISH_KM) return true;
  const row = myRow && !myRow.finished ? myRow : v.kind === 'ekiden' ? lead : null;
  if (!row) return false;
  for (const s of segs) {
    const end = s.startKm + s.distanceKm;
    const before = end - row.posKm;
    if (before >= 0 && before <= HIGHLIGHT_BEFORE_KM) return true;
    const after = row.posKm - s.startKm;
    if (s.startKm > 0 && after >= 0 && after <= HIGHLIGHT_AFTER_KM) return true;
  }
  return false;
}

/** 自チームか先頭が、中継所かゴールのすぐ手前にいる（rows の最初は自チーム） */
function nearRelay(v: RaceViewer, rows: (LiveStanding | null)[]): boolean {
  const segs = v.course.segments;
  for (const row of rows) {
    if (!row || row.finished) continue;
    for (let i = 0; i < segs.length; i++) {
      // ゴールは、本当の先頭（1位）か自チームだけ（2位以下が次々ゴールするたびに遅くならないよう）
      if (i === segs.length - 1 && row.rank !== 1 && row !== rows[0]) continue;
      const before = segs[i].startKm + segs[i].distanceKm - row.posKm;
      if (before >= 0 && before <= RELAY_SLOW_BEFORE_KM) return true;
    }
  }
  return false;
}

export const DIRECTIVE_LABEL: Record<Directive, string> = { push: '行け', hold: '抑えろ', chase: '前を追え' };
export const COMMAND_LABEL: Record<RunnerCommand, string> = {
  paceHold: '抑える',
  paceNormal: 'ふつう',
  pacePush: '攻める',
  attack: '仕掛ける',
  follow: 'ついていく',
  spurt: 'スパート',
};

interface Internals {
  inited: boolean;
  rng: Rng | null;
  feedId: number;
  feed: FeedItem[];
  srText: string;
  prevRank: Map<string, number>;
  changes: Map<string, RankChange>;
  relays: Map<string, { untilT: number; to: number }>;
  lastUi: number;
  expireTimer: number;
  lastDayLabel: string;
  rankOf: Map<string, number>;
  splitCount: number;
  splits: SplitBoard[];
  boardLabel: string;
  boardRanks: Map<string, number>;
  boardPrev: Map<string, number>;
  snapId: number;
  timers: number[];
  /** 自分の出番を知らせた（区間ごとに1回） */
  turnShownFor: string | null;
  /** 見どころ（自チームの出来事）でゆっくりにする終わりの時刻（レース内の秒） */
  hlUntil: number;
  /** スタート前に出た出来事（号砲の実況など）。スタートを押してから出す */
  pending: RaceEvent[];
  /** タスキ渡しのスローを続ける時刻（レース内の秒）と、今スローか */
  relayUntil: number;
  /** ゴールしたチームの総合タイム（秒） */
  finishS: Map<string, number>;
  relaySlow: boolean;
  /** 今、見どころ・自分が走っている */
  highlight: boolean;
  controlling: boolean;
}

export interface RunnerOptions {
  startT: number | null;
  team: string | null;
  /** 育成モード：自分で操作する選手（runnerId）。無ければ操作なし */
  controlRunnerId?: string | null;
}

export function useRaceRunner(entry: SessionEntry, ready: boolean, opts: RunnerOptions) {
  // 自分のチームを URL の指定に合わせる（観戦を始める前だけ。オーダーが初期化されるため）
  if (ready) applyTeam(entry, opts.team);
  const session = entry.session;
  const initialSpeed = useGame((s) => s.save.settings.raceSpeed);
  const R = useRef<Internals>({
    inited: false,
    rng: null,
    feedId: 0,
    feed: [],
    srText: '',
    prevRank: new Map(),
    changes: new Map(),
    relays: new Map(),
    lastUi: 0,
    expireTimer: 0,
    lastDayLabel: '',
    rankOf: new Map(),
    splitCount: 0,
    splits: [],
    boardLabel: '',
    boardRanks: new Map(),
    boardPrev: new Map(),
    snapId: 0,
    timers: [],
    turnShownFor: null,
    hlUntil: -1,
    pending: [],
    relayUntil: -1,
    finishS: new Map(),
    relaySlow: false,
    highlight: false,
    controlling: false,
  }).current;

  const [viewer, setViewer] = useState<RaceViewer | null>(null);
  const [started, setStarted] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [speed, setSpeedState] = useState<Speed>(initialSpeed);
  const [snap, setSnap] = useState<Snap | null>(null);
  const [flash, setFlash] = useState<Directive | null>(null);
  /** 初期の早送り（URL の t）が終わり、描画の準備が整った印にする snapId */
  const [snapId, setSnapId] = useState(0);
  /** 自分の出番が来た（止めて知らせる） */
  const [myTurn, setMyTurn] = useState(false);
  const controlId = opts.controlRunnerId ?? null;
  const speedRef = useRef(speed);
  speedRef.current = speed;
  const live = useRef<CanvasLive>({ standings: [], snapId: 0, brakes: new Set(), myRank: null });
  const info = useMemo<(id: string) => TeamInfo>(() => makeTeamInfo(session), [session]);
  const myTeamId = session.myTeamId;

  const clearTimers = () => {
    for (const id of R.timers) window.clearTimeout(id);
    R.timers = [];
  };
  useEffect(() => clearTimers, []); // eslint-disable-line react-hooks/exhaustive-deps

  /** 順位表・コース図用の状態を作り直す。UI への反映は UI_INTERVAL_MS ごと（force なら即） */
  const refresh = useCallback(
    (v: RaceViewer, force: boolean) => {
      const now = performance.now();
      const st = v.standings();
      // チームの順位（実況の選別用）。個人順位表のときはチームの最上位の個人
      R.rankOf = new Map();
      for (const s of st) if (!R.rankOf.has(s.teamId)) R.rankOf.set(s.teamId, s.rank);

      // 順位変動の▲▼とフラッシュ（駅伝のみ）
      if (v.kind === 'ekiden') {
        if (R.prevRank.size > 0) {
          for (const s of st) {
            const prev = R.prevRank.get(s.teamId);
            if (prev === undefined || prev === s.rank) continue;
            const delta = prev - s.rank;
            const ex = R.changes.get(s.teamId);
            const active = ex && ex.until > now;
            const flashOk = speedRef.current !== 16 || !ex || now - ex.flashAt >= 1000;
            R.changes.set(s.teamId, {
              delta: (active ? ex.delta : 0) + delta,
              until: now + DELTA_SHOW_MS,
              flashDir: flashOk ? (delta > 0 ? 'up' : 'down') : (ex?.flashDir ?? null),
              flashAt: flashOk ? now : (ex?.flashAt ?? -1e9),
              flashUntil: flashOk ? now + cssMs('--dur-flash') : (ex?.flashUntil ?? 0),
            });
            if (!R.expireTimer) {
              R.expireTimer = window.setTimeout(() => {
                R.expireTimer = 0;
                if (entry.viewer === v) refresh(v, true);
              }, DELTA_SHOW_MS + 100);
            }
          }
        }
        R.prevRank = new Map(st.map((s) => [s.teamId, s.rank]));
      }
      for (const [k, c] of R.changes) if (c.until <= now) R.changes.delete(k);

      // ブレーキ中のチーム
      const brakes = new Set<string>();
      for (const s of st) if (s.braking) brakes.add(s.teamId);

      // 予選会・選考会：チーム順位
      let board: Snap['board'] = null;
      if (v.kind !== 'ekiden') {
        const b = v.board();
        if (b) {
          if (R.boardLabel !== b.label) {
            R.boardPrev = R.boardRanks;
            R.boardRanks = new Map(b.rows.map((r) => [r.teamId, r.rank ?? 0]));
            R.boardLabel = b.label;
          }
          board = {
            label: b.label,
            borderRank: b.borderRank,
            rows: b.rows.map((r, i) => {
              const rank = r.rank ?? i + 1;
              const prev = R.boardPrev.get(r.teamId);
              return { teamId: r.teamId, rank, totalS: r.totalS, delta: prev ? prev - rank : null };
            }),
          };
        }
      }
      // 予選会：通過順位の速報（地点ごと）
      if (v instanceof QualifierViewer) {
        const ls = v.sim.liveSplits;
        if (ls.length !== R.splitCount) {
          R.splitCount = ls.length;
          R.splits = ls.map((s, i) => ({
            atKm: s.atKm,
            label: `${s.atKm}km`,
            rows: s.teamIds.map((teamId, n) => {
              const prev = i > 0 ? ls[i - 1].teamIds.indexOf(teamId) + 1 : 0;
              return { teamId, rank: n + 1, totalS: s.totals[n] ?? null, delta: prev > 0 ? prev - (n + 1) : null };
            }),
          }));
        }
      }

      const myRow = myTeamId ? (st.find((s) => s.teamId === myTeamId) ?? null) : null;
      const myRank = v.kind === 'ekiden' ? (myRow?.rank ?? null) : (board?.rows.find((r) => r.teamId === myTeamId)?.rank ?? null);
      const control = controlId ? v.controlState(controlId) : null;
      R.controlling = !!control;
      R.highlight = v.t < R.hlUntil || nearHighlight(v, myRow, st);
      R.relaySlow = v.kind === 'ekiden' && (v.t < R.relayUntil || nearRelay(v, [myRow, st.find((s) => !s.finished) ?? null]));
      // 1秒の途中の時計（simT）は、同じ秒のあいだは残す（順位の表示だけ更新したとき、3D の選手が一瞬止まってから飛ばないように）
      const prevSimT = live.current.simT;
      const simT = prevSimT !== undefined && prevSimT >= v.t && prevSimT < v.t + 1 ? prevSimT : v.t;
      live.current = { standings: st, snapId: R.snapId, brakes, myRank, highlight: R.highlight || R.relaySlow, relaySlow: R.relaySlow, t: v.t, simT, finishS: R.finishS };
      // 自分の区間が始まったら、いったん止めて知らせる
      const turnKey = control ? `${v.dayLabel}:${myRow?.sectionNo ?? ''}` : null;
      if (turnKey && R.turnShownFor !== turnKey && R.inited) {
        R.turnShownFor = turnKey;
        // スタートから自分が走る（予選会・1区・1組目など）ときは知らせない。スタートの操作がそのまま出番になる
        // （選考会は組ごとに時計が0にもどるので、2組目より後は組の番号で見る）
        if (v.t > 0 || (v instanceof HeatsViewer && v.sim.heatIndex > 0)) {
          setPlaying(false);
          setMyTurn(true);
          force = true;
        }
      }

      if (force || now - R.lastUi >= UI_INTERVAL_MS) {
        R.lastUi = now;
        const relays = new Map<string, number>();
        for (const [id, r] of R.relays) {
          if (r.untilT > v.t) relays.set(id, r.to);
          else R.relays.delete(id);
        }
        setSnap({
          t: v.t,
          done: v.done,
          dayLabel: v.dayLabel,
          standings: st,
          board,
          splits: R.splits,
          changes: new Map(R.changes),
          relays,
          nowMs: now,
          feed: R.feed,
          srText: R.srText,
          myRank,
          myRow,
          control,
          highlight: R.highlight,
          hasNext: v.done && hasNextDay(entry),
        });
      }
    },
    [entry, myTeamId, R, controlId],
  );

  /** イベントを実況の行にする */
  const handleEvents = useCallback(
    (v: RaceViewer, events: RaceEvent[]) => {
      if (events.length === 0) return;
      if (!R.rng) R.rng = Rng.fromSeed(`${session.seed}:commentary`);
      const ctx = {
        label: v.dayLabel ? `${v.title} ${v.dayLabel}` : v.title,
        runnerName: (id: string) => session.runnerName(id),
        teamName: (id: string) => info(id).name,
        gapToLeader: (teamId: string) => v.gapOf(teamId),
        relayPoint: (no: number) => session.relayPoint(no),
      };
      const filter = { rankOf: (id: string) => R.rankOf.get(id) ?? null, myTeamId, borderRank: v.borderRank };
      for (const e of events) {
        if (e.type === 'relay' && e.nextRunnerId) R.relays.set(e.teamId, { untilT: e.t + RELAY_SHOW_S, to: e.sectionNo + 1 });
        if (v.kind === 'ekiden' && isMyHighlight(e, myTeamId, R.rankOf)) R.hlUntil = Math.max(R.hlUntil, e.t + HIGHLIGHT_EVENT_S);
        // 自チーム・先頭のタスキ渡しは、渡したあともしばらくスロー
        if (v.kind === 'ekiden' && e.type === 'relay' && (e.teamId === myTeamId || e.rank === 1)) R.relayUntil = Math.max(R.relayUntil, e.t + RELAY_SLOW_AFTER_S);
        // ゴールも、自チーム・先頭はゴールしたあともしばらくスロー
        if (e.type === 'finish') R.finishS.set(e.teamId, e.totalS);
        if (v.kind === 'ekiden' && e.type === 'finish' && (e.teamId === myTeamId || e.rank === 1)) R.relayUntil = Math.max(R.relayUntil, e.t + RELAY_SLOW_AFTER_S);
        if (e.type === 'finish' && e.teamId === myTeamId) {
          showToast(`${info(e.teamId).name}がゴール！ ${e.rank}位（${formatTime(e.totalS)}）`);
        }
        if (!isNotable(e, filter)) continue;
        const text = describeEvent(e, ctx, COMMENTARY, R.rng);
        if (!text) continue;
        let kind = kindOf(e, myTeamId);
        // 育成モード：自分の選手の名前が出た行は「MY」の種類にする
        const sl = useGame.getState().successRace;
        const pn = sl && sl.key === entry.key ? useGame.getState().game?.state.player.name : null;
        if (pn && text.includes(pn) && kind !== 'record' && kind !== 'top') kind = 'my';
        R.feed = [{ id: ++R.feedId, t: e.t, text, kind }, ...R.feed].slice(0, FEED_MAX);
        if (kind === 'record' || kind === 'top' || kind === 'my') R.srText = text;
      }
    },
    [R, session, info, myTeamId],
  );

  /** 指定の秒まで一気に進める（スクリーンショット用）。heats は組をまたぐので、1秒ずつ進めて数える */
  const fastForward = useCallback(
    (v: RaceViewer, target: number) => {
      let elapsed = 0;
      const perCall = v.kind === 'heats';
      while (!v.done && (perCall ? elapsed < target : v.t < target)) {
        const n = perCall ? 1 : Math.max(1, Math.min(30, Math.ceil(target - v.t)));
        handleEvents(v, v.advance(n));
        elapsed += n;
        if (elapsed % 30 < n) refresh(v, false);
      }
      R.snapId += 1;
      R.changes.clear();
      R.prevRank = new Map();
      refresh(v, true);
      setSnapId(R.snapId);
    },
    [handleEvents, refresh, R],
  );

  // ---- 準備ができたら観戦を始める（URL の t があれば、その秒まで進めて一時停止）
  useEffect(() => {
    if (!ready || R.inited) return;
    R.inited = true;
    const v = ensureStarted(entry);
    setViewer(v);
    if (opts.startT !== null) {
      fastForward(v, opts.startT);
      setStarted(true);
    } else if (v.t > 0) {
      // すでに始まっているセッションに戻ってきた
      R.snapId += 1;
      refresh(v, true);
      setSnapId(R.snapId);
      setStarted(true);
    } else {
      // 号砲の実況などは、スタートを押すまで出さない（押していないのに始まったように見えるため）
      R.pending = v.advance(0);
      R.snapId += 1;
      refresh(v, true);
      setSnapId(R.snapId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  // ---- 進行ループ
  useEffect(() => {
    if (!playing || !viewer) return;
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    const tick = (now: number) => {
      const dt = Math.min(now - last, 100);
      last = now;
      const rate = SPEED_RATES[speedRef.current];
      const k = rateScale(viewer, speedRef.current);
      acc += (dt / 1000) * (R.relaySlow ? rate.relay : R.controlling ? rate.control : R.highlight ? rate.highlight * k : rate.cruise * k);
      const n = Math.floor(acc);
      acc -= n;
      if (n > 0 && !viewer.done) {
        const prevLabel = viewer.dayLabel;
        const events = viewer.advance(n);
        refresh(viewer, false);
        handleEvents(viewer, events);
        if (viewer.kind === 'heats' && viewer.dayLabel !== prevLabel && !viewer.done) {
          showToast(`${viewer.dayLabel}がスタート`);
        }
      }
      // 1秒の途中も、3D の選手をなめらかに動かす
      if (!viewer.done) live.current.simT = viewer.t + acc;
      if (viewer.done) {
        refresh(viewer, true);
        setPlaying(false);
        if (hasNextDay(entry)) showToast(`${viewer.dayLabel || '今日'}が終了しました`);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, viewer, refresh, handleEvents, entry]);

  // ---- 操作
  const start = useCallback(() => {
    if (started || !viewer) return;
    setStarted(true);
    const go = () => {
      playSe('start');
      handleEvents(viewer, R.pending);
      R.pending = [];
      setPlaying(true);
    };
    if (animOff()) {
      go();
      return;
    }
    setCountdown(3);
    playSe('count');
    clearTimers();
    [2, 1].forEach((n, i) =>
      R.timers.push(
        window.setTimeout(
          () => {
            setCountdown(n);
            playSe('count');
          },
          COUNT_STEP_MS * (i + 1),
        ),
      ),
    );
    R.timers.push(
      window.setTimeout(() => {
        setCountdown(null);
        go();
      }, COUNT_STEP_MS * 3),
    );
  }, [started, viewer, R, handleEvents]);

  const togglePlay = useCallback(() => {
    if (!viewer || viewer.done || countdown !== null) return;
    if (!started) {
      start();
      return;
    }
    setPlaying((p) => !p);
  }, [viewer, started, countdown, start]);

  const setSpeed = useCallback(
    (s: Speed) => {
      setSpeedState(s);
      speedRef.current = s;
      void useGame.getState().setRaceSpeed(s);
    },
    [R],
  );

  const directive = useCallback(
    (kind: Directive) => {
      if (!viewer || !myTeamId) return;
      if (viewer.directive(myTeamId, kind)) {
        playSe('directive');
        showToast(`${DIRECTIVE_LABEL[kind]}！を指示しました`);
        setFlash(kind);
        R.timers.push(window.setTimeout(() => setFlash(null), 600));
        refresh(viewer, true);
      }
    },
    [viewer, myTeamId, refresh, R],
  );

  /** 自分の選手に命令する（育成モード） */
  const command = useCallback(
    (kind: RunnerCommand) => {
      if (!viewer || !controlId) return;
      if (viewer.command(controlId, kind)) {
        playSe('directive');
        refresh(viewer, true);
      }
    },
    [viewer, controlId, refresh],
  );

  /** 出番の知らせを閉じて走り出す */
  const goMyTurn = useCallback(() => {
    setMyTurn(false);
    setPlaying(true);
  }, [R]);

  /** 次の日（箱根の復路）へ */
  const nextDay = useCallback(() => {
    const nv = advanceDay(entry);
    if (!nv) return;
    R.relays.clear();
    R.changes.clear();
    R.prevRank = new Map();
    // 見どころ・スローの終わりの時刻は日ごとのレースの時計なので、次の日には持ちこさない（復路がずっとスローになっていた）
    R.hlUntil = -1;
    R.relayUntil = -1;
    R.finishS = new Map();
    R.snapId += 1;
    setViewer(nv);
    R.pending = nv.advance(0);
    refresh(nv, true);
    setSnapId(R.snapId);
    setStarted(false);
    setPlaying(false);
  }, [entry, R, handleEvents, refresh]);

  /** 自分の選手が走り始めるところまで一気に進める（そこで止まって「あなたの出番！」が出る） */
  const skipToMyTurn = useCallback(() => {
    if (!viewer || !controlId || countdown !== null) return;
    setPlaying(false);
    window.setTimeout(() => {
      if (!started) {
        setStarted(true);
        handleEvents(viewer, R.pending);
        R.pending = [];
      }
      // 1秒ずつ進めて、走り始めた秒で止める（駅伝の4区でも数万回なので一瞬で終わる）
      let n = 0;
      while (!viewer.done && !viewer.controlState(controlId) && n < 200000) {
        handleEvents(viewer, viewer.advance(1));
        n++;
      }
      R.snapId += 1;
      R.changes.clear();
      R.prevRank = new Map();
      refresh(viewer, true);
      setSnapId(R.snapId);
    }, 30);
  }, [viewer, controlId, countdown, started, handleEvents, refresh, R]);
  /** 「自分の番へ」を出せるか（この日・この組のあとで自分の選手が走る） */
  const canSkipToMe = !!viewer && !!controlId && !myTurn && !!snap && !snap.control && viewer.runsLater(controlId);

  /** 結果までスキップして結果画面へ */
  const skipToResult = useCallback(
    (race: string, season: number) => {
      setPlaying(false);
      window.setTimeout(() => {
        runToEnd(entry);
        navigate('result', { race, season, team: myTeamId });
      }, 30);
    },
    [entry, myTeamId],
  );

  return {
    viewer,
    started,
    playing,
    countdown,
    speed,
    snap,
    flash,
    snapId,
    live,
    info,
    myTeamId,
    start,
    togglePlay,
    setSpeed,
    directive,
    nextDay,
    skipToResult,
    command,
    myTurn,
    goMyTurn,
    skipToMyTurn,
    canSkipToMe,
  };
}
