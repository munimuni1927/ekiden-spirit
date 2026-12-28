/**
 * ハッシュのルーティング（#/watch?race=hakone&season=2026&seed=demo&t=17500&anim=0）。
 * 画面を URL から直接開けるようにして、スクリーンショットなどに使う。
 */
import { useMemo, useSyncExternalStore } from 'react';
import { raceMenu, type RaceChoice } from '../../core/race/session';
import { WORLD } from '../../data/world';

export type RouteName =
  | 'title'
  | 'modes'
  | 'select'
  | 'order'
  | 'watch'
  | 'result'
  | 'settings'
  | 'success'
  | 'success-new'
  | 'cards'
  | 'manager'
  | 'manager-new'
  | 'ob'
  | 'online'
  | 'mypage'
  | 'achievements'
  | 'event'
  | 'scout'
  | 'shop';
const ROUTE_NAMES: RouteName[] = [
  'title',
  'modes',
  'select',
  'order',
  'watch',
  'result',
  'settings',
  'success',
  'success-new',
  'cards',
  'manager',
  'manager-new',
  'ob',
  'online',
  'mypage',
  'achievements',
  'event',
  'scout',
  'shop',
];
/** 画面をまたいで引き継ぐクエリ */
const CARRY = ['season', 'seed', 'anim'];

export interface Route {
  name: RouteName;
  params: URLSearchParams;
}

function parse(hash: string): Route {
  const h = hash.replace(/^#\/?/, '');
  const [path, qs = ''] = h.split('?');
  const name = (ROUTE_NAMES as string[]).includes(path) ? (path as RouteName) : 'title';
  return { name, params: new URLSearchParams(qs) };
}

function subscribe(cb: () => void): () => void {
  window.addEventListener('hashchange', cb);
  return () => window.removeEventListener('hashchange', cb);
}

export function useRoute(): Route & { key: string } {
  const hash = useSyncExternalStore(
    subscribe,
    () => window.location.hash,
    () => '',
  );
  return useMemo(() => ({ ...parse(hash), key: hash }), [hash]);
}

export function currentParams(): URLSearchParams {
  return parse(window.location.hash).params;
}

/** 動きを切る指定（anim=0）か */
export function isAnimOffByUrl(): boolean {
  return currentParams().get('anim') === '0';
}

export function hashFor(name: RouteName, params: Record<string, string | number | null | undefined> = {}): string {
  const cur = currentParams();
  const q = new URLSearchParams();
  for (const k of CARRY) {
    const v = cur.get(k);
    if (v !== null) q.set(k, v);
  }
  for (const [k, v] of Object.entries(params)) {
    if (v === null || v === undefined) q.delete(k);
    else q.set(k, String(v));
  }
  const s = q.toString();
  return `#/${name}${s ? `?${s}` : ''}`;
}

export function navigate(name: RouteName, params?: Record<string, string | number | null | undefined>, replace = false): void {
  const h = hashFor(name, params);
  if (replace) window.location.replace(h);
  else window.location.hash = h;
}

export interface RaceParams {
  choice: RaceChoice;
  season: number;
  seed: string;
  team: string | null;
  /** 観戦を何秒まで進めた状態で開くか（スクリーンショット用） */
  t: number | null;
}

export function raceParams(params: URLSearchParams): RaceParams {
  // オンラインの個人種目は大会の一覧に無いが、観戦・結果の画面では使う
  const choices: RaceChoice[] = [...raceMenu(WORLD).map((m) => m.choice), 'online-solo'];
  const c = params.get('race') as RaceChoice | null;
  const season = Number(params.get('season'));
  const t = params.get('t');
  return {
    choice: c && choices.includes(c) ? c : 'hakone',
    season: Number.isFinite(season) && season > 0 ? season : 2026,
    seed: params.get('seed') || 'demo',
    team: params.get('team'),
    t: t !== null && Number.isFinite(Number(t)) ? Number(t) : null,
  };
}
