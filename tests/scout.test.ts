import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/core/balance';
import { bannerOpen, drawCost, drawPityRunner, drawScout, hasPity, intlOk, isGachaCard, rarityRates, RARITY_ORDER, typeRates, type ScoutData } from '../src/core/gacha/scout';
import { claimLogin, endUnpaid, loginBonusToday, markEndPaid, mergeScoutLedgers, newScout, payAchievements, payPlay, payRetire } from '../src/core/gacha/points';
import { sanitizeRunner, sanitizeTeam } from '../src/core/online/team';
import { overallOf } from '../src/core/runner/ability';
import { ACH_EVENTS, ACHIEVEMENTS, INTL_NAMES, NAMES, SCOUT_BANNERS, SPECIALS, UNIVERSITIES } from '../src/data';
import { ACH_CATEGORIES, achEventStatus, applyAchEvent, applySnapshot, categoryOf, emptyAchievements, evaluateAchievements } from '../src/core/achievements/achievements';

const G = BALANCE.scout;
const DATA: ScoutData = { names: NAMES, intlNames: INTL_NAMES, specials: SPECIALS, universityIds: UNIVERSITIES.map((u) => u.id) };
const NOW = '2026-12-26T10:00:00+09:00';
const IDS = new Set(SPECIALS.map((s) => s.id));
const banner = (id: string) => SCOUT_BANNERS.find((b) => b.id === id)!;
const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

describe('スカウト（spec 6-19）：ガチャ', () => {
  it('確率の合計は1。10連の保証の確率は SR 以上だけ', () => {
    const r = rarityRates();
    expect(r.SSR + r.SR + r.R + r.N).toBeCloseTo(1, 6);
    const g = rarityRates('SR');
    expect(g.N + g.R).toBe(0);
    expect(g.SSR + g.SR).toBeCloseTo(1, 6);
    for (const b of SCOUT_BANNERS) expect(Object.values(typeRates(b)).reduce((a, x) => a + x, 0)).toBeCloseTo(1, 6);
  });

  it('先頭が常設。限定は期間のあいだだけ', () => {
    expect(SCOUT_BANNERS[0].kind).toBe('normal');
    expect(bannerOpen(SCOUT_BANNERS[0], Date.parse('2030-01-01'))).toBe(true);
    const y = banner('2027-yama');
    expect(bannerOpen(y, Date.parse('2026-12-26T10:00:00+09:00'))).toBe(true);
    expect(bannerOpen(y, Date.parse('2027-01-15T00:00:00+09:00'))).toBe(false);
  });

  it('値段：限定は常設より高い。10連は9回分', () => {
    expect(drawCost(SCOUT_BANNERS[0], 1)).toBe(G.cost.normal);
    expect(drawCost(SCOUT_BANNERS[0], 10)).toBe(G.cost.normal * 9);
    expect(drawCost(banner('2027-yama'), 1)).toBe(G.cost.limited);
    expect(drawCost(banner('2027-yama'), 10)).toBe(G.cost.limited * 9);
    expect(G.cost.limited).toBeGreaterThan(G.cost.normal);
    // 留学生スカウト：いつでも引ける・1回 300pt・天井あり
    expect(drawCost(banner('intl'), 1)).toBe(300);
    expect(drawCost(banner('intl'), 10)).toBe(2700);
    expect(bannerOpen(banner('intl'), Date.parse('2030-06-01T00:00:00+09:00'))).toBe(true);
    expect(hasPity(banner('intl'))).toBe(true);
    expect(hasPity(SCOUT_BANNERS[0])).toBe(false);
  });

  it('同じ base と回数なら同じ選手。ID はガチャのカード', () => {
    const a = drawScout(DATA, SCOUT_BANNERS[0], 'stest', 0, 10, NOW);
    const b = drawScout(DATA, SCOUT_BANNERS[0], 'stest', 0, 10, NOW);
    expect(a).toEqual(b);
    expect(new Set(a.map((d) => d.card.id)).size).toBe(10);
    expect(a.every((d) => isGachaCard(d.card))).toBe(true);
  });

  it('10連はいつも SR 以上が1人いる', () => {
    for (let s = 0; s < 200; s++) {
      const ten = drawScout(DATA, SCOUT_BANNERS[0], `ten${s}`, 0, 10, NOW);
      expect(ten.some((d) => RARITY_ORDER.indexOf(d.rarity) >= RARITY_ORDER.indexOf('SR'))).toBe(true);
    }
  });

  it('レア度が上がるほど強い。常設の SSR は育成でよく育てた選手（総合90）には届きにくい。世界レベルは強い', () => {
    const by: Record<string, number[]> = { SSR: [], SR: [], R: [], N: [] };
    for (let i = 0; i < 2000; i++) {
      const [d] = drawScout(DATA, SCOUT_BANNERS[0], 'rstat', i, 1, NOW);
      by[d.rarity].push(overallOf(d.card.runner.ability));
      if (i < 200) expect(sanitizeRunner(d.card.runner, 0, [], IDS).ok).toBe(true);
    }
    expect(avg(by.N)).toBeLessThan(avg(by.R));
    expect(avg(by.R)).toBeLessThan(avg(by.SR));
    expect(avg(by.SR)).toBeLessThan(avg(by.SSR));
    expect(avg(by.SSR)).toBeLessThan(88);
    const world = Array.from({ length: 30 }, (_, n) => overallOf(drawPityRunner(DATA, banner('2027-world'), 'w', n, NOW).card.runner.ability));
    expect(avg(world)).toBeGreaterThan(86);
  });

  it('山の神：全員が山上り型、SSR は山の申し子つき', () => {
    const y = banner('2027-yama');
    for (let i = 0; i < 100; i++) expect(drawScout(DATA, y, 'y', i, 1, NOW)[0].type).toBe('climber');
    const p = drawPityRunner(DATA, y, 'y', 0, NOW);
    expect(p.rarity).toBe('SSR');
    expect(p.card.runner.specials).toContain('mountain_child');
  });

  it('留学生：カタカナの名前（12文字以内）、international がつく。チームは1人まで', () => {
    const b = banner('intl');
    const list = Array.from({ length: 50 }, (_, i) => drawScout(DATA, b, 'i', i, 1, NOW)[0].card.runner);
    for (const r of list) {
      expect(r.international).toBe(true);
      expect(r.name.length).toBeLessThanOrEqual(BALANCE.online.runnerNameMax);
      expect(/^[ァ-ヶー]+ [ァ-ヶー]+$/.test(r.name)).toBe(true);
      expect(sanitizeRunner(r, 0, [], IDS).ok && (sanitizeRunner(r, 0, [], IDS) as { runner: { international?: boolean } }).runner.international).toBe(true);
    }
    expect(intlOk([list[0], { international: false }])).toBe(true);
    expect(intlOk([list[0], list[1]])).toBe(false);
    const normal = Array.from({ length: 6 }, (_, i) => drawScout(DATA, SCOUT_BANNERS[0], 'n', i, 1, NOW)[0].card.runner);
    const team = (rs: typeof normal) => sanitizeTeam({ name: 'テストOB', runners: rs }, [], IDS);
    expect(team([...normal, list[0]]).ok).toBe(true);
    expect(team([...normal.slice(0, 5), list[0], list[1]]).ok).toBe(false);
  });
});

