/**
 * 大会の1回分（RaceSession）を画面をまたいで使い回すための入れ物。
 * 大会選択 → オーダー → 観戦 → 結果が同じセッションを見る。URL から直接開いたときも、ここで作る。
 */
import { RaceSession, type RaceChoice } from '../../core/race/session';
import type { RaceViewer } from '../../core/race/viewer';
import { WORLD } from '../../data/world';
import { useEffect, useRef, useState } from 'react';

export interface SessionEntry {
  key: string;
  session: RaceSession;
  /** 観戦中のビューア（日ごとに変わる） */
  viewer: RaceViewer | null;
  /** 何日目を観戦中か（0始まり） */
  dayIdx: number;
}

const cache = new Map<string, SessionEntry>();
const pending = new Map<string, Promise<void>>();
const MAX_ENTRIES = 8;

export function sessionKey(choice: RaceChoice, season: number, seed: string): string {
  return `${choice}|${season}|${seed}`;
}

export function getEntry(choice: RaceChoice, season: number, seed: string): SessionEntry {
  const key = sessionKey(choice, season, seed);
  let e = cache.get(key);
  if (e) {
    // 新しい順に並べ直す
    cache.delete(key);
    cache.set(key, e);
    return e;
  }
  e = { key, session: new RaceSession({ world: WORLD, choice, season, seed }), viewer: null, dayIdx: 0 };
  cache.set(key, e);
  while (cache.size > MAX_ENTRIES) {
    const oldest = cache.keys().next().value as string;
    cache.delete(oldest);
    pending.delete(oldest);
  }
  return e;
}

/** 育成モードの大会：準備ずみのセッションを観戦・結果画面から使えるように入れておく */
export function registerEntry(choice: RaceChoice, season: number, seed: string, session: RaceSession): SessionEntry {
  const key = sessionKey(choice, season, seed);
  const e: SessionEntry = { key, session, viewer: null, dayIdx: 0 };
  cache.set(key, e);
  pending.delete(key);
  return e;
}

/** もう作ってあるセッションだけを見る（無ければ null。新しく作らない） */
export function peekEntry(key: string): SessionEntry | null {
  return cache.get(key) ?? null;
}

export function dropEntry(key: string): void {
  cache.delete(key);
  pending.delete(key);
}

/** prepare() は重い（最大3秒ほど）。読み込み中の表示が出てから動かす */
export function prepareEntry(entry: SessionEntry): Promise<void> {
  if (entry.session.prepared) return Promise.resolve();
  let p = pending.get(entry.key);
  if (!p) {
    p = new Promise<void>((resolve) => {
      setTimeout(() => {
        entry.session.prepare();
        resolve();
      }, 40);
    });
    pending.set(entry.key, p);
  }
  return p;
}

export function usePreparedEntry(choice: RaceChoice, season: number, seed: string): { entry: SessionEntry; ready: boolean } {
  // 画面が開いている間は同じ入れ物を持ち続ける（キャッシュから押し出されて、観戦中に別のセッションに
  // すり替わり、自チームの表示が消えるのを防ぐ）
  const key = sessionKey(choice, season, seed);
  const held = useRef<SessionEntry | null>(null);
  if (!held.current || held.current.key !== key) held.current = getEntry(choice, season, seed);
  const entry = held.current;
  const [readyKey, setReadyKey] = useState<string | null>(entry.session.prepared ? entry.key : null);
  useEffect(() => {
    let alive = true;
    void prepareEntry(entry).then(() => {
      if (alive) setReadyKey(entry.key);
    });
    return () => {
      alive = false;
    };
  }, [entry]);
  return { entry, ready: entry.session.prepared && readyKey === entry.key };
}

/** 自分のチームを URL の指定に合わせる（まだ観戦を始めていないときだけ。オーダーが初期化されるため） */
export function applyTeam(entry: SessionEntry, team: string | null): void {
  const s = entry.session;
  // team=none：応援するチームなしで観る（新春イベントの順位予想のレース。指示を出せると答えと結果が変わるため）
  if (team === 'none') {
    if (!entry.viewer && s.myTeamId !== null) s.setMyTeam(null);
    return;
  }
  if (!team || entry.viewer || s.myTeamId === team) return;
  if (s.teams().some((t) => t.teamId === team)) s.setMyTeam(team);
}

/** 観戦を始める（まだなら）。StrictMode で2回呼ばれても1回だけ始める */
export function ensureStarted(entry: SessionEntry): RaceViewer {
  if (!entry.viewer) {
    entry.viewer = entry.session.start();
    entry.dayIdx = 0;
  }
  return entry.viewer;
}

export function hasNextDay(entry: SessionEntry): boolean {
  const race = entry.session.ekidenData;
  return !!race && entry.dayIdx + 1 < race.days.length;
}

/** 次の日（箱根の復路）へ。なければ null */
export function advanceDay(entry: SessionEntry): RaceViewer | null {
  if (!hasNextDay(entry)) return null;
  const v = entry.session.nextDay();
  if (!v) return null;
  entry.viewer = v;
  entry.dayIdx += 1;
  return v;
}

/** 最後まで（全日程）進める */
export function runToEnd(entry: SessionEntry): void {
  let v = ensureStarted(entry);
  v.skipToEnd();
  while (hasNextDay(entry)) {
    const nv = advanceDay(entry);
    if (!nv) break;
    v = nv;
    v.skipToEnd();
  }
}
