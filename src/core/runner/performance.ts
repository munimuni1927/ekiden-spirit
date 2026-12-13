import { BALANCE } from '../balance';
import type { Ability, Condition } from '../types/runner';

const P = BALANCE.performance;

/** スピードから出る 5000m の基準タイム（秒、平坦・無風・普通の調子） */
export function base5000Time(speed: number): number {
  return P.time5000Base - P.time5000PerSpeed * speed;
}

/** スタミナから出る、距離が伸びたときの落ち方（リーゲルの指数） */
export function riegelK(stamina: number): number {
  return P.riegelBase - P.riegelPerStamina * stamina;
}

/**
 * 平坦なコースを均等なペースで走ったときの予想タイム（秒）。
 * レースの「基本ペース」の元になる。
 */
export function flatTime(ability: Pick<Ability, 'speed' | 'stamina'>, distanceKm: number, staminaWeight?: number): number {
  // 種目ごとの重み（オンラインの個人種目）：速さと持久力を混ぜた「その種目の力」1つで、ふつうの型の選手として計算する
  if (staminaWeight !== undefined) {
    const r = ability.speed * (1 - staminaWeight) + ability.stamina * staminaWeight;
    return flatTime({ speed: r, stamina: r }, distanceKm);
  }
  // 5000m より短い：スピード型ほど速くなる指数（5000m ちょうどでは同じ値につながる）
  const k = distanceKm < 5 ? P.shortRiegelBase + P.shortRiegelPerGap * (ability.stamina - ability.speed) : riegelK(ability.stamina);
  const t = base5000Time(ability.speed) * Math.pow(distanceKm / 5, k);
  if (distanceKm <= P.longFromKm) return t;
  // マラソン：後半の落ち込み（スタミナが足りないほど大きい）
  const fade = P.marathonFadeBase + P.marathonFadePerLowStamina * Math.max(0, P.marathonFadeFrom - ability.stamina);
  return t * (1 + (fade * (distanceKm - P.longFromKm)) / (42.195 - P.longFromKm));
}

/**
 * 3000m障害で、障害と水濠を越えるために遅くなる割合（0.055 = 5.5%）。
 * 越えるうまさ＝（上り適性＋安定感）÷ 2。脚の力と、リズムを崩さない走り
 */
export function steepleSlow(ability: Pick<Ability, 'uphill' | 'stability'>): number {
  const skill = (ability.uphill + ability.stability) / 2;
  return Math.max(P.steepleSlowMin, P.steepleSlowBase - P.steepleSlowPerSkill * (skill - 75));
}

export function conditionSpeedMul(c: Condition): number {
  return P.conditionSpeed[c] ?? 1;
}

/** 秒 → "1:02:03" / "28:15" / "28:15.3" */
export function formatTime(totalS: number, withTenths = false): string {
  const sign = totalS < 0 ? '-' : '';
  let s = Math.abs(totalS);
  // 先に丸めてから分・秒に分ける（59.96 秒が「0:60.0」にならないように）
  s = withTenths ? Math.round(s * 10) / 10 : Math.round(s);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const secStr = withTenths ? sec.toFixed(1).padStart(4, '0') : String(Math.floor(sec)).padStart(2, '0');
  if (h > 0) return `${sign}${h}:${String(m).padStart(2, '0')}:${secStr}`;
  return `${sign}${m}:${secStr}`;
}

/** タイム差の表示（+1:23） */
export function formatGap(gapS: number): string {
  if (gapS <= 0.05) return '-';
  return `+${formatTime(gapS)}`;
}