describe('スカウトpt（spec 6-19）', () => {
  const day = (n: number) => Date.parse('2027-01-01T09:00:00+09:00') + n * 86_400_000;

  it('ログインボーナスは1日1回、7日でひとまわり、7日目は券', () => {
    let s = newScout('b');
    const got: number[] = [];
    let tickets = 0;
    for (let n = 0; n < 8; n++) {
      const b = loginBonusToday(s, day(n))!;
      expect(b).not.toBeNull();
      got.push(b.pt);
      tickets += b.tickets;
      s = claimLogin(s, b);
      expect(loginBonusToday(s, day(n) + 3600_000)).toBeNull();
    }
    expect(got.slice(0, 7)).toEqual([...G.points.login]);
    expect(got[7]).toBe(G.points.login[0]);
    expect(tickets).toBe(1);
    expect(s.pt).toBe(G.points.login.reduce((a, b) => a + b, 0) + G.points.login[0]);
  });

  it('実績のpt：前に達成していたぶんも1回だけ。かくしは多い', () => {
    const defs = [{ id: 'a' }, { id: 'b', hidden: true }];
    const r1 = payAchievements(newScout('b'), ['a', 'b'], defs);
    expect(r1.pt).toBe(G.points.achievement + G.points.achievementHidden);
    expect(payAchievements(r1.scout, ['a', 'b'], defs).pt).toBe(0);
  });

  it('遊んだときのpt：オンラインは1日3回、OB駅伝は1日1回、監督の年は1回だけ', () => {
    let s = newScout('b');
    let total = 0;
    for (let k = 0; k < 5; k++) {
      const r = payPlay(s, { kind: 'online' }, day(0));
      s = r.scout;
      total += r.pt;
    }
    expect(total).toBe(G.points.online * G.points.onlinePerDay);
    expect(payPlay(s, { kind: 'online' }, day(1)).pt).toBe(G.points.online);
    const ob1 = payPlay(s, { kind: 'ob' }, day(0));
    expect(ob1.pt).toBe(G.points.ob);
    expect(payPlay(ob1.scout, { kind: 'ob' }, day(0)).pt).toBe(0);
    const m = payPlay(s, { kind: 'manager_year', key: 'm:1' }, day(0));
    expect(m.pt).toBe(G.points.managerYear);
    expect(payPlay(m.scout, { kind: 'manager_year', key: 'm:1' }, day(0)).pt).toBe(0);
    expect(payPlay(s, { kind: 'success_end', rank: 'S' }, day(0)).pt).toBe(G.points.successEnd.S);
    expect(payPlay(s, { kind: 'success_end', rank: 'E' }, day(0)).pt).toBe(G.points.successEnd.other);
  });
});

