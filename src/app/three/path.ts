/**
 * 3D観戦の道の形。地図のデータは持っていないので、区間ごとの「進む向き」と標高から、
 * ゆるやかに曲がる道を作る（毎回同じ形になるよう、乱数は区間名から作る）。
 * three.js には依存しない（テストできるように）。座標は m。x=東、z=南、y=標高。
 */
import type { CourseSegment, ViewCourse } from '../../core/race/viewer';

/** 道の点の間隔（m） */
export const PATH_STEP_M = 10;
/** 区間が変わるとき、向きを切り替える距離（m）＝ 基本 ＋ 向きの差（ラジアン）× 係数。区間の長さの6割まで */
const TURN_BLEND_M = 400;
const TURN_BLEND_PER_RAD_M = 600;
/** トラック1周（m）と、直線・カーブの大きさ */
export const TRACK_LAP_M = 400;
const TRACK_STRAIGHT_M = 84.39;
const TRACK_RADIUS_M = (TRACK_LAP_M - 2 * TRACK_STRAIGHT_M) / (2 * Math.PI);
/**
 * 標高：区間の境目の段差（標高データの読み取りの差。戸塚中継所で約6m など）は、前後 ALT_JOIN_M に分けてならす。
 * 1kmごとの点を直線でつなぐと折れ目でカメラ・道が急に傾くので、前後 ALT_SMOOTH_M の平均を2回とってなめらかにする
 */
const ALT_JOIN_M = 400;
const ALT_SMOOTH_M = 120;

export interface PathPoint {
  x: number;
  y: number;
  z: number;
  /** 進む向き（ラジアン。北=0、東=π/2） */
  heading: number;
}

export interface CoursePath {
  totalM: number;
  /** PATH_STEP_M ごとの点（最後の点はゴール） */
  points: PathPoint[];
  /** トラックを周回する大会（道ではなく楕円を回る） */
  track: boolean;
  /**
   * トラック：スタート地点の、1周の中での位置（m。0 = ホームストレートの入り口）。
   * フィニッシュはホームストレートの終わり（スタンドの前）で、そこから距離をさかのぼった所がスタート
   * （10000m はフィニッシュと同じ所、5000m は反対側の直線の終わり＝200mスタートの位置）
   */
  lapStart: number;
  /** 3000m障害：越える障害と水濠（レースの距離の順）。ほかの種目は空 */
  steeple: SteepleCrossing[];
}

/**
 * 3000m障害の障害：1周の中の位置（m。0 = ホームストレートの入り口）。80m おきに5つで、はじめ（ホームストレートの中ほど・スタンドの前）が水濠。
 * 本物の水濠はカーブの内側か外側に別の道があるが、ゲームではトラックの上に置く（観戦で見やすいように）
 */
export const STEEPLE_LAP_M = [42, 122, 202, 282, 362];
export const STEEPLE_WATER_LAP_M = 42;
/** 跳ぶ長さ（m）：障害の手前 before で踏み切り、先 after で着地する。水濠は障害に足をかけて、水の中へ長く跳ぶ */
export const STEEPLE_JUMP = {
  barrier: { before: 1.7, after: 1.5 },
  water: { before: 1.4, after: 3.4 },
};

export interface SteepleCrossing {
  /** 障害の位置（レースの距離 m） */
  m: number;
  water: boolean;
}

/**
 * 3000m障害で越える障害の一覧。はじめの半端な周（スタートから、はじめて1周の線を通るまで）には障害が無く、
 * そこから何周ぶんかだけ越える（3000m は7周で、障害28・水濠7）
 */
export function steepleCrossings(totalM: number, lapStart: number): SteepleCrossing[] {
  const first = (TRACK_LAP_M - lapStart) % TRACK_LAP_M;
  const laps = Math.floor((totalM - first) / TRACK_LAP_M);
  const out: SteepleCrossing[] = [];
  for (let k = 0; k < laps; k++) for (const l of STEEPLE_LAP_M) out.push({ m: first + k * TRACK_LAP_M + l, water: l === STEEPLE_WATER_LAP_M });
  return out;
}

/** その距離で跳んでいる途中なら、進み具合（0 = 踏み切り、1 = 着地）と水濠かどうか。跳んでいなければ null */
export function steepleJumpAt(list: readonly SteepleCrossing[], m: number): { t: number; water: boolean } | null {
  for (const c of list) {
    const j = c.water ? STEEPLE_JUMP.water : STEEPLE_JUMP.barrier;
    if (m >= c.m - j.before && m <= c.m + j.after) return { t: (m - (c.m - j.before)) / (j.before + j.after), water: c.water };
    if (c.m - j.before > m) break;
  }
  return null;
}

