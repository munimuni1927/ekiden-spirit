/**
 * アプリのアイコン（PNG）を public/assets/icon.svg から作る（フェーズ5・PWA）。
 *   npx vite-node scripts/make-icons.ts
 * - icon-192.png / icon-512.png：ふつうのアイコン（角丸の絵そのまま）
 * - icon-maskable-512.png：Android が丸や角丸に切り抜くとき用（四角いまま。たすきと白い玉は切り抜いても残る位置）
 * - apple-touch-icon.png（180）：iPhone のホーム画面用（角は iPhone が丸めるので、四角いまま）
 * playwright-core で PC の Edge / Chrome を使う（ダウンロードは不要）
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, type Browser } from 'playwright-core';

const BG = '#10162a';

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

async function main() {
  const dir = join(process.cwd(), 'public', 'assets');
  const svg = readFileSync(join(dir, 'icon.svg'), 'utf8');
  // 四角いまま使う版（角丸をやめる）
  const square = svg.replace(/rx="\d+"/, 'rx="0"');
  const browser = await launch();
  try {
    const page = await browser.newPage();
    const jobs: { file: string; size: number; body: string; scale: number }[] = [
      { file: 'icon-192.png', size: 192, body: svg, scale: 1 },
      { file: 'icon-512.png', size: 512, body: svg, scale: 1 },
      { file: 'icon-maskable-512.png', size: 512, body: square, scale: 1 },
      { file: 'apple-touch-icon.png', size: 180, body: square, scale: 1 },
    ];
    for (const j of jobs) {
      await page.setViewportSize({ width: j.size, height: j.size });
      const inner = Math.round(j.size * j.scale);
      const bg = j.scale < 1 ? BG : 'transparent';
      await page.setContent(
        `<html><body style="margin:0;width:${j.size}px;height:${j.size}px;display:grid;place-items:center;background:${bg}">` +
          `<div style="width:${inner}px;height:${inner}px">${j.body.replace('<svg ', `<svg width="${inner}" height="${inner}" `)}</div></body></html>`,
      );
      await page.screenshot({ path: join(dir, j.file), omitBackground: bg === 'transparent' });
      console.log('作成', j.file);
    }
  } finally {
    await browser.close();
  }
}

void main();
