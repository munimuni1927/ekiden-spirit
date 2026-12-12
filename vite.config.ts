/// <reference types="vitest/config" />
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** public/ の中のファイルを、サイトでの道（assets/icon.svg など）で並べる */
function listPublic(dir: string, root = dir): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? listPublic(p, root) : [relative(root, p).replace(/\\/g, '/')];
  });
}

/**
 * フェーズ5の公開用：
 * - dist/sw.js（サービスワーカー）を、できたファイルの一覧つきで作る（pwa/sw.template.js）
 * - AdSense の番号（VITE_ADSENSE_CLIENT=ca-pub-…）があれば、サイトの確認用の meta と ads.txt を入れる
 */
function publishExtras(adClient: string | undefined): Plugin {
  return {
    name: 'ekiden-publish-extras',
    apply: 'build',
    transformIndexHtml(html) {
      if (!adClient) return html;
      return html.replace('</head>', `    <meta name="google-adsense-account" content="${adClient}" />\n  </head>`);
    },
    generateBundle(_opts, bundle) {
      const files = [...Object.keys(bundle), ...listPublic(join(process.cwd(), 'public'))].filter((f) => !f.endsWith('.map') && f !== 'sw.js');
      const list = [...new Set(['./', './index.html', ...files.map((f) => './' + f)])];
      const version = Date.now().toString(36);
      const src = readFileSync(join(process.cwd(), 'pwa', 'sw.template.js'), 'utf8')
        .replace('__VERSION__', version)
        .replace('__PRECACHE__', JSON.stringify(list));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: src });
      if (adClient) {
        // Google の決まった形：google.com, pub-…, DIRECT, f08c47fec0942fa0
        this.emitFile({ type: 'asset', fileName: 'ads.txt', source: `google.com, ${adClient.replace(/^ca-/, '')}, DIRECT, f08c47fec0942fa0\n` });
      }
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const adClient = (process.env.VITE_ADSENSE_CLIENT || env.VITE_ADSENSE_CLIENT || '').trim() || undefined;
  return {
    plugins: [react(), publishExtras(adClient)],
    base: './',
    test: {
      include: ['tests/**/*.test.ts'],
      environment: 'node',
      // 大会を丸ごと何本も走らせるテストがあるので長めに
      testTimeout: 120_000,
      hookTimeout: 120_000,
    },
  };
});
