/**
 * 育成モードを、ボタンを自動で押し続けて遊ぶ（画面のエラー・真っ白を探す確認用）。
 * 使い方：npx vite-node scripts/fuzz-success.ts [手数=800] [シード=1]
 * - ページのエラー（pageerror）と、画面が空のまま3秒以上続いたことを記録する
 * - 押すボタンは「進む系」を優先し、ときどきほかのボタンもランダムに押す
 */
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const STEPS = Number(process.argv[2] ?? 800);
let seed = Number(process.argv[3] ?? 1) >>> 0;
/** 再現できるように、乱数は固定の式で作る（ゲーム本体の乱数とは別） */
function rand(): number {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 2 ** 32;
}

const PRIORITY = ['つぎへ', 'つづける', '決定', '練習する', '出場', 'スタート', '自分の番', '走り出す', '結果', '大会へ', '観戦', '選ぶ', 'この', 'OK', 'はい', '閉じる'];
const AVOID = ['タイトル', 'あきらめ', 'やめる', '削除', '消す', '最初から', 'リセット', '広告'];

const server = await createServer({ server: { port: 5298, strictPort: true }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const errors: string[] = [];
page.on('pageerror', (e) => {
  console.log('PAGEERROR', e.message, e.stack?.split('\n').slice(1, 6).join(' | '));
  errors.push(`${page.url().split('#')[1]} :: ${e.message}`);
});
page.on('console', (m) => {
  if (m.type() === 'error') {
    console.log('CONSOLE', m.text().slice(0, 300));
    errors.push(`console :: ${m.text().slice(0, 300)}`);
  }
});

await page.goto('http://localhost:5298/#/success-new', { timeout: 60_000 });
await page.waitForTimeout(800);
await page.getByText('桔梗大学').first().click({ timeout: 90_000 });
await page.getByText('この大学に入学する').click();
await page.waitForTimeout(500);
await page.getByText('この選手で始める').click();

let blankSince = 0;
const blanks: string[] = [];
let lastLog = '';
let lastSave = '';
for (let i = 0; i < STEPS; i++) {
  await page.waitForTimeout(220);
  // 落ちたときに調べられるよう、セーブを手元に控える
  try {
    lastSave = await page.evaluate(() => {
      const o: Record<string, string> = {};
      for (let k = 0; k < localStorage.length; k++) {
        const key = localStorage.key(k)!;
        o[key] = localStorage.getItem(key)!;
      }
      return JSON.stringify(o);
    });
  } catch (e) {
    console.log('ページが落ちた', String(e).slice(0, 80));
    const { writeFileSync } = await import('node:fs');
    writeFileSync('scripts/.fuzz-crash-save.json', lastSave);
    console.log('セーブを scripts/.fuzz-crash-save.json に書いた');
    break;
  }
  const info = await page.evaluate(() => {
    const scr = document.querySelector('.app__screen') as HTMLElement | null;
    const text = scr?.innerText.trim() ?? '';
    const hasCanvas = !!scr?.querySelector('canvas');
    const head = (document.querySelector('.sx-hud, header')?.textContent ?? '').replace(/\s+/g, ' ').slice(0, 40);
    const mem = Math.round(((performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0) / 1e6);
    const view = (document.querySelector('[data-view]') as HTMLElement | null)?.dataset.view ?? '';
    return { blank: text.length === 0 && !hasCanvas, hash: location.hash, head, mem, view };
  });
  if (info.blank) {
    if (!blankSince) blankSince = Date.now();
    else if (Date.now() - blankSince > 3000) {
      blanks.push(`${i}: ${info.hash}`);
      blankSince = 0;
      await page.reload();
      continue;
    }
  } else blankSince = 0;

  if (i % 10 === 0 || info.view + info.head !== lastLog) {
    console.log(`#${i} ${info.mem}MB ${info.view} ${info.hash.slice(0, 30)} | ${info.head}`);
    lastLog = info.view + info.head;
  }

  // 押せるものを集める
  const buttons = await page.locator('button:visible:not([disabled]), .twin__box:visible').all();
  const labeled: { el: (typeof buttons)[number]; label: string }[] = [];
  for (const el of buttons) {
    const label = ((await el.innerText().catch(() => '')) || (await el.getAttribute('aria-label')) || '').trim();
    if (AVOID.some((w) => label.includes(w))) continue;
    labeled.push({ el, label });
  }
  if (labeled.length === 0) continue;

  const cmds = await page.locator('.cmd:visible:not([disabled])').all();
  const prio = labeled.find((b) => PRIORITY.some((w) => b.label.startsWith(w)));
  const r = rand();
  try {
    if (prio && r < 0.75) {
      console.log('  click', prio.label.slice(0, 20));
      await prio.el.click({ timeout: 2000 });
    }
    else if (cmds.length > 0 && r < 0.9) {
      const c = cmds[Math.floor(rand() * cmds.length)];
      console.log('  cmd', (await c.innerText().catch(() => '')).replace(/s+/g, ' ').slice(0, 20));
      await c.click({ timeout: 2000 });
      await c.click({ timeout: 2000 });
    } else {
      const b = labeled[Math.floor(rand() * labeled.length)];
      console.log('  rand', b.label.replace(/s+/g, ' ').slice(0, 20));
      await b.el.click({ timeout: 2000 });
    }
  } catch {
    // 画面が切り替わって押せなかっただけ
  }
}

const final = await page.evaluate(() => (document.querySelector('.sx-hud, header')?.textContent ?? '').replace(/\s+/g, ' ').slice(0, 60));
console.log('最後の画面:', final);
console.log(`エラー ${errors.length} 件`);
for (const e of [...new Set(errors)].slice(0, 15)) console.log('---\n' + e);
console.log(`真っ白 ${blanks.length} 回`, blanks.slice(0, 10));
await browser.close();
await server.close();
