import { BALANCE } from '../balance';
import type { ElevationPoint, SceneryZone } from '../types/data';
import type { LegCourse } from '../types/race';

/** 標高データを距離 km で線形補間 */
export function altitudeAt(elevation: readonly ElevationPoint[], km: number): number {
  if (elevation.length === 0) return 0;
  if (km <= elevation[0].km) return elevation[0].altitude;
  for (let i = 1; i < elevation.length; i++) {
    const a = elevation[i - 1];
    const b = elevation[i];
    if (km <= b.km) {
      const r = b.km === a.km ? 0 : (km - a.km) / (b.km - a.km);
      return a.altitude + (b.altitude - a.altitude) * r;
    }
  }
  return elevation[elevation.length - 1].altitude;
}

export interface LegCourseInput {
  id: string;
  label: string;
  distanceKm: number;
  elevation: readonly ElevationPoint[];
  surface: 'road' | 'track';
  headingDeg: number | null;
  startPoint?: string;
  endPoint?: string;
  scenery?: readonly SceneryZone[];
}

/** 100m ごとの勾配テーブルを前計算する（毎秒の計算で標高を補間しなくて済むように） */
export function buildLegCourse(input: LegCourseInput): LegCourse {
  const step = BALANCE.sim.gradeStepM;
  const distanceM = Math.round(input.distanceKm * 1000);
  const n = Math.ceil(distanceM / step);
  const grades: number[] = [];
  for (let i = 0; i < n; i++) {
    const fromM = i * step;
    const toM = Math.min(distanceM, fromM + step);
    const da = altitudeAt(input.elevation, toM / 1000) - altitudeAt(input.elevation, fromM / 1000);
    grades.push(toM > fromM ? da / (toM - fromM) : 0);
  }
  return {
    id: input.id,
    label: input.label,
    distanceM,
    grades,
    surface: input.surface,
    headingDeg: input.headingDeg,
    startPoint: input.startPoint ?? '',
    endPoint: input.endPoint ?? '',
    elevation: input.elevation.map((e) => ({ km: e.km, altitude: e.altitude })),
    ...(input.scenery ? { scenery: input.scenery } : {}),
  };
}

/** トラック種目（平坦・向きが変わり続ける） */
export function trackCourse(id: string, label: string, distanceKm: number): LegCourse {
  return buildLegCourse({
    id,
    label,
    distanceKm,
    elevation: [
      { km: 0, altitude: 0 },
      { km: distanceKm, altitude: 0 },
    ],
    surface: 'track',
    headingDeg: null,
  });
}

export function gradeAt(course: LegCourse, distM: number): number {
  const i = Math.min(course.grades.length - 1, Math.max(0, Math.floor(distM / BALANCE.sim.gradeStepM)));
  return course.grades[i] ?? 0;
}

/** 区間の平均の上り・下り（オーダーの自動決定などで使う） */
export function gradeSummary(course: LegCourse): { avgUp: number; avgDown: number; climbM: number; descentM: number } {
  const step = BALANCE.sim.gradeStepM;
  let up = 0;
  let down = 0;
  for (const g of course.grades) {
    if (g > 0) up += g * step;
    else down += -g * step;
  }
  return { avgUp: up / course.distanceM, avgDown: down / course.distanceM, climbM: up, descentM: down };
}
