import { describe, expect, it } from 'vitest';
import { NEWS } from '../src/data';
import { APP_VERSION } from '../src/app/lib/version';

describe('更新内容のお知らせ（spec 6-21）', () => {
  it('id はアプリの版と同じ（版を上げたら、お知らせも書きかえる）。項目は1つ以上で、見出しが重ならない', () => {
    expect(NEWS.id).toBe(APP_VERSION);
    expect(NEWS.items.length).toBeGreaterThan(0);
    expect(new Set(NEWS.items.map((i) => i.title)).size).toBe(NEWS.items.length);
    for (const it of NEWS.items) expect(it.text.length).toBeGreaterThan(0);
  });
});
