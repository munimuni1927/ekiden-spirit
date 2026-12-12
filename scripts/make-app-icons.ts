/**
 * アプリ版（フェーズ5-2）のアイコンと起動画面を public/assets/icon.svg から作る。
 *   npx vite-node scripts/make-app-icons.ts
 * - Android：mipmap-* の ic_launcher / ic_launcher_round / ic_launcher_foreground、drawable* の splash
 * - iPhone：AppIcon（1024・透明な部分なし。App Store は透明があると受け付けない）、Splash（2732）
 * 起動画面：クリーム色の上に、まん中にアイコン。
 * 絵は PC の Edge / Chrome（playwright-core）で描いて、透明なしの PNG（RGB）で書き出す。
 */
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { chromium, type Browser, type Page } from 'playwright-core';

const ICON_BG = '#10162a';
const SPLASH_BG = '#f7f3e8';
const root = process.cwd();
const svg = readFileSync(join(root, 'public', 'assets', 'icon.svg'), 'utf8');
const squareSvg = svg.replace(/rx="\d+"/, 'rx="0"');
/** 角丸の外にはみ出す絵（たすき・丘）を切り取った版 */
const roundSvg = svg.replace(/(<svg[^>]*>)/, '$1<defs><clipPath id="r"><rect width="64" height="64" rx="14"/></clipPath></defs><g clip-path="url(#r)">').replace('</svg>', '</g></svg>');

async function launch(): Promise<Browser> {
  for (const channel of ['msedge', 'chrome']) {
    try {
      return await chromium.launch({ channel, headless: true });
    } catch {
      // 次のブラウザを試す
    }
  }
  throw new Error('Edge / Chrome が見つかりません');
}

// ---- PNG（透明なしの RGB）を書く ----
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
/** rgba：幅×高さ×4 のバイト列。alpha を残すか（Android の前景・丸アイコン）を選ぶ */
function encodePng(w: number, h: number, rgba: Uint8Array, keepAlpha: boolean): Buffer {
  const ch = keepAlpha ? 4 : 3;
  const raw = Buffer.alloc((w * ch + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * ch + 1)] = 0;
    for (let x = 0; x < w; x++) {
      const s = (y * w + x) * 4;
      const d = y * (w * ch + 1) + 1 + x * ch;
      raw[d] = rgba[s];
      raw[d + 1] = rgba[s + 1];
      raw[d + 2] = rgba[s + 2];
      if (keepAlpha) raw[d + 3] = rgba[s + 3];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = keepAlpha ? 6 : 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
function pngSize(file: string): { w: number; h: number } {
  const b = readFileSync(file);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}

interface Draw {
  w: number;
  h: number;
  /** 塗りつぶす色（null なら透明） */
  bg: string | null;
  body: string;
  /** 絵の大きさ（短い辺に対する割合） */
  scale: number;
  /** 丸く切り抜く */
  circle?: boolean;
}

/** ページの canvas に SVG を描いて、画素を受け取る */
async function render(page: Page, d: Draw): Promise<Uint8Array> {
  const data = await page.evaluate(async (d) => {
    const c = document.createElement('canvas');
    c.width = d.w;
    c.height = d.h;
    const g = c.getContext('2d')!;
    if (d.circle) {
      g.beginPath();
      g.arc(d.w / 2, d.h / 2, Math.min(d.w, d.h) / 2, 0, Math.PI * 2);
      g.clip();
    }
    if (d.bg) {
      g.fillStyle = d.bg;
      g.fillRect(0, 0, d.w, d.h);
    }
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(d.body);
    await img.decode();
    const s = Math.round(Math.min(d.w, d.h) * d.scale);
    g.drawImage(img, Math.round((d.w - s) / 2), Math.round((d.h - s) / 2), s, s);
    // 画素を base64 の文字で返す（数の配列で返すと大きな絵でとても遅い）
    const px = g.getImageData(0, 0, d.w, d.h).data;
    let bin = '';
    for (let i = 0; i < px.length; i += 0x8000) bin += String.fromCharCode(...px.subarray(i, i + 0x8000));
    return btoa(bin);
  }, d);
  return new Uint8Array(Buffer.from(data, 'base64'));
}

async function main() {
  const browser = await launch();
  const page = await browser.newPage();
  await page.setContent('<html><body></body></html>');
  const out = async (file: string, d: Draw, keepAlpha: boolean) => {
    writeFileSync(file, encodePng(d.w, d.h, await render(page, d), keepAlpha));
    console.log('作成', file.slice(root.length + 1), `${d.w}x${d.h}`);
  };
  try {
    // ---- Android ----
    const res = join(root, 'android', 'app', 'src', 'main', 'res');
    if (existsSync(res)) {
      const dens: [string, number][] = [
        ['mdpi', 1],
        ['hdpi', 1.5],
        ['xhdpi', 2],
        ['xxhdpi', 3],
        ['xxxhdpi', 4],
      ];
      for (const [name, k] of dens) {
        const dir = join(res, `mipmap-${name}`);
        const s = Math.round(48 * k);
        await out(join(dir, 'ic_launcher.png'), { w: s, h: s, bg: null, body: roundSvg, scale: 1 }, true);
        await out(join(dir, 'ic_launcher_round.png'), { w: s, h: s, bg: ICON_BG, body: squareSvg, scale: 1.15, circle: true }, true);
        // 前景（108dp。まわりは Android が切り抜くので、絵は 8 割の大きさ）
        const f = Math.round(108 * k);
        await out(join(dir, 'ic_launcher_foreground.png'), { w: f, h: f, bg: null, body: squareSvg, scale: 0.8 }, true);
      }
      writeFileSync(
        join(res, 'values', 'ic_launcher_background.xml'),
        `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${ICON_BG}</color>\n</resources>\n`,
      );
      for (const dir of readdirSync(res).filter((n) => n.startsWith('drawable'))) {
        const file = join(res, dir, 'splash.png');
        if (!existsSync(file)) continue;
        const { w, h } = pngSize(file);
        await out(file, { w, h, bg: SPLASH_BG, body: roundSvg, scale: 0.28 }, false);
      }
    }
    // ---- iPhone ----
    const xc = join(root, 'ios', 'App', 'App', 'Assets.xcassets');
    if (existsSync(xc)) {
      await out(join(xc, 'AppIcon.appiconset', 'AppIcon-512@2x.png'), { w: 1024, h: 1024, bg: ICON_BG, body: squareSvg, scale: 1 }, false);
      const sp = join(xc, 'Splash.imageset');
      for (const n of readdirSync(sp).filter((n) => n.endsWith('.png'))) {
        const { w, h } = pngSize(join(sp, n));
        await out(join(sp, n), { w, h, bg: SPLASH_BG, body: roundSvg, scale: 0.2 }, false);
      }
    }
  } finally {
    await browser.close();
  }
}

void main();
