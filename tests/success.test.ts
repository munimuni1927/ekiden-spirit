/**
 * 育成モード（サクセス）のテスト：練習・イベント・記録会・合宿・能力アップ・セーブ・4年間の通しプレイ。
 */
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/core/balance';
import { overallOf } from '../src/core/runner/ability';
import { formatTurnDate, TOTAL_TURNS, turnDate } from '../src/core/success/calendar';
import { abilityForTime, heatForPb } from '../src/core/success/meet';
import { rollProfile, SuccessGame } from '../src/core/success/game';
import { runSelection } from '../src/core/success/selection';
import { Rng } from '../src/core/rng';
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
    // 経歴で特殊能力を持たない選手で確かめる
    const g = SuccessGame.create(SUCCESS_DATA, { universityId: 'kikyo', startYear: 2027, seed: 't1', background: 'prefecture' });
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

describe('選考レース・大抜擢', () => {
  it('定員どおり選ばれ、同じシードで同じ結果。下剋上・大抜擢がときどき起きる', () => {
    const members = newGame().members();
    let upsets = 0;
    for (let i = 0; i < 40; i++) {
      const a = runSelection(members, 21, 10, 50, Rng.fromSeed('sel' + i));
      const b = runSelection(members, 21, 10, 50, Rng.fromSeed('sel' + i));
      expect(a).toEqual(b);
      expect(a.filter((r) => r.selected)).toHaveLength(10);
      for (const r of a) {
        if (r.tag === 'gekokujo' || r.tag === 'bakuteki') expect(r.selected).toBe(true);
        if (r.tag === 'out') expect(r.selected).toBe(false);
      }
      if (a.some((r) => r.tag === 'gekokujo' || r.tag === 'bakuteki')) upsets++;
    }
    expect(upsets).toBeGreaterThan(10);
    expect(upsets).toBeLessThan(40);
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

describe('経歴と伸び方', () => {
  it('経歴で入学時の強さが変わる（元インターハイ王者 ＞ 無名）。同じシードなら同じ経歴', () => {
    const champ = SuccessGame.create(SUCCESS_DATA, { universityId: 'kikyo', startYear: 2027, seed: 'bg', background: 'ihChamp' });
    const unknown = SuccessGame.create(SUCCESS_DATA, { universityId: 'kikyo', startYear: 2027, seed: 'bg', background: 'unknown' });
    expect(overallOf(champ.state.player.ability)).toBeGreaterThan(overallOf(unknown.state.player.ability));
    expect(champ.state.background).toBe('ihChamp');
    expect(rollProfile('same')).toEqual(rollProfile('same'));
    expect(newGame('x').state.background).toBe(newGame('x').state.background);
  });

  it('早熟は1年目の練習の伸びが大きく、晩成は4年目の伸びが大きい', () => {
    const early = SuccessGame.create(SUCCESS_DATA, { universityId: 'kikyo', startYear: 2027, seed: 'gr', background: 'prefecture', growth: 'early' });
    const late = SuccessGame.create(SUCCESS_DATA, { universityId: 'kikyo', startYear: 2027, seed: 'gr', background: 'prefecture', growth: 'late' });
    expect(early.growthMul).toBeGreaterThan(late.growthMul);
    early.state.player.grade = 4;
    late.state.player.grade = 4;
    expect(late.growthMul).toBeGreaterThan(early.growthMul);
  });

  it('チームメイトにも伸び方がつき、経歴・伸び方を条件にしたイベントが起きる', () => {
    const g = SuccessGame.create(SUCCESS_DATA, { universityId: 'kikyo', startYear: 2027, seed: 'ev', background: 'unknown' });
    expect(g.state.teammates.every((r) => r.growth !== undefined)).toBe(true);
    const seen = new Set<string>();
    for (let i = 0; i < 4; i++) {
      for (let ev = g.nextEvent(); ev; ev = g.nextEvent()) {
        seen.add(ev.def.id);
        g.resolveEvent(ev.def.choices ? 0 : undefined);
      }
      g.train('rest');
      clearEvents(g);
      g.advance();
    }
    expect(seen.has('bg_unknown')).toBe(true);
    expect(seen.has('bg_ihchamp')).toBe(false);
  });
});

describe('練習のコンボ', () => {
  it('前のターンの練習との組み合わせでコンボのチャンスが出て、発動すると経験点が増える', () => {
    let fired = 0;
    for (const seed of ['c1', 'c2', 'c3', 'c4', 'c5', 'c6']) {
      const g = newGame(seed);
      clearEvents(g);
      expect(g.previewTraining('interval').combo).toBeUndefined();
      g.train('pace');
      clearEvents(g);
      g.advance();
      clearEvents(g);
      const pv = g.previewTraining('interval');
      expect(pv.combo?.id).toBe('speedEndurance');
      const out = g.train('interval');
      if (out.combo) {
        fired++;
        if (out.injuredTurns === 0) expect(out.exp.speed).toBe(Math.round(pv.exp.speed * out.combo.mul));
      }
    }
    // 発動は確率（comboChance）なので、6回なら1回以上は起きる
    expect(fired).toBeGreaterThan(0);
    expect(fired).toBeLessThan(6 + 1);
  });
});

describe('記録会のチームメイト', () => {
  it('同じ組になるチームメイトが一緒に出ることがあり、結果の表にも載る', () => {
    let withMates = 0;
    for (const seed of ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8']) {
      const g = newGame(seed);
      while (g.date.turnInYear < 1) {
        clearEvents(g);
        g.train('jog');
        clearEvents(g);
        g.advance();
      }
      clearEvents(g);
      const o = g.meetOptions().find((x) => x.canEnter && x.mates.length > 0);
      if (!o) continue;
      withMates++;
      expect(o.mates.length).toBeLessThanOrEqual(BALANCE.success.meetMatesMax);
      const { result } = g.enterMeet(o.key);
      for (const m of o.mates) expect(result.rows.some((r) => r.runnerId === m.id)).toBe(true);
    }
    expect(withMates).toBeGreaterThan(0);
  });
});

describe('日本記録・学生記録', () => {
  it('記録のデータがあり、速い順に並ぶ', () => {
    const g = newGame();
    const r = g.recordsFor('m5000');
    expect(r.map((x) => x.def.id)).toEqual(['student', 'nr']);
    expect(r[0].timeS).toBeLessThan(r[1].timeS);
    expect(r.every((x) => !x.mine)).toBe(true);
  });

  it('記録を破ると印・経験点がつき、それが新しい記録になる。ふつうの選手では破れない', () => {
    let broke = false;
    for (let i = 0; i < 12 && !broke; i++) {
      const g = newGame(`rec${i}`);
      while (g.date.turnInYear < 1) {
        clearEvents(g);
        g.train('rest');
        clearEvents(g);
        g.advance();
      }
      clearEvents(g);
      Object.assign(g.state.player.ability, { speed: 100, stamina: 100, guts: 100, stability: 100, judgment: 100 });
      g.state.player.condition = 2;
      g.state.player.pb = {};
      const o = g.meetOptions().find((x) => x.event === 'm5000' && x.canEnter);
      if (!o) continue;
      const before = { ...g.state.exp };
      const { result, marks } = g.enterMeet(o.key);
      if (!marks.includes('日本新')) continue;
      broke = true;
      expect(g.state.exp.speed).toBeGreaterThan(before.speed + BALANCE.success.recordExpNational - 1);
      const nr = g.recordsFor('m5000').find((x) => x.def.id === 'nr')!;
      expect(nr.mine).toBe(true);
      expect(nr.timeS).toBe(result.player.timeS);
      expect(g.state.achievements).toContain('5000m 日本新');
    }
    expect(broke).toBe(true);

    // 入学したての選手では破れない
    const g = newGame('rec-normal');
    while (g.date.turnInYear < 1) {
      clearEvents(g);
      g.train('rest');
      clearEvents(g);
      g.advance();
    }
    clearEvents(g);
    const o = g.meetOptions().find((x) => x.canEnter)!;
    expect(g.enterMeet(o.key).marks.some((m) => m.endsWith('新'))).toBe(false);
  });

  it('能力は上のほうほど上げにくい（強くなりすぎない）', () => {
    const g = newGame();
    const costAt = (v: number) => {
      g.state.player.ability.speed = v;
      return g.abilityCost('speed').speed;
    };
    expect(costAt(90)).toBeGreaterThan(costAt(70) * 5);
  });
});

describe('仲間と走る（絆リレー）', () => {
  it('走る仲間は同じ学年の部員と結びつき、名前が仲間の名前になる。マネージャーと監督は走らない', () => {
    const g = newGame('bond');
    for (const c of g.state.companions) {
      const def = g.companionDef(c.charId)!;
      if (def.notRunner || def.noTraining || def.grade === 0) {
        expect(c.runnerId).toBeUndefined();
        continue;
      }
      const r = g.state.teammates.find((x) => x.id === c.runnerId)!;
      expect(r.name).toBe(def.name);
      expect(r.grade).toBe(def.grade);
      expect(g.companionOfRunner(r.id)).toBe(c.charId);
    }
    // 同じシードなら同じ結びつき
    expect(newGame('bond').state.companions.map((c) => c.runnerId)).toEqual(g.state.companions.map((c) => c.runnerId));
  });

  it('絆が育つと、大会の選手に絆リレーの力が付く（セーブには残さない）', () => {
    const g = newGame('bond2');
    expect(g.bondLinks().size).toBe(0);
    const c = g.state.companions.find((x) => x.runnerId)!;
    c.bond = 85;
    expect(g.bondLinks().get(c.runnerId!)).toBeCloseTo(3 * BALANCE.control.bondBoostPerStage, 9);
    expect(g.state.player.bondWith).toBeUndefined();
    expect(g.state.teammates.every((r) => r.bondWith === undefined)).toBe(true);
  });
});
