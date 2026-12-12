/**
 * ほかの人に見える名前（チーム名・選手名）の、使えない言葉の確かめ。
 * 言葉の一覧はデータ（src/data/online/ngwords.json）から引数でもらう。
 */

/** 比べやすい形にする：全角半角・大文字小文字をそろえ、カタカナをひらがなに、記号と空白を消す */
export function normalizeForCheck(s: string): string {
  return s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/[^\p{L}\p{N}ー]/gu, '');
}

/** 使えない言葉の一覧を、比べる形にしておく */
export function prepareNgList(words: readonly string[]): string[] {
  return [...new Set(words.map(normalizeForCheck).filter((w) => w.length > 0))];
}

/** 使えない言葉を含むか（prepareNgList した一覧で） */
export function containsNg(text: string, ng: readonly string[]): boolean {
  const n = normalizeForCheck(text);
  return ng.some((w) => n.includes(w));
}

/** 表示できない文字（制御文字・書式の文字）を含むか */
export function hasBadChars(text: string): boolean {
  return /[\p{Cc}\p{Cf}\p{Co}\p{Cs}]/u.test(text);
}

/** 字数（絵文字などを1字に数える） */
export function charLength(text: string): number {
  return [...text].length;
}
