import { describe, expect, it } from 'vitest';
import { buildPath, laneOf, pointAt, PATH_STEP_M, STEEPLE_JUMP, steepleJumpAt, steepleLift, TRACK_FINISH_LAP_M } from '../src/app/three/path';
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

describe('3000m障害（3D観戦の障害と水濠）', () => {
  const sc = buildPath(course([{ ...seg('sc', 0, 3, null, 'track'), steeple: true }]));

  it('越えるのは障害28・水濠7。はじめの半端な周（スタートから1周の線まで）には無い', () => {
    expect(sc.steeple).toHaveLength(35);
    expect(sc.steeple.filter((c) => c.water)).toHaveLength(7);
    const firstLine = (400 - sc.lapStart) % 400;
    expect(sc.steeple[0].m).toBeGreaterThan(firstLine);
    expect(sc.steeple[sc.steeple.length - 1].m).toBeLessThan(3000);
    // 距離の順で、80m おき
    for (let i = 1; i < sc.steeple.length; i++) expect(sc.steeple[i].m - sc.steeple[i - 1].m).toBeCloseTo(80, 6);
    // フィニッシュはホームストレートの終わり
    expect((sc.lapStart + 3000) % 400).toBeCloseTo(TRACK_FINISH_LAP_M, 6);
  });

  it('ほかの種目には障害が無い', () => {
    expect(buildPath(course([seg('t', 0, 3, null, 'track')])).steeple).toEqual([]);
    expect(buildPath(course([seg('r', 0, 5, 0)])).steeple).toEqual([]);
  });

  it('障害の前後だけ跳ぶ。浮きは踏み切りと着地で 0、水濠は着地で少し沈む', () => {
    const b = sc.steeple.find((c) => !c.water)!;
    const w = sc.steeple.find((c) => c.water)!;
    expect(steepleJumpAt(sc.steeple, b.m - STEEPLE_JUMP.barrier.before - 0.1)).toBeNull();
    expect(steepleJumpAt(sc.steeple, b.m)).toMatchObject({ water: false });
    expect(steepleJumpAt(sc.steeple, w.m + 1)).toMatchObject({ water: true });
    expect(steepleJumpAt(sc.steeple, 10)).toBeNull();
    expect(steepleLift(0, false)).toBeCloseTo(0, 6);
    expect(steepleLift(0.5, false)).toBeGreaterThan(0.3);
    expect(steepleLift(1, false)).toBeCloseTo(0, 6);
    expect(steepleLift(0.3, true)).toBeGreaterThan(0.5);
    expect(steepleLift(1, true)).toBeLessThan(0);
  });
});