/** 跳んでいるときの体の浮き（m）。障害はなだらかな山。水濠は障害に足をかけて高く上がり、水の中へ下りる（着地は少し沈む） */
export function steepleLift(t: number, water: boolean): number {
  if (!water) return 0.42 * Math.sin(Math.PI * t);
  const top = 0.3;
  if (t < top) return 0.62 * Math.sin((Math.PI / 2) * (t / top));
  const u = (t - top) / (1 - top);
  return 0.62 + 0.12 * Math.sin(Math.PI * u) - 0.74 * u * u;
}

/** 文字列から 0〜1 の数（同じ文字なら同じ数） */
export function hash01(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 100000) / 100000;
}

function altitudeAt(seg: CourseSegment, km: number): number {
  const e = seg.elevation;
  if (e.length === 0) return 0;
  if (km <= e[0].km) return e[0].altitude;
  for (let i = 1; i < e.length; i++) {
    if (km <= e[i].km) {
      const a = e[i - 1];
      const b = e[i];
      const t = b.km === a.km ? 0 : (km - a.km) / (b.km - a.km);
      return a.altitude + (b.altitude - a.altitude) * t;
    }
  }
  return e[e.length - 1].altitude;
}

/** 角度の差を −π〜π にする */
function angleDiff(a: number, b: number): number {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

/** 区間の中での向き（基本の向き＋ゆるいカーブ） */
function segHeading(seg: CourseSegment, localM: number, base: number): number {
  const p1 = hash01(seg.label + ':a') * Math.PI * 2;
  const p2 = hash01(seg.label + ':b') * Math.PI * 2;
  // 向きが分からない道は、大きくうねらせる（周回コースっぽく）
  const amp = seg.headingDeg === null ? 1.6 : 1;
  return base + amp * (0.35 * Math.sin((2 * Math.PI * localM) / 1800 + p1) + 0.15 * Math.sin((2 * Math.PI * localM) / 650 + p2));
}

/**
 * altScale：高さを何倍にして見せるか（3D観戦で坂を分かりやすくする。実際の勾配は5%前後で、そのままでは平らに見える）
 */
export function buildPath(course: ViewCourse, altScale = 1): CoursePath {
  const totalM = course.totalKm * 1000;
  const track = course.segments.length > 0 && course.segments.every((s) => s.surface === 'track');
  const n = Math.max(1, Math.ceil(totalM / PATH_STEP_M));
  const points: PathPoint[] = [];
  if (track) {
    const lapStart = trackLapStart(totalM);
    for (let i = 0; i <= n; i++) points.push(trackPoint(lapStart + Math.min(totalM, i * PATH_STEP_M)));
    const steeple = course.segments.some((s) => s.steeple) ? steepleCrossings(totalM, lapStart) : [];
    return { totalM, points, track, lapStart, steeple };
  }
  let x = 0;
  let z = 0;
  let prevHeading = 0;
  let segIdx = 0;
  let segStartHeading = 0;
  let blendM = TURN_BLEND_M;
  for (let i = 0; i <= n; i++) {
    const m = Math.min(totalM, i * PATH_STEP_M);
    while (segIdx < course.segments.length - 1 && m >= (course.segments[segIdx].startKm + course.segments[segIdx].distanceKm) * 1000) {
      segIdx++;
      segStartHeading = prevHeading;
      const sg = course.segments[segIdx];
      const b0 = sg.headingDeg !== null ? (sg.headingDeg * Math.PI) / 180 : segStartHeading;
      const turn = Math.abs(angleDiff(segStartHeading, segHeading(sg, 0, b0)));
      blendM = Math.min(TURN_BLEND_M + turn * TURN_BLEND_PER_RAD_M, sg.distanceKm * 1000 * 0.6);
    }
    const seg = course.segments[segIdx];
    const localM = m - seg.startKm * 1000;
    const base = seg.headingDeg !== null ? (seg.headingDeg * Math.PI) / 180 : segIdx === 0 ? 0 : segStartHeading;
    let heading = segHeading(seg, localM, base);
    if (i === 0) prevHeading = heading;
    // 区間の始めは、前の区間の向きからなめらかにつなぐ
    if (segIdx > 0 && localM < blendM) {
      const t = localM / blendM;
      const s = t * t * (3 - 2 * t);
      heading = segStartHeading + angleDiff(segStartHeading, heading) * s;
    }
    if (i > 0) {
      const step = m - (i - 1) * PATH_STEP_M;
      x += Math.sin(heading) * step;
      z -= Math.cos(heading) * step;
    }
    prevHeading = heading;
    points.push({ x, y: altitudeAt(seg, localM / 1000), z, heading });
  }
  smoothAltitude(course, points);
  if (altScale !== 1) {
    const y0 = points[0]?.y ?? 0;
    for (const p of points) p.y = y0 + (p.y - y0) * altScale;
  }
  return { totalM, points, track, lapStart: 0, steeple: [] };
}

/** 区間の境目の段差をならし、折れ目をなめらかにする（points の y を書きかえる） */
function smoothAltitude(course: ViewCourse, points: PathPoint[]): void {
  const segs = course.segments;
  for (let j = 1; j < segs.length; j++) {
    const a = segs[j - 1];
    const b = segs[j];
    const d = altitudeAt(b, 0) - altitudeAt(a, a.distanceKm);
    if (d === 0) continue;
    const at = b.startKm * 1000;
    const before = Math.min(ALT_JOIN_M, a.distanceKm * 250);
    const after = Math.min(ALT_JOIN_M, b.distanceKm * 250);
    points.forEach((p, i) => {
      const m = i * PATH_STEP_M;
      // 境目の手前は d/2 まで上げ、境目から先は −d/2 から 0 に戻す（なめらかに）
      if (m >= at - before && m < at) {
        const t = (m - (at - before)) / before;
        p.y += (d / 2) * t * t * (3 - 2 * t);
      } else if (m >= at && m < at + after) {
        const t = (m - at) / after;
        p.y -= (d / 2) * (1 - t * t * (3 - 2 * t));
      }
    });
  }
  const w = Math.round(ALT_SMOOTH_M / PATH_STEP_M);
  for (let pass = 0; pass < 2; pass++) {
    const ys = points.map((p) => p.y);
    const pre = [0];
    for (const y of ys) pre.push(pre[pre.length - 1] + y);
    points.forEach((p, i) => {
      const lo = Math.max(0, i - w);
      const hi = Math.min(ys.length - 1, i + w);
      p.y = (pre[hi + 1] - pre[lo]) / (hi - lo + 1);
    });
  }
}

/** トラックのフィニッシュ（1周の中での位置）：ホームストレートの終わり */
export const TRACK_FINISH_LAP_M = TRACK_STRAIGHT_M;

function trackLapStart(totalM: number): number {
  return (((TRACK_FINISH_LAP_M - totalM) % TRACK_LAP_M) + TRACK_LAP_M) % TRACK_LAP_M;
}

/** トラック（400m の楕円）の上の位置（1周の中での位置 m。0 = ホームストレートの入り口）。左回り（内側は左） */
export function trackPoint(m: number): PathPoint {
  const d = ((m % TRACK_LAP_M) + TRACK_LAP_M) % TRACK_LAP_M;
  const s = TRACK_STRAIGHT_M;
  const r = TRACK_RADIUS_M;
  const arc = Math.PI * r;
  if (d < s) return { x: d - s / 2, y: 0, z: r, heading: Math.PI / 2 };
  if (d < s + arc) {
    const a = (d - s) / r; // 0〜π
    return {
      x: s / 2 + Math.sin(a) * r,
      y: 0,
      z: Math.cos(a) * r,
      heading: Math.PI / 2 - a,
    };
  }
  if (d < 2 * s + arc) return { x: s / 2 - (d - s - arc), y: 0, z: -r, heading: -Math.PI / 2 };
  const a = (d - 2 * s - arc) / r;
  return {
    x: -s / 2 - Math.sin(a) * r,
    y: 0,
    z: -Math.cos(a) * r,
    heading: -Math.PI / 2 - a,
  };
}

/** 道の上の位置（m）での点。lateral は進む向きの右側を正とした横のずれ（m） */
export function pointAt(path: CoursePath, m: number, lateral = 0): PathPoint {
  const mm = Math.max(0, Math.min(path.totalM, m));
  let p: PathPoint;
  if (path.track) {
    p = trackPoint(path.lapStart + m);
  } else {
    const f = mm / PATH_STEP_M;
    const i = Math.min(path.points.length - 2, Math.floor(f));
    const a = path.points[Math.max(0, i)];
    const b = path.points[Math.max(0, i) + 1] ?? a;
    const t = Math.min(1, Math.max(0, f - i));
    p = {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      z: a.z + (b.z - a.z) * t,
      heading: a.heading + angleDiff(a.heading, b.heading) * t,
    };
    // ゴールの先・スタートの手前は、端の向きのまままっすぐのばす（ゴールの先のカメラ・止まる選手のため）
    const over = m > path.totalM ? m - path.totalM : m < 0 ? m : 0;
    if (over !== 0) p = { ...p, x: p.x + Math.sin(p.heading) * over, z: p.z - Math.cos(p.heading) * over };
  }
  if (lateral === 0) return p;
  // 右方向 = 向きを90度右に回したもの
  return {
    ...p,
    x: p.x + Math.cos(p.heading) * lateral,
    z: p.z + Math.sin(p.heading) * lateral,
  };
}

/** チームの走るレーン（道の中央からの横のずれ, m）。同じチームはいつも同じ */
export function laneOf(teamId: string, halfWidth: number): number {
  return (hash01(teamId + ':lane') * 2 - 1) * halfWidth;
}
