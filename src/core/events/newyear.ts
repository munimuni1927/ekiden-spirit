/**
 * 新春イベント（spec 6-18）：山上りタイムアタック・箱嶺の順位予想・お年玉。
 * 期間は balance.ts の events.newyear。時刻は引数でもらう（core は時計を読まない）。
 */
import { BALANCE } from '../balance';
import { jstDateKey } from '../online/cup';

const E = BALANCE.events.newyear;
const DAY_MS = 86_400_000;
const ms = (iso: string) => Date.parse(iso);

export const NEWYEAR_ID: string = E.id;
/** 山上りのランキング・出走券に使う「大会の ID」（週の大会 2026-W52 と見分けがつく形） */
export const YAMA_CUP_ID = `ev-${E.id}`;

export function isYamaCupId(s: unknown): boolean {
  return s === YAMA_CUP_ID;
}

/** 山上りタイムアタックを走れるか */
export function yamaOpen(nowMs: number): boolean {
  return nowMs >= ms(E.yamaFrom) && nowMs < ms(E.yamaTo);
}

/** 山上りのランキングを見せるか（走れる期間＋終わってから少し） */
export function yamaVisible(nowMs: number): boolean {
  return nowMs >= ms(E.yamaFrom) && nowMs < ms(E.yamaShowUntil);
}

/** 山上りを走れる期間（UTC のミリ秒。ランキングの見出しに使う） */
export function yamaRange(): { startMs: number; endMs: number } {
  return { startMs: ms(E.yamaFrom), endMs: ms(E.yamaTo) };
}

/** 山上りの締め切り（表示用「1/14まで」） */
export function yamaUntilLabel(): string {
  return `${dateLabel(ms(E.yamaTo) - DAY_MS)}まで`;
}

/** 順位予想の段階：open 予想できる／closed 締め切り後（答え合わせ待ち）／revealed 答え合わせ／over 終わり */
export type PredictPhase = 'open' | 'closed' | 'revealed' | 'over';

export function predictPhase(nowMs: number): PredictPhase {
  if (nowMs < ms(E.predictClose)) return 'open';
  if (nowMs < ms(E.predictReveal)) return 'closed';
  if (nowMs < ms(E.predictShowUntil)) return 'revealed';
  return 'over';
}

export function predictCloseMs(): number {
  return ms(E.predictClose);
}

export function predictRevealMs(): number {
  return ms(E.predictReveal);
}

/** イベントの年度（山上りタイムアタックのレースの年度） */
export const EVENT_SEASON: number = E.season;

/**
 * 順位予想（spec 6-18）：実際の大会（第103回）の出場校を、名前をもじって出す（「H根駅伝」）。
 * 出場校は src/data/events/hakone-2027.json、答え（実際の総合順位）はオンラインのサーバーから受け取る
 */
export interface PredictTeam {
  id: string;
  name: string;
  short: string;
  /** 前回の総合順位（シード校） */
  prev?: number;
  /** 予選会の順位（予選会から出る大学） */
  qual?: number;
  /** 襷の色（2色の襷は color2 も。上下に分けて塗る） */
  color: string;
  color2?: string;
  /** 襷の色の呼び方（例「鉄紺」） */
  colorName?: string;
}

export interface PredictField {
  eventId: string;
  raceName: string;
  edition: number;
  teams: PredictTeam[];
}

/** サーバーから来た答え（総合順位の大学 ID の並び）を、出場校だけ・重なりなしにする。3校に足りなければ null（まだ発表前） */
export function cleanTop(raw: unknown, field: PredictField): string[] | null {
  if (!Array.isArray(raw)) return null;
  const ids = new Set(field.teams.map((t) => t.id));
  const out: string[] = [];
  for (const x of raw) if (typeof x === 'string' && ids.has(x) && !out.includes(x)) out.push(x);
  return out.length >= 3 ? out : null;
}

/** 総合順位ぜんぶの予想になる校数（出場校の数） */
export function isFullPrediction(picks: readonly string[], field: PredictField): boolean {
  return picks.length === field.teams.length;
}

/**
 * 予想（1位から順の大学 ID。3校だけか、総合順位ぜんぶ）と結果（総合順位の大学 ID）から、当たりとごほうびを出す。
 * ごほうび：1位・2位・3位それぞれの当たり＋3つとも当たり。総合順位ぜんぶ当たりなら合計 predictAllWild 枚
 */
export interface PredictScore {
  /** 1位・2位・3位それぞれ当たったか */
  places: [boolean, boolean, boolean];
  /** 優勝校を当てた */
  win: boolean;
  /** 1〜3位を順番どおりに当てた */
  perfect: boolean;
  /** 予想した3校のうち、3位以内に入った数 */
  inTop3: number;
  /** 1〜3位で順位までぴったりの数 */
  exact: number;
  /** 総合順位ぜんぶを予想したか（結果もぜんぶそろっているときだけ true） */
  full: boolean;
  /** 総合順位ぜんぶの予想で、順位までぴったりの数 */
  fullExact: number;
  /** 総合順位ぜんぶ当たり */
  all: boolean;
  /** もらえるスカウト万能券 */
  wild: number;
}

