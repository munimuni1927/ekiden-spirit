import { describe, expect, it } from 'vitest';
import { applyAchEvent, emptyAchievements, evaluateAchievements } from '../src/core/achievements/achievements';
import { BALANCE } from '../src/core/balance';
import { cleanTop, isFullPrediction, NEWYEAR_ID, otoshidamaToday, predictPhase, scorePrediction, voteRows, YAMA_CUP_ID, yamaOpen, yamaVisible, type VoteTally } from '../src/core/events/newyear';
import { PREDICT_FIELD } from '../src/data';
import { buildSoloSession, replaySolo, soloReportOf, type SoloTicket } from '../src/core/online/solo';
import { SIM_VERSION } from '../src/core/online/version';
import { soloEvent, soloHillCourse, soloPredict } from '../src/core/race/solo';
import { parseSoloTicket } from '../src/core/services/online';
import { generateRoster } from '../src/core/teams/generate';
import type { OnlineRunner } from '../src/core/online/team';
import { ACHIEVEMENTS, OB_TEAM } from '../src/data';
import { WORLD } from '../src/data/world';
import { handleOnline, type ApiContext } from '../server/online/api';
import { createContext } from '../server/online/node';
import { MemoryStore } from '../server/online/store';

const E = BALANCE.events.newyear;
const at = (iso: string) => Date.parse(iso);

describe('新春イベント：期間', () => {
  it('山上りは期間中だけ走れて、終わってからもしばらくランキングを見られる', () => {
    expect(yamaOpen(at(E.yamaFrom) - 1)).toBe(false);
    expect(yamaOpen(at(E.yamaFrom))).toBe(true);
    expect(yamaOpen(at(E.yamaTo) - 1)).toBe(true);
    expect(yamaOpen(at(E.yamaTo))).toBe(false);
    expect(yamaVisible(at(E.yamaTo))).toBe(true);
    expect(yamaVisible(at(E.yamaShowUntil))).toBe(false);
  });

  it('順位予想：締め切り → 答え合わせ待ち → 答え合わせ → 終わり', () => {
    expect(predictPhase(at('2026-12-26T12:00:00+09:00'))).toBe('open');
    expect(predictPhase(at(E.predictClose) - 1)).toBe('open');
    expect(predictPhase(at(E.predictClose))).toBe('closed');
    expect(predictPhase(at(E.predictReveal))).toBe('revealed');
    expect(predictPhase(at(E.predictShowUntil))).toBe('over');
  });

  it('お年玉：元日は3枚、そのあとは1枚。1日1回、期間の外は無し', () => {
    expect(otoshidamaToday(at('2026-12-31T23:59:00+09:00'), [])).toBeNull();
    const d1 = otoshidamaToday(at('2027-01-01T00:00:00+09:00'), []);
    expect(d1).toEqual({ day: '2027-01-01', dayNo: 1, tickets: 3 });
    expect(otoshidamaToday(at('2027-01-01T23:00:00+09:00'), ['2027-01-01'])).toBeNull();
    expect(otoshidamaToday(at('2027-01-02T07:00:00+09:00'), ['2027-01-01'])).toMatchObject({ day: '2027-01-02', tickets: 1 });
    expect(otoshidamaToday(at('2027-01-07T23:59:00+09:00'), [])).toMatchObject({ dayNo: 7, tickets: 1 });
    expect(otoshidamaToday(at(E.otoshidamaTo), [])).toBeNull();
  });
});

