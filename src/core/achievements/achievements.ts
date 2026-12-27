/**
 * 実績・称号・図鑑（spec 6-13）。純粋な TypeScript（React・ブラウザに依存しない）。
 *
 * - 実績の中身（名前・条件の文・称号）は src/data/achievements.json。ここは「数を数える」「達成したか判定する」だけ
 * - 数（stats）は2種類
 *   - 出来事（AchEvent：育成を終えた・大会の結果・オンラインの公式記録など）で増やすもの
 *   - セーブから数え直すもの（AchSnapshot：選手カードの枚数・図鑑の数など）。大きいほうを残す
 * - キーが `min.` で始まる数は「小さいほど良い」（タイム）。それ以外は「大きいほど良い」
 * - 達成した実績は消えない（カードを消しても、称号はなくならない）
 */
import type { PersonalBests } from '../types/runner';

export type AchGroup = 'success' | 'race' | 'ob' | 'online' | 'collect' | 'event' | 'scout';
export const ACH_GROUPS: readonly AchGroup[] = ['success', 'race', 'ob', 'online', 'collect', 'event', 'scout'];

/** 実績のページの区分（ui-design 5-34）：通常（いつでも）・期間限定（イベントのあいだだけ）・スカウト */
export type AchCategory = 'normal' | 'limited' | 'scout';
export const ACH_CATEGORIES: readonly AchCategory[] = ['normal', 'limited', 'scout'];

export function categoryOf(def: AchievementDef): AchCategory {
  if (def.group === 'event' || def.event) return 'limited';
  if (def.group === 'scout') return 'scout';
  return 'normal';
}

/** 期間限定の実績のイベント（achievements.json の events） */
export interface AchEventDef {
  id: string;
  name: string;
  /** 実績をとれる期間（to の時刻で終わり。ISO） */
  from: string;
  to: string;
  note?: string;
  /** 開催中に「イベントへ」で開く画面（route の名前） */
  route?: string;
  color?: string;
}

export type AchEventStatus = 'soon' | 'open' | 'ended';

export function achEventStatus(ev: AchEventDef, nowMs: number): AchEventStatus {
  if (nowMs < Date.parse(ev.from)) return 'soon';
  return nowMs < Date.parse(ev.to) ? 'open' : 'ended';
}

export interface AchievementDef {
  id: string;
  group: AchGroup;
  /** 実績の名前 */
  name: string;
  /** 条件の説明 */
  desc: string;
  /** 達成するともらえる称号 */
  title: string;
  /** 見る数のキー */
  stat: string;
  /** gte = 数 ≥ value（ふつう）、lte = 数 ≤ value（タイム。キーは min. で始める） */
  op?: 'gte' | 'lte';
  value: number;
  /** 達成するまで名前と条件を「？？？」にする */
  hidden?: boolean;
  /** 期間限定の実績：イベントの ID（AchEventDef） */
  event?: string;
}

/** 大会の記録（図鑑） */
export interface ZukanRace {
  played: number;
  won: number;
}

export interface AchievementSave {
  stats: Record<string, number>;
  /** 達成した実績の ID → 達成した日時（ISO） */
  unlocked: Record<string, string>;
  /** つけている称号（実績の ID）。無ければ称号なし */
  title?: string;
  zukan: {
    /** 選手カードで手に入れたことのある特殊能力の ID */
    specials: string[];
    /** 育成で入学した・監督で率いた大学の ID */
    universities: string[];
    /** 大会のキー（RaceChoice、個人種目は種目の ID）→ 出た回数・優勝した回数 */
    races: Record<string, ZukanRace>;
  };
  /** 三冠を数えるための、年ごとの優勝（「モード:ゲームのシード:年度」→ 優勝した大会）。新しい20件だけ残す */
  seasonWins?: Record<string, string[]>;
  /** 数えた大会（「モード:ゲームのシード:年度:大会」）。結果画面を開き直しても2回数えないため。新しい60件だけ残す */
  counted?: string[];
}

/** 大会の結果をどのモードで出したか。free = 大会モード */
export type AchMode = 'success' | 'manager' | 'free' | 'ob';

/** 三冠になる3つの大会 */
export const TRIPLE_CROWN: readonly string[] = ['izumo', 'zennihon', 'hakone'];
/** 三大駅伝（区間賞を数える大会） */
const BIG_EKIDENS: readonly string[] = ['izumo', 'zennihon', 'hakone'];
/** 総合評価のランク（低い順）。数では添字（S = 7）で持つ */
export const RANK_ORDER: readonly string[] = ['G', 'F', 'E', 'D', 'C', 'B', 'A', 'S'];
/** seasonWins に残す件数 */
const SEASON_KEEP = 20;
/** counted に残す件数 */
const COUNTED_KEEP = 60;

