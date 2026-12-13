/**
 * レースシミュレーションのエンジン（React・ブラウザに依存しない）。
 *
 * 【シミュレーションの単位を「1秒刻み」にした理由】
 * - 駅伝で大事な「集団走」「抜く・抜かれる」「ついて行く・離れる」は、
 *   “同じ時刻に” 誰がどこにいるかで決まる。距離刻み（100mごと）だと選手ごとに時刻がずれ、
 *   並走の判定が正しくできない。
 * - 観戦画面の 1x / 4x / 16x 再生と時間の進み方が一致し、描画が素直になる。
 * - 計算量は箱根の往路（約2万秒 × 最大26人）でも数十万回、予選会（約500人 × 約4千秒）でも
 *   約200万回の更新で、スマホでも十分に速い。
 * - コースの勾配は 100m ごとに前計算（course.ts）して、毎秒その位置の値を引くだけにしている。
 * - ゴールや中継の時刻は、最後の1秒の中で線形補間して小数の秒まで出す。
 *
 * 速度 = 基本ペース × 疲労 × 坂 × 気温・風 × 調子 × 特殊能力 × (1 + 小さな乱数)
 * （調子とその日の出来は「基本ペース」に含めている）
 */
import { BALANCE } from '../balance';
import { gradeAt } from '../course/course';
import { conditionSpeedMul, flatTime, steepleSlow } from '../runner/performance';
import { collectEffects, evalRunningEffects, staticEffects, type EffectContext } from '../runner/specials';
import { Rng } from '../rng';
import type { ControlState, Directive, LegCourse, RaceEvent, RunnerCommand, SimParticipant, Weather } from '../types/race';
import type { SpecialAbilityDef, SpecialEffect } from '../types/runner';

const S = BALANCE.sim;
const C = BALANCE.control;

/** 1人が1つの区間（または1本のレース）を走っている状態 */
export interface LegRunner {
  key: string;
  p: SimParticipant;
  legIndex: number;
  course: LegCourse;
  weather: Weather;
  startT: number;
  /** この時刻まで計算済み */
  lastT: number;
  dist: number;
  v: number;
  energy: number;
  finishT: number | null;
  /** 平坦・無風で、その距離を均等に走り切れる速度（m/s）。調子・その日の出来を含む */
  vSus: number;
  effects: SpecialEffect[];
  followTol: number;
  followChance: number;
  pacingBias: number;
  /** ペース配分の計算をどれだけ正しく使えるか（判断力） */
  judgmentW: number;
  noise: number;
  noiseSd: number;
  fatigueSlow: number;
  brakeAtM: number | null;
  brakeSlow: number;
  braking: boolean;
  followKey: string | null;
  refused: string[];
  directive: { kind: Directive; untilM: number } | null;
  directivesLeft: number;
  packSize: number;
  spurting: boolean;
  checkpointsM: number[];
  checkpointT: (number | null)[];
  kuriageStart: boolean;
  /** 様子見（駅伝の1区など）：終盤までペースをこの割合だけ落とす */
  tacticalShift: number;
  /** 直前の計算での「普段どおりの力で走ったときの速度」と余力の減り方の倍率 */
  vBase: number;
  energyMul: number;
  /** 自分で操作されている（気力が下がったときの影響はこの選手だけ） */
  controlled: boolean;
  /** 気力 0〜100 */
  spirit: number;
  pace: -1 | 0 | 1;
  attackUntilM: number | null;
  forceFollowUntilM: number | null;
  manualSpurt: boolean;
  /** 絆リレーで増えた速さ（0.01 = 1%） */
  bondBoost: number;
}

export interface EngineOptions {
  seed: string;
  specials: ReadonlyMap<string, SpecialAbilityDef>;
  /** 抜いた・抜かれたのイベントを出す（人数が多い予選会では切る） */
  emitPassEvents?: boolean;
  /** ついて行く・離れる・スパートのイベントを出す */
  emitFollowEvents?: boolean;
}

