import { describe, expect, it } from 'vitest';
import { buildLegCourse, trackCourse } from '../src/core/course/course';
import { flatTime } from '../src/core/runner/performance';
import { runMassStart } from '../src/core/sim/massStart';
import { RaceEngine } from '../src/core/sim/engine';
import { BALANCE } from '../src/core/balance';
import { EkidenDaySim } from '../src/core/sim/ekidenDay';
import type { SimParticipant, Weather } from '../src/core/types/race';
import type { Ability } from '../src/core/types/runner';
import { SPECIALS_MAP } from '../src/data';

const calm: Weather = { tempC: 10, humidity: 50, windMs: 0, windFromDeg: 0, sky: 'cloudy' };

function ability(v: number, over: Partial<Ability> = {}): Ability {
  return {
    speed: v,
    stamina: v,
    guts: v,
    uphill: v,
    downhill: v,
    stability: 100,
    judgment: 100,
    heatTolerance: v,
    coldTolerance: v,
    ...over,
  };
}

function runner(id: string, a: Ability, teamId = id): SimParticipant {
  return { runnerId: id, teamId, name: id, ability: a, specials: [], condition: 0 };
}

describe('レースエンジン（1人で走る）', () => {
  it('平坦・無風なら、走力モデルの予想タイムに近い（±3%）', () => {
    const a = ability(75);
    const course = buildLegCourse({
      id: 'flat',
      label: 'flat',
      distanceKm: 10,
      elevation: [
        { km: 0, altitude: 0 },
        { km: 10, altitude: 0 },
      ],
      surface: 'road',
      headingDeg: 0,
    });
    const res = runMassStart({ seed: 'x', course, weather: calm, participants: [runner('a', a)], specials: SPECIALS_MAP });
    const expected = flatTime(a, 10);
    expect(Math.abs(res.results[0].timeS / expected - 1)).toBeLessThan(0.03);
  });

  it('上り坂は遅く、上り適性が高いほうが速い', () => {
    const hill = buildLegCourse({
      id: 'hill',
      label: 'hill',
      distanceKm: 5,
      elevation: [
        { km: 0, altitude: 0 },
        { km: 5, altitude: 250 },
      ],
      surface: 'road',
      headingDeg: 0,
    });
    const flat = trackCourse('t', 't', 5);
    const t = (course: typeof hill, a: Ability) =>
      runMassStart({ seed: 'h', course, weather: calm, participants: [runner('a', a)], specials: SPECIALS_MAP }).results[0].timeS;
    expect(t(hill, ability(70))).toBeGreaterThan(t(flat, ability(70)) * 1.1);
    expect(t(hill, ability(70, { uphill: 95 }))).toBeLessThan(t(hill, ability(70, { uphill: 30 })));
  });

  it('暑いと遅くなり、暑さ耐性が高いと影響が小さい', () => {
    const course = trackCourse('t', 't', 10);
    const hot: Weather = { ...calm, tempC: 28, humidity: 80 };
    const t = (w: Weather, a: Ability) =>
      runMassStart({ seed: 'w', course, weather: w, participants: [runner('a', a)], specials: SPECIALS_MAP }).results[0].timeS;
    const a = ability(70, { heatTolerance: 20 });
    const b = ability(70, { heatTolerance: 90 });
    expect(t(hot, a)).toBeGreaterThan(t(calm, a));
    expect(t(hot, a) - t(calm, a)).toBeGreaterThan(t(hot, b) - t(calm, b));
  });
});

describe('レースエンジン（集団）', () => {
  const course = trackCourse('t', 't', 10);
  const field = Array.from({ length: 20 }, (_, i) => runner(`r${i}`, ability(55 + i * 2)));

  it('同じシードなら同じ結果、違うシードなら少し違う結果', () => {
    const a = runMassStart({ seed: 'same', course, weather: calm, participants: field, specials: SPECIALS_MAP });
    const b = runMassStart({ seed: 'same', course, weather: calm, participants: field, specials: SPECIALS_MAP });
    const c = runMassStart({ seed: 'other', course, weather: calm, participants: field, specials: SPECIALS_MAP });
    expect(a.results).toEqual(b.results);
    expect(a.results.map((r) => r.timeS)).not.toEqual(c.results.map((r) => r.timeS));
  });

  it('強い選手ほど上位に来やすい', () => {
    const res = runMassStart({ seed: 'order', course, weather: calm, participants: field, specials: SPECIALS_MAP });
    const top5 = res.results.slice(0, 5).map((r) => Number(r.runnerId.slice(1)));
    const avgTop = top5.reduce((a, b) => a + b, 0) / 5;
    expect(avgTop).toBeGreaterThan(14);
    expect(res.events.some((e) => e.type === 'pass' || e.type === 'follow')).toBe(true);
  });
});