export function scorePrediction(picks: readonly string[], top: readonly string[]): PredictScore {
  const top3 = top.slice(0, 3);
  const places = [0, 1, 2].map((i) => picks[i] !== undefined && picks[i] === top3[i]) as [boolean, boolean, boolean];
  const exact = places.filter(Boolean).length;
  const inTop3 = picks.slice(0, 3).filter((id) => top3.includes(id)).length;
  const win = places[0];
  const perfect = exact === 3;
  const full = picks.length > 3 && picks.length === top.length;
  const fullExact = full ? picks.filter((id, i) => top[i] === id).length : 0;
  const all = full && fullExact === top.length;
  const place: readonly number[] = E.predictPlaceWild;
  const wild = all ? E.predictAllWild : places.reduce((s, hit, i) => s + (hit ? (place[i] ?? 0) : 0), 0) + (perfect ? E.predictPerfectWild : 0);
  return { places, win, perfect, inTop3, exact, full, fullExact, all, wild };
}

/**
 * みんなの予想（spec 6-24）：全員の予想を大学ごとに数えたもの。名前や一人ひとりの予想は入れない。
 * place[i] は (i+1) 位に選んだ人の数（大学 ID → 人数）
 */
export interface VoteTally {
  total: number;
  place: [Record<string, number>, Record<string, number>, Record<string, number>];
}

/** みんなの予想を受け付けるか。締め切り前に決めた予想を、あとから（1.6 に更新してから）送る人も数えるので、イベントの終わりまで */
export function voteOpen(nowMs: number): boolean {
  return nowMs < ms(E.predictShowUntil);
}

/** 送られた予想を確かめる：出場校だけ・重なりなしの1〜3位（4位から下は数えないので落とす）。おかしければ null */
export function cleanPicks(raw: unknown, field: PredictField): [string, string, string] | null {
  if (!Array.isArray(raw)) return null;
  const top = raw.slice(0, 3);
  const ids = new Set(field.teams.map((t) => t.id));
  if (top.length < 3 || new Set(top).size < 3 || !top.every((x) => typeof x === 'string' && ids.has(x))) return null;
  return top as [string, string, string];
}

export interface VoteRow {
  id: string;
  count: number;
  /** 0〜100（四捨五入） */
  percent: number;
}

/** 表示の並び：win = 1位に選んだ人、top3 = 1〜3位のどこかに選んだ人。多い順（同じ数なら出場校の並び） */
export function voteRows(tally: VoteTally, field: PredictField, kind: 'win' | 'top3'): VoteRow[] {
  return field.teams
    .map((t) => {
      const count = (kind === 'win' ? [0] : [0, 1, 2]).reduce((s, i) => s + (tally.place[i][t.id] ?? 0), 0);
      return { id: t.id, count, percent: tally.total > 0 ? Math.round((count / tally.total) * 100) : 0 };
    })
    .sort((a, b) => b.count - a.count);
}

/** お年玉を受け取れる期間か */
export function otoshidamaOpen(nowMs: number): boolean {
  return nowMs >= ms(E.otoshidamaFrom) && nowMs < ms(E.otoshidamaTo);
}

/**
 * 今日のお年玉。受け取れないとき（期間外・今日はもう受け取った）は null。
 * claimed は受け取った日（日本時間の YYYY-MM-DD）の一覧
 */
export function otoshidamaToday(nowMs: number, claimed: readonly string[]): { day: string; dayNo: number; tickets: number } | null {
  if (!otoshidamaOpen(nowMs)) return null;
  const day = jstDateKey(nowMs);
  if (claimed.includes(day)) return null;
  const dayNo = Math.floor((nowMs - ms(E.otoshidamaFrom)) / DAY_MS) + 1;
  const list: readonly number[] = E.otoshidamaTickets;
  const tickets = list[Math.min(dayNo, list.length) - 1] ?? 1;
  return { day, dayNo, tickets };
}

/** イベントの画面・モード選択の帯を出すか（どれか1つでも見られるあいだ） */
export function newYearVisible(nowMs: number): boolean {
  return yamaVisible(nowMs) || predictPhase(nowMs) !== 'over' || otoshidamaOpen(nowMs);
}

/** 「1/2」の形（日本時間） */
export function dateLabel(atMs: number): string {
  const d = new Date(atMs + 9 * 3_600_000);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
}

/** 「1/2 8:00」の形（日本時間） */
export function dateTimeLabel(atMs: number): string {
  const d = new Date(atMs + 9 * 3_600_000);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${d.getUTCHours()}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}
