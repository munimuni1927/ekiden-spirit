/**
 * iPhone 版に、部品（Capacitor のプラグイン）がちゃんと入っているかを確かめる。Mac で、Archive のあと・アップロードの前に動かす：
 *
 *   npm run check:ios
 *
 * 1.6（ビルド8）は、課金の部品の「登録」はあるのに本体が入らないまま公開され、ショップが「準備中」のままになった。
 * 登録（アプリの中の capacitor.config.json の packageClassList）にある部品の名前が、アプリの本体（実行ファイル）にもあるかを比べる。読むだけで、何も変えない。
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const APP_ID = 'com.munimuniq.ekispi';
/** かならず入っているはずの部品 */
const MUST = { PurchasesPlugin: '課金（RevenueCat）', FirebaseAnalyticsPlugin: 'アクセス解析（Firebase）', AdMobPlugin: '広告（AdMob）', PreferencesPlugin: 'セーブ', SharePlugin: '共有' };

const dirs = (d) =>
  existsSync(d)
    ? readdirSync(d)
        .map((f) => join(d, f))
        .filter((p) => statSync(p).isDirectory())
    : [];
/** Info.plist の値。Mac では plutil、ほかでは文字の plist だけ読める */
function plist(file, key) {
  try {
    return execFileSync('plutil', ['-extract', key, 'raw', file], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return readFileSync(file, 'utf8').match(new RegExp(`<key>${key}</key>\\s*<string>([^<]*)</string>`))?.[1] ?? '';
  }
}

const root = process.argv[2] ?? join(homedir(), 'Library/Developer/Xcode/Archives');
const apps = dirs(root)
  .flatMap(dirs)
  .filter((p) => p.endsWith('.xcarchive'))
  .flatMap((a) =>
    dirs(join(a, 'Products/Applications'))
      .filter((p) => p.endsWith('.app'))
      .map((app) => ({ app, at: statSync(a).mtimeMs })),
  )
  .filter(({ app }) => existsSync(join(app, 'Info.plist')) && plist(join(app, 'Info.plist'), 'CFBundleIdentifier') === APP_ID)
  .sort((x, y) => y.at - x.at);
if (apps.length === 0) {
  console.error(`バクエキのアーカイブが見つかりません（${root}）。Xcode で Product → Archive をしてから動かしてください`);
  process.exit(1);
}

const { app, at } = apps[0];
const info = join(app, 'Info.plist');
console.log(`いちばん新しいアーカイブ：${plist(info, 'CFBundleShortVersionString')}（ビルド ${plist(info, 'CFBundleVersion')}）　${new Date(at).toLocaleString('ja-JP')}`);

const config = join(app, 'capacitor.config.json');
const listed = existsSync(config) ? (JSON.parse(readFileSync(config, 'utf8')).packageClassList ?? []) : [];
// 本体と、いっしょに入っているフレームワークの実行ファイル
const bins = [
  join(app, plist(info, 'CFBundleExecutable') || 'App'),
  ...dirs(join(app, 'Frameworks')).map((f) =>
    join(
      f,
      f
        .split(/[\\/]/)
        .at(-1)
        .replace(/\.framework$/, ''),
    ),
  ),
]
  .filter(existsSync)
  .map((f) => readFileSync(f));

let bad = 0;
for (const name of new Set([...Object.keys(MUST), ...listed])) {
  const inList = listed.includes(name);
  const inBin = bins.some((b) => b.includes(name));
  if (!inList || !inBin) bad++;
  console.log(`${inList && inBin ? '○' : '×'} ${MUST[name] ?? name}　登録：${inList ? 'あり' : 'なし'}　本体：${inBin ? 'あり' : 'なし'}`);
}
if (bad > 0) {
  console.error(`\n× ${bad}個の部品が足りません。このアーカイブはアップロードしないでください（直し方は docs/store-listing.md の「部品が足りないとき」）`);
  process.exit(1);
}
console.log('\n○ 部品はぜんぶ入っています。アップロードして大丈夫です');
