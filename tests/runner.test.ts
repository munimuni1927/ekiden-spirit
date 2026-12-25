import { describe, expect, it } from 'vitest';
import { overallOf, rankOf } from '../src/core/runner/ability';
import { flatTime, formatTime, steepleSlow } from '../src/core/runner/performance';
import { conditionMatches, evalRunningEffects, stackGains, type EffectContext } from '../src/core/runner/specials';
import { altitudeAt, buildLegCourse, gradeSummary } from '../src/core/course/course';
import { generateRoster } from '../src/core/teams/generate';
import { NAMES, SPECIALS, SPECIALS_MAP, UNIVERSITIES } from '../src/data';

describe('能力とランク', () => {
  it('ランクの境目', () => {
    expect(rankOf(100)).toBe('S');
    expect(rankOf(90)).toBe('S');
    expect(rankOf(89)).toBe('A');
    expect(rankOf(70)).toBe('B');
    expect(rankOf(50)).toBe('D');
    expect(rankOf(20)).toBe('F');
    expect(rankOf(1)).toBe('G');
  });

  it('スピードが高いほど、スタミナが高いほど長い距離で速い', () => {
    const base = { speed: 70, stamina: 70 };
    expect(flatTime({ ...base, speed: 80 }, 10)).toBeLessThan(flatTime(base, 10));
    const half = (st: number) => flatTime({ speed: 70, stamina: st }, 21.0975) / flatTime({ speed: 70, stamina: st }, 5);
    expect(half(90)).toBeLessThan(half(50));
  });

  it('大学の主力くらいの能力で、現実的な持ちタイムになる', () => {
    const a = { speed: 75, stamina: 75 };
    const t10 = flatTime(a, 10);
    expect(t10).toBeGreaterThan(27 * 60 + 30);
    expect(t10).toBeLessThan(30 * 60);
    const half = flatTime(a, 21.0975);
    expect(half).toBeGreaterThan(60 * 60);
    expect(half).toBeLessThan(66 * 60);
  });

  it('タイムの表示', () => {
    expect(formatTime(3725)).toBe('1:02:05');
    expect(formatTime(845.3, true)).toBe('14:05.3');
  });
});

describe('特殊能力', () => {
  const ctx: EffectContext = {
    grade: 0.05,
    surface: 'road',
    packSize: 1,
    progress: 0.5,
    remainingM: 5000,
    tempC: 10,
    chasing: false,
    legKm: 20.8,
    energy: 0.6,
  };

  it('20個以上あり、金・青・赤がそろっている', () => {
    expect(SPECIALS.length).toBeGreaterThanOrEqual(20);
    for (const c of ['gold', 'blue', 'red']) expect(SPECIALS.some((s) => s.color === c)).toBe(true);
    for (const s of SPECIALS) if (s.upgradeOf) expect(SPECIALS_MAP.has(s.upgradeOf)).toBe(true);
  });

  it('山の申し子は上りでだけ効く', () => {
    const eff = SPECIALS_MAP.get('mountain_child')!.effects;
    expect(evalRunningEffects(eff, ctx).speedMul).toBeGreaterThan(1);
    expect(evalRunningEffects(eff, { ...ctx, grade: -0.05 }).speedMul).toBe(1);
  });

  it('よい効果は重なるほど効きが小さくなる（1つだけなら今までどおり）。悪い効果はそのまま', () => {
    expect(stackGains([0.02])).toBeCloseTo(0.02, 9);
    expect(stackGains([])).toBe(0);
    // 大きい順に 1倍・0.4倍・0.16倍
    expect(stackGains([0.01, 0.045, 0.02])).toBeCloseTo(0.045 + 0.02 * 0.4 + 0.01 * 0.16, 9);
    const near: EffectContext = { ...ctx, surface: 'track', remainingM: 500, legKm: 10 };
    const one = evalRunningEffects(SPECIALS_MAP.get('hyper_kick')!.effects, near).speedMul;
    expect(one).toBeCloseTo(1.045, 9);
    const three = evalRunningEffects(
      ['hyper_kick', 'last_spurt', 'track_master'].flatMap((id) => SPECIALS_MAP.get(id)!.effects),
      near,
    ).speedMul;
    expect(three).toBeLessThan(1.045 * 1.02 * 1.015);
    expect(three).toBeGreaterThan(one);
    // 悪い効果は掛けたまま
    const bad = evalRunningEffects([...SPECIALS_MAP.get('hyper_kick')!.effects, ...SPECIALS_MAP.get('uphill_weak')!.effects], { ...near, grade: 0.05 }).speedMul;
    expect(bad).toBeCloseTo(1.045 * 0.98, 9);
  });

  it('「残り1000m」の効果は、短い種目では残り4分の1から（5km 以上は変わらない）', () => {
    const w = { remainingMMax: 1000 };
    expect(conditionMatches(w, { ...ctx, legKm: 1.5, remainingM: 900 })).toBe(false);
    expect(conditionMatches(w, { ...ctx, legKm: 1.5, remainingM: 370 })).toBe(true);
    expect(conditionMatches(w, { ...ctx, legKm: 5, remainingM: 990 })).toBe(true);
    expect(conditionMatches(w, { ...ctx, legKm: 21, remainingM: 1001 })).toBe(false);
  });

  it('3000m障害：越えるうまさ100でも約6.5%遅れる（能力がすべて100で日本記録 8:03 くらい）', () => {
    expect(steepleSlow({ uphill: 100, stability: 100 })).toBeCloseTo(0.065, 6);
    expect(steepleSlow({ uphill: 50, stability: 50 })).toBeGreaterThan(0.08);
    expect(steepleSlow({ uphill: 1, stability: 1 })).toBeLessThanOrEqual(0.105);
  });

  it('条件の判定', () => {
    expect(conditionMatches({ surface: 'track' }, ctx)).toBe(false);
    expect(conditionMatches({ packMax: 1 }, ctx)).toBe(true);
    expect(conditionMatches({ remainingMMax: 1000 }, ctx)).toBe(false);
  });
});

describe('コース', () => {
  const elev = [
    { km: 0, altitude: 100 },
    { km: 1, altitude: 150 },
    { km: 2, altitude: 120 },
  ];
  it('標高を補間する', () => {
    expect(altitudeAt(elev, 0.5)).toBeCloseTo(125);
    expect(altitudeAt(elev, 3)).toBe(120);
  });
  it('勾配テーブルの上り・下りの合計が標高差と合う', () => {
    const c = buildLegCourse({ id: 't', label: 't', distanceKm: 2, elevation: elev, surface: 'road', headingDeg: 0 });
    expect(c.grades.length).toBe(20);
    const g = gradeSummary(c);
    expect(g.climbM).toBeCloseTo(50, 5);
    expect(g.descentM).toBeCloseTo(30, 5);
  });
});

describe('チームの自動生成', () => {
  it('同じシードなら同じ選手、強い大学ほど能力が高い', () => {
    const strong = UNIVERSITIES.find((u) => u.id === 'soukyu')!;
    const weak = UNIVERSITIES.find((u) => u.id === 'kumoi')!;
    const a = generateRoster(strong, 's', NAMES, SPECIALS);
    const b = generateRoster(strong, 's', NAMES, SPECIALS);
    expect(a).toEqual(b);
    const w = generateRoster(weak, 's', NAMES, SPECIALS);
    const avg = (rs: typeof a) => rs.reduce((s, r) => s + overallOf(r.ability), 0) / rs.length;
    expect(avg(a)).toBeGreaterThan(avg(w) + 10);
    expect(new Set(a.map((r) => r.name)).size).toBe(a.length);
  });
});
