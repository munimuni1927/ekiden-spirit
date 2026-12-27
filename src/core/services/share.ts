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
}
