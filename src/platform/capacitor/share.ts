/**
 * アプリ版（iPhone・Android）の画像のシェア：PNG を端末のキャッシュに書いて、共有シート（@capacitor/share）で渡す。
 * 共有シートに「画像を保存」もあるので、保存も共有シートで行う（iPhone は Info.plist の NSPhotoLibraryAddUsageDescription が要る）。
 */
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { xPostUrl, type ShareImageOptions, type ShareOutcome, type ShareService } from '../../core/services/share';
import { openOutside } from '../web/share';

function blobToBase64(b: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ''));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(b);
  });
}

export class CapacitorShareService implements ShareService {
  canShareFiles(): boolean {
    return true;
  }

  async shareImage(png: Blob, opts: ShareImageOptions): Promise<ShareOutcome> {
    try {
      const data = await blobToBase64(png);
      const w = await Filesystem.writeFile({ path: opts.fileName, data, directory: Directory.Cache });
      await Share.share({ text: opts.text, url: opts.url, files: [w.uri], dialogTitle: 'シェア' });
      return 'shared';
    } catch (e) {
      // 共有シートを閉じただけのときも、プラグインは失敗として返す
      return /cancel/i.test(String((e as { message?: string })?.message ?? e)) ? 'cancelled' : 'failed';
    }
  }

  async saveImage(png: Blob, fileName: string): Promise<ShareOutcome> {
    return this.shareImage(png, { fileName, text: '' });
  }

  postToX(text: string, url: string): void {
    openOutside(xPostUrl(text, url));
  }
}
