/**
 * App Store 用のスクリーンショットに見出しを付ける（scripts/store-compose.py と同じ形。Windows でも使えるように、ブラウザで組み立てて撮る）。
 *   npx vite-node scripts/store-compose-web.ts [名前の一部で絞り込み]
 * - もとの画面は scripts/store-screenshots.ts で screenshots/store-raw/ に撮っておく（無い画面はとばす）
 * - できあがりは screenshots/store/NN-….png（6.9インチ 1320×2868）と screenshots/store-6.3/NN-….png（1206×2622）
 * - 見出しの文と並びは store-compose.py の SLIDES と同じにする。文字は Noto Sans JP（無ければ游ゴシック・ヒラギノ）
 */
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, type Browser } from 'playwright-core';

const SLIDES: [raw: string, head: string, sub: string][] = [
  ['event-home', '新春イベント\n開催中！', 'H根駅伝の順位予想・山上り・お年玉'],
  ['scout', 'スカウトで\n選手をゲット', '山の神・世界レベル・留学生の限定スカウトも'],
  ['success-main', '選手を育てて\n三大駅伝へ', '練習・記録会・合宿で4年間を駆け抜けろ'],
  ['watch-hakone-5ku', '1秒ごとに動く\n駅伝を3Dで観戦', '坂・天気・調子で展開が変わる'],
  ['success-ability', '練習で\n能力アップ', 'スピード・スタミナ・上り適性、特殊能力も'],
  ['watch-qualifier', '予選会は\n手に汗にぎる', '10kmごとの通過順位を速報'],
  ['success-camp', '夏合宿で\n一気に強く', '高地・海沿い・山あいの町から選べる'],
  ['result-hakone', '目指せ\n総合優勝！', '区間賞や自チームの成績もチェック'],
  ['modes', '監督・OB駅伝・\nオンラインも', '卒業した選手はカードになってまた走れる'],
];

const W = 1320;
const H = 2868;
const SHOT_W = 1000;
const SHOT_H = Math.round((SHOT_W * 2868) / 1320);
const SHOT_X = (W - SHOT_W) / 2;
const SHOT_Y = 610;
const MID_W = 1206;
const MID_H = 2622;

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

function html(img: string, head: string, sub: string): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
  html,body{margin:0;width:${W}px;height:${H}px;overflow:hidden;background:#f7f3e8}
  body{position:relative;font-family:'Noto Sans JP','Yu Gothic','Hiragino Sans',sans-serif}
  svg{position:absolute;inset:0}
  .head{position:absolute;left:0;right:0;top:118px;text-align:center;font-size:118px;line-height:150px;font-weight:900;color:#16181d;letter-spacing:-1px}
  .sub{position:absolute;left:0;right:0;top:${118 + 150 * 2 + 30}px;text-align:center;font-size:50px;font-weight:700;color:#555b68}
  .frame{position:absolute;left:${SHOT_X - 10}px;top:${SHOT_Y - 10}px;width:${SHOT_W + 20}px;height:${SHOT_H + 20}px;border-radius:66px;background:#16181d;box-shadow:18px 18px 0 #16181d}
  .shot{position:absolute;left:10px;top:10px;width:${SHOT_W}px;height:${SHOT_H}px;border-radius:56px;display:block}
  </style></head><body>
  <svg width="${W}" height="${H}"><polygon points="-200,900 -200,1200 ${W + 200},2400 ${W + 200},2100" fill="#ff6b1a"/></svg>
  <div class="head">${head.split('\n').map(esc).join('<br>')}</div>
  <div class="sub">${esc(sub)}</div>
  <div class="frame"><img class="shot" src="${img}"></div>
  </body></html>`;
}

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
  const filter = process.argv[2];
  const raw = join(process.cwd(), 'screenshots', 'store-raw');
  const out = join(process.cwd(), 'screenshots', 'store');
  const outMid = join(process.cwd(), 'screenshots', 'store-6.3');
  mkdirSync(out, { recursive: true });
  mkdirSync(outMid, { recursive: true });
  const browser = await launch();
  try {
    for (const [i, [name, head, sub]] of SLIDES.entries()) {
      if (filter && !name.includes(filter)) continue;
      const src = join(raw, `${name}.png`);
      if (!existsSync(src)) {
        console.log('とばす（もとの画面が無い）', name);
        continue;
      }
      const img = `data:image/png;base64,${readFileSync(src).toString('base64')}`;
      const file = `${String(i + 1).padStart(2, '0')}-${name}.png`;
      const page = await browser.newPage({ viewport: { width: W, height: H } });
      await page.setContent(html(img, head, sub), { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready);
      const full = await page.screenshot({ path: join(out, file) });
      // 6.1・6.3インチ用はぴったり 1206×2622 に縮める（縦横の比がほぼ同じ）
      await page.setViewportSize({ width: MID_W, height: MID_H });
      await page.setContent(`<html><body style="margin:0"><img style="display:block;width:${MID_W}px;height:${MID_H}px" src="data:image/png;base64,${full.toString('base64')}"></body></html>`, {
        waitUntil: 'load',
      });
      await page.screenshot({ path: join(outMid, file) });
      await page.close();
      console.log('saved', join(out, file), '/', join(outMid, file));
    }
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