describe('新春イベント：順位予想（実際の大会をもじった H根駅伝）', () => {
  it('当たりとごほうび（スカウト万能券）：1位・2位・3位それぞれ＋3つとも当たり', () => {
    const [p1, p2, p3] = E.predictPlaceWild;
    const top = ['a', 'b', 'c', 'd'];
    expect(scorePrediction(['a', 'b', 'c'], top)).toMatchObject({ win: true, perfect: true, exact: 3, inTop3: 3, full: false, wild: p1 + p2 + p3 + E.predictPerfectWild });
    expect(scorePrediction(['a', 'c', 'b'], top)).toMatchObject({ places: [true, false, false], win: true, perfect: false, exact: 1, wild: p1 });
    expect(scorePrediction(['d', 'b', 'c'], top)).toMatchObject({ places: [false, true, true], win: false, exact: 2, wild: p2 + p3 });
    expect(scorePrediction(['b', 'a', 'd'], top)).toMatchObject({ win: false, perfect: false, exact: 0, inTop3: 2, wild: 0 });
    // 1〜3位がぜんぶ当たると10枚
    expect(p1 + p2 + p3 + E.predictPerfectWild).toBe(10);
  });

  it('総合順位ぜんぶの予想：20校ぜんぶ当たると合計20枚。1校でもちがえば1〜3位の分だけ', () => {
    const top = PREDICT_FIELD.teams.map((t) => t.id);
    const all = scorePrediction(top, top);
    expect(all).toMatchObject({ full: true, fullExact: 20, all: true, wild: E.predictAllWild });
    expect(E.predictAllWild).toBe(20);
    const swapped = [...top.slice(0, 18), top[19], top[18]];
    expect(scorePrediction(swapped, top)).toMatchObject({ full: true, fullExact: 18, all: false, perfect: true, wild: 10 });
    expect(isFullPrediction(top, PREDICT_FIELD)).toBe(true);
    expect(isFullPrediction(top.slice(0, 3), PREDICT_FIELD)).toBe(false);
    // 結果が10校しか入っていなければ、総合順位ぜんぶの当たりは決めない
    expect(scorePrediction(top, top.slice(0, 10))).toMatchObject({ full: false, all: false, wild: 10 });
  });

  it('出場校：20校（関東学生連合は入れない）。名前はもじる（最初の1文字がローマ字）。シード10校・予選会10校', () => {
    const t = PREDICT_FIELD.teams;
    expect(t.length).toBe(20);
    expect(new Set(t.map((x) => x.id)).size).toBe(20);
    for (const x of t) {
      expect(x.name).toMatch(/^[A-Z][^A-Za-z]+大学$/);
      expect(x.name.startsWith(x.short)).toBe(true);
      expect(Boolean(x.prev) !== Boolean(x.qual)).toBe(true);
    }
    expect(
      t
        .filter((x) => x.prev)
        .map((x) => x.prev)
        .sort((a, b) => a! - b!),
    ).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(PREDICT_FIELD.raceName).toBe('H根駅伝');
  });

  it('答え：出場校だけ・重なりなし。3校に足りなければ発表前（null）', () => {
    expect(cleanTop(null, PREDICT_FIELD)).toBeNull();
    expect(cleanTop(['aoyama', 'komazawa'], PREDICT_FIELD)).toBeNull();
    expect(cleanTop(['aoyama', 'xxx', 'aoyama', 'komazawa', 3, 'toyo'], PREDICT_FIELD)).toEqual(['aoyama', 'komazawa', 'toyo']);
  });
});

