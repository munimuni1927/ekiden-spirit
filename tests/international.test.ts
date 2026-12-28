/** 留学生（spec 6-25）：出走1人の制限・走れる区間・能力・自分が留学生の育成 */
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/core/balance';
import { intlOrderProblem, isIntl } from '../src/core/race/international';
import { autoOrder, pickEntry } from '../src/core/race/order';
import { buildRosters } from '../src/core/race/season';
import { RaceSession } from '../src/core/race/session';
import { flatTime } from '../src/core/runner/performance';
import { rollProfile, SuccessGame } from '../src/core/success/game';
import { runSelection } from '../src/core/success/selection';
import { generateRoster } from '../src/core/teams/generate';
import { ManagerGame } from '../src/core/manager/game';
import type { Runner } from '../src/core/types/runner';
import { OB_TEAM } from '../src/data';
import { MANAGER_DATA } from '../src/data/manager';
import { SUCCESS_DATA } from '../src/data/success';
import { WORLD } from '../src/data/world';

const KANTO = WORLD.universities.filter((u) => u.region === '関東');
const HEKIKAI = WORLD.universities.find((u) => u.id === 'hekikai')!;
const intlOf = (s: RaceSession, teamId: string, ids: string[]) => ids.filter((id) => isIntl(s.runner(id)) && s.teamOfRunner(id) === teamId).length;

describe('留学生：出走の制限', () => {
  it('箱嶺・出彩・全国大学はどのチームも出走1人まで。連合チームには入らない', () => {
    for (const choice of ['hakone', 'izumo', 'zennihon'] as const) {
      const s = new RaceSession({ world: WORLD, choice, season: 2026, seed: 'intl-a' });
      s.prepare();
      let withIntl = 0;
      for (const { teamId } of s.teams()) {
        const ids = [...s.rosters.values()]
          .flat()
          .filter((r) => s.teamOfRunner(r.id) === teamId)
          .map((r) => r.id);
        const n = intlOf(s, teamId, ids);
        expect(n).toBeLessThanOrEqual(teamId === 'select' ? 0 : 1);
        withIntl += n;
      }
      expect(withIntl).toBeGreaterThan(0);
    }
  });

  it('オーダーで留学生を2人にはできない（入れ替え・まとめて決める、どちらも）', () => {
    const s = new RaceSession({ world: WORLD, choice: 'hakone', season: 2026, seed: 'intl-b' });
    s.prepare();
    s.setMyTeam('hekikai');
    const intl = s.myEntry().filter(isIntl);
    expect(intl).toHaveLength(2);
    const order = s.myOrder();
    const on = order.findIndex((id) => isIntl(s.runner(id)));
    expect(on).toBeGreaterThanOrEqual(0);
    const other = intl.find((r) => !order.includes(r.id))!;
    const free = order.findIndex((_, i) => i !== on);
    expect(s.swapProblem(free, other.id)).toContain('1人まで');
    expect(s.swap(free, other.id)).toBe(false);
    expect(s.setMyOrder(order.map((id, i) => (i === free ? other.id : id)))).toBe(false);
    expect(s.myOrder()).toEqual(order);
    // 留学生どうしの入れかえはできる
    expect(s.swap(on, other.id)).toBe(true);
  });

  it('予選会・選考会も1チーム1人まで', () => {
    for (const choice of ['hakone-qualifier', 'zennihon-kanto-selection'] as const) {
      const s = new RaceSession({ world: WORLD, choice, season: 2026, seed: 'intl-c' });
      s.prepare();
      const count = new Map<string, number>();
      for (const r of [...s.rosters.values()].flat()) {
        const t = s.teamOfRunner(r.id);
        if (t && isIntl(r)) count.set(t, (count.get(t) ?? 0) + 1);
      }
      expect(count.size).toBeGreaterThan(0);
      expect(Math.max(...count.values())).toBe(1);
    }
  });

  it('ニューイヤーカップは決まった区間だけ（第70回は4区、第71回から4区か6区）', () => {
    for (const [season, open] of [
      [2025, [4]],
      [2026, [4, 6]],
    ] as const) {
      const s = new RaceSession({ world: WORLD, choice: 'newyear', season, seed: 'intl-d' });
      s.prepare();
      const c = WORLD.corporates!.find((x) => x.internationals)!;
      s.setMyTeam(c.id);
      expect(s.intlRule()?.sections).toEqual(open);
      const order = s.myOrder();
      const me = s.myEntry().find(isIntl)!;
      const at = order.indexOf(me.id);
      if (at >= 0) expect(open).toContain(at + 1);
      expect(s.swapProblem(1, me.id)).toContain('区だけ');
      const other = at === 3 ? null : s.swapProblem(3, me.id);
      expect(other).toBeNull();
    }
  });

  it('7人ちょうどのOBチームに留学生がいても、必ず走れる区間に入ってオーダーが組める', () => {
    const base = generateRoster({ ...OB_TEAM, strength: 80 }, 'ob7', WORLD.names, WORLD.specials, 7);
    // いちばん遅い留学生でも、枠をあけて入れる
    const slow = { ...base[6], international: true, ability: { ...base[6].ability, speed: 30, stamina: 30 } };
    for (const intl of [slow, { ...base[0], international: true }]) {
      const team: Runner[] = [...base.filter((r) => r.id !== intl.id), intl];
      const s = new RaceSession({
        world: { ...WORLD, corporates: [...WORLD.corporates!, OB_TEAM] },
        choice: 'newyear',
        season: 2026,
        seed: 'ob7',
        overrides: { rosters: new Map([[OB_TEAM.id, team]]), hakoneStandings: [], zennihonStandings: [], myTeamId: OB_TEAM.id },
      });
      s.prepare();
      expect(s.myOrder()).toHaveLength(7);
      expect([3, 5]).toContain(s.myOrder().indexOf(intl.id));
    }
  });

  it('決まりが無ければ制限しない', () => {
    const roster = generateRoster(HEKIKAI, 'x', WORLD.names, WORLD.specials);
    expect(pickEntry(roster, 20).filter(isIntl)).toHaveLength(2);
    expect(pickEntry(roster, 16, 20, 1).filter(isIntl)).toHaveLength(1);
    expect(intlOrderProblem(roster, [], undefined)).toBeNull();
    expect(() => autoOrder(roster.filter(isIntl), [], undefined, { runMax: 1, open: [] })).not.toThrow();
  });
});

