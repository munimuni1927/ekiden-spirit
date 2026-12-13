/**
 * 観戦用のビューアとセッション（大会を選ぶ→オーダー→観戦→結果）の流れのテスト。
 */
import { describe, expect, it } from 'vitest';
import { isNotable } from '../src/core/commentary/commentary';
import { raceMenu, RaceSession } from '../src/core/race/session';
import { WORLD } from '../src/data/world';

describe('大会メニュー', () => {
  it('大学の5つの大会がシーズン順に並び、最後にニューイヤー駅伝（OB駅伝用）と世界大会（育成の日本代表用）', () => {
    const m = raceMenu(WORLD);
    expect(m.map((x) => x.choice)).toEqual(['zennihon-kanto-selection', 'izumo', 'hakone-qualifier', 'zennihon', 'hakone', 'newyear', 'world-student', 'world-champs']);
    expect(m.find((x) => x.choice === 'hakone')!.days).toBe(2);
  });
});

describe('出雲駅伝を観戦する', () => {
  const s = new RaceSession({ world: WORLD, choice: 'izumo', season: 2026, seed: 'v' });
  s.prepare();

  it('出場チームと自分のチームのオーダーがある', () => {
    expect(s.teams().length).toBeGreaterThan(15);
    expect(s.myTeamId).not.toBeNull();
    expect(s.myOrder()).toHaveLength(6);
    expect(s.predictedTimes().every((t) => t > 0)).toBe(true);
  });

  it('オーダーを入れ替えられる（区間どうし・補欠と）', () => {
    const before = s.myOrder();
    expect(s.swap(0, 1)).toBe(true);
    expect(s.myOrder()[0]).toBe(before[1]);
    const reserve = s.myReserves()[0];
    expect(s.swap(2, reserve.id)).toBe(true);
    expect(s.myOrder()[2]).toBe(reserve.id);
  });

  it('少しずつ進めると順位表・差・ペースが出て、最後まで行くと結果が出る', () => {
    const v = s.start();
    expect(s.canEditOrder).toBe(false);
    const ev = v.advance(600);
    expect(ev.some((e) => e.type === 'start')).toBe(true);
    const st = v.standings();
    expect(st[0].gapS).toBe(0);
    expect(st.every((r) => r.paceSPerKm === null || (r.paceSPerKm > 150 && r.paceSPerKm < 260))).toBe(true);
    expect(st.some((r) => r.gapS > 0)).toBe(true);
    // 自分のチームに指示を出せる
    expect(v.directive(s.myTeamId!, 'push')).toBe(true);
    expect(v.standings().find((r) => r.teamId === s.myTeamId)!.activeDirective).toBe('push');
    v.skipToEnd();
    expect(v.done).toBe(true);
    expect(s.nextDay()).toBeNull();
    const res = s.ekidenResult()!;
    expect(res.overall.length).toBe(s.teams().length);
    // 入れ替えたオーダーで走っている
    const mine = res.days[0].sections.filter((x) => x.teamId === s.myTeamId).sort((a, b) => a.sectionNo - b.sectionNo);
    expect(mine.map((x) => x.runnerId)).toEqual(s.myOrder());
  });

  it('実況のイベントは絞り込める', () => {
    const ctx = { rankOf: () => 15, myTeamId: 'x', borderRank: 10 };
    expect(isNotable({ t: 0, type: 'pass', legIndex: 0, runnerId: 'a', teamId: 'a', passedRunnerId: 'b', passedTeamId: 'b' }, ctx)).toBe(false);
    expect(isNotable({ t: 0, type: 'pass', legIndex: 0, runnerId: 'a', teamId: 'x', passedRunnerId: 'b', passedTeamId: 'b' }, ctx)).toBe(true);
    expect(isNotable({ t: 0, type: 'brake', legIndex: 0, runnerId: 'a', teamId: 'a', atM: 1 }, ctx)).toBe(true);
  });
});

describe('箱根駅伝は往路→復路の2日', () => {
  it('往路のあとに復路のビューアが出て、復路は時差スタート', () => {
    const s = new RaceSession({ world: WORLD, choice: 'hakone', season: 2026, seed: 'h2' });
    s.prepare();
    expect(s.edition).toBe(103);
    const d1 = s.start();
    expect(d1.dayLabel).toBe('往路');
    d1.skipToEnd();
    expect(s.dayResults()).toHaveLength(1);
    const d2 = s.nextDay()!;
    expect(d2.dayLabel).toBe('復路');
    expect(d2.borderRank).toBe(10);
    d2.advance(30);
    // 2日目の差は総合（往路の差を含む）で出る
    expect(d2.standings().some((r) => r.gapS > 30)).toBe(true);
    d2.skipToEnd();
    expect(s.nextDay()).toBeNull();
    expect(s.ekidenResult()!.nextSeeds).toHaveLength(10);
  });
});

describe('予選会・選考会を観戦する', () => {
  it('箱根予選会：途中で通過順位の速報が出て、最後に通過校が決まる', () => {
    const s = new RaceSession({ world: WORLD, choice: 'hakone-qualifier', season: 2026, seed: 'q' });
    s.prepare();
    const v = s.start();
    expect(v.kind).toBe('qualifier');
    expect(v.board()).toBeNull();
    let splits = 0;
    while (!v.done) splits += v.advance(300).filter((e) => e.type === 'split').length;
    expect(splits).toBe(4);
    // 速報に各地点のチーム合計タイムが入る（速い順）
    const ls = (v as unknown as { sim: { liveSplits: { totals: number[] }[] } }).sim.liveSplits;
    expect(ls[0].totals.length).toBeGreaterThan(10);
    expect(ls[0].totals[1]).toBeGreaterThanOrEqual(ls[0].totals[0]);
    const b = v.board()!;
    expect(b.borderRank).toBe(10);
    expect(s.qualifierResult()!.teams.filter((t) => t.passed)).toHaveLength(10);
  });

  it('関東地区選考会：組ごとに進み、組が終わるたびにチーム順位が出る', () => {
    const s = new RaceSession({ world: WORLD, choice: 'zennihon-kanto-selection', season: 2026, seed: 'k' });
    s.prepare();
    const v = s.start();
    expect(v.kind).toBe('heats');
    expect(v.dayLabel).toBe('1組');
    while (v.board() === null) v.advance(600);
    expect(v.dayLabel).toBe('2組');
    expect(v.board()!.label).toMatch(/1組/);
    v.skipToEnd();
    expect(s.qualifierResult()!.teams.filter((t) => t.passed)).toHaveLength(7);
  });
});

describe('自分の番へ（runsLater）', () => {
  it('駅伝：あとの区間の選手は走り始めるまで true、走り始めたら false。1区の選手ははじめから false', () => {
    const s = new RaceSession({ world: WORLD, choice: 'izumo', season: 2026, seed: 'me' });
    s.prepare();
    const order = s.myOrder();
    const v = s.start();
    v.advance(0);
    expect(v.runsLater(order[0])).toBe(false);
    expect(v.runsLater(order[2])).toBe(true);
    let n = 0;
    while (!v.done && !v.controlState(order[2]) && n++ < 100000) v.advance(1);
    expect(v.controlState(order[2])).not.toBeNull();
    expect(v.runsLater(order[2])).toBe(false);
    expect(v.runsLater('nobody')).toBe(false);
  });

  it('予選会（一斉スタート）は false', () => {
    const s = new RaceSession({ world: WORLD, choice: 'hakone-qualifier', season: 2026, seed: 'me' });
    s.prepare();
    const v = s.start();
    expect(v.runsLater(s.myOrder()[0] ?? 'x')).toBe(false);
  });
});
