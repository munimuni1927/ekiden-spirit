/**
 * 画像のシェア（spec 6-13）のインターフェース。結果・選手カードの画像を SNS に渡す。
 * ブラウザ版は Web Share API（使えなければダウンロード）、アプリ版は Capacitor の Share（端末の共有シート）。
 * 画像そのもの（PNG）は app 側（src/app/share/）で作る。
 */
export type ShareOutcome = 'shared' | 'saved' | 'cancelled' | 'failed';

export interface ShareImageOptions {
  /** 保存するときのファイル名（.png） */
  fileName: string;
  /** 投稿に付ける文 */
  text: string;
  /** 投稿に付けるアドレス */
  url?: string;
}

export interface ShareService {
  /** 端末の共有シートで画像を渡せるか（無ければ「画像を保存」だけ出す） */
  canShareFiles(): boolean;
  /** 共有シートで画像を渡す。使えなければ保存する */
  shareImage(png: Blob, opts: ShareImageOptions): Promise<ShareOutcome>;
  /** 画像を保存する（ブラウザはダウンロード） */
  saveImage(png: Blob, fileName: string): Promise<ShareOutcome>;
  /** X の投稿画面を、文とアドレスを入れて開く（画像は渡せない）。押したときにすぐ呼ぶ */
  postToX(text: string, url: string): void;
}

/** X の1つの投稿に入る長さ（全角は2、半角は1と数える）と、アドレスの長さ（どんなアドレスでも同じ） */
export const X_LIMIT = 280;
const X_URL_LENGTH = 23;

/** X の数え方での長さ */
export function xLength(text: string): number {
  let n = 0;
  for (const ch of text) n += /[\u0000-\u10ff\u2000-\u200d\u2010-\u201f\u2032-\u2037]/.test(ch) ? 1 : 2;
  return n;
}

/** X の投稿画面のアドレス。長すぎるときは、実況のひとこと（「」の中）を外す */
export function xPostUrl(text: string, url: string): string {
  const room = X_LIMIT - X_URL_LENGTH - 1;
  const body = xLength(text) <= room ? text : text.replace(/「[^」]*」\s*/g, '');
  return `https://x.com/intent/post?${new URLSearchParams({ text: body, url }).toString()}`;
}
