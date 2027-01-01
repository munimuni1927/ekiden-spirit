import { describe, expect, it } from 'vitest';
import { canOfferAd, canWatch, emptyLedger, recordWatch, remainingToday, watchRewardedAd } from '../src/core/ads/ledger';
import { BALANCE } from '../src/core/balance';
import type { AdService } from '../src/core/services/ad';
import { X_LIMIT, xLength, xPostUrl } from '../src/core/services/share';
import { MemoryStorageService } from '../src/core/services/storage';
import { defaultSave, migrateSave, SaveRepository } from '../src/core/save/save';
import { MockAdService } from '../src/platform/web/services';
import { describeEvent } from '../src/core/commentary/commentary';
import { Rng } from '../src/core/rng';
import { COMMENTARY } from '../src/data';

const now = new Date('2027-01-02T10:00:00');

describe('X の投稿画面（spec 6-27）', () => {
  it('文とアドレスを入れて開く。140字（全角）をこえるときは、実況のひとことを外す', () => {
    const url = 'https://ekispi.munimuniq.com/';
    const short = new URL(xPostUrl('10000mで山田が28:09.7の3位！\n「山田、3位！」 #バクエキ', url));
    expect(short.origin + short.pathname).toBe('https://x.com/intent/post');
    expect(short.searchParams.get('text')).toBe('10000mで山田が28:09.7の3位！\n「山田、3位！」 #バクエキ');
    expect(short.searchParams.get('url')).toBe(url);
    const head = `${'駅'.repeat(100)}\n`;
    const long = new URL(xPostUrl(`${head}「${'走'.repeat(40)}」 #バクエキ`, url)).searchParams.get('text')!;
    expect(long).toBe(`${head}#バクエキ`);
    expect(xLength(long) + 24).toBeLessThanOrEqual(X_LIMIT);
    expect(xLength('駅a')).toBe(3);
  });
});

describe('広告の回数管理', () => {
  it('レース中・イベント中は広告を出さない', () => {
    expect(canOfferAd({ inRace: true, inEvent: false })).toBe(false);
    expect(canOfferAd({ inRace: false, inEvent: true })).toBe(false);
    expect(canOfferAd({ inRace: false, inEvent: false })).toBe(true);
  });

  it('1日の上限と、日付が変わったらリセット', () => {
    let l = emptyLedger('2027-01-02');
    const limit = BALANCE.ads.dailyLimit.stamina_recover;
    for (let i = 0; i < limit; i++) l = recordWatch(l, 'stamina_recover', new Date(now.getTime() + i * 60_000));
    expect(remainingToday(l, 'stamina_recover', '2027-01-02')).toBe(0);
    expect(canWatch(l, 'stamina_recover', new Date(now.getTime() + 3600_000))).toBe(false);
    expect(canWatch(l, 'stamina_recover', new Date('2027-01-03T10:00:00'))).toBe(true);
  });

  it('連続で見るときは間隔をあける', () => {
    const l = recordWatch(emptyLedger('2027-01-02'), 'exp_boost', now);
    expect(canWatch(l, 'exp_boost', new Date(now.getTime() + 5_000))).toBe(false);
    expect(canWatch(l, 'exp_boost', new Date(now.getTime() + 60_000))).toBe(true);
  });

  it('最後まで見たときだけ報酬が出る', async () => {
    const closed: AdService = { isAvailable: async () => true, showRewarded: async () => ({ completed: false, reason: 'closed' }) };
    const ctx = { inRace: false, inEvent: false };
    const ng = await watchRewardedAd(closed, 'exp_boost', emptyLedger('2027-01-02'), ctx, now);
    expect(ng.ok).toBe(false);
    const ok = await watchRewardedAd(new MockAdService(0), 'exp_boost', emptyLedger('2027-01-02'), ctx, now);
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.reward).toEqual({ kind: 'expMultiplier', multiplier: BALANCE.ads.expBoostMultiplier });
      expect(ok.ledger.counts.exp_boost).toBe(1);
    }
    const inRace = await watchRewardedAd(new MockAdService(0), 'exp_boost', emptyLedger('2027-01-02'), { inRace: true, inEvent: false }, now);
    expect(inRace.ok).toBe(false);
  });

  it('広告の在庫が無かったときは「出せない」にする（「途中で閉じた」と分ける）', async () => {
    const ctx = { inRace: false, inEvent: false };
    const noFill: AdService = { isAvailable: async () => true, showRewarded: async () => ({ completed: false, reason: 'unavailable' }) };
    const a = await watchRewardedAd(noFill, 'exp_boost', emptyLedger('2027-01-02'), ctx, now);
    expect(a.ok ? null : a.reason).toBe('unavailable');
    expect(a.ledger.counts.exp_boost ?? 0).toBe(0);
    const closed: AdService = { isAvailable: async () => true, showRewarded: async () => ({ completed: false, reason: 'closed' }) };
    const b = await watchRewardedAd(closed, 'exp_boost', emptyLedger('2027-01-02'), ctx, now);
    expect(b.ok ? null : b.reason).toBe('not-completed');
  });
});

describe('セーブ', () => {
  it('保存して読み込める', async () => {
    const repo = new SaveRepository(new MemoryStorageService());
    expect(await repo.load()).toEqual(defaultSave());
    const data = { ...defaultSave(), adLedger: emptyLedger('2027-01-02') };
    data.settings.raceSpeed = 16;
    await repo.save(data);
    expect((await repo.load()).settings.raceSpeed).toBe(16);
    await repo.clear();
    expect(await repo.load()).toEqual(defaultSave());
  });

  it('壊れたデータは初期データになる', () => {
    expect(migrateSave(null)).toEqual(defaultSave());
    expect(migrateSave('x')).toEqual(defaultSave());
    expect(migrateSave({ version: 1, settings: { soundOn: false } }).settings.startYear).toBe(2027);
  });
});

describe('実況', () => {
  it('イベントからテンプレートの文章を作る', () => {
    const ctx = { label: '箱根駅伝', runnerName: (id: string) => `選手${id}`, teamName: (id: string) => `${id}大` };
    const text = describeEvent({ t: 10, type: 'pass', legIndex: 0, runnerId: '1', teamId: 'A', passedRunnerId: '2', passedTeamId: 'B' }, ctx, COMMENTARY, Rng.fromSeed('c'));
    expect(text).toMatch(/A大/);
    expect(text).not.toMatch(/\{/);
  });
});