describe('留学生：能力', () => {
  it('日本人の部員の平均より速く、エースと同じか少し上。ほかの部員の能力は変わらない', () => {
    const t10 = (r: Runner) => flatTime(r.ability, 10);
    const intl: number[] = [];
    const jp: number[] = [];
    const ace: number[] = [];
    for (let i = 0; i < 12; i++) {
      const rosters = buildRosters(WORLD, `ab${i}`);
      for (const u of KANTO) {
        const list = rosters.get(u.id)!;
        const own = list
          .filter((r) => !isIntl(r))
          .map(t10)
          .sort((a, b) => a - b);
        jp.push(...own);
        if (u.strength >= 80) ace.push(own[0]);
        intl.push(...list.filter(isIntl).map(t10));
        expect(list.filter(isIntl)).toHaveLength(u.internationals ?? 0);
      }
    }
    const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
    expect(mean(intl)).toBeLessThan(mean(jp) - 40);
    expect(Math.abs(mean(intl) - mean(ace))).toBeLessThan(20);
    // 10000m 27分20秒〜28分10秒くらい
    expect(mean(intl)).toBeGreaterThan(27 * 60 + 20);
    expect(mean(intl)).toBeLessThan(28 * 60 + 10);

    const plain = generateRoster({ ...HEKIKAI, internationals: 0 }, 'same', WORLD.names, WORLD.specials);
    const mixed = generateRoster(HEKIKAI, 'same', WORLD.names, WORLD.specials);
    for (const r of mixed.filter((x) => !isIntl(x))) expect(plain.find((x) => x.id === r.id)).toEqual(r);
    expect(new Set(mixed.map((r) => r.id)).size).toBe(plain.length);
  });
});

describe('留学生：育成・監督', () => {
  it('経歴ガチャでたまに出る（3%くらい）', () => {
    let n = 0;
    for (let i = 0; i < 4000; i++) if (rollProfile(`p${i}`).background === 'overseas') n++;
    expect(n / 4000).toBeGreaterThan(0.02);
    expect(n / 4000).toBeLessThan(0.04);
    const total = Object.values(BALANCE.success.backgrounds).reduce((a, b) => a + b.weight, 0);
    expect(total).toBeCloseTo(1, 6);
  });

  it('自分が留学生のとき：チームの留学生は自分だけ・日本記録は対象外・代表は母国', () => {
    const g = SuccessGame.create(SUCCESS_DATA, { universityId: 'hekikai', startYear: 2026, seed: 'me-intl', background: 'overseas' });
    expect(g.state.player.international).toBe(true);
    expect(g.state.teammates.some(isIntl)).toBe(false);
    expect(g.recordsFor('m5000').some((r) => r.def.id === 'nr')).toBe(false);
    expect(g.recordsFor('m5000').some((r) => r.def.id === 'student')).toBe(true);
    expect(g.worldStatus().every((w) => w.home !== '日本')).toBe(true);
    expect(g.makeObCard('2026-12-29T00:00:00Z').runner.international).toBe(true);
    const jp = SuccessGame.create(SUCCESS_DATA, { universityId: 'hekikai', startYear: 2026, seed: 'me-jp', background: 'national' });
    expect(jp.state.player.international).toBeUndefined();
    expect(jp.state.teammates.filter(isIntl)).toHaveLength(2);
    expect(jp.worldStatus().every((w) => w.home === '日本')).toBe(true);
    // 仲間（日本人）は留学生と結びつかない
    expect(jp.state.companions.every((c) => !c.runnerId || !isIntl(jp.state.teammates.find((r) => r.id === c.runnerId)))).toBe(true);
  });

  it('部内選考は留学生の人数の上限を守り、外れた理由がわかる', () => {
    const roster = generateRoster(HEKIKAI, 'sel', WORLD.names, WORLD.specials).map((r) => (isIntl(r) ? { ...r, ability: { ...r.ability, speed: 99, stamina: 99 } } : r));
    const rows = runSelection(roster, 21, 12, 50, undefined, 1);
    expect(rows.filter((r) => r.selected)).toHaveLength(12);
    expect(rows.filter((r) => r.selected && r.international)).toHaveLength(1);
    expect(rows.filter((r) => r.intlOver)).toHaveLength(1);
  });

  it('監督モードの登録も上限を守る', () => {
    const g = ManagerGame.create(MANAGER_DATA, { universityId: 'hekikai', startYear: 2026, seed: 'mg-intl', years: 10 });
    const ids = new Set(g.state.members.filter((m) => isIntl(m.runner)).map((m) => m.runner.id));
    expect(ids.size).toBe(2);
    expect(g.autoEntry('hakone-qualifier').filter((id) => ids.has(id)).length).toBeLessThanOrEqual(1);
    expect(g.autoEntry('hakone').filter((id) => ids.has(id)).length).toBeLessThanOrEqual(2);
    expect(g.autoEntry('hakone-qualifier', ['A', 'C']).filter((id) => ids.has(id)).length).toBeLessThanOrEqual(1);
  });
});
