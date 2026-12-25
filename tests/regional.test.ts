/**
 * 関東以外の大学（育成・監督）：箱嶺の予選会に出ない、全日本は自分の地区の選考会、地区の対校戦と全国の対校戦のC資格。
 */
import { describe, expect, it } from 'vitest';
import { autoTurn } from '../src/core/success/autoplay';
import { SuccessGame } from '../src/core/success/game';
import { meetOptions } from '../src/core/success/meet';
import { turnDate } from '../src/core/success/calendar';
import { RaceSession } from '../src/core/race/session';
import { buildRosters, selectionDataFor } from '../src/core/race/season';
import { initialHakoneStandings } from '../src/core/race/rules';
import { SUCCESS_DATA } from '../src/data/success';

const W = SUCCESS_DATA.world;
const WORLD = W;

describe('地区の選考会', () => {
  it('関西の選考会：関西の大学だけ、通過数は全日本の関西の枠', () => {
    const q = selectionDataFor(W, '関西', 58);
    expect(q.names.short).toContain('関西地区選考会');
    expect(q.names.short).not.toBe(W.zennihonKantoSelection.names.short);
    expect(q.ruleSets[0].eligibleRegion).toBe('関西');
    expect(q.ruleSets[0].passingTeams).toBe(4);
    expect(selectionDataFor(W, '関東', 58)).toBe(W.zennihonKantoSelection);
  });

  it('地区選考会の順位どおりに全日本の関西の代表が決まる', () => {
    const rosters = buildRosters(WORLD, 'reg:1');
    const prev = initialHakoneStandings(WORLD.universities);
    const base = { rosters, hakoneStandings: prev, zennihonStandings: prev, myTeamId: 'kotobuki', region: '関西' };
    const sel = new RaceSession({ world: WORLD, choice: 'zennihon-kanto-selection', season: 2026, seed: 'reg:sel', overrides: base });
    sel.prepare();
    const ids = sel.teams().map((t) => t.teamId);
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) expect(WORLD.universities.find((u) => u.id === id)?.region).toBe('関西');
    // いちばん弱い大学を1位にした順位を渡すと、全日本にその大学が出る
    const ranking = ['ikomane', 'kotobuki', 'naniwazu', 'miyakoji', 'wakakusa', 'chihaya'];
    const zn = new RaceSession({ world: WORLD, choice: 'zennihon', season: 2026, seed: 'reg:zn', overrides: { ...base, regionalRanking: ranking } });
    zn.prepare();
    const field = zn.teams().map((t) => t.teamId);
    expect(field).toContain('ikomane');
    expect(field).not.toContain('chihaya');
    expect(field.filter((id) => WORLD.universities.find((u) => u.id === id)?.region === '関西')).toHaveLength(4);
  });
});

describe('育成：関西の大学', () => {
  it('1年目：予選会の週は大会なし、選考会は関西の大学だけ。箱嶺は出られない理由が関西向け', () => {
    const g = SuccessGame.create(SUCCESS_DATA, { universityId: 'chihaya', startYear: 2027, seed: 'kansai1' });
    const seen = new Set<string>();
    for (let i = 0; i < 24 && !g.state.finished; i++) {
      const c = g.teamRaceChoice();
      if (c) {
        seen.add(c);
        if (c === 'zennihon-kanto-selection') {
          const r = g.prepareTeamRace()!;
          expect(r.info.name).toContain('関西地区選考会');
          for (const t of r.session.teams()) expect(W.universities.find((u) => u.id === t.teamId)?.region).toBe('関西');
        }
        if (c === 'hakone') {
          const r = g.prepareTeamRace()!;
          expect(r.info.participation).toBe('none');
          expect(r.info.notEntered?.reason).toContain('関東の大学だけ');
        }
      }
      autoTurn(g);
      if (c === 'zennihon-kanto-selection') expect(g.state.season.regionalRanking?.length).toBeGreaterThan(0);
    }
    expect(seen.has('hakone-qualifier')).toBe(false);
    expect(seen.has('zennihon-kanto-selection')).toBe(true);
  });

  it('記録会：関東の対校戦は出ず、関西の対校戦が出る。地区で優勝すると全国の対校戦の標準記録が要らない', () => {
    const g = SuccessGame.create(SUCCESS_DATA, { universityId: 'chihaya', startYear: 2027, seed: 'kansai2' });
    const meets = SUCCESS_DATA.meets;
    const may = (half: 0 | 1) => ({ ...turnDate(2 + half, 2027) });
    const base = { seed: 's', turn: 2, meets, player: g.state.player, stamina: 100, specials: new Map() };
    const names = [0, 1].flatMap((h) => meetOptions({ ...base, date: may(h as 0 | 1), region: '関西' }).map((o) => o.meetId));
    expect(names).toContain('kansai-inkare');
    expect(names).not.toContain('kanto-inkare');
    expect(names).not.toContain('kyushu-inkare');
    const kanto = [0, 1].flatMap((h) => meetOptions({ ...base, date: may(h as 0 | 1), region: '関東' }).map((o) => o.meetId));
    expect(kanto).toContain('kanto-inkare');
    expect(kanto).not.toContain('kansai-inkare');
    // 9月前半の全国の対校戦：持ちタイムが遅いと出られないが、地区の優勝者は出られる
    const sep = turnDate(10, 2027);
    const slow = { ...g.state.player, pb: { m5000: 900 } };
    const nat = (champ: boolean) =>
      meetOptions({ ...base, date: sep, player: slow, region: '関西', championEvents: champ ? ['m5000'] : [] }).find((o) => o.meetId === 'nihon-inkare' && o.event === 'm5000')!;
    expect(nat(false).canEnter).toBe(false);
    expect(nat(false).blockedReason).toContain('地区の対校戦で優勝');
    expect(nat(true).canEnter).toBe(true);
  });
});

describe('監督：九州の大学', () => {
  it('目標は全国大学駅伝、記録会に関東の対校戦は出ず、予選会の週は大会なし', async () => {
    const { ManagerGame } = await import('../src/core/manager/game');
    const { MANAGER_DATA } = await import('../src/data/manager');
    const g = ManagerGame.create(MANAGER_DATA, { universityId: 'shiranui', startYear: 2027, seed: 'kyushu1', years: 10 });
    expect(g.state.goal.text).toContain(SUCCESS_DATA.world.zennihon.names.short);
    expect(g.state.goal.text).not.toContain(SUCCESS_DATA.world.hakoneQualifier.names.short);
    const at = (turn: number) => (g as unknown as { raceChoiceAt(t: number): string | null }).raceChoiceAt(turn);
    const races = new Set(Array.from({ length: 24 }, (_, t) => at(t)).filter(Boolean));
    expect(races.has('hakone-qualifier')).toBe(false);
    expect(races.has('zennihon-kanto-selection')).toBe(true);
    expect(g.raceNameOf('zennihon-kanto-selection')).toContain('九州地区選考会');
  });
});
