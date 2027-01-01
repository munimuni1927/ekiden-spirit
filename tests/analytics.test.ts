import { describe, expect, it } from 'vitest';
import { analyticsPath, analyticsUrl } from '../src/platform/web/analytics';

describe('アクセス解析に送る画面の道', () => {
  it('ハッシュの画面の名前だけにする（クエリは落とす）', () => {
    expect(analyticsPath('#/success?seed=abc&season=2026')).toBe('/success');
    expect(analyticsPath('#/success-new')).toBe('/success-new');
    expect(analyticsPath('#/watch?race=hakone&t=17500&anim=0')).toBe('/watch');
  });

  it('タイトル画面・空・おかしな形は /', () => {
    expect(analyticsPath('')).toBe('/');
    expect(analyticsPath('#')).toBe('/');
    expect(analyticsPath('#/')).toBe('/');
    expect(analyticsPath('#/?seed=1')).toBe('/');
    expect(analyticsPath('#/title')).toBe('/');
    expect(analyticsPath('#/田中太郎')).toBe('/');
    expect(analyticsPath('#/a/b')).toBe('/');
  });

  it('送る URL はサイト＋画面の道だけ', () => {
    expect(analyticsUrl('https://ekispi.munimuniq.com/#/online?tab=solo')).toBe('https://ekispi.munimuniq.com/online');
    expect(analyticsUrl('https://ekispi.munimuniq.com/index.html#/manager')).toBe('https://ekispi.munimuniq.com/manager');
    expect(analyticsUrl('https://ekispi.munimuniq.com/mypage')).toBe('https://ekispi.munimuniq.com/mypage');
    expect(analyticsUrl('https://ekispi.munimuniq.com/?ref=x')).toBe('https://ekispi.munimuniq.com/');
  });
});

describe('アプリ版（Firebase）に送る画面の名前', () => {
  it('ハッシュの画面の名前だけ。空・おかしな形は title', async () => {
    const { screenNameOf } = await import('../src/platform/capacitor/analytics');
    expect(screenNameOf('#/success?seed=abc&season=2026')).toBe('success');
    expect(screenNameOf('#/manager-new')).toBe('manager-new');
    expect(screenNameOf('')).toBe('title');
    expect(screenNameOf('#/')).toBe('title');
    expect(screenNameOf('#/?seed=1')).toBe('title');
    expect(screenNameOf('#/田中太郎')).toBe('title');
    expect(screenNameOf('#/a/b')).toBe('title');
  });
});
