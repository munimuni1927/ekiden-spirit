/**
 * Web版からアプリ版（iPhone・App Store）への案内（spec 6-22）。
 * アプリの中では出さない。Android はアプリをまだ出していないので出さない。
 */
import { isNativeApp } from '../../platform/capacitor/app';

/** App Store のページ（日本のストア） */
export const APP_STORE_URL = 'https://apps.apple.com/jp/app/id6848452418';

/** ios：iPhone・iPad のブラウザ（そのまま入れられる）、pc：パソコン（iPhone を持っている人向けに知らせる） */
export type AppLinkKind = 'ios' | 'pc';

export function appLinkKind(): AppLinkKind | null {
  if (isNativeApp() || typeof navigator === 'undefined') return null;
  const ua = navigator.userAgent;
  // iPadOS の Safari はパソコンのふりをする（Macintosh と名のる）ので、タッチできるかで見分ける
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  if (/Android/.test(ua)) return null;
  return 'pc';
}