describe('実績の区分（ui-design 5-34）', () => {
  it('どの実績も区分がある。期間限定はイベントの ID があり、そのイベントがある', () => {
    const ids = new Set(ACH_EVENTS.map((e) => e.id));
    for (const d of ACHIEVEMENTS) {
      expect(ACH_CATEGORIES).toContain(categoryOf(d));
      if (categoryOf(d) === 'limited') expect(ids.has(d.event ?? '')).toBe(true);
    }
    expect(ACHIEVEMENTS.filter((d) => categoryOf(d) === 'scout').length).toBeGreaterThan(5);
    expect(new Set(ACHIEVEMENTS.map((d) => d.id)).size).toBe(ACHIEVEMENTS.length);
  });

  it('イベントの期間：はじまる前・開催中・終了', () => {
    const ev = ACH_EVENTS[0];
    expect(achEventStatus(ev, Date.parse(ev.from) - 1)).toBe('soon');
    expect(achEventStatus(ev, Date.parse(ev.from))).toBe('open');
    expect(achEventStatus(ev, Date.parse(ev.to))).toBe('ended');
  });

  it('スカウトの実績：セーブの数（引いた人数・ログイン・天井・留学生）と超レアで達成', () => {
    let a = applySnapshot(emptyAchievements(), { cards: 0, specials: [], obPlays: 0, onlineKinds: 0, scout: { draws: 10, login: 7, pity: 1, intl: 1 } });
    a = applyAchEvent(a, { kind: 'event', add: ['scout.ssr', 'scout.ssrTen'] });
    const got = evaluateAchievements(a, ACHIEVEMENTS, NOW).unlocked.map((d) => d.id);
    expect(got).toEqual(expect.arrayContaining(['sc-draw-1', 'sc-ssr', 'sc-pity', 'sc-intl', 'sc-login-7', 'sc-ssr-ten']));
    expect(got).not.toContain('sc-draw-50');
  });
});

describe('スカウトpt の二重どり（Codex のレビュー）', () => {
  it('引退のpt は同じカードで1回だけ', () => {
    const a = payRetire(newScout('b'), 'card-1');
    expect(a.pt).toBe(G.retireRefund);
    expect(payRetire(a.scout, 'card-1').pt).toBe(0);
    expect(payRetire(a.scout, 'card-2').pt).toBe(G.retireRefund);
  });

  it('育成の終わりのごほうびは同じカードで1回だけ', () => {
    const s = markEndPaid(newScout('b'), 'ob-1');
    expect(endUnpaid(undefined, 'ob-1')).toBe(true);
    expect(endUnpaid(s, 'ob-1')).toBe(false);
    expect(markEndPaid(s, 'ob-1')).toBe(s);
  });

  it('引き継ぎで払ったしるしを合わせる。pt・回数は残すほうのまま', () => {
    const keep = { ...newScout('k'), pt: 300, achPaid: ['a'], retired: ['c1'] };
    const other = { ...newScout('o'), pt: 999, achPaid: ['b'], endPaid: ['e1'], mgrPaid: ['m'] };
    const m = mergeScoutLedgers(keep, other)!;
    expect(m.pt).toBe(300);
    expect(m.base).toBe('k');
    expect(new Set(m.achPaid)).toEqual(new Set(['a', 'b']));
    expect(m.retired).toEqual(['c1']);
    expect(m.endPaid).toEqual(['e1']);
    expect(m.mgrPaid).toEqual(['m']);
    const fresh = mergeScoutLedgers(undefined, other)!;
    expect(fresh.pt).toBe(0);
    expect(fresh.base).not.toBe('o');
    expect(fresh.achPaid).toEqual(['b']);
    expect(mergeScoutLedgers(keep, undefined)).toBe(keep);
  });
});