export interface StartLegOptions {
  key?: string;
  checkpointsM?: number[];
  kuriageStart?: boolean;
  directives?: number;
  /** ペース配分のずれに足す（駅伝の1区の様子見など） */
  pacingShift?: number;
  /** ついて行こうとする確率を上書き */
  followChance?: number;
  /** ふつうの中継でタスキを渡した選手（絆リレーの判定に使う） */
  relayFromRunnerId?: string;
  /** その日の出来のばらつきの倍率（なければ 1。オンラインの個人種目は小さくして、実力どおりの集団のレースにする） */
  dayFormScale?: number;
  /** 速さと持久力の重み（0〜1。持久力の割合）。あれば flatTime をこの重みで計算する（オンラインの個人種目） */
  staminaWeight?: number;
}

export class RaceEngine {
  t = 0;
  readonly rng: Rng;
  active: LegRunner[] = [];
  finished: LegRunner[] = [];
  events: RaceEvent[] = [];

  constructor(private readonly opts: EngineOptions) {
    this.rng = Rng.fromSeed(opts.seed);
  }

  /** 選手を走らせ始める。startT は小数でもよい（中継の時刻） */
  startLeg(p: SimParticipant, legIndex: number, course: LegCourse, weather: Weather, startT: number, o: StartLegOptions = {}): LegRunner {
    const a = p.ability;
    const legKm = course.distanceM / 1000;
    const effects = collectEffects(p.specials, this.opts.specials);
    const st = staticEffects(effects);
    const rng = this.rng;

    const dayForm = rng.normal(0, (S.dayFormSdBase + S.dayFormSdScale * (1 - a.stability / 100)) * (o.dayFormScale ?? 1));
    // 絆リレー：絆の強い仲間からタスキを受けると、その区間だけ少し速くなる（乱数は使わない）
    const bondBoost = o.relayFromRunnerId ? (p.bondWith?.[o.relayFromRunnerId] ?? 0) : 0;
    // 障害（3000m障害）：障害と水濠を越える分だけ遅くなる
    const steeple = course.steeple ? 1 + steepleSlow(a) : 1;
    const vSus = ((course.distanceM / flatTime(a, legKm, o.staminaWeight)) * conditionSpeedMul(p.condition) * (1 + dayForm) * (1 + bondBoost)) / steeple;

    // ブレーキ：区間のはじめに「起きるかどうか」と「どこで起きるか」を決めておく
    const brakeP =
      S.brakeBase *
      (S.brakeStabBase - S.brakeStabScale * (a.stability / 100)) *
      (S.brakeCondition[p.condition] ?? 1) *
      (1 + Math.max(0, weather.tempC - 15) * S.brakeHeatPerC) *
      st.brakeMul *
      Math.min(1.2, legKm / 20);
    const brakes = rng.chance(brakeP);
    const brakeAtM = brakes ? course.distanceM * rng.float(0.3, 0.92) : null;
    const brakeSlow = brakes ? rng.float(S.brakeSlowMin, S.brakeSlowMax) : 0;

    const pacingBias = rng.normal(S.pacingBiasMean, S.pacingBiasSdBase + S.pacingBiasSdScale * (1 - a.judgment / 100));

    const cps = o.checkpointsM ?? [];
    const r: LegRunner = {
      key: o.key ?? `${p.teamId}:${legIndex}:${p.runnerId}`,
      p,
      legIndex,
      course,
      weather,
      startT,
      lastT: startT,
      dist: 0,
      v: vSus,
      energy: 1,
      finishT: null,
      vSus,
      effects,
      followTol: S.followTolBase + S.followTolGuts * (a.guts / 100) + st.followTolAdd,
      followChance: o.followChance ?? S.followChanceBase + S.followChanceGuts * (a.guts / 100),
      pacingBias,
      judgmentW: 0.4 + 0.6 * (a.judgment / 100),
      noise: 0,
      noiseSd: S.noiseSdBase + S.noiseSdScale * (1 - a.stability / 100),
      fatigueSlow: S.fatigueMaxSlow * (S.gutsFatigueBase - S.gutsFatigueScale * (a.guts / 100)),
      brakeAtM,
      brakeSlow,
      braking: false,
      followKey: null,
      refused: [],
      directive: null,
      directivesLeft: o.directives ?? S.directivesPerSection,
      packSize: 1,
      spurting: false,
      checkpointsM: cps,
      checkpointT: cps.map(() => null),
      kuriageStart: o.kuriageStart ?? false,
      tacticalShift: o.pacingShift ?? 0,
      vBase: vSus,
      energyMul: 1,
      controlled: false,
      spirit: Math.min(100, C.spiritBase + C.spiritPerGuts * a.guts + (bondBoost > 0 ? Math.round(bondBoost / C.bondBoostPerStage) * C.bondSpiritPerStage : 0)),
      pace: 0,
      attackUntilM: null,
      forceFollowUntilM: null,
      manualSpurt: false,
      bondBoost,
    };
    this.active.push(r);
    if (bondBoost > 0 && o.relayFromRunnerId) {
      this.events.push({ t: startT, type: 'bondRelay', legIndex, runnerId: p.runnerId, teamId: p.teamId, fromRunnerId: o.relayFromRunnerId, boost: bondBoost });
    }
    return r;
  }

