/**
 * 設計ルールのチェック：src/core は React・ブラウザの API・ビルド機能に依存しない。
 * （スマホアプリ化のときに core をそのまま使えるように）
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

function listTs(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? listTs(p) : p.endsWith('.ts') ? [p] : [];
  });
}

const coreFiles = listTs(join(__dirname, '..', 'src', 'core'));

describe('src/core の依存ルール', () => {
  it.each(coreFiles.map((f) => [f.split(/[\\/]src[\\/]/)[1], f]))('%s', (_name, file) => {
    const src = readFileSync(file, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '');
    expect(src).not.toMatch(/from ['"]react/);
    expect(src).not.toMatch(/from ['"]zustand/);
    expect(src).not.toMatch(/from ['"][./]*\/(app|platform)\//);
    expect(src).not.toMatch(/from ['"][./]*\/data(\/index)?['"]/);
    expect(src).not.toMatch(/\b(window|document|localStorage|sessionStorage|navigator)\./);
    expect(src).not.toMatch(/import\.meta/);
    expect(src).not.toMatch(/Math\.random/);
  });
});
