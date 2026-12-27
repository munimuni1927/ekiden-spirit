import { describe, expect, it } from 'vitest';
import {
  applyAchEvent,
  applySnapshot,
  emptyAchievements,
  evaluateAchievements,
  mergeAchievements,
  normalizeAchievements,
  progressOf,
  titleText,
  type AchEvent,
  type AchievementDef,
} from '../src/core/achievements/achievements';
import { applyBundle, makeBundle } from '../src/core/save/transfer';
import { defaultSave } from '../src/core/save/save';
import { ACHIEVEMENTS, SPECIALS, UNIVERSITIES } from '../src/data';

const NOW = '2026-12-25T00:00:00.000Z';

function run(events: AchEvent[]) {
  let a = emptyAchievements();
  for (const e of events) a = applyAchEvent(a, e);
  return evaluateAchievements(a, ACHIEVEMENTS, NOW);
}

const successEnd = (over: Partial<Extract<AchEvent, { kind: 'success_end' }>> = {}): AchEvent => ({
  kind: 'success_end',
  rank: 'B',
  specials: [],
  pb: {},
  records: [],
  recordsSet: [],
  selected: 0,
  ...over,
});

describe('実績のデータ', () => {
  it('ID が重ならず、どの実績にも名前・条件・称号がある', () => {
    const ids = ACHIEVEMENTS.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const d of ACHIEVEMENTS) {
      expect(d.name.length).toBeGreaterThan(0);
      expect(d.desc.length).toBeGreaterThan(0);
      expect(d.title.length).toBeGreaterThan(0);
      expect(d.value).toBeGreaterThan(0);
      if (d.op === 'lte') expect(d.stat.startsWith('min.')).toBe(true);
    }
  });

  it('図鑑を全部埋める実績の数は、特殊能力の数と同じ', () => {
    const all = ACHIEVEMENTS.find((d) => d.id === 'c-specials-all');
    expect(all?.value).toBe(SPECIALS.length);
  });

  it('大学めぐりは大学の数より少ない', () => {
    const d = ACHIEVEMENTS.find((x) => x.id === 'c-unis-5');
    expect(d!.value).toBeLessThan(UNIVERSITIES.length);
  });
});