export type AchEvent =
  | {
      kind: 'success_end';
      /** 総合評価（S〜G） */
      rank: string;
      background?: string;
      /** 特殊能力の ID と色（gold = 金特） */
      specials: { id: string; color: string }[];
      pb: PersonalBests;
      records: { raceId: string; detail: string; marks: string[] }[];
      /** 作った記録（nr = 日本記録、student = 学生記録） */
      recordsSet: { id: string }[];
      /** 日本代表に選ばれた回数 */
      selected: number;
    }
  | {
      kind: 'race';
      mode: AchMode;
      /** 大会のキー（RaceChoice。個人種目は種目の ID） */
      race: string;
      /** 自分のチーム（個人種目は自分）の順位。無ければ null */
      rank: number | null;
      /** 予選会・選考会を通過した */
      passed?: boolean;
      /** 三冠を数えるための「ゲームのシード:年度」。無ければ数えない */
      seasonKey?: string;
    }
  | {
      kind: 'online';
      /** ekiden か個人種目の ID */
      race: string;
      /** 公式記録を送ったときの週の順位（期間限定の種目は期間の順位） */
      rank: number;
      /** 公式記録のタイム（期間限定の種目のタイムの実績に使う） */
      timeS?: number;
    }
  | {
      /** 期間限定のイベント（spec 6-18）・スカウト（超レアを引いた など）。add の数を1ずつ増やす */
      kind: 'event';
      add: string[];
    }
  | { kind: 'enter'; universityId: string };

/** セーブから数え直す数 */
export interface AchSnapshot {
  cards: number;
  /** 持っている選手カードの特殊能力（重なってよい） */
  specials: string[];
  obPlays: number;
  /** オンラインで公式記録のある種目の数（駅伝＋個人の7種目） */
  onlineKinds: number;
  /** スカウト（spec 6-19）：引いた人数（天井も入れる）・ログインボーナスの日数・天井でもらった数・持っている留学生 */
  scout?: { draws: number; login: number; pity: number; intl: number };
}

export function emptyAchievements(): AchievementSave {
  return { stats: {}, unlocked: {}, zukan: { specials: [], universities: [], races: {} } };
}

/** 古い・壊れたデータを今の形に直す */
export function normalizeAchievements(raw: unknown): AchievementSave {
  const base = emptyAchievements();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Partial<AchievementSave>;
  const z = (r.zukan ?? {}) as Partial<AchievementSave['zukan']>;
  const out: AchievementSave = {
    stats: isNumRecord(r.stats) ? { ...r.stats } : {},
    unlocked: r.unlocked && typeof r.unlocked === 'object' ? { ...r.unlocked } : {},
    zukan: {
      specials: Array.isArray(z.specials) ? z.specials.filter((x) => typeof x === 'string') : [],
      universities: Array.isArray(z.universities) ? z.universities.filter((x) => typeof x === 'string') : [],
      races: z.races && typeof z.races === 'object' ? { ...z.races } : {},
    },
  };
  if (typeof r.title === 'string') out.title = r.title;
  if (r.seasonWins && typeof r.seasonWins === 'object') out.seasonWins = { ...r.seasonWins };
  if (Array.isArray(r.counted)) out.counted = r.counted.filter((x) => typeof x === 'string');
  return out;
}

function isNumRecord(x: unknown): x is Record<string, number> {
  return !!x && typeof x === 'object' && Object.values(x).every((v) => typeof v === 'number');
}

const isMin = (key: string) => key.startsWith('min.');

/** 数を「良いほう」で残す（min. は小さいほう） */
function keepBest(stats: Record<string, number>, key: string, v: number | undefined): void {
  if (v === undefined || !Number.isFinite(v)) return;
  const cur = stats[key];
  if (cur === undefined) stats[key] = v;
  else stats[key] = isMin(key) ? Math.min(cur, v) : Math.max(cur, v);
}

function add(stats: Record<string, number>, key: string, n = 1): void {
  stats[key] = (stats[key] ?? 0) + n;
}

function addUnique(list: string[], ids: Iterable<string>): void {
  for (const id of ids) if (!list.includes(id)) list.push(id);
}

