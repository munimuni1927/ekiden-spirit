/** 世界大会（日本代表）：データ・レース・育成モードでの代表選考 */
import { describe, expect, it } from 'vitest';
import { RaceSession } from '../src/core/race/session';
import { TOTAL_TURNS } from '../src/core/success/calendar';
import { SuccessGame } from '../src/core/success/game';
import { SUCCESS_DATA } from '../src/data/success';
import { WORLD } from '../src/data/world';

const student = WORLD.worldStudent!;
const champs = WORLD.worldChamps!;

/** 好きなターン・持ちタイムから始める（イベントは消しておく） */
function gameAt(turn: number, grade: 1 | 2 | 3 | 4, pb: { m5000?: number; m10000?: number; half?: number }, seed = 'w1'): SuccessGame {
  const g0 = SuccessGame.create(SUCCESS_DATA, { universityId: 'kikyo', startYear: 2027, seed });
  const st = structuredClone(g0.state);
  st.turn = turn;
  st.player.grade = grade;
  st.player.pb = pb;
  st.records = [];
  st.pendingEvents = [];
  st.flags = {};
  return SuccessGame.load(SUCCESS_DATA, st);
}

function step(g: SuccessGame) {
  g.state.pendingEvents = [];
  return g.advance();
}

describe('世界大会のデータ', () => {
  it('国の ID が重ならず、日本は別に持つ', () => {
    for (const d of [student, champs]) {
      const ids = d.countries.map((c) => c.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids).not.toContain(d.japan.id);
      for (const c of d.countries) expect(d.namePools[c.names]).toBeDefined();
      expect(d.selection.criteria.length).toBeGreaterThan(0);
    }
  });
});

describe('世界大会のレース', () => {
  it('世界学生大会：国ごとに走り、優勝タイムが実際の ±6% 以内、同じシードで同じ結果', () => {
    const run = (seed: string) => {
      const s = new RaceSession({ world: WORLD, choice: 'world-student', season: 2027, seed });
      s.prepare();
      expect(s.teams().length).toBe(student.countries.length + 1);
      s.start().skipToEnd();
      return s.qualifierResult()!;
    };
    const a = run('x1');
    const b = run('x1');
    expect(a.individuals.map((r) => r.runnerId)).toEqual(b.individuals.map((r) => r.runnerId));
    const ref = student.reference[0].individualWinnerS!;
    expect(Math.abs(a.individuals[0].timeS / ref - 1)).toBeLessThan(0.06);
    // 3人そろった国は団体の順位がつく
    expect(a.teams.find((t) => t.teamId === student.japan.id)!.rank).not.toBeNull();
  });
});

describe('育成モードの代表選考', () => {
  const decideTurn = 2 * 24 + (student.selection.decideTurnInYear ?? 0);
  const raceTurn = 2 * 24 + ((student.dateRule.month - 4) * 2 + (student.dateRule.half ?? 0));

  it('基準を満たした3年生は代表に選ばれ、夏に世界学生大会を走る', () => {
    const g = gameAt(decideTurn - 1, 3, { half: 3600 });
    const r = step(g);
    expect(r.changes.some((c) => c.text.includes('日本代表に選ばれた'))).toBe(true);
    expect(g.worldStatus().find((w) => w.choice === 'world-student')!.state).toBe('selected');
    while (g.state.turn < raceTurn) step(g);
    expect(g.teamRaceChoice()).toBe('world-student');
    const prep = g.prepareTeamRace()!;
    expect(prep.info.participation).toBe('team');
    expect(prep.info.selection.length).toBe(student.format.maxStartersPerTeam);
    const out = g.finishTeamRace();
    expect(out.record?.raceId).toBe('world-student');
    expect(out.record?.detail).toBe('ハーフ');
  });

  it('基準を満たさなければ選ばれず、その週に大会はない', () => {
    const g = gameAt(decideTurn - 1, 3, { half: 4000, m10000: 1900 });
    step(g);
    expect(g.worldStatus().find((w) => w.choice === 'world-student')!.state).toBe('not');
    while (g.state.turn < raceTurn) step(g);
    expect(g.teamRaceChoice()).toBeNull();
  });

  it('卒業後：基準を満たしていれば 1 ターンだけ続いて世界選手権を走り、そのあと終わる', () => {
    const g = gameAt(TOTAL_TURNS - 1, 4, { m10000: 1600 });
    const r = step(g);
    expect(r.finished).toBe(false);
    expect(g.afterGraduation).toBe(true);
    expect(g.teamRaceChoice()).toBe('world-champs');
    g.prepareTeamRace();
    const out = g.finishTeamRace();
    expect(out.record?.raceId).toBe('world-champs');
    expect(step(g).finished).toBe(true);
  });

  it('卒業時に基準を満たしていなければ、そのまま終わる', () => {
    const g = gameAt(TOTAL_TURNS - 1, 4, { m10000: 1800 });
    expect(step(g).finished).toBe(true);
  });
});