describe('駅伝の1日（中継・繰り上げ・時差スタート）', () => {
  const flat = (km: number, i: number) =>
    buildLegCourse({
      id: `s${i}`,
      label: `${i}区`,
      distanceKm: km,
      elevation: [
        { km: 0, altitude: 0 },
        { km, altitude: 0 },
      ],
      surface: 'road',
      headingDeg: 0,
    });
  const sections = [1, 2, 3].map((no) => ({ no, course: flat(5, no), weather: calm }));
  const team = (id: string, v: number, offset = 0) => ({
    teamId: id,
    ranked: true,
    startOffsetS: offset,
    runners: [1, 2, 3].map((k) => runner(`${id}-${k}`, ability(v), id)),
  });

  it('チームのタイムは区間タイムの合計で、順位がつく', () => {
    const sim = new EkidenDaySim({
      seed: 'e',
      dayId: 'd',
      label: 'test',
      legIndexBase: 0,
      sections,
      teams: [team('A', 85), team('B', 60)],
      kuriage: [],
      specials: SPECIALS_MAP,
    });
    const res = sim.runToEnd();
    expect(res.teams[0].teamId).toBe('A');
    for (const t of res.teams) {
      const sum = res.sections.filter((s) => s.teamId === t.teamId).reduce((a, s) => a + s.timeS, 0);
      expect(t.timeS).toBeCloseTo(sum, 6);
    }
    expect(res.events.filter((e) => e.type === 'relay')).toHaveLength(4);
  });

  it('先頭から大きく遅れると繰り上げスタートになる', () => {
    const sim = new EkidenDaySim({
      seed: 'k',
      dayId: 'd',
      label: 'test',
      legIndexBase: 0,
      sections,
      teams: [team('A', 95), team('Z', 5)],
      kuriage: [{ afterSection: 1, minutesBehindLeader: 1 }],
      specials: SPECIALS_MAP,
    });
    const res = sim.runToEnd();
    const kur = res.events.filter((e) => e.type === 'kuriage');
    expect(kur).toHaveLength(1);
    expect(kur[0].type === 'kuriage' && kur[0].teamId).toBe('Z');
    const z2 = res.sections.find((s) => s.teamId === 'Z' && s.sectionNo === 2)!;
    expect(z2.kuriageStart).toBe(true);
  });

  it('時差スタートのチームは遅れてスタートする', () => {
    const sim = new EkidenDaySim({
      seed: 'g',
      dayId: 'd',
      label: 'test',
      legIndexBase: 0,
      sections,
      teams: [team('A', 70, 0), team('B', 70, 120)],
      kuriage: [],
      specials: SPECIALS_MAP,
    });
    for (let i = 0; i < 60; i++) sim.step();
    const live = sim.live();
    expect(live.find((x) => x.teamId === 'A')!.distM).toBeGreaterThan(100);
    expect(live.find((x) => x.teamId === 'B')!.distM).toBe(0);
  });

  it('監督の指示は回数に上限がある', () => {
    const sim = new EkidenDaySim({
      seed: 'd',
      dayId: 'd',
      label: 'test',
      legIndexBase: 0,
      sections,
      teams: [team('A', 70)],
      kuriage: [],
      specials: SPECIALS_MAP,
    });
    sim.step();
    const ok = [1, 2, 3, 4].map(() => sim.directive('A', 'push'));
    expect(ok).toEqual([true, true, true, false]);
  });
});