  /** 監督の指示（行け／抑えろ／前を追え）。回数が残っていれば true */
  issueDirective(key: string, kind: Directive): boolean {
    const r = this.active.find((x) => x.key === key);
    if (!r || r.directivesLeft <= 0 || r.finishT !== null) return false;
    r.directivesLeft--;
    r.directive = { kind, untilM: r.dist + (kind === 'chase' ? S.directiveChaseDurationM : S.directiveDurationM) };
    this.events.push({ t: this.t, type: 'directive', runnerId: r.p.runnerId, teamId: r.p.teamId, kind });
    return true;
  }

  /** その選手（runnerId）がもう走り始めた（走り終えた）か */
  hasStarted(runnerId: string): boolean {
    return this.active.some((x) => x.p.runnerId === runnerId && x.startT <= this.t) || this.finished.some((x) => x.p.runnerId === runnerId);
  }

  /** 今走っている、その選手（runnerId）の区間 */
  private runningOf(runnerId: string): LegRunner | null {
    return this.active.find((x) => x.p.runnerId === runnerId && x.finishT === null && x.startT <= this.t) ?? null;
  }

  /** すぐ前・すぐ後ろの選手（同じ区間で走っている人） */
  private neighbors(r: LegRunner): { ahead: LegRunner | null; behind: LegRunner | null } {
    let ahead: LegRunner | null = null;
    let behind: LegRunner | null = null;
    for (const x of this.active) {
      if (x === r || x.legIndex !== r.legIndex || x.startT > this.t) continue;
      if (x.dist > r.dist && (!ahead || x.dist < ahead.dist)) ahead = x;
      if (x.dist <= r.dist && (!behind || x.dist > behind.dist)) behind = x;
    }
    return { ahead, behind };
  }

  /** 自分で操作している選手の状態。走っていなければ null */
  controlState(runnerId: string): ControlState | null {
    const r = this.runningOf(runnerId);
    if (!r) return null;
    const { ahead, behind } = this.neighbors(r);
    const remainingM = r.course.distanceM - r.dist;
    const aheadM = ahead ? ahead.dist - r.dist : null;
    const attacking = r.attackUntilM !== null && r.dist < r.attackUntilM;
    const following = r.forceFollowUntilM !== null && r.dist < r.forceFollowUntilM;
    const costs = { attack: C.attackCost, follow: C.followCost, spurt: C.spurtCost };
    return {
      runnerId,
      energy: r.energy,
      spirit: r.spirit,
      pace: r.pace,
      attacking,
      following,
      spurting: r.manualSpurt || r.spurting,
      remainingM,
      aheadM,
      behindM: behind ? r.dist - behind.dist : null,
      costs,
      can: {
        attack: r.spirit >= costs.attack && !attacking,
        follow: r.spirit >= costs.follow && aheadM !== null && aheadM <= C.followRangeM && !following,
        spurt: r.spirit >= costs.spurt && !r.manualSpurt && !r.spurting && remainingM <= C.spurtMaxRemainingM,
      },
      bondBoost: r.bondBoost,
    };
  }

