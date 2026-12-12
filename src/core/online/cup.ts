/**
 * オンライン駅伝（spec 6-9）の週替わりの大会。
 * 大会は日本時間の月曜0時〜日曜24時の1週間。ID は ISO の週（2026-W50）。
 * 時刻は引数でもらう（core は時計を読まない）。
 */

const DAY_MS = 86_400_000;
/** 日本時間は UTC+9（夏時間なし） */
const JST_MS = 9 * 3_600_000;

const CUP_RE = /^(\d{4})-W(\d{2})$/;

/** その時刻（UTC のミリ秒）が入る週の大会 ID */
export function cupIdOf(nowMs: number): string {
  const d = new Date(nowMs + JST_MS);
  const day = (d.getUTCDay() + 6) % 7; // 月曜 = 0
  // その週の木曜が入る年が ISO の週の年
  const thu = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day + 3));
  const year = thu.getUTCFullYear();
  const ordinal = Math.floor((thu.getTime() - Date.UTC(year, 0, 1)) / DAY_MS);
  const week = Math.floor(ordinal / 7) + 1;
  return `${year}-W${String(week).padStart(2, '0')}`;
}

export function isCupId(s: unknown): s is string {
  if (typeof s !== 'string') return false;
  const m = CUP_RE.exec(s);
  return !!m && Number(m[2]) >= 1 && Number(m[2]) <= 53;
}

/** 週の始まり（月曜0時・日本時間）と終わり（次の月曜0時）を UTC のミリ秒で */
export function cupRange(cupId: string): { startMs: number; endMs: number } {
  const m = CUP_RE.exec(cupId);
  if (!m) throw new Error(`bad cup id: ${cupId}`);
  const year = Number(m[1]);
  const week = Number(m[2]);
  // 1月4日はかならず第1週に入る
  const jan4 = Date.UTC(year, 0, 4);
  const jan4Day = (new Date(jan4).getUTCDay() + 6) % 7;
  const monday1 = jan4 - jan4Day * DAY_MS;
  const startMs = monday1 + (week - 1) * 7 * DAY_MS - JST_MS;
  return { startMs, endMs: startMs + 7 * DAY_MS };
}

export function prevCupId(cupId: string): string {
  return cupIdOf(cupRange(cupId).startMs - 1);
}

/** 週のシード（天気・調子・実業団の部員が決まる） */
export function cupSeed(cupId: string): string {
  return `online-${cupId}`;
}

/** 大会の年度（4月始まり）。12月の週なら翌年の元日の大会になる */
export function cupSeason(cupId: string): number {
  const d = new Date(cupRange(cupId).startMs + JST_MS);
  return d.getUTCMonth() + 1 >= 4 ? d.getUTCFullYear() : d.getUTCFullYear() - 1;
}

/** 日本時間の日付（1日に走れる回数を数えるため） */
export function jstDateKey(nowMs: number): string {
  return new Date(nowMs + JST_MS).toISOString().slice(0, 10);
}

/** 表示用：「12/7〜12/13」 */
export function cupLabel(cupId: string): string {
  const { startMs, endMs } = cupRange(cupId);
  const f = (ms: number) => {
    const d = new Date(ms + JST_MS);
    return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
  };
  return `${f(startMs)}〜${f(endMs - DAY_MS)}`;
}