/** 出来事を数に入れる（もとのデータは変えず、新しいものを返す） */
export function applyAchEvent(save: AchievementSave, ev: AchEvent): AchievementSave {
  const next = cloneAch(save);
  const s = next.stats;
  switch (ev.kind) {
    case 'success_end': {
      add(s, 'success.plays');
      const ri = RANK_ORDER.indexOf(ev.rank);
      keepBest(s, 'success.bestRank', ri);
      if (ev.background === 'unknown') keepBest(s, 'success.unknownBestRank', ri);
      if (ev.background === 'convert') keepBest(s, 'success.convertBestRank', ri);
      keepBest(s, 'success.specialsMax', ev.specials.length);
      keepBest(s, 'success.goldMax', ev.specials.filter((x) => x.color === 'gold').length);
      addUnique(
        next.zukan.specials,
        ev.specials.map((x) => x.id),
      );
      keepBest(s, 'min.pb.m5000', ev.pb.m5000);
      keepBest(s, 'min.pb.m10000', ev.pb.m10000);
      keepBest(s, 'min.pb.half', ev.pb.half);
      for (const r of ev.records) {
        const award = r.marks.includes('区間賞');
        if (award && BIG_EKIDENS.includes(r.raceId)) add(s, 'success.awards');
        if (r.marks.includes('区間新')) add(s, 'success.sectionRecords');
        if (award && r.raceId === 'hakone') add(s, `success.hakone${r.detail.replace(/区$/, '')}`);
        if (r.marks.includes('金メダル')) add(s, 'success.gold');
        if (r.marks.some((m) => m.endsWith('メダル'))) add(s, 'success.medal');
      }
      for (const rec of ev.recordsSet) add(s, rec.id === 'nr' ? 'success.nr' : 'success.student');
      if (ev.selected > 0) add(s, 'success.selected', ev.selected);
      break;
    }
    case 'race': {
      // 育成・監督は、同じ年の同じ大会を2回数えない
      if (ev.seasonKey) {
        const key = `${ev.mode}:${ev.seasonKey}:${ev.race}`;
        if (next.counted?.includes(key)) return save;
        next.counted = [...(next.counted ?? []), key].slice(-COUNTED_KEEP);
      }
      add(s, 'races.played');
      add(s, `play.${ev.mode}.${ev.race}`);
      const z = (next.zukan.races[ev.race] = { ...(next.zukan.races[ev.race] ?? { played: 0, won: 0 }) });
      z.played += 1;
      if (ev.passed) add(s, 'pass.any');
      if (ev.rank === 1) {
        z.won += 1;
        add(s, 'win.any');
        add(s, `win.${ev.mode}.${ev.race}`);
        add(s, `win.${ev.mode}.any`);
        // 育成と監督（自分の大学で勝ったもの）はまとめても数える
        if (ev.mode === 'success' || ev.mode === 'manager') add(s, `win.team.${ev.race}`);
        if (ev.seasonKey && TRIPLE_CROWN.includes(ev.race)) {
          const key = `${ev.mode}:${ev.seasonKey}`;
          const wins = { ...(next.seasonWins ?? {}) };
          const list = wins[key] ? [...wins[key]] : [];
          const before = TRIPLE_CROWN.every((r) => list.includes(r));
          if (!list.includes(ev.race)) list.push(ev.race);
          wins[key] = list;
          if (!before && TRIPLE_CROWN.every((r) => list.includes(r))) add(s, `triple.${ev.mode}`);
          // 古いものから消す
          const keys = Object.keys(wins);
          for (const k of keys.slice(0, Math.max(0, keys.length - SEASON_KEEP))) delete wins[k];
          next.seasonWins = wins;
        }
      }
      break;
    }
    case 'online': {
      add(s, 'online.runs');
      add(s, ev.race === 'ekiden' ? 'online.ekiden' : 'online.solo');
      if (ev.rank <= 10) add(s, 'online.top10');
      if (ev.rank === 1) add(s, 'online.top1');
      // 期間限定の種目（山上り）はタイムも残す（「◯分以内」の実績）
      if (ev.race === 'yama') {
        add(s, 'event.yama.runs');
        keepBest(s, 'min.event.yama', ev.timeS);
      }
      const key = ev.race === 'ekiden' ? 'online-ekiden' : ev.race;
      const z = (next.zukan.races[key] = { ...(next.zukan.races[key] ?? { played: 0, won: 0 }) });
      z.played += 1;
      if (ev.rank === 1) z.won += 1;
      break;
    }
    case 'enter':
      addUnique(next.zukan.universities, [ev.universityId]);
      break;
    case 'event':
      for (const k of ev.add) add(s, k);
      break;
  }
  return next;
}

