import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/core/balance';
import { ManagerGame } from '../src/core/manager/game';
import type { ManagerState } from '../src/core/types/manager';
import { MEETS } from '../src/data/index';
import { WORLD } from '../src/data/world';

const DATA = { world: WORLD, meets: MEETS };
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
});
