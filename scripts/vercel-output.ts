/**
 * Vercel でビルドするとき（環境変数 VERCEL があるとき）だけ動く：
 * Build Output API の形（.vercel/output）で、ゲーム（dist）とオンライン駅伝の関数 /api/online/* をまとめる。
 * - static/ … dist をそのまま
 * - functions/api/online.func/ … server/vercel.ts を1つの JS にしたもの（ゲームのデータもいっしょに入る）
 * - config.json … /api/online/<名前> を関数へ、それ以外はファイルへ
 * 手元で試すとき：VERCEL=1 npx vite-node scripts/vercel-output.ts（先に npm run build）
 */
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'vite';

const root = process.cwd();

async function main(): Promise<void> {
  if (!process.env.VERCEL) {
    console.log('[vercel-output] VERCEL が無いので何もしません');
    return;
  }
  const dist = join(root, 'dist');
  if (!existsSync(join(dist, 'index.html'))) throw new Error('dist が無い：先に vite build');
  const out = join(root, '.vercel', 'output');
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });

  cpSync(dist, join(out, 'static'), { recursive: true });

  const fn = join(out, 'functions', 'api', 'online.func');
  // 関数は東京（hnd1）で動かす。保存先の Upstash も東京にして、やりとりを近くにする
  await build({
    configFile: false,
    root,
    logLevel: 'warn',
    publicDir: false,
    // 関数に入れるのは本物の広告などの設定ではないので、VITE_ の環境変数は読まない
    envPrefix: 'EKISPI_SERVER_NONE_',
    ssr: { noExternal: true, target: 'node' },
    build: {
      ssr: join(root, 'server', 'vercel.ts'),
      outDir: fn,
      emptyOutDir: true,
      target: 'node22',
      minify: false,
      rollupOptions: { output: { format: 'es', entryFileNames: 'index.mjs' } },
    },
  });
  writeFileSync(join(fn, '.vc-config.json'), JSON.stringify({ runtime: 'nodejs22.x', handler: 'index.mjs', launcherType: 'Nodejs', shouldAddHelpers: false, maxDuration: 30, regions: ['hnd1'] }, null, 2));

  const config = {
    version: 3,
    routes: [{ src: '^/api/online/([a-z]+)$', dest: '/api/online?action=$1' }, { handle: 'filesystem' }],
  };
  writeFileSync(join(out, 'config.json'), JSON.stringify(config, null, 2));
  console.log('[vercel-output] .vercel/output を作りました（static と /api/online）');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
