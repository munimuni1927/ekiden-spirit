/**
 * 育成モードの記録会：出られる記録会の一覧（天気予報と相性つき）と、レースの実行。
 * 組の他の選手は、データの「その組の目安タイム」に合うように架空の選手を作る。
 */
import { BALANCE } from '../balance';
import { buildLegCourse, trackCourse } from '../course/course';
import { rollWeather } from '../course/weather';
import { Rng } from '../rng';
import { flatTime } from '../runner/performance';
import { runMassStart } from '../sim/massStart';
import { rollCondition } from '../teams/generate';
import type { EventId, MeetData, MeetHeatData, MeetOccurrence } from '../types/data';
import type { LegCourse, IndividualResult, SimParticipant, Weather } from '../types/race';
import type { Ability, PersonalBests, Runner, SpecialAbilityDef } from '../types/runner';
import type { TurnDate } from '../types/success';
import { meetsAt } from './calendar';

const S = BALANCE.success;

export const EVENT_KM: Record<EventId, number> = { m5000: 5, m10000: 10, half: 21.0975 };
export const EVENT_LABELS: Record<EventId, string> = { m5000: '5000m', m10000: '10000m', half: 'ハーフ' };

export interface Compat {
  /** -3〜+3。プラスほど走りやすい */
  score: number;
  reasons: { text: string; good: boolean }[];
}

export interface MeetOption {
  key: string;
  meetId: string;
  occurrenceIndex: number;
  event: EventId;
  name: string;
  venue: string;
  surface: 'track' | 'road';
  isNight: boolean;
  heatIndex: number;
  heatLabel: string;
  fieldSize: number;
  /** その組の目安タイム */
  targetTimeS: number;
  forecast: Weather;
  compat: Compat;
  canEnter: boolean;
  /** 出られない理由 */
  blockedReason?: string;
  /** 同じ組を走るチームメイト（一緒に走ると少し記録が出やすい） */
  mates: { id: string; name: string; grade: number }[];
}

export interface MeetRunResult {
  option: MeetOption;
  weather: Weather;
  rows: IndividualResult[];
  player: IndividualResult;
  /** 自己ベストを更新した */
  newPb: boolean;
  previousPb?: number;
}

function heatsFor(meet: MeetData, event: EventId): MeetHeatData[] {
  return meet.heats.filter((h) => h.event === event).sort((a, b) => a.targetTimeS - b.targetTimeS);
}

/** 持ちタイムで入る組を決める（速い組から順に、条件を満たす最初の組） */
export function heatForPb(heats: readonly MeetHeatData[], pb: number | undefined): number {
  for (let i = 0; i < heats.length; i++) {
    const h = heats[i];
    if (h.minPbS === undefined) return i;
    if (pb !== undefined && pb <= h.minPbS) return i;
  }
  return Math.max(0, heats.length - 1);
}

export function meetForecast(seed: string, turn: number, meetId: string, occ: MeetOccurrence): Weather {
  return rollWeather(occ.climate, Rng.fromSeed(`${seed}:meetwx:${turn}:${meetId}`));
}