describe('実績の判定', () => {
  it('育成を1回終えると「はじめての卒業」、ランクB で主力', () => {
    const { unlocked } = run([successEnd()]);
    const ids = unlocked.map((d) => d.id);
    expect(ids).toContain('s-grad-1');
    expect(ids).toContain('s-rank-b');
    expect(ids).not.toContain('s-rank-a');
  });

  it('箱嶺5区の区間賞・区間新・日本記録・代表・メダル', () => {
    const { unlocked } = run([
      successEnd({
        rank: 'S',
        records: [
          { raceId: 'hakone', detail: '5区', marks: ['区間賞', '区間新'] },
          { raceId: 'world-student', detail: '個人', marks: ['金メダル'] },
        ],
        recordsSet: [{ id: 'nr' }],
        selected: 1,
      }),
    ]);
    const ids = unlocked.map((d) => d.id);
    for (const id of ['s-hakone-5', 's-award-1', 's-secrec', 's-nr', 's-world', 's-medal', 's-gold', 's-rank-s']) expect(ids).toContain(id);
    expect(ids).not.toContain('s-hakone-6');
  });

  it('タイムの実績は速いほうを残す（min.）', () => {
    let a = emptyAchievements();
    a = applyAchEvent(a, successEnd({ pb: { m5000: 815 } }));
    a = applyAchEvent(a, successEnd({ pb: { m5000: 805 } }));
    a = applyAchEvent(a, successEnd({ pb: { m5000: 830 } }));
    expect(a.stats['min.pb.m5000']).toBe(805);
    expect(evaluateAchievements(a, ACHIEVEMENTS, NOW).unlocked.map((d) => d.id)).toContain('s-pb-5000');
  });

  it('三冠は同じ年に3つ勝ったときだけ（年がちがうと数えない）', () => {
    const win = (race: string, season: number): AchEvent => ({ kind: 'race', mode: 'success', race, rank: 1, seasonKey: `seed:${season}` });
    const split = run([win('izumo', 2027), win('zennihon', 2027), win('hakone', 2028)]);
    expect(split.unlocked.map((d) => d.id)).not.toContain('r-triple-s');
    const same = run([win('izumo', 2027), win('zennihon', 2027), win('hakone', 2027)]);
    expect(same.unlocked.map((d) => d.id)).toContain('r-triple-s');
    expect(same.save.stats['triple.success']).toBe(1);
    // 同じ年の同じ大会は2回数えない（結果画面を開き直したとき）
    let a = same.save;
    a = applyAchEvent(a, win('hakone', 2027));
    expect(a.stats['triple.success']).toBe(1);
    expect(a.stats['win.success.hakone']).toBe(1);
    expect(a.zukan.races.hakone).toEqual({ played: 1, won: 1 });
  });

  it('大会モードの優勝は育成・監督の優勝に数えない', () => {
    const { unlocked } = run([{ kind: 'race', mode: 'free', race: 'hakone', rank: 1 }]);
    const ids = unlocked.map((d) => d.id);
    expect(ids).toContain('r-free-win');
    expect(ids).not.toContain('r-win-hakone');
  });

  it('監督で箱嶺に出ると監督デビュー、勝つと名将と箱嶺制覇', () => {
    const { unlocked } = run([{ kind: 'race', mode: 'manager', race: 'hakone', rank: 1 }]);
    const ids = unlocked.map((d) => d.id);
    for (const id of ['r-manager-hakone', 'r-manager-win', 'r-win-hakone']) expect(ids).toContain(id);
  });

  it('オンライン：週の1位は10位以内にも数え、図鑑の大会にも載る', () => {
    const { unlocked, save } = run([{ kind: 'online', race: 'm5000', rank: 1 }]);
    const ids = unlocked.map((d) => d.id);
    for (const id of ['n-solo', 'n-top10', 'n-top1']) expect(ids).toContain(id);
    expect(save.zukan.races.m5000).toEqual({ played: 1, won: 1 });
  });

  it('セーブから数え直す：カードの枚数と特殊能力の図鑑', () => {
    const sp = SPECIALS.slice(0, 13).map((s) => s.id);
    const a = applySnapshot(emptyAchievements(), { cards: 10, specials: [...sp, sp[0]], obPlays: 0, onlineKinds: 0 });
    expect(a.zukan.specials).toHaveLength(13);
    const ids = evaluateAchievements(a, ACHIEVEMENTS, NOW).unlocked.map((d) => d.id);
    expect(ids).toContain('c-cards-10');
    expect(ids).toContain('c-specials-13');
  });

  it('実績の数の実績は、ほかを達成したあとにまとめて判定する', () => {
    const defs: AchievementDef[] = [
      { id: 'a', group: 'success', name: 'a', desc: 'a', title: 'a', stat: 'success.plays', value: 1 },
      { id: 'b', group: 'success', name: 'b', desc: 'b', title: 'b', stat: 'success.plays', value: 1 },
      { id: 'meta', group: 'collect', name: 'm', desc: 'm', title: 'm', stat: 'ach.count', value: 2 },
    ];
    const a = applyAchEvent(emptyAchievements(), successEnd());
    expect(
      evaluateAchievements(a, defs, NOW)
        .unlocked.map((d) => d.id)
        .sort(),
    ).toEqual(['a', 'b', 'meta']);
  });

  it('進み具合と称号', () => {
    let a = applyAchEvent(emptyAchievements(), successEnd());
    const d10 = ACHIEVEMENTS.find((d) => d.id === 's-grad-10')!;
    expect(progressOf(a, d10)).toBeCloseTo(0.1);
    a = evaluateAchievements(a, ACHIEVEMENTS, NOW).save;
    expect(titleText(a, ACHIEVEMENTS)).toBeNull();
    a.title = 's-grad-1';
    expect(titleText(a, ACHIEVEMENTS)).toBe('駅伝部OB');
    // 達成していない実績の称号はつけられない
    a.title = 's-grad-10';
    expect(titleText(a, ACHIEVEMENTS)).toBeNull();
  });
});

describe('実績の保存と引き継ぎ', () => {
  it('壊れたデータは空に直す', () => {
    expect(normalizeAchievements(null)).toEqual(emptyAchievements());
    expect(normalizeAchievements({ stats: { x: 'a' }, zukan: { specials: [1, 'x'] } }).zukan.specials).toEqual(['x']);
  });

  it('合わせると、達成は両方・数は良いほう', () => {
    const a = run([successEnd({ pb: { m5000: 820 } })]).save;
    const b = run([{ kind: 'online', race: 'ekiden', rank: 3 }]).save;
    b.stats['min.pb.m5000'] = 800;
    const m = mergeAchievements(a, b);
    expect(m.unlocked['s-grad-1']).toBeTruthy();
    expect(m.unlocked['n-ekiden']).toBeTruthy();
    expect(m.stats['min.pb.m5000']).toBe(800);
  });

  it('引き継ぎ（まるごと置きかえ）でも、この端末の実績は消えない', () => {
    const cur = { ...defaultSave(), achievements: run([successEnd()]).save };
    const other = { ...defaultSave(), achievements: run([{ kind: 'online', race: 'ekiden', rank: 1 }]).save };
    const r = applyBundle({ save: cur, cardFaces: {} }, makeBundle(other, {}, NOW), 'replace');
    expect(r.save.achievements?.unlocked['s-grad-1']).toBeTruthy();
    expect(r.save.achievements?.unlocked['n-top1']).toBeTruthy();
  });
});
