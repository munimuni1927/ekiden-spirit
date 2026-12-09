/**
 * 育成モード（サクセス）のテスト：練習・イベント・記録会・合宿・能力アップ・セーブ・4年間の通しプレイ。
 */
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/core/balance';
import { overallOf } from '../src/core/runner/ability';
import { formatTurnDate, TOTAL_TURNS, turnDate } from '../src/core/success/calendar';
import { abilityForTime, heatForPb } from '../src/core/success/meet';
import { SuccessGame } from '../src/core/success/game';
import { runSelection } from '../src/core/success/selection';
import type { SuccessState } from '../src/core/types/success';
import { SUCCESS_DATA } from '../src/data/success';
import { autoPlay } from './helpers/autoplay';

const newGame = (seed = 't1', universityId = 'kikyo') => SuccessGame.create(SUCCESS_DATA, { universityId, startYear: 2027, seed });

function clearEvents(g: SuccessGame) {
  for (let ev = g.nextEvent(); ev; ev = g.nextEvent()) g.resolveEvent(ev.def.choices ? 0 : undefined);
}

describe('暦', () => {
  it('1ターン＝半月で4年＝96ターン、4月前半から始まる', () => {
    expect(TOTAL_TURNS).toBe(96);
    expect(formatTurnDate(turnDate(0, 2027))).toBe('1年目 4月前半');
    expect(turnDate(19, 2027)).toMatchObject({ month: 1, half: 1, season: 2027 });
    expect(turnDate(24, 2027)).toMatchObject({ year: 2, month: 4, season: 2028 });
  });
});

describe('はじめる', () => {
  it('入学時：1年生、体力満タン、部員19人、最初のイベント（入学）が待っている', () => {
    const g = newGame();
    expect(g.state.player.grade).toBe(1);
    expect(g.state.stamina).toBe(100);
    expect(g.state.teammates).toHaveLength(19);
    expect(g.nextEvent()?.def.id).toBe('enter');
    expect(g.state.player.pb.half).toBeUndefined();
  });

  it('イベントの選択肢で経験点が入り、イベントが残っている間は練習できない', () => {
    const g = newGame();
    expect(g.trainingBlocked('jog')).toMatch(/イベント/);
    const before = g.state.exp.mental;
    const out = g.resolveEvent(0);
    expect(g.state.exp.mental).toBe(before + 15);
    expect(out.changes.some((c) => c.text.includes('精神点'))).toBe(true);
    clearEvents(g);
    expect(g.trainingBlocked('jog')).toBeNull();
  });
});

describe('練習', () => {
  it('予想どおり経験点が入り、体力が減る。休養で体力が戻る', () => {
    const g = newGame();
    clearEvents(g);
    const pv = g.previewTraining('interval');
    const exp0 = { ...g.state.exp };
    const out = g.train('interval');
    if (out.injuredTurns === 0) expect(g.state.exp.speed).toBe(exp0.speed + pv.exp.speed);
    expect(g.state.stamina).toBe(100 + pv.staminaDelta);
    expect(g.acted).toBe(true);
    expect(() => g.train('jog')).toThrow();
    clearEvents(g);
    g.advance();
    clearEvents(g);
    const s = g.state.stamina;
    g.train('rest');
    expect(g.state.stamina).toBe(Math.min(100, s + 50));
  });

  it('体力が少ないほど怪我の確率が上がる。仲間がいると経験点が増える', () => {
    const g = newGame();
    clearEvents(g);
    const full = g.previewTraining('interval').injuryPct;
    g.state.stamina = 10;
    expect(g.previewTraining('interval').injuryPct).toBeGreaterThan(full * 2);
    g.state.lineup = { pace: ['rival'] };
    const withFriend = g.previewTraining('pace').exp.speed;
    g.state.lineup = {};
    expect(withFriend).toBeGreaterThan(g.previewTraining('pace').exp.speed);
  });

  it('怪我をしていると休養しかできず、記録会にも出られない', () => {
    const g = newGame();
    clearEvents(g);
    g.state.player.injury = { weeksLeft: 2, severity: 'light' };
    expect(g.trainingBlocked('interval')).toMatch(/怪我/);
    expect(g.trainingBlocked('rest')).toBeNull();
  });

  it('同じ練習を続けると練習レベルが上がる', () => {
    const g = newGame();
    expect(g.trainingLevel('jog')).toBe(1);
    g.state.trainingCount.jog = BALANCE.success.trainingLevelEvery;
    expect(g.trainingLevel('jog')).toBe(2);
  });
});

describe('能力アップ・特殊能力', () => {
  it('経験点を使って能力を上げる。高い能力ほど費用が高い', () => {
    const g = newGame();
    g.state.exp = { speed: 1000, endurance: 1000, technique: 1000, mental: 1000 };
    const low = g.abilityCost('speed').speed;
    const v = g.state.player.ability.speed;
    expect(g.raiseAbility('speed', 10)).toBe(10);
    expect(g.state.player.ability.speed).toBe(v + 10);
    expect(g.abilityCost('speed').speed).toBeGreaterThan(low);
  });

  it('コツがあると特殊能力が安く取れる', () => {
    const g = newGame();
    const full = g.specialOptions().find((o) => o.def.id === 'last_spurt')!;
    g.state.hints.push('last_spurt');
    const cheap = g.specialOptions().find((o) => o.def.id === 'last_spurt')!;
    expect(cheap.cost.technique).toBeLessThan(full.cost.technique);
    g.state.exp = { speed: 0, endurance: 0, technique: 500, mental: 500 };
    expect(g.learnSpecial('last_spurt')).toBe(true);
    expect(g.state.player.specials).toContain('last_spurt');
    expect(g.state.hints).not.toContain('last_spurt');
  });
});

