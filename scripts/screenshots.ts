/**
 * 画面のスクリーンショットを撮る（ビジュアル QA 用）。
 *   npx vite-node scripts/screenshots.ts [名前の一部で絞り込み]
 * - dev サーバーを自動で起動し、PC に入っている Microsoft Edge（なければ Chrome）で撮る
 *   （playwright-core を使うので、ブラウザ本体のダウンロードは不要）
 * - 画面は URL のハッシュで直接開く（docs/ui-design.md の「スクリーンショット用 URL」）
 * - 保存先：screenshots/<名前>-<mobile|desktop>.png
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import { createServer } from 'vite';
import { NEWS } from '../src/data';

const q = 'season=2026&seed=demo&anim=0';
const UNI = 'shirasagi';
const sx = 'uni=' + UNI + '&seed=demo&anim=0';
const SHOTS: { name: string; hash: string; waitMs?: number; timeoutMs?: number; mobileOnly?: boolean }[] = [
  { name: '01-title', hash: '#/title?anim=0' },
  { name: '02-modes', hash: '#/modes?anim=0' },
  { name: '03-select', hash: `#/select?${q}` },
  { name: '04-order-hakone', hash: `#/order?race=hakone&${q}` },
  { name: '05-watch-hakone-5ku', hash: `#/watch?race=hakone&${q}&t=17500`, waitMs: 1500 },
  { name: '05b-watch-hakone-2d', hash: `#/watch?race=hakone&${q}&t=17500&view=far` },
  { name: '06-watch-izumo-start', hash: `#/watch?race=izumo&${q}&t=240` },
  { name: '07-watch-qualifier', hash: `#/watch?race=hakone-qualifier&${q}&t=2700` },
  { name: '08-watch-selection', hash: `#/watch?race=zennihon-kanto-selection&${q}&t=900` },
  { name: '09-result-hakone', hash: `#/result?race=hakone&${q}` },
  { name: '10-result-qualifier', hash: `#/result?race=hakone-qualifier&${q}` },
  { name: '11-settings', hash: '#/settings?anim=0' },
  { name: '12-success-main', hash: `#/success?${sx}&turn=3`, timeoutMs: 90_000 },
  { name: '13-success-event', hash: `#/success?${sx}&turn=3&view=event`, timeoutMs: 90_000 },
  { name: '13b-success-event-night', hash: `#/success?${sx}&turn=8&view=event&ev=camp_night`, timeoutMs: 90_000, mobileOnly: true },
  { name: '14-success-ability', hash: `#/success?${sx}&turn=3&view=ability`, timeoutMs: 90_000 },
  { name: '15-success-meet', hash: `#/success?${sx}&turn=1&view=meet`, timeoutMs: 90_000 },
  { name: '16-success-camp', hash: `#/success?${sx}&turn=8&view=camp`, timeoutMs: 90_000 },
  { name: '17-success-selection', hash: `#/success?${sx}&turn=12&view=selection`, timeoutMs: 120_000, mobileOnly: true },
  { name: '18-success-ending', hash: `#/success?${sx}&turn=96&view=ending&step=2`, timeoutMs: 240_000, mobileOnly: true },
  { name: '19-success-new', hash: '#/success-new?anim=0' },
  { name: '21-success-player', hash: '#/success-new?uni=kikyo&step=player&anim=0', mobileOnly: true },
  { name: '20-cards', hash: '#/cards?anim=0' },
  { name: '22-guide-success', hash: `#/success?${sx}&turn=3&guide=success`, timeoutMs: 90_000 },
  { name: '23-mypage', hash: '#/mypage?anim=0' },
  { name: '24-achievements', hash: '#/achievements?anim=0' },
  { name: '25-online', hash: '#/online?anim=0', waitMs: 1500 },
  { name: '26-ob', hash: '#/ob?anim=0' },
  { name: '27-manager-new', hash: '#/manager-new?anim=0' },
];

const ALL_VIEWPORTS = [
  { label: 'mobile', width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  { label: 'desktop', width: 1280, height: 800, deviceScaleFactor: 1, isMobile: false, hasTouch: false },
  // スマホのブラウザで実際に見える範囲（アドレスバーなどを引いた高さ）。SHOT_PHONE=1 のときだけ撮る
  { label: 'phone', width: 375, height: 640, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
];
const VIEWPORTS = process.env.SHOT_PHONE ? ALL_VIEWPORTS.filter((v) => v.label === 'phone') : ALL_VIEWPORTS.filter((v) => v.label !== 'phone');

async function launch(): Promise<Browser> {
  for (const channel of ['msedge', 'chrome']) {
    try {
      // 3D観戦（WebGL）を描けるように、ソフトウェアで描く設定にする
      return await chromium.launch({ channel, headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    } catch {
      // 次のブラウザを試す
    }
  }
  throw new Error('Edge / Chrome が見つかりません');
}

async function main() {
  const filter = process.argv[2];
  const outDir = join(process.cwd(), 'screenshots');
  mkdirSync(outDir, { recursive: true });
  const server = await createServer({ server: { port: 5199, strictPort: false }, logLevel: 'error' });
  await server.listen();
  const base = server.resolvedUrls?.local[0] ?? 'http://localhost:5199/';
  const browser = await launch();
  try {
    for (const vp of VIEWPORTS) {
      const ctx = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        deviceScaleFactor: vp.deviceScaleFactor,
        isMobile: vp.isMobile,
        hasTouch: vp.hasTouch,
        reducedMotion: 'reduce',
      });
      // はじめての説明（4-11）は見たことに、更新内容のお知らせ（6-21）は「今後表示しない」にしておく（guide=<id> の画面だけ出る）
      await ctx.addInitScript((id: string) => {
        localStorage.setItem('ekiden:ekiden-game/ui-settings', JSON.stringify({ guidesSeen: ['success', 'manager', 'myrun'], newsHidden: id }));
      }, NEWS.id);
      const page = await ctx.newPage();
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      for (const s of SHOTS) {
        if (filter && !s.name.includes(filter)) continue;
        if (s.mobileOnly && vp.label === 'desktop') continue;
        await page.goto(base + s.hash, { waitUntil: 'networkidle', timeout: s.timeoutMs ?? 30_000 });
        // 画面側が準備できたら <html data-ready="1"> を付ける約束（最大20秒待つ）
        await page.waitForSelector('html[data-ready="1"]', { timeout: s.timeoutMs ?? 20_000 }).catch(() => errors.push(`${s.name}: data-ready が付かなかった`));
        await page.waitForTimeout(s.waitMs ?? 300);
        const file = join(outDir, `${s.name}-${vp.label}.png`);
        await page.screenshot({ path: file, fullPage: false });
        // スクロールが要るか（はみ出した高さ）を調べる
        const over = await page.evaluate(() => {
          const out: string[] = [];
          const doc = document.scrollingElement!;
          if (doc.scrollHeight > innerHeight + 1) out.push(`page +${doc.scrollHeight - innerHeight}px`);
          for (const el of Array.from(document.querySelectorAll<HTMLElement>('*'))) {
            const st = getComputedStyle(el);
            if (!/(auto|scroll)/.test(st.overflowY) || el.scrollHeight <= el.clientHeight + 1 || el.clientHeight === 0) continue;
            out.push(`${el.className || el.tagName} +${el.scrollHeight - el.clientHeight}px`);
          }
          return out;
        });
        console.log('saved', file, over.length ? `（はみ出し: ${over.join(', ')}）` : '');
        await page.evaluate(() => document.documentElement.removeAttribute('data-ready'));
      }
      if (errors.length) console.log(`[${vp.label}] エラー:\n  ` + errors.join('\n  '));
      await ctx.close();
    }
  } finally {
    await browser.close();
    await server.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