/** 能力・特殊能力・体力と、記録会の条件との相性 */
export function compatOf(player: Runner, stamina: number, w: Weather, surface: 'track' | 'road', fieldSize: number, defs: ReadonlyMap<string, SpecialAbilityDef>, event?: EventId): Compat {
  const reasons: Compat['reasons'] = [];
  const add = (good: boolean, text: string) => reasons.push({ good, text });
  const has = (id: string) => player.specials.includes(id);
  const name = (id: string) => defs.get(id)?.name ?? id;
  const a = player.ability;
  if (w.tempC >= 22) {
    if (a.heatTolerance >= 70) add(true, '暑さに強い');
    else if (a.heatTolerance <= 40) add(false, '暑さに弱い');
    if (has('heat_lover')) add(true, name('heat_lover'));
    if (has('heat_weak')) add(false, name('heat_weak'));
  }
  if (w.tempC <= 8) {
    if (a.coldTolerance >= 70) add(true, '寒さに強い');
    else if (a.coldTolerance <= 40) add(false, '寒さに弱い');
    if (has('cold_lover')) add(true, name('cold_lover'));
    if (has('cold_weak')) add(false, name('cold_weak'));
  }
  if (surface === 'track' && has('track_master')) add(true, name('track_master'));
  if (surface === 'road' && has('road_master')) add(true, name('road_master'));
  if (fieldSize >= 30) {
    if (has('pack_runner')) add(true, `${name('pack_runner')}（大人数の組）`);
    if (has('pack_weak')) add(false, `${name('pack_weak')}（大人数の組）`);
  }
  // 距離への向き不向き（スピード型は短い距離、スタミナ型は長い距離が得意）
  if (event === 'm5000') {
    if (a.speed >= a.stamina + 5) add(true, 'スピードが生きる距離');
    else if (a.speed <= a.stamina - 10) add(false, '距離が短すぎる');
  }
  if (event === 'half') {
    if (a.stamina >= a.speed + 5) add(true, 'スタミナが生きる距離');
    else if (a.stamina <= a.speed - 10) add(false, '距離が長すぎる');
  }
  if (player.condition >= 1) add(true, '調子が良い');
  if (player.condition <= -1) add(false, '調子が悪い');
  if (w.sky === 'rain') add(false, '雨の予報');
  if (stamina < BALANCE.success.tiredLine) add(false, '疲れがたまっている');
  const score = Math.max(
    -3,
    Math.min(
      3,
      reasons.reduce((s, r) => s + (r.good ? 1 : -1), 0),
    ),
  );
  return { score, reasons };
}

export function meetOptions(input: {
  seed: string;
  turn: number;
  date: TurnDate;
  meets: readonly MeetData[];
  player: Runner;
  stamina: number;
  specials: ReadonlyMap<string, SpecialAbilityDef>;
  /** チームメイト（持ちタイムで同じ組になる人が一緒に出る） */
  teammates?: readonly Runner[];
  /** 自分の大学の地区。地区の対校戦はその地区の大学だけ（無ければ地区の制限なし） */
  region?: string;
  /** 今年の地区の対校戦で優勝した種目（全国の対校戦に標準記録なしで出られる） */
  championEvents?: readonly EventId[];
}): MeetOption[] {
  const out: MeetOption[] = [];
  for (const { meet, occurrence, index } of meetsAt(input.meets, input.date)) {
    if (meet.entry.region && input.region && meet.entry.region !== input.region) continue;
    const forecast = meetForecast(input.seed, input.turn, meet.id, occurrence);
    for (const event of meet.events) {
      const heats = heatsFor(meet, event);
      if (heats.length === 0) continue;
      const pb = input.player.pb[event];
      const hi = heatForPb(heats, pb);
      const heat = heats[hi];
      // 同じ組になるチームメイトから、何人かが一緒に出る（ターンと記録会で決まる）
      const pool = (input.teammates ?? []).filter((r) => !(r.injury && r.injury.weeksLeft > 0) && heatForPb(heats, r.pb[event]) === hi);
      const mateRng = Rng.fromSeed(`${input.seed}:meetmates:${input.turn}:${meet.id}:${event}`);
      const mates = mateRng
        .shuffle([...pool])
        .slice(0, mateRng.int(0, S.meetMatesMax))
        .map((r) => ({ id: r.id, name: r.name, grade: r.grade }));
      let blockedReason: string | undefined;
      const std = meet.entry.standard;
      const champion = meet.entry.championPass === true && (input.championEvents ?? []).includes(event);
      if (std && std.event === event && !champion && (input.player.pb[event] ?? Infinity) > std.maxS)
        blockedReason = meet.entry.championPass ? '参加標準記録に届いていない（地区の対校戦で優勝すれば出られる）' : '参加標準記録に届いていない';
      if (input.player.injury && input.player.injury.weeksLeft > 0) blockedReason = '怪我をしている';
      out.push({
        key: `${meet.id}:${index}:${event}`,
        meetId: meet.id,
        occurrenceIndex: index,
        event,
        name: meet.names.short,
        venue: meet.venue.name,
        surface: meet.venue.surface,
        isNight: occurrence.isNight,
        heatIndex: hi,
        heatLabel: heat.label,
        fieldSize: heat.fieldSize,
        targetTimeS: heat.targetTimeS,
        forecast,
        compat: compatOf(input.player, input.stamina, forecast, meet.venue.surface, heat.fieldSize, input.specials, event),
        canEnter: blockedReason === undefined,
        blockedReason,
        mates,
      });
    }
  }
  return out;
}

