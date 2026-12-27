/**
 * App Store 用のスクリーンショットのもとを撮る（6.9インチ：440×956 の画面を3倍 = 1320×2868）。
 *   npx vite-node scripts/store-screenshots.ts [名前の一部で絞り込み]
 * - しくみは scripts/screenshots.ts と同じ（dev サーバーを起動し、PC の Edge か Chrome で撮る）
 * - 保存先：screenshots/store-raw/<名前>.png。見出しを付けるのは scripts/store-compose.py
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import { createServer } from 'vite';
import { NEWS } from '../src/data';

const q = 'season=2026&seed=demo&anim=0';
const sx = 'uni=shirasagi&seed=demo&anim=0';
const SHOTS: { name: string; hash: string; waitMs?: number; timeoutMs?: number; save?: object }[] = [
  { name: 'title', hash: '#/title?anim=0' },
  { name: 'modes', hash: '#/modes?anim=0' },
  { name: 'select', hash: `#/select?${q}` },
  { name: 'watch-hakone-5ku', hash: `#/watch?race=hakone&${q}&t=17500`, waitMs: 2500 },
  { name: 'watch-hakone-2d', hash: `#/watch?race=hakone&${q}&t=17500&view=far`, waitMs: 1000 },
  { name: 'watch-izumo-start', hash: `#/watch?race=izumo&${q}&t=240`, waitMs: 2500 },
  { name: 'watch-qualifier', hash: `#/watch?race=hakone-qualifier&${q}&t=2700`, waitMs: 1500 },
  { name: 'result-hakone', hash: `#/result?race=hakone&${q}`, waitMs: 3000 },
  { name: 'result-qualifier', hash: `#/result?race=hakone-qualifier&${q}`, waitMs: 3000 },
  { name: 'success-main', hash: `#/success?${sx}&turn=3`, timeoutMs: 90_000 },
  { name: 'success-event', hash: `#/success?${sx}&turn=3&view=event`, timeoutMs: 90_000 },
  { name: 'success-ability', hash: `#/success?${sx}&turn=3&view=ability`, timeoutMs: 90_000 },
  { name: 'success-camp', hash: `#/success?${sx}&turn=8&view=camp`, timeoutMs: 90_000 },
  { name: 'success-selection', hash: `#/success?${sx}&turn=12&view=selection`, timeoutMs: 120_000 },
  { name: 'success-ending', hash: `#/success?${sx}&turn=96&view=ending&step=2`, timeoutMs: 240_000 },
  // 1.5：新春イベント（期間中に撮る。はじめての人の画面）・スカウト（はじめての10連は無料の画面）
  { name: 'event-home', hash: '#/event?anim=0', waitMs: 800 },
  {
    name: 'scout',
    hash: '#/scout?anim=0&banner=2027-yama',
    waitMs: 800,
    save: { version: 1, scout: { base: 'store', pt: 2400, firstTen: true, used: {}, pity: { '2027-yama': 23 }, pityTaken: {} } },
  },
];

async function launch(): Promise<Browser> {
  for (const channel of ['msedge', 'chrome']) {
    try {
      return await chromium.launch({ channel, headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    } catch {
      // 次のブラウザを試す
    }
  }
  throw new Error('Edge / Chrome が見つかりません');
}

async function main() {
  const filter = process.argv[2];
  const outDir = join(process.cwd(), 'screenshots', 'store-raw');
  mkdirSync(outDir, { recursive: true });
  const server = await createServer({ server: { port: 5198, strictPort: false }, logLevel: 'error' });
  await server.listen();
  const base = server.resolvedUrls?.local[0] ?? 'http://localhost:5198/';
  const browser = await launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 440, height: 956 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
    await ctx.addInitScript((id: string) => {
      localStorage.setItem('ekiden:ekiden-game/ui-settings', JSON.stringify({ guidesSeen: ['success', 'manager', 'myrun'], newsHidden: id }));
    }, NEWS.id);
    const page = await ctx.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    for (const s of SHOTS) {
      if (filter && !s.name.includes(filter)) continue;
      if (s.save) {
        // この画面だけのセーブを入れてから開き直す（撮ったら消す）
        await page.goto(base + '#/title?anim=0', { waitUntil: 'networkidle' });
        await page.evaluate((v) => localStorage.setItem('ekiden:ekiden-game/save', v), JSON.stringify(s.save));
      }
      await page.goto(base + s.hash, { waitUntil: 'networkidle', timeout: s.timeoutMs ?? 30_000 });
      if (s.save) await page.reload({ waitUntil: 'networkidle' });
      await page.waitForSelector('html[data-ready="1"]', { timeout: s.timeoutMs ?? 20_000 }).catch(() => errors.push(`${s.name}: data-ready が付かなかった`));
      await page.waitForTimeout(s.waitMs ?? 500);
      const file = join(outDir, `${s.name}.png`);
      await page.screenshot({ path: file, fullPage: false });
      console.log('saved', file);
      await page.evaluate(() => document.documentElement.removeAttribute('data-ready'));
      if (s.save) await page.evaluate(() => localStorage.removeItem('ekiden:ekiden-game/save'));
    }
    if (errors.length) console.log('エラー:\n  ' + errors.join('\n  '));
    await ctx.close();
  } finally {
    await browser.close();
    await server.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