describe('記録会', () => {
  it('組の目安タイムに合う能力が作れ、持ちタイムで組が決まる', () => {
    const a = abilityForTime(5, 830);
    expect(a).toBeGreaterThan(40);
    expect(a).toBeLessThan(100);
    const heats = [
      { event: 'm5000' as const, label: 'A', targetTimeS: 818, fieldSize: 30, minPbS: 830 },
      { event: 'm5000' as const, label: 'B', targetTimeS: 860, fieldSize: 30 },
    ];
    expect(heatForPb(heats, 825)).toBe(0);
    expect(heatForPb(heats, 900)).toBe(1);
    expect(heatForPb(heats, undefined)).toBe(1);
  });

  it('4月後半の記録会に出ると、天気予報と相性が見られ、結果で持ちタイムが更新される', () => {
    const g = newGame('meet');
    while (g.date.turnInYear < 1) {
      clearEvents(g);
      g.train('jog');
      clearEvents(g);
      g.advance();
    }
    clearEvents(g);
    const opts = g.meetOptions();
    expect(opts.length).toBeGreaterThan(0);
    const o = opts.find((x) => x.canEnter && x.event === 'm5000')!;
    expect(o.forecast.tempC).toBeTypeOf('number');
    expect(o.compat.score).toBeGreaterThanOrEqual(-3);
    const { result } = g.enterMeet(o.key);
    expect(result.rows.length).toBeGreaterThan(10);
    expect(g.state.records).toHaveLength(1);
    if (result.newPb) expect(g.state.player.pb.m5000).toBeCloseTo(result.player.timeS, 1);
  });
});

describe('夏合宿', () => {
  it('8月は合宿地を選ぶまで練習できず、合宿中は経験点が増える', () => {
    const g = newGame('camp');
    g.state.turn = 8; // 1年目 8月前半
    g.state.pendingEvents = [];
    g.state.flags = {};
    expect(g.needsCampChoice).toBe(true);
    expect(g.trainingBlocked('long')).toMatch(/合宿/);
    const before = g.previewTraining('long').exp.endurance;
    g.chooseCamp('highland');
    expect(g.previewTraining('long').exp.endurance).toBeGreaterThan(before);
    expect(g.meetOptions()).toHaveLength(0);
  });
});

describe('部内選考', () => {
  it('予想タイム順に並び、怪我人は外れる', () => {
    const g = newGame();
    const members = g.members();
    members[1] = { ...members[1], injury: { weeksLeft: 3, severity: 'heavy' } };
    const rows = runSelection(members, 21, 10, 50);
    expect(rows.filter((r) => r.selected)).toHaveLength(10);
    expect(rows.find((r) => r.runnerId === members[1].id)!.selected).toBe(false);
    for (let i = 1; i < rows.length; i++) if (!rows[i].injured && !rows[i - 1].injured) expect(rows[i].scoreS).toBeGreaterThanOrEqual(rows[i - 1].scoreS);
  });
});

describe('セーブ', () => {
  it('状態は JSON にでき、読み直しても同じように続く', () => {
    const a = newGame('save');
    clearEvents(a);
    a.train('pace');
    clearEvents(a);
    a.advance();
    const json = JSON.parse(JSON.stringify(a.state)) as SuccessState;
    const b = SuccessGame.load(SUCCESS_DATA, json);
    for (const g of [a, b]) {
      clearEvents(g);
      g.train('interval');
      clearEvents(g);
      g.advance();
    }
    expect(JSON.stringify(b.state)).toBe(JSON.stringify(a.state));
  });
});

describe('4年間の通しプレイ', () => {
  it('最後まで遊べて、大会に出て、能力が伸び、選手カードが作れる', () => {
    const { game, summary } = autoPlay('kikyo', 'full');
    expect(game.state.finished).toBe(true);
    expect(game.state.player.grade).toBe(4);
    expect(summary.races).toBeGreaterThan(0);
    expect(summary.meets).toBeGreaterThan(0);
    // 方針どおりに遊べば総合力は大きく伸びるが、全部 S にはならない
    expect(summary.overall).toBeGreaterThan(summary.startOverall + 15);
    expect(summary.overall).toBeLessThan(95);
    const card = game.makeObCard('2030-03-31T00:00:00.000Z');
    expect(card.runner.isPlayer).toBe(false);
    expect(card.overallScore).toBe(game.finalScore());
    expect(overallOf(card.runner.ability)).toBe(summary.overall);
    // 毎年、部員が入れ替わっている（卒業と新入生）
    expect(game.state.teammates.every((r) => r.grade >= 1 && r.grade <= 4)).toBe(true);
  });
});
