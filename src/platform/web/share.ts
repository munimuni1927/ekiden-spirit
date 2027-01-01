/**
 * ブラウザ版の画像のシェア：Web Share API（スマホのブラウザ・Safari など）でファイルを渡す。
 * 使えない（パソコンの多く）ときは PNG をダウンロードする。
 */
import { xPostUrl, type ShareImageOptions, type ShareOutcome, type ShareService } from '../../core/services/share';

/** 外のページを新しいタブで開く（アプリの中では、X のアプリか Safari が開く） */
export function openOutside(href: string): void {
  const a = document.createElement('a');
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export class WebShareService implements ShareService {
  canShareFiles(): boolean {
    try {
      if (typeof navigator === 'undefined' || typeof navigator.canShare !== 'function') return false;
      const f = new File([new Uint8Array([0])], 'a.png', { type: 'image/png' });
      return navigator.canShare({ files: [f] });
    } catch {
      return false;
    }
  }

  async shareImage(png: Blob, opts: ShareImageOptions): Promise<ShareOutcome> {
    const file = new File([png], opts.fileName, { type: 'image/png' });
    if (typeof navigator !== 'undefined' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], text: opts.url ? `${opts.text}\n${opts.url}` : opts.text });
        return 'shared';
      } catch (e) {
        // 閉じただけ（AbortError）は何もしない。ほかの失敗は保存にまわす
        if ((e as { name?: string })?.name === 'AbortError') return 'cancelled';
      }
    }
    return this.saveImage(png, opts.fileName);
  }

  async saveImage(png: Blob, fileName: string): Promise<ShareOutcome> {
    if (typeof document === 'undefined') return 'failed';
    const url = URL.createObjectURL(png);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return 'saved';
  }

  postToX(text: string, url: string): void {
    openOutside(xPostUrl(text, url));
  }
}