describe('自分で走る（操作）', () => {
  const course = trackCourse('t', 't', 5);
  const BAL = BALANCE.control;
  // 自分（me）と、少し強いライバルたち
  const mk = () => [runner('me', ability(70)), ...Array.from({ length: 6 }, (_, i) => runner(`o${i}`, ability(72)))];

  function race(seed: string, plan: (e: RaceEngine) => void) {
    const e = new RaceEngine({ seed, specials: SPECIALS_MAP, emitPassEvents: true, emitFollowEvents: true });
    for (const p of mk()) e.startLeg(p, 0, course, calm, 0, { key: p.runnerId, directives: 0 });
    while (e.active.length > 0 && e.t < 3600) {
      plan(e);
      e.step();
    }
    return e.finished.find((r) => r.p.runnerId === 'me')!;
  }

  it('走っている間だけ状態が見え、気力は根性から決まる', () => {
    const e = new RaceEngine({ seed: 's', specials: SPECIALS_MAP });
    e.startLeg(runner('me', ability(70)), 0, course, calm, 0, { key: 'me' });
    const st = e.controlState('me')!;
    expect(st.energy).toBe(1);
    expect(st.spirit).toBeCloseTo(BAL.spiritBase + BAL.spiritPerGuts * 70, 6);
    expect(st.can.spurt).toBe(false); // 残りが長いうちはスパートできない
    expect(e.controlState('nobody')).toBeNull();
  });

  it('仕掛けると気力を使い、ついていくは前に選手がいないと出せない', () => {
    const e = new RaceEngine({ seed: 's', specials: SPECIALS_MAP });
    e.startLeg(runner('me', ability(70)), 0, course, calm, 0, { key: 'me' });
    const before = e.controlState('me')!.spirit;
    expect(e.command('me', 'attack')).toBe(true);
    expect(e.controlState('me')!.spirit).toBeCloseTo(before - BAL.attackCost, 6);
    expect(e.controlState('me')!.attacking).toBe(true);
    expect(e.command('me', 'attack')).toBe(false); // 効いている間は重ねられない
    expect(e.command('me', 'follow')).toBe(false); // 前に誰もいない
    expect(e.events.some((x) => x.type === 'command' && x.kind === 'attack')).toBe(true);
  });

  it('ペースを抑えるより攻めるほうが前半は速い。仕掛けると速くなる', () => {
    const push = race('p', (e) => {
      if (e.t === 1) e.command('me', 'pacePush');
    });
    const hold = race('p', (e) => {
      if (e.t === 1) e.command('me', 'paceHold');
    });
    expect(push.checkpointT.length).toBe(0);
    expect(push.finishT).not.toBeNull();
    expect(hold.finishT).not.toBeNull();
    // 攻めっぱなしは前半の位置が前（同じ時刻で比べる）
    const at = (plan: (e: RaceEngine) => void) => {
      const e = new RaceEngine({ seed: 'q', specials: SPECIALS_MAP });
      for (const p of mk()) e.startLeg(p, 0, course, calm, 0, { key: p.runnerId, directives: 0 });
      for (let i = 0; i < 300; i++) {
        plan(e);
        e.step();
      }
      return e.active.find((r) => r.p.runnerId === 'me')!.dist;
    };
    expect(at((e) => e.t === 1 && e.command('me', 'pacePush'))).toBeGreaterThan(at((e) => e.t === 1 && e.command('me', 'paceHold')));

    // 気力を使って仕掛けると、何もしないより速い（気力で走る分、余力は減らない）
    const active = race('s', (e) => {
      e.command('me', 'attack');
    });
    const idle = race('s', () => {});
    expect(active.finishT!).toBeLessThan(idle.finishT!);
  });
});

describe('絆リレー', () => {
  const flat = (km: number, i: number) =>
    buildLegCourse({
      id: `s${i}`,
      label: `${i}区`,
      distanceKm: km,
      elevation: [
        { km: 0, altitude: 0 },
        { km, altitude: 0 },
      ],
      surface: 'road',
      headingDeg: 0,
    });
  const sections = [1, 2].map((no) => ({ no, course: flat(5, no), weather: calm }));
  const day = (boost: number) =>
    new EkidenDaySim({
      seed: 'bond',
      dayId: 'd',
      label: 'test',
      legIndexBase: 0,
      sections,
      teams: [
        {
          teamId: 'A',
          ranked: true,
          startOffsetS: 0,
          runners: [runner('a1', ability(70), 'A'), { ...runner('a2', ability(70), 'A'), ...(boost > 0 ? { bondWith: { a1: boost } } : {}) }],
        },
      ],
      kuriage: [],
      specials: SPECIALS_MAP,
    }).runToEnd();

  it('絆の強い仲間からタスキを受けると、その区間が速くなり、実況のイベントが出る', () => {
    const plain = day(0);
    const bond = day(0.02);
    const t = (r: typeof plain) => r.sections.find((s) => s.sectionNo === 2)!.timeS;
    expect(t(bond)).toBeLessThan(t(plain));
    expect(bond.events.some((e) => e.type === 'bondRelay' && e.fromRunnerId === 'a1')).toBe(true);
    expect(plain.events.some((e) => e.type === 'bondRelay')).toBe(false);
  });
});