  /** 自分の選手に命令を出す。出せたら true */
  command(runnerId: string, kind: RunnerCommand): boolean {
    const r = this.runningOf(runnerId);
    if (!r) return false;
    const st = this.controlState(runnerId)!;
    switch (kind) {
      case 'paceHold':
      case 'paceNormal':
      case 'pacePush': {
        const pace = kind === 'paceHold' ? -1 : kind === 'pacePush' ? 1 : 0;
        if (r.pace === pace) return false;
        r.pace = pace;
        break;
      }
      case 'attack':
        if (!st.can.attack) return false;
        r.spirit -= C.attackCost;
        r.attackUntilM = r.dist + C.attackDurationM;
        break;
      case 'follow':
        if (!st.can.follow) return false;
        r.spirit -= C.followCost;
        r.forceFollowUntilM = r.dist + C.followDurationM;
        r.refused = [];
        break;
      case 'spurt':
        if (!st.can.spurt) return false;
        r.spirit -= C.spurtCost;
        r.manualSpurt = true;
        break;
    }
    // 出せた命令だけで「操作している」にする（オンラインのサーバーは出せた命令だけを再現する）
    r.controlled = true;
    this.events.push({ t: this.t, type: 'command', runnerId, teamId: r.p.teamId, kind });
    return true;
  }

