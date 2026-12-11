import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/core/balance';
import { ManagerGame } from '../src/core/manager/game';
import type { ManagerState } from '../src/core/types/manager';
import { MANAGER_DATA } from '../src/data/manager';

const DATA = MANAGER_DATA;
const newGame = (seed = 'm1', years: number | null = 10) => ManagerGame.create(DATA, { universityId: 'kikyo', startYear: 2027, seed, years });

describe('監督モード', () => {
  it('はじめは部員がそろい、強い順に A・B・C に分かれる', () => {
    const g = newGame();
    expect(g.state.members).toHaveLength(BALANCE.manager.rosterSize);
    const groups = g.groups();
    expect(groups.map((x) => x.count)).toEqual([BALANCE.manager.groupA, BALANCE.manager.groupB, BALANCE.manager.rosterSize - BALANCE.manager.groupA - BALANCE.manager.groupB]);
  });

  it('練習すると能力が伸び、休むと体力が戻る', () => {
    const g = newGame();
    const before = g.state.members.reduce((s, m) => s + m.runner.ability.speed + m.runner.ability.stamina, 0);
    for (const x of ['A', 'B', 'C'] as const) g.setPlan(x, 'interval');
    for (let i = 0; i < 4; i++) g.advance();
    const after = g.state.members.reduce((s, m) => s + m.runner.ability.speed + m.runner.ability.stamina, 0);
    expect(after).toBeGreaterThan(before);
    const tired = g.groups()[0].stamina;
    for (const x of ['A', 'B', 'C'] as const) g.setPlan(x, 'rest');
    g.advance();
    expect(g.groups()[0].stamina).toBeGreaterThan(tired);
  });

  it('1年を通すと大会の結果が残り、春に卒業と入学がある。同じシードで同じ結果、セーブから続けられる', { timeout: 120_000 }, () => {
    const run = (g: ManagerGame, turns: number) => {
      for (let i = 0; i < turns; i++) g.advance();
    };
    const a = newGame('year');
    run(a, 12);
    const saved = JSON.parse(JSON.stringify(a.state)) as ManagerState;
    run(a, 12);
    const b = ManagerGame.load(DATA, saved);
    run(b, 12);
    expect(b.state).toEqual(a.state);
    expect(a.state.results.length).toBeGreaterThanOrEqual(4);
    expect(a.date.year).toBe(2);
    expect(a.state.members.every((m) => m.runner.grade <= 4)).toBe(true);
    expect(a.state.members.filter((m) => m.runner.grade === 1)).toHaveLength(BALANCE.manager.freshmenPerYear);
  });

  it('決めた年数で終わる', () => {
    const g = newGame('end', 1);
    for (let i = 0; i < 30 && !g.state.finished; i++) g.advance();
    expect(g.state.finished).toBe(true);
    expect(g.state.turn).toBe(BALANCE.success.turnsPerYear);
  });

  it('夏合宿・スカウト・年度のふり返り：予算を使い、勧誘した選手の一部が春に入部し、目標の判定が残る', { timeout: 120_000 }, () => {
    const g = newGame('scout');
    expect(g.state.goal.text.length).toBeGreaterThan(0);
    const budget0 = g.state.budget;
    while (!g.campOpen) g.advance();
    const camp = g.campOptions()[0];
    g.chooseCamp(camp.def.id);
    expect(g.state.budget).toBe(budget0 - BALANCE.manager.campCost);
    expect(g.campOpen).toBe(false);
    while (!g.scoutOpen) g.advance();
    const list = g.scoutList();
    expect(list).toHaveLength(BALANCE.manager.scoutCandidates);
    const before = g.state.budget;
    for (const c of list.slice(0, 6)) expect(g.toggleScout(c.id)).toBe(true);
    expect(g.state.budget).toBe(before - 6 * BALANCE.manager.scoutCost);
    while (g.date.year === 1) g.advance();
    const review = g.state.pendingReview!;
    expect(review.year).toBe(1);
    expect(typeof review.goal.achieved).toBe('boolean');
    const scouted = review.freshmen.filter((x) => x.stars !== null).length;
    expect(scouted).toBe(g.state.reviews[0].freshmen.filter((x) => x.stars !== null).length);
    expect(review.freshmen).toHaveLength(Math.max(BALANCE.manager.freshmenPerYear, scouted));
    expect(g.state.scouts).toHaveLength(0);
    g.closeReview();
    expect(g.state.pendingReview).toBeNull();
  });

  it('声かけ・相談・信頼：1ターン2人まで、信頼で指示の回数が決まり、レースの指示もその数で止まる', { timeout: 120_000 }, () => {
    const g = newGame('talk');
    const M = BALANCE.manager;
    const [a, b, c] = g.state.members;
    const t0 = a.trust;
    g.talk(a.runner.id, 'listen');
    expect(a.trust).toBe(t0 + M.talkListenTrust);
    expect(g.canTalk(a.runner.id)).toBe(false);
    g.talk(b.runner.id, 'cheer');
    expect(g.talksLeft).toBe(0);
    expect(g.canTalk(c.runner.id)).toBe(false);
    // 信頼と指示の数
    a.trust = 10;
    b.trust = 50;
    c.trust = 90;
    expect([g.directivesFor(a.runner.id), g.directivesFor(b.runner.id), g.directivesFor(c.runner.id)]).toEqual([1, 2, BALANCE.sim.directivesPerSection]);
    expect(g.directivesFor('someone-else')).toBeNull();
    // 相談：何ターンか進めると出て、答えると消える
    let seen = 0;
    for (let i = 0; i < 30; i++) {
      g.advance();
      const k = g.consult;
      if (k) {
        expect(k.text).toContain(k.member.runner.name);
        g.answerConsult(0);
        expect(g.consult).toBeNull();
        seen++;
      }
    }
    expect(seen).toBeGreaterThan(0);
    // 信頼は少しずつ下がるが下限より下がらない
    expect(Math.min(...g.state.members.map((m) => m.trust))).toBeGreaterThanOrEqual(M.trustFloor - 10);
  });

  it('駅伝の観戦で、信頼の低い選手には指示が1回しか出せない', { timeout: 120_000 }, () => {
    const g = newGame('dir');
    // 自チームが出る最初の駅伝まで進める
    let r = null as ReturnType<typeof g.prepareRace>;
    while (g.date.year <= 2) {
      if (g.raceChoice() && !g.raceDone) {
        const p = g.prepareRace();
        if (p && p.info.participation === 'team' && p.session.ekidenData) {
          r = p;
          break;
        }
      }
      g.advance();
    }
    expect(r).not.toBeNull();
    if (!r) return;
    for (const m of g.state.members) m.trust = 10;
    const v = r.session.start() as unknown as { kind: string; advance(s: number): unknown; directive(t: string, k: string): boolean; standings(): { teamId: string; directivesLeft: number; directivesMax: number }[] };
    expect(v.kind).toBe('ekiden');
    v.advance(60);
    const me = r.info.myTeamId!;
    const row = v.standings().find((x) => x.teamId === me)!;
    expect(row.directivesMax).toBe(1);
    expect(v.directive(me, 'push')).toBe(true);
    expect(v.directive(me, 'push')).toBe(false);
  });

  it('記録会：同じターンにグループごとに別の記録会に出せ、同じグループは2回出せない', () => {
    const g = newGame('meet2');
    while (g.meetOptions().length < 2 && g.state.turn < 24) g.advance();
    const opts = g.meetOptions();
    expect(opts.length).toBeGreaterThanOrEqual(2);
    const a = g.runMeet(opts[0].key, 'A');
    const b = g.runMeet(opts[1].key, 'B');
    expect(a.length).toBeGreaterThan(0);
    expect(b.length).toBeGreaterThan(0);
    expect(g.meetsDone()).toEqual({ A: opts[0].key, B: opts[1].key });
    expect(g.meetGroupsOpen()).toEqual(['C']);
    expect(() => g.runMeet(opts[0].key, 'A')).toThrow();
    expect(g.meetLabel(opts[0].key)).toBe(opts[0].label);
    // 記録会に出たグループは練習しない（能力が変わらない）
    const aIds = new Set(a.map((r) => r.runnerId));
    const before = g.state.members.filter((m) => aIds.has(m.runner.id)).map((m) => m.runner.ability.speed);
    g.advance();
    expect(g.state.members.filter((m) => aIds.has(m.runner.id)).map((m) => m.runner.ability.speed)).toEqual(before);
    expect(g.meetsDone()).toEqual({});
  });

  it('大会：グループを選んで登録でき、大会のあとは走らなかった部員だけ記録会に出せる', { timeout: 120_000 }, () => {
    // 強い大学で出雲（記録会と同じ週）まで進める
    const g = ManagerGame.create(DATA, { universityId: 'soukyu', startYear: 2027, seed: 'grp', years: 10 });
    while (g.raceChoice() !== 'izumo') {
      if (g.raceChoice()) g.finishRace();
      g.advance();
    }
    const choice = g.raceChoice()!;
    expect(g.meetOptions()).toHaveLength(0); // 大会の前は出せない
    const slots = g.entrySpec(choice).slots;
    const fromB = g.autoEntry(choice, ['B']);
    expect(fromB).toHaveLength(slots);
    const groupOf = (id: string) => g.state.members.find((m) => m.runner.id === id)!.group;
    const bCount = g.state.members.filter((m) => m.group === 'B' && !m.runner.injury).length;
    expect(fromB.filter((id) => groupOf(id) === 'B')).toHaveLength(Math.min(bCount, slots));
    g.prepareRace(fromB);
    g.finishRace();
    const ran = new Set(g.state.raceRan);
    expect(ran.size).toBeGreaterThan(0);
    const opts = g.meetOptions();
    expect(opts.length).toBeGreaterThan(0);
    const rows = g.meetGroupsOpen().flatMap((grp) => g.runMeet(opts[0].key, grp));
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.some((r) => ran.has(r.runnerId))).toBe(false);
  });
});
