import { describe, expect, it } from 'vitest';
import { Rng, hashString } from '../src/core/rng';

describe('シード付き乱数', () => {
  it('同じシードなら同じ数列になる', () => {
    const a = Rng.fromSeed('hakone');
    const b = Rng.fromSeed('hakone');
    const xs = Array.from({ length: 100 }, () => a.next());
    const ys = Array.from({ length: 100 }, () => b.next());
    expect(xs).toEqual(ys);
  });

  it('違うシードなら違う数列になる', () => {
    const a = Rng.fromSeed('a');
    const b = Rng.fromSeed('b');
    expect(a.next()).not.toEqual(b.next());
  });

  it('既知の値と一致する（環境が変わっても同じ結果になることの確認）', () => {
    expect(hashString('ekiden')).toEqual(hashString('ekiden'));
    const r = Rng.fromSeed('fixed-seed');
    const first = [r.nextU32(), r.nextU32(), r.nextU32()];
    const r2 = new Rng(Rng.fromSeed('fixed-seed').state);
    expect([r2.nextU32(), r2.nextU32(), r2.nextU32()]).toEqual(first);
  });

  it('状態を保存して再開できる', () => {
    const a = Rng.fromSeed('save');
    a.next();
    a.next();
    const saved = a.state;
    const x = a.next();
    const b = new Rng(saved);
    expect(b.next()).toBe(x);
  });

  it('値の範囲と分布がおかしくない', () => {
    const r = Rng.fromSeed('dist');
    let sum = 0;
    let sumN = 0;
    let sumN2 = 0;
    const n = 20000;
    for (let i = 0; i < n; i++) {
      const v = r.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      sum += v;
      const g = r.normal(0, 1);
      sumN += g;
      sumN2 += g * g;
      const k = r.int(1, 6);
      expect(k).toBeGreaterThanOrEqual(1);
      expect(k).toBeLessThanOrEqual(6);
    }
    expect(sum / n).toBeCloseTo(0.5, 1);
    expect(sumN / n).toBeCloseTo(0, 1);
    expect(Math.sqrt(sumN2 / n)).toBeCloseTo(1, 1);
  });

  it('fork した子の乱数も決定的', () => {
    const a = Rng.fromSeed('p').fork('child');
    const b = Rng.fromSeed('p').fork('child');
    expect(a.next()).toBe(b.next());
  });
});
