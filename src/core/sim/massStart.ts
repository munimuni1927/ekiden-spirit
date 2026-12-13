/**
 * 一斉スタートのレース（予選会・選考会の各組・記録会）。
 */
import type { IndividualResult, LegCourse, RaceEvent, SimParticipant, Weather } from '../types/race';
import type { SpecialAbilityDef } from '../types/runner';
import { BALANCE } from '../balance';
import { RaceEngine } from './engine';

export interface MassStartInput {
  seed: string;
  course: LegCourse;
  weather: Weather;
  participants: SimParticipant[];
  specials: ReadonlyMap<string, SpecialAbilityDef>;
  /** 途中計時の地点（km） */
  checkpointsKm?: number[];
  /** 抜いた・抜かれたのイベントを出すか（人数が少ないときだけ） */
  detailedEvents?: boolean;
  /** 前半の様子見（なければ balance の massStartPacingShift） */
  pacingShift?: number;
  /** ついて行こうとする確率（なければ balance の massStartFollowChance） */
  followChance?: number;
  /** その日の出来のばらつきの倍率（なければ 1） */
  dayFormScale?: number;
  /** 速さと持久力の重み（なければ駅伝と同じ計算） */
  staminaWeight?: number;
}

export interface MassStartRow extends IndividualResult {
  /** checkpointsKm の各地点の通過時刻 */
  splits: number[];
}

export interface MassStartResult {
  results: MassStartRow[];
  events: RaceEvent[];
}

export class MassStartSim {
  readonly engine: RaceEngine;
  done = false;

  constructor(readonly input: MassStartInput) {
    const detailed = input.detailedEvents ?? input.participants.length <= 40;
    this.engine = new RaceEngine({
      seed: input.seed,
      specials: input.specials,
      emitPassEvents: detailed,
      emitFollowEvents: detailed,
    });
    const cps = (input.checkpointsKm ?? []).map((km) => km * 1000);
    for (const p of input.participants) {
      // 一斉スタートは前半を集団で様子見し、後半に勝負する（実際のレースの流れ）
      this.engine.startLeg(p, 0, input.course, input.weather, 0, {
        key: p.runnerId,
        checkpointsM: cps,
        directives: 0,
        pacingShift: input.pacingShift ?? BALANCE.sim.massStartPacingShift,
        followChance: input.followChance ?? BALANCE.sim.massStartFollowChance,
        dayFormScale: input.dayFormScale,
        staminaWeight: input.staminaWeight,
      });
    }
    this.engine.events.push({ t: 0, type: 'start', legIndex: 0 });
  }

  step(): void {
    if (this.done) return;
    this.engine.step();
    if (this.engine.active.length === 0) this.done = true;
  }

  runToEnd(maxS = 4 * 3600): MassStartResult {
    while (!this.done && this.engine.t < maxS) this.step();
    if (!this.done) throw new Error('mass start race did not finish');
    return this.result();
  }

  result(): MassStartResult {
    const rows = [...this.engine.finished]
      .sort((a, b) => a.finishT! - b.finishT!)
      .map((r, i) => ({
        runnerId: r.p.runnerId,
        teamId: r.p.teamId,
        name: r.p.name,
        timeS: r.finishT!,
        place: i + 1,
        splits: r.checkpointT.map((x) => x ?? r.finishT!),
      }));
    return { results: rows, events: this.engine.events };
  }
}

export function runMassStart(input: MassStartInput): MassStartResult {
  return new MassStartSim(input).runToEnd();
}