/** セーブから数え直した数を入れる（大きいほうを残す） */
export function applySnapshot(save: AchievementSave, snap: AchSnapshot): AchievementSave {
  const next = cloneAch(save);
  addUnique(next.zukan.specials, snap.specials);
  keepBest(next.stats, 'snap.cards', snap.cards);
  keepBest(next.stats, 'snap.obPlays', snap.obPlays);
  keepBest(next.stats, 'snap.onlineKinds', snap.onlineKinds);
  if (snap.scout) {
    keepBest(next.stats, 'snap.scout.draws', snap.scout.draws);
    keepBest(next.stats, 'snap.scout.login', snap.scout.login);
    keepBest(next.stats, 'snap.scout.pity', snap.scout.pity);
    keepBest(next.stats, 'snap.scout.intl', snap.scout.intl);
  }
  return next;
}

/** 図鑑から数える数（毎回計算する） */
function derivedStats(save: AchievementSave): Record<string, number> {
  return {
    'zukan.specials': save.zukan.specials.length,
    'zukan.universities': save.zukan.universities.length,
    'zukan.racesWon': Object.values(save.zukan.races).filter((r) => r.won > 0).length,
    'ach.count': Object.keys(save.unlocked).length,
  };
}

/** その実績の数の今の値（無ければ undefined） */
export function statValue(save: AchievementSave, key: string): number | undefined {
  const d = derivedStats(save);
  return key in d ? d[key] : save.stats[key];
}

export function isMet(save: AchievementSave, def: AchievementDef): boolean {
  const v = statValue(save, def.stat);
  if (v === undefined) return false;
  return (def.op ?? 'gte') === 'lte' ? v <= def.value : v >= def.value;
}

/**
 * まだの実績を判定して、達成したものに日時を付ける。
 * 「実績の数」の実績があるので、新しく達成したものが無くなるまでくり返す
 */
export function evaluateAchievements(save: AchievementSave, defs: readonly AchievementDef[], now: string): { save: AchievementSave; unlocked: AchievementDef[] } {
  const next = cloneAch(save);
  const got: AchievementDef[] = [];
  for (;;) {
    const fresh = defs.filter((d) => !next.unlocked[d.id] && isMet(next, d));
    if (fresh.length === 0) break;
    for (const d of fresh) {
      next.unlocked[d.id] = now;
      got.push(d);
    }
  }
  return { save: next, unlocked: got };
}

/** 達成のぐあい（0〜1）。数の無い実績・lte は 0 か 1 */
export function progressOf(save: AchievementSave, def: AchievementDef): number {
  if (save.unlocked[def.id]) return 1;
  const v = statValue(save, def.stat);
  if (v === undefined || (def.op ?? 'gte') === 'lte' || def.value <= 0) return 0;
  return Math.max(0, Math.min(1, v / def.value));
}

/** つけている称号の文字（無ければ null） */
export function titleText(save: AchievementSave | undefined, defs: readonly AchievementDef[]): string | null {
  if (!save?.title || !save.unlocked[save.title]) return null;
  return defs.find((d) => d.id === save.title)?.title ?? null;
}

/** 2つを合わせる（引き継ぎ用：達成は両方、数は良いほう、図鑑は両方） */
export function mergeAchievements(a: AchievementSave, b: AchievementSave): AchievementSave {
  const out = cloneAch(a);
  for (const [k, v] of Object.entries(b.stats)) keepBest(out.stats, k, v);
  for (const [k, v] of Object.entries(b.unlocked)) if (!out.unlocked[k] || v < out.unlocked[k]) out.unlocked[k] = v;
  addUnique(out.zukan.specials, b.zukan.specials);
  addUnique(out.zukan.universities, b.zukan.universities);
  for (const [k, v] of Object.entries(b.zukan.races)) {
    const cur = out.zukan.races[k] ?? { played: 0, won: 0 };
    out.zukan.races[k] = { played: Math.max(cur.played, v.played), won: Math.max(cur.won, v.won) };
  }
  if (!out.title && b.title) out.title = b.title;
  return out;
}

function cloneAch(a: AchievementSave): AchievementSave {
  const out: AchievementSave = {
    stats: { ...a.stats },
    unlocked: { ...a.unlocked },
    zukan: { specials: [...a.zukan.specials], universities: [...a.zukan.universities], races: { ...a.zukan.races } },
  };
  if (a.title) out.title = a.title;
  if (a.seasonWins) out.seasonWins = { ...a.seasonWins };
  if (a.counted) out.counted = [...a.counted];
  return out;
}