/** すべての能力が m の選手が、その距離を何秒で走るか（m について単調） */
function uniformAbility(m: number): Ability {
  return { speed: m, stamina: m, guts: m, uphill: m, downhill: m, stability: m, judgment: m, heatTolerance: m, coldTolerance: m };
}

/** その距離を targetS で走る、能力がそろった選手の能力値 */
export function abilityForTime(km: number, targetS: number): number {
  let lo = 1;
  let hi = 130;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (flatTime(uniformAbility(mid), km) > targetS) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

export function meetCourse(meet: MeetData, event: EventId): LegCourse {
  const km = EVENT_KM[event];
  if (meet.venue.surface === 'track' || !meet.course) return trackCourse(`${meet.id}-${event}`, meet.names.short, km);
  return buildLegCourse({
    id: `${meet.id}-${event}`,
    label: meet.names.short,
    distanceKm: meet.course.distanceKm,
    elevation: meet.course.elevation,
    surface: 'road',
    headingDeg: meet.course.headingDeg ?? 0,
    startPoint: meet.venue.name,
    endPoint: meet.venue.name,
  });
}

/** 記録会の組を走る。player は自分（調子・特殊能力はそのまま） */
export function runMeet(input: {
  seed: string;
  turn: number;
  option: MeetOption;
  meet: MeetData;
  player: Runner;
  specials: ReadonlyMap<string, SpecialAbilityDef>;
  /** チームメイト（option.mates の人を探すのに使う） */
  teammates?: readonly Runner[];
}): MeetRunResult {
  const { option, meet, player } = input;
  const km = EVENT_KM[option.event];
  const rng = Rng.fromSeed(`${input.seed}:meet:${input.turn}:${option.key}`);
  // 組の目安タイムは「その組の上位が出すタイム」。組の平均はそれより少し遅い
  const top = abilityForTime(km, option.targetTimeS);
  const field: SimParticipant[] = [];
  const mates = (option.mates ?? []).map((m) => input.teammates?.find((r) => r.id === m.id)).filter((r): r is Runner => !!r);
  const n = Math.min(option.fieldSize, 60) - 1 - mates.length;
  for (let i = 0; i < n; i++) {
    const m = top + 1.5 - rng.float(0, 9) + rng.normal(0, 1.2);
    const a = uniformAbility(m);
    const jitter = (v: number) => Math.max(1, Math.min(100, v + rng.normal(0, 4)));
    field.push({
      runnerId: `${option.key}-r${i}`,
      teamId: `other-${i}`,
      name: `他大学・実業団の選手${i + 1}`,
      ability: { ...a, guts: jitter(m), stability: jitter(m), judgment: jitter(m) },
      specials: [],
      condition: rollCondition(rng, m),
    });
  }
  for (const r of mates) {
    field.push({ runnerId: r.id, teamId: r.universityId, name: r.name, ability: r.ability, specials: r.specials, condition: r.condition });
  }
  // チームメイトと一緒に走ると、少しだけ記録が出やすい
  const boost = mates.length * S.meetMateBonus;
  field.push({
    runnerId: player.id,
    teamId: player.universityId,
    name: player.name,
    ability: boost > 0 ? { ...player.ability, speed: player.ability.speed + boost, stamina: player.ability.stamina + boost } : player.ability,
    specials: player.specials,
    condition: player.condition,
  });
  const weather = meetForecast(input.seed, input.turn, meet.id, meet.occurrences[option.occurrenceIndex]);
  const res = runMassStart({ seed: `${input.seed}:meetrun:${input.turn}:${option.key}`, course: meetCourse(meet, option.event), weather, participants: field, specials: input.specials });
  const rows = res.results.map((r) => ({ runnerId: r.runnerId, teamId: r.teamId, name: r.name, timeS: r.timeS, place: r.place }));
  const me = rows.find((r) => r.runnerId === player.id)!;
  const prev = player.pb[option.event];
  return { option, weather, rows, player: me, newPb: prev === undefined || me.timeS < prev, previousPb: prev };
}

/** 自己ベストを書きかえる（速ければ） */
export function updatePb(pb: PersonalBests, event: EventId, timeS: number): PersonalBests {
  const cur = pb[event];
  if (cur !== undefined && cur <= timeS) return pb;
  return { ...pb, [event]: Math.round(timeS * 100) / 100 };
}