describe('新春イベント：山上りタイムアタック', () => {
  const runner = (seed: string, strength = 82): OnlineRunner => {
    const r = generateRoster({ ...OB_TEAM, strength }, seed, WORLD.names, WORLD.specials, 1)[0];
    return { name: r.name, ability: r.ability, specials: r.specials, pb: r.pb };
  };

  it('上り適性が高いほど目安のタイムが速い（坂のコースで計算する）', () => {
    const ev = soloEvent('yama');
    const hill = soloHillCourse(WORLD, ev);
    expect(hill?.distanceM).toBe(20800);
    const base = runner('u');
    const up = { ...base.ability, uphill: 95 };
    const down = { ...base.ability, uphill: 50 };
    expect(soloPredict(up, ev, hill)).toBeLessThan(soloPredict(down, ev, hill));
  });

  it('端末とサーバーの再現が同じタイムになる', () => {
    const me = { teamId: 'on-me', teamName: 'テスト', color: '#f00', runner: { id: 'on-me~s', ...runner('me') } };
    const t: SoloTicket = { v: 1, kind: 'solo', runId: 'r', cupId: YAMA_CUP_ID, event: 'yama', pid: 'p', issuedAt: 0, me, opponents: [] };
    const session = buildSoloSession(WORLD, t);
    session.prepare();
    const viewer = session.start();
    let pushed = false;
    while (!viewer.done) {
      viewer.advance(10);
      const st = viewer.controlState(me.runner.id);
      if (!pushed && st && st.remainingM < 8000) pushed = viewer.command(me.runner.id, 'pacePush');
    }
    const row = session.qualifierResult()!.individuals.find((r) => r.runnerId === me.runner.id)!;
    const server = replaySolo(WORLD, t, soloReportOf(viewer, me.runner.id));
    expect(server).toEqual({ ok: true, timeS: row.timeS, place: row.place });
    // 区間記録（1:07:16）より遅く、1時間半より速い
    expect(row.timeS).toBeGreaterThan(4036);
    expect(row.timeS).toBeLessThan(5400);
  });

  function setup(nowIso: string): { ctx: ApiContext; clock: { t: number } } {
    const clock = { t: at(nowIso) };
    const ctx = { ...createContext(new MemoryStore(() => clock.t), 'test-secret'), now: () => clock.t };
    return { ctx, clock };
  }
  const call = (ctx: ApiContext, action: string, body: unknown) => handleOnline(ctx, action, { ...(body as object), simV: SIM_VERSION }, '1.2.3.4');
  const id = { pid: `p${'1'.padStart(19, '0')}`, secret: `s${'1'.padStart(31, '0')}` };

  it('API：みんなの予想は大学ごとの人数だけ。変えたら数えなおし、記録を消すと抜ける', async () => {
    const { ctx, clock } = setup('2026-12-30T10:00:00+09:00');
    const who = (n: number) => ({ pid: `p${String(n).repeat(19)}`, secret: `s${String(n).repeat(31)}` });
    const ev = PREDICT_FIELD.eventId;
    expect((await call(ctx, 'votes', { id: ev })).body).toEqual({ total: 0, place: [{}, {}, {}] });
    await call(ctx, 'vote', { ...who(2), id: ev, picks: ['aoyama', 'komazawa', 'toyo'] });
    const two = await call(ctx, 'vote', { ...who(3), id: ev, picks: ['aoyama', 'toyo', 'komazawa'] });
    expect(two.body).toEqual({ total: 2, place: [{ aoyama: 2 }, { komazawa: 1, toyo: 1 }, { komazawa: 1, toyo: 1 }] });
    // 同じ予想を送りなおしても増えない。変えたら入れかわる
    expect((await call(ctx, 'vote', { ...who(3), id: ev, picks: ['aoyama', 'toyo', 'komazawa'] })).body).toEqual(two.body);
    const moved = (await call(ctx, 'vote', { ...who(3), id: ev, picks: ['komazawa', 'toyo', 'aoyama'] })).body as VoteTally;
    expect(moved).toEqual({ total: 2, place: [{ aoyama: 1, komazawa: 1 }, { komazawa: 1, toyo: 1 }, { aoyama: 1, toyo: 1 }] });
    expect(voteRows(moved, PREDICT_FIELD, 'top3').slice(0, 3).map((r) => [r.count, r.percent])).toEqual([[2, 100], [2, 100], [2, 100]]);
    // おかしな予想・ほかの人のなりすまし・期間のあと
    expect((await call(ctx, 'vote', { ...who(4), id: ev, picks: ['aoyama', 'aoyama', 'toyo'] })).status).toBe(400);
    expect((await call(ctx, 'vote', { ...who(4), id: ev, picks: ['aoyama', 'xxx', 'toyo'] })).status).toBe(400);
    expect((await call(ctx, 'vote', { ...who(3), secret: who(2).secret, id: ev, picks: ['toyo', 'aoyama', 'komazawa'] })).status).toBe(401);
    await call(ctx, 'unregister', who(3));
    expect((await call(ctx, 'votes', { id: ev })).body).toEqual({ total: 1, place: [{ aoyama: 1 }, { komazawa: 1 }, { toyo: 1 }] });
    clock.t = at(E.predictShowUntil);
    expect((await call(ctx, 'vote', { ...who(4), id: ev, picks: ['aoyama', 'komazawa', 'toyo'] })).status).toBe(400);
  });

  it('API：期間中だけ走れて、ランキングは週をまたいで1つ（期間のランキング）', async () => {
    const { ctx, clock } = setup('2026-12-27T10:00:00+09:00');
    const card = runner('card');
    const st = await call(ctx, 'solostart', { ...id, event: 'yama', runner: card, label: '山の会' });
    expect(st.status).toBe(200);
    const { ticket, sig } = st.body as { ticket: string; sig: string };
    const t = parseSoloTicket(ticket)!;
    expect(t.cupId).toBe(YAMA_CUP_ID);
    const sub = await call(ctx, 'solosubmit', { ...id, ticket, sig, report: { commands: [] } });
    expect(sub.status).toBe(200);
    expect(sub.body).toMatchObject({ weekRank: 1, entrants: 1 });

    // 次の週になっても、同じランキング
    clock.t = at('2027-01-05T10:00:00+09:00');
    const rk = await call(ctx, 'ranking', { pid: id.pid, event: 'yama' });
    expect(rk.body).toMatchObject({ entrants: 1, cup: { id: YAMA_CUP_ID }, rows: [{ rank: 1, name: '山の会' }] });
    // 週のランキング（いつもの種目）には入らない
    expect((await call(ctx, 'ranking', { pid: id.pid, event: 'half' })).body).toMatchObject({ entrants: 0 });

    // 期間が終わったら走れない（ランキングは見られる）
    clock.t = at(E.yamaTo);
    const late = await call(ctx, 'solostart', { ...id, event: 'yama', runner: card });
    expect(late.status).toBe(400);
    expect(late.body).toMatchObject({ error: 'event_closed' });
    expect((await call(ctx, 'ranking', { event: 'yama' })).body).toMatchObject({ entrants: 1 });

    // 週の ID の券で山上りを出してもだめ（券を書きかえると署名が合わない）
    const forged = JSON.stringify({ ...t, cupId: '2026-W52' });
    expect((await call(ctx, 'solosubmit', { ...id, ticket: forged, sig, report: { commands: [] } })).status).toBe(400);

    // 記録を消すと、山上りのランキングからも消える
    await call(ctx, 'unregister', id);
    expect((await call(ctx, 'ranking', { event: 'yama' })).body).toMatchObject({ entrants: 0 });
  });
});

describe('新春イベント：実績', () => {
  it('山上りのタイムで「山のぼり名人」、予想・お年玉で称号', () => {
    let a = emptyAchievements();
    a = applyAchEvent(a, { kind: 'online', race: 'yama', rank: 5, timeS: 4300 });
    a = applyAchEvent(a, { kind: 'event', add: ['event.predict', 'event.otoshidama'] });
    const r = evaluateAchievements(a, ACHIEVEMENTS, '2027-01-01T00:00:00.000Z');
    const got = r.unlocked.map((d) => d.id);
    expect(got).toEqual(expect.arrayContaining(['e-yama-run', 'e-yama-72', 'e-predict', 'e-otoshidama']));
    expect(got).not.toContain('e-yama-70');
    expect(got).not.toContain('e-predict-win');
  });

  it('イベントの ID はセーブのキーに使える形', () => {
    expect(NEWYEAR_ID).toMatch(/^[0-9a-z]+$/);
  });
});