  /** 1ティック（1秒）進める。この間にゴールした選手を返す */
  step(): LegRunner[] {
    const tNext = this.t + S.dtS;
    const running = this.active.filter((r) => r.startT < tNext);

    // 区間（legIndex）ごとに、前にいる順に並べる
    const groups = new Map<number, LegRunner[]>();
    for (const r of running) {
      const g = groups.get(r.legIndex);
      if (g) g.push(r);
      else groups.set(r.legIndex, [r]);
    }
    const groupKeys = [...groups.keys()].sort((a, b) => a - b);
    const newV = new Map<LegRunner, number>();

    for (const gk of groupKeys) {
      const arr = groups.get(gk)!;
      arr.sort((a, b) => b.dist - a.dist || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
      // 集団の人数（前後 packRangeM 以内）を2本のポインタで数える
      let lo = 0;
      let hi = 0;
      for (let i = 0; i < arr.length; i++) {
        const d = arr[i].dist;
        while (arr[lo].dist > d + S.packRangeM) lo++;
        if (hi < i) hi = i;
        while (hi + 1 < arr.length && arr[hi + 1].dist >= d - S.packRangeM) hi++;
        arr[i].packSize = hi - lo + 1;
      }
      for (let i = 0; i < arr.length; i++) {
        newV.set(arr[i], this.computeSpeed(arr[i], i > 0 ? arr[i - 1] : null, i + 1 < arr.length ? arr[i + 1] : null));
      }
    }

    // 位置を進める
    const finishedNow: LegRunner[] = [];
    for (const gk of groupKeys) {
      const arr = groups.get(gk)!;
      const before = arr.slice();
      for (const r of arr) {
        const elapsed = tNext - r.lastT;
        if (elapsed <= 0) continue;
        const v = newV.get(r) ?? r.v;
        r.v = v;
        const moved = v * elapsed;
        this.consumeEnergy(r, moved);
        const newDist = r.dist + moved;
        for (let c = 0; c < r.checkpointsM.length; c++) {
          if (r.checkpointT[c] === null && newDist >= r.checkpointsM[c]) {
            r.checkpointT[c] = r.lastT + (r.checkpointsM[c] - r.dist) / v;
          }
        }
        if (newDist >= r.course.distanceM) {
          r.finishT = r.lastT + (r.course.distanceM - r.dist) / v;
          r.dist = r.course.distanceM;
          finishedNow.push(r);
        } else {
          r.dist = newDist;
        }
        r.lastT = tNext;
      }
      if (this.opts.emitPassEvents) this.detectPasses(before, tNext);
    }

    this.t = tNext;
    if (finishedNow.length > 0) {
      finishedNow.sort((a, b) => a.finishT! - b.finishT!);
      const set = new Set(finishedNow);
      this.active = this.active.filter((r) => !set.has(r));
      this.finished.push(...finishedNow);
    }
    return finishedNow;
  }

  private detectPasses(before: LegRunner[], t: number): void {
    // 前後5人以内の入れ替わりだけ見る（大人数でも軽く済む）
    for (let i = 1; i < before.length; i++) {
      const r = before[i];
      for (let j = Math.max(0, i - 5); j < i; j++) {
        const q = before[j];
        if (q.finishT !== null && q.finishT < t - S.dtS) continue;
        const rAhead = r.finishT !== null ? q.finishT === null || r.finishT < q.finishT : r.dist > q.dist;
        if (rAhead) {
          r.spirit = Math.min(100, r.spirit + C.spiritOnPass);
          q.spirit = Math.max(0, q.spirit - C.spiritOnPassed);
          this.events.push({
            t,
            type: 'pass',
            legIndex: r.legIndex,
            runnerId: r.p.runnerId,
            teamId: r.p.teamId,
            passedRunnerId: q.p.runnerId,
            passedTeamId: q.p.teamId,
          });
        }
      }
    }
  }

  private envContext(r: LegRunner, ahead: LegRunner | null): { ctx: EffectContext; gapAhead: number } {
    const gapAhead = ahead ? ahead.dist - r.dist : Infinity;
    const ctx: EffectContext = {
      grade: gradeAt(r.course, r.dist),
      surface: r.course.surface,
      packSize: r.packSize,
      progress: r.dist / r.course.distanceM,
      remainingM: r.course.distanceM - r.dist,
      tempC: r.weather.tempC,
      chasing: gapAhead <= 100,
      legKm: r.course.distanceM / 1000,
      energy: r.energy,
    };
    return { ctx, gapAhead };
  }

  /** 坂 × 気温・風 の補正 */
  private environmentFactor(r: LegRunner, grade: number, drafting: boolean): { factor: number; heatPenalty: number } {
    const a = r.p.ability;
    let gf: number;
    if (grade > 0) {
      gf = 1 - S.uphillCoef * grade * (S.upAbilityBase - S.upAbilityScale * (a.uphill / 100));
      gf = Math.max(0.55, gf);
    } else {
      gf = 1 + S.downhillCoef * Math.min(-grade, S.downhillCap) * (S.downAbilityBase + S.downAbilityScale * (a.downhill / 100));
    }
    const w = r.weather;
    const effT = w.tempC + Math.max(0, w.humidity - S.humidityStart) * S.humidityToTemp;
    const heatPenalty = Math.max(0, effT - S.heatStartC) * S.heatCoef * (S.tolBase - S.tolScale * (a.heatTolerance / 100));
    const coldPenalty = Math.max(0, S.coldStartC - w.tempC) * S.coldCoef * (S.tolBase - S.tolScale * (a.coldTolerance / 100));
    let windPenalty: number;
    if (r.course.headingDeg === null) {
      windPenalty = S.trackWindCoef * w.windMs;
    } else {
      const comp = w.windMs * Math.cos(((w.windFromDeg - r.course.headingDeg) * Math.PI) / 180);
      windPenalty = comp > 0 ? S.headwindCoef * comp * (drafting ? 1 - S.draftWindReduce : 1) : -S.tailwindCoef * -comp;
    }
    const rain = w.sky === 'rain' || w.sky === 'snow' ? S.rainPenalty : 0;
    return { factor: gf * (1 - heatPenalty) * (1 - coldPenalty) * (1 - windPenalty) * (1 - rain), heatPenalty };
  }

  private computeSpeed(r: LegRunner, ahead: LegRunner | null, behind: LegRunner | null): number {
    const { ctx, gapAhead } = this.envContext(r, ahead);
    const drafting = gapAhead >= S.draftMinM && gapAhead <= S.draftMaxM;
    const env = this.environmentFactor(r, ctx.grade, drafting);
    const sp = evalRunningEffects(r.effects, ctx);
    const vBase = r.vSus * env.factor * sp.speedMul;

    // ペース配分：残りの余力を残り距離で使い切るような強さ（effort）を計算する
    const remFrac = ctx.remainingM / r.course.distanceM;
    let eStar = 1;
    if (remFrac > 0.002) {
      const avail = r.energy - S.fatigueThreshold;
      eStar = avail > 0 ? Math.pow(avail / (S.energyBudget * remFrac), 1 / S.effortExponent) : S.effortMin;
    }
    eStar = Math.max(S.effortMin, Math.min(S.effortMax, eStar));
    // 様子見のあいだは、余った力を前半に使わず終盤の勝負までとっておく
    const tactical = r.tacticalShift !== 0 && ctx.progress < S.tacticalUntilProgress;
    if (tactical) eStar = Math.min(eStar, 1);
    let effort = (r.judgmentW * eStar + (1 - r.judgmentW)) * (1 + r.pacingBias * (1 - ctx.progress));
    if (tactical) effort *= 1 + r.tacticalShift;

    // 監督の指示
    if (r.directive) {
      if (r.dist >= r.directive.untilM) r.directive = null;
      else if (r.directive.kind === 'push') effort += S.directivePushEffort;
      else if (r.directive.kind === 'hold') effort += S.directiveHoldEffort;
      else if (r.directive.kind === 'chase' && gapAhead > S.followRangeM) effort += S.directiveChaseEffort;
    }

    // 自分で操作しているとき：ペース・仕掛け・気力
    if (r.pace !== 0) effort += r.pace * C.paceEffort;
    if (r.attackUntilM !== null) {
      if (r.dist >= r.attackUntilM) r.attackUntilM = null;
      else effort += C.attackEffort;
    }
    if (r.controlled && r.spirit < C.spiritLow) effort += C.spiritLowEffort;

    // ラストスパート（自分で早めに出すこともできる）
    const spurtM = r.course.surface === 'track' ? S.spurtStartTrackM : S.spurtStartM;
    if (ctx.remainingM <= spurtM || r.manualSpurt) {
      if (!r.spurting) {
        r.spurting = true;
        if (this.opts.emitFollowEvents) {
          this.events.push({ t: this.t, type: 'spurt', legIndex: r.legIndex, runnerId: r.p.runnerId, teamId: r.p.teamId });
        }
      }
      effort += (S.spurtBoost + (r.manualSpurt ? C.spurtExtraEffort : 0)) * Math.min(1, r.energy / S.fatigueThreshold);
    }
    effort = Math.max(S.effortMin, Math.min(S.effortMax + S.spurtBoost + (r.manualSpurt ? C.spurtExtraEffort : 0) + (r.attackUntilM !== null ? C.attackEffort : 0), effort));

    // 疲労（余力が少ないと失速）とブレーキ
    const fatigueMul = r.energy < S.fatigueThreshold ? 1 - r.fatigueSlow * ((S.fatigueThreshold - r.energy) / S.fatigueThreshold) : 1;
    if (r.brakeAtM !== null && !r.braking && r.dist >= r.brakeAtM) {
      r.braking = true;
      this.events.push({ t: this.t, type: 'brake', legIndex: r.legIndex, runnerId: r.p.runnerId, teamId: r.p.teamId, atM: r.dist });
    }
    const brakeMul = r.braking ? 1 - r.brakeSlow : 1;

    // 小さな揺らぎ（AR(1)）
    r.noise = S.noisePhi * r.noise + Math.sqrt(1 - S.noisePhi * S.noisePhi) * this.rng.normal(0, r.noiseSd);

    let v = vBase * effort * fatigueMul * brakeMul * (1 + r.noise);

    // 前の選手について行くか（根性で判定）
    if (r.forceFollowUntilM !== null && r.dist >= r.forceFollowUntilM) r.forceFollowUntilM = null;
    const forced = r.forceFollowUntilM !== null;
    if (ahead && gapAhead > 0 && gapAhead <= (forced ? Math.max(S.followRangeM, C.followRangeM) : S.followRangeM) && (ahead.v > v || forced || r.followKey === ahead.key)) {
      if (r.followKey !== ahead.key && (forced || !r.refused.includes(ahead.key))) {
        if (forced || this.rng.chance(r.followChance)) {
          r.followKey = ahead.key;
          if (this.opts.emitFollowEvents) {
            this.events.push({
              t: this.t,
              type: 'follow',
              legIndex: r.legIndex,
              runnerId: r.p.runnerId,
              teamId: r.p.teamId,
              targetRunnerId: ahead.p.runnerId,
              targetTeamId: ahead.p.teamId,
            });
          }
        } else {
          this.refuse(r, ahead.key);
        }
      }
      if (r.followKey === ahead.key) {
        const tol = r.followTol + (r.directive?.kind === 'chase' ? 0.02 : 0) + (forced ? C.followTolAdd : 0);
        // 様子見（前半の集団走）のあいだは、落としたペースではなく自分の本来のペースと比べる
        // （集団のペースが自分の力で走れる範囲なら、弱い選手もついていける。そのぶん余力は減る）
        const vCap = r.tacticalShift < 0 && ctx.progress < S.tacticalUntilProgress ? v / (1 + r.tacticalShift) : v;
        if (ahead.v <= vCap * (1 + tol) && r.energy > S.followEnergyFloor) {
          // ついていく命令中で離されているときは、追いつくまで少し速く
          v = forced && gapAhead > S.draftMaxM ? Math.min(ahead.v * 1.02, v * (1 + tol)) : ahead.v;
        } else {
          r.followKey = null;
          this.refuse(r, ahead.key);
          if (this.opts.emitFollowEvents) {
            this.events.push({
              t: this.t,
              type: 'drop',
              legIndex: r.legIndex,
              runnerId: r.p.runnerId,
              teamId: r.p.teamId,
              targetRunnerId: ahead.p.runnerId,
              targetTeamId: ahead.p.teamId,
            });
          }
        }
      }
    }

    // 様子見（前半の集団走）のあいだ、集団の先頭は後ろを待って飛び出さない（勝負は後半）
    if (r.tacticalShift < 0 && ctx.progress < S.tacticalUntilProgress && behind && r.dist - behind.dist <= S.packRangeM && gapAhead > S.followRangeM) {
      v = Math.min(v, Math.max(behind.v * (1 + S.packLeadWait), v * (1 - S.packLeadMaxSlow)));
    }

    // 余力の計算に使う値を保存
    r.packSize = ctx.packSize;
    r.vBase = vBase;
    r.energyMul = sp.energyMul * (1 + env.heatPenalty * S.heatEnergyFactor) * (drafting ? 1 - S.draftEnergySave : 1);
    // 仕掛けている間は気力で走る：上げた分の余力は減らない
    if (r.attackUntilM !== null) r.energyMul /= Math.pow(1 + C.attackEffort / Math.max(0.5, effort - C.attackEffort), S.effortExponent);
    return Math.max(0.5, v);
  }

  private refuse(r: LegRunner, key: string): void {
    r.refused.push(key);
    if (r.refused.length > 6) r.refused.shift();
  }

  /** 進んだ距離に応じて余力を減らす（ペースを上げるほど effort^3 で多く減る） */
  private consumeEnergy(r: LegRunner, movedM: number): void {
    const effort = r.v / r.vBase;
    const perM = (S.energyBudget / r.course.distanceM) * Math.pow(Math.max(0, effort), S.effortExponent) * r.energyMul;
    r.energy = Math.max(0, r.energy - perM * movedM);
    r.spirit = Math.min(100, r.spirit + (movedM / 1000) * C.spiritRegenPerKm * C.spiritRegenPaceMul[r.pace + 1]);
  }
}
