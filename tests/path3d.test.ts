import { describe, expect, it } from 'vitest';
import { buildPath, laneOf, pointAt, PATH_STEP_M } from '../src/app/three/path';
import type { ViewCourse } from '../src/core/race/viewer';

const seg = (label: string, startKm: number, km: number, headingDeg: number | null, surface: 'road' | 'track' = 'road') => ({
  sectionNo: 1,
  label,
  startKm,
  distanceKm: km,
  startPoint: 'a',
  endPoint: 'b',
  elevation: [
    { km: 0, altitude: 0 },
    { km, altitude: 100 },
  ],
  headingDeg,
  surface,
});
const course = (segments: ViewCourse['segments']): ViewCourse => ({
  segments,
  totalKm: segments.reduce((s, x) => s + x.distanceKm, 0),
  minAlt: 0,
  maxAlt: 100,
});

describe('3D観戦の道の形', () => {
  const c = course([seg('1区', 0, 5, 90), seg('2区', 5, 4, 200)]);
  const p = buildPath(c);

  it('点の間隔はいつも同じで、道の長さはコースの距離と同じ', () => {
    let len = 0;
    for (let i = 1; i < p.points.length; i++) {
      const a = p.points[i - 1];
      const b = p.points[i];
      const d = Math.hypot(b.x - a.x, b.z - a.z);
      expect(d).toBeLessThanOrEqual(PATH_STEP_M + 1e-6);
      len += d;
    }
    expect(len).toBeCloseTo(9000, 0);
  });

  it('標高は区間の標高データどおり（中間は直線でつなぐ）', () => {
    expect(pointAt(p, 2500).y).toBeCloseTo(50, 1);
    expect(pointAt(p, 5000 + 2000).y).toBeCloseTo(50, 1);
  });

  it('おおむね区間の向きに進む（1区は東、2区は南南西）', () => {
    const a = pointAt(p, 0);
    const b = pointAt(p, 5000);
    expect(b.x - a.x).toBeGreaterThan(2500);
    const d = pointAt(p, 9000);
    expect(d.z - b.z).toBeGreaterThan(1500);
  });

  it('同じコースなら同じ形。区間の境目で道は途切れない', () => {
    expect(buildPath(c).points).toEqual(p.points);
    const before = pointAt(p, 4995);
    const after = pointAt(p, 5005);
    expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeLessThan(11);
  });

  it('横のずれは進む向きの右側が正', () => {
    const north = buildPath(course([seg('n', 0, 1, 0)]));
    const o = pointAt(north, 0);
    const r = pointAt(north, 0, 3);
    // 北向きのとき右は東（x が増える）。ゆるいカーブがあるので大まかに
    expect(r.x - o.x).toBeGreaterThan(2);
  });

  it('トラックは400mで1周して元の場所に戻る', () => {
    const t = buildPath(course([seg('t', 0, 10, null, 'track')]));
    expect(t.track).toBe(true);
    const a = pointAt(t, 1000);
    const b = pointAt(t, 1400);
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(1e-6);
  });

  it('レーンは道の幅の中で、チームごとにいつも同じ', () => {
    for (const id of ['a', 'b', 'kikyo', 'shirasagi']) {
      const l = laneOf(id, 3);
      expect(Math.abs(l)).toBeLessThanOrEqual(3);
      expect(laneOf(id, 3)).toBe(l);
    }
  });
});
