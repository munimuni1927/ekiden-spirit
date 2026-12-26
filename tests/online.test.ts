import { describe, expect, it } from 'vitest';
import { cupIdOf, cupLabel, cupRange, cupSeason, prevCupId } from '../src/core/online/cup';
import { containsNg, prepareNgList } from '../src/core/online/ngwords';
import { buildCupSession, checkTeamName, replayCup, runReportOf, sanitizeTeam, teamStrength, type OnlineRunner, type OnlineTeam, type RaceTicket } from '../src/core/online/team';
import type { EkidenDayViewer } from '../src/core/race/viewer';
import { buildSoloSession, replaySolo, soloEntrantOf, soloReportOf, type SoloReport, type SoloTicket } from '../src/core/online/solo';
import { SOLO_EVENTS, soloEvent, soloPredict } from '../src/core/race/solo';
import { parseSoloTicket, parseTicket } from '../src/core/services/online';
import { SIM_VERSION } from '../src/core/online/version';
import { generateRoster } from '../src/core/teams/generate';
import { NG_WORDS, OB_TEAM, SPECIALS } from '../src/data';
import { WORLD } from '../src/data/world';
import { handleOnline, K, UPDATE_REQUIRED_MESSAGE, type ApiContext } from '../server/online/api';
import { createContext } from '../server/online/node';
import { MemoryStore } from '../server/online/store';

const NG = prepareNgList(NG_WORDS);
const SPECIAL_IDS = new Set(SPECIALS.map((s) => s.id));

function sampleRunners(seed: string, strength = 80, n = 10): OnlineRunner[] {
  return generateRoster({ ...OB_TEAM, strength }, seed, WORLD.names, WORLD.specials, n).map((r) => ({ name: r.name, ability: r.ability, specials: r.specials, pb: r.pb }));
}

function sampleTeam(pid: string, strength = 80): OnlineTeam {
  const runners = sampleRunners(`t-${pid}`, strength);
  return { id: `on-${pid}`, pid, name: `チーム${pid.slice(-2)}`, runners, strength: teamStrength(runners) };
}

const pidOf = (n: number) => `p${String(n).padStart(19, '0')}`;
const secretOf = (n: number) => `s${String(n).padStart(31, '0')}`;

describe('オンライン駅伝：週の大会', () => {
  it('月曜0時（日本時間）で週が変わる', () => {
    const mon = Date.UTC(2026, 11, 6, 15, 0, 0); // 2026-12-07 0:00 JST
    expect(cupIdOf(mon)).not.toBe(cupIdOf(mon - 1));
    expect(cupRange(cupIdOf(mon)).startMs).toBe(mon);
    expect(prevCupId(cupIdOf(mon))).toBe(cupIdOf(mon - 1));
    expect(cupLabel(cupIdOf(mon))).toBe('12/7〜12/13');
  });

  it('年をまたぐ週は ISO の週の年になる（2027年元日は 2026-W53）', () => {
    expect(cupIdOf(Date.UTC(2027, 0, 1, 3))).toBe('2026-W53');
    expect(cupSeason('2026-W50')).toBe(2026);
    expect(cupSeason('2027-W05')).toBe(2026);
  });

  it('どの時刻もその週の範囲に入る', () => {
    for (let t = Date.UTC(2025, 0, 1); t < Date.UTC(2028, 0, 1); t += 37 * 3_600_000) {
      const { startMs, endMs } = cupRange(cupIdOf(t));
      expect(t >= startMs && t < endMs).toBe(true);
    }
  });
});

describe('オンライン駅伝：登録の形', () => {
  it('使えない言葉はカタカナ・全角でも見つける', () => {
    expect(containsNg('シネ', NG)).toBe(true);
    expect(containsNg('Ｆｕｃｋ', NG)).toBe(true);
    expect(containsNg('箱根OB', NG)).toBe(false);
  });

  it('チーム名がだめなら登録できず、選手名は置きかえる', () => {
    const runners = sampleRunners('x');
    expect(sanitizeTeam({ name: 'くそチーム', runners }, NG, SPECIAL_IDS).ok).toBe(false);
    expect(sanitizeTeam({ name: '', runners }, NG, SPECIAL_IDS).ok).toBe(false);
    expect(sanitizeTeam({ name: 'あ'.repeat(11), runners }, NG, SPECIAL_IDS).ok).toBe(false);
    const bad = runners.map((r, i) => (i === 2 ? { ...r, name: 'しね太郎', specials: [...r.specials, 'no-such-special'] } : r));
    const s = sanitizeTeam({ name: '走友会', runners: bad }, NG, SPECIAL_IDS);
    expect(s.ok).toBe(true);
    if (s.ok) {
      expect(s.renamed).toEqual([2]);
      expect(s.runners[2].name).toBe('OB選手3');
      expect(s.runners[2].specials).not.toContain('no-such-special');
    }
  });

  it('能力の値が範囲の外、人数が足りないとだめ', () => {
    const runners = sampleRunners('y');
    const over = runners.map((r, i) => (i === 0 ? { ...r, ability: { ...r.ability, speed: 101 } } : r));
    expect(sanitizeTeam({ name: 'A', runners: over }, NG, SPECIAL_IDS).ok).toBe(false);
    expect(sanitizeTeam({ name: 'A', runners: runners.slice(0, 6) }, NG, SPECIAL_IDS).ok).toBe(false);
    expect(sanitizeTeam({ name: 'A', runners: [...runners, ...runners] }, NG, SPECIAL_IDS).ok).toBe(false);
  });
});

/** 端末と同じように走る：オーダーをいじり、途中で指示を出して最後まで */
function playOnClient(ticket: RaceTicket) {
  const session = buildCupSession(WORLD, ticket);
  session.prepare();
  session.swap(0, 3);
  const reserve = session.myReserves()[0];
  if (reserve) session.swap(6, reserve.id);
  const viewer = session.start() as EkidenDayViewer;
  let n = 0;
  while (!viewer.done) {
    viewer.advance(97);
    n++;
    if (n % 25 === 0) viewer.directive(ticket.me.id, n % 50 === 0 ? 'push' : 'hold');
    if (n % 31 === 0) viewer.directive(ticket.me.id, 'chase');
  }
  const result = session.ekidenResult()!;
  const mine = result.overall.find((t) => t.teamId === ticket.me.id)!;
  return { report: runReportOf(session, viewer), timeS: mine.timeS, place: mine.rank! };
}

describe('オンライン駅伝：サーバーでの再現', () => {
  it('オーダーと指示だけから、端末と同じタイム・順位になる', () => {
    const ticket: RaceTicket = { v: 1, runId: 'r1', cupId: '2026-W50', pid: pidOf(1), issuedAt: 0, me: sampleTeam(pidOf(1), 82), opponents: [2, 3, 4, 5].map((i) => sampleTeam(pidOf(i), 76 + i)) };
    const client = playOnClient(ticket);
    expect(client.report.directives.length).toBeGreaterThan(0);
    const server = replayCup(WORLD, ticket, client.report);
    expect(server).toEqual({ ok: true, timeS: client.timeS, place: client.place });
    // 指示が無ければタイムが変わる（指示もちゃんと再現に効いている）
    const noDir = replayCup(WORLD, ticket, { ...client.report, directives: [] });
    expect(noDir.ok && noDir.timeS).not.toBe(client.timeS);
  });

  it('自分の選手でないオーダーは受け付けない', () => {
    const ticket: RaceTicket = { v: 1, runId: 'r2', cupId: '2026-W50', pid: pidOf(1), issuedAt: 0, me: sampleTeam(pidOf(1)), opponents: [sampleTeam(pidOf(2))] };
    const order = Array.from({ length: 7 }, (_, i) => `on-${pidOf(2)}~${i}`);
    expect(replayCup(WORLD, ticket, { order, directives: [] })).toEqual({ ok: false, error: 'bad_order' });
  });
});

describe('オンライン駅伝：API', () => {
  function setup(): { ctx: ApiContext; clock: { t: number } } {
    const clock = { t: Date.UTC(2026, 11, 10, 3) };
    const ctx = { ...createContext(new MemoryStore(() => clock.t), 'test-secret'), now: () => clock.t };
    return { ctx, clock };
  }
  // 端末と同じく、計算の版をつけて送る（HttpOnlineService）
  const call = (ctx: ApiContext, action: string, body: unknown) => handleOnline(ctx, action, { ...(body as object), simV: SIM_VERSION }, '1.2.3.4');
  const id = (n: number) => ({ pid: pidOf(n), secret: secretOf(n) });

  it('新春イベントの順位予想の答え：入れる前は null、入れたら大学 ID の並び。古い端末でも読める', async () => {
    const { ctx } = setup();
    const before = await handleOnline(ctx, 'event', { id: '2027ny' });
    expect(before.status).toBe(200);
    expect((before.body as { hakone: unknown }).hakone).toBeNull();
    await ctx.store.set(K.eventHakone('2027ny'), JSON.stringify(['aoyama', 'komazawa', 'toyo']));
    const after = await call(ctx, 'event', { id: '2027ny' });
    expect((after.body as { hakone: unknown }).hakone).toEqual(['aoyama', 'komazawa', 'toyo']);
    expect((await call(ctx, 'event', { id: '../x' })).status).toBe(400);
  });

  it('計算の版：古い端末（版なし・古い版）はレースを始められず、更新をうながす文が返る。ランキングと登録は使える', async () => {
    const { ctx } = setup();
    const raw = (action: string, body: object) => handleOnline(ctx, action, body, '1.2.3.4');
    expect((await raw('register', { ...id(1), team: { name: '古いOB', runners: sampleRunners('old', 80) } })).status).toBe(200);
    for (const action of ['start', 'submit', 'solostart', 'solosubmit']) {
      const old = await raw(action, { ...id(1) });
      expect(old.status).toBe(426);
      expect(old.body).toMatchObject({ error: 'update_required', message: UPDATE_REQUIRED_MESSAGE });
      expect((await raw(action, { ...id(1), simV: SIM_VERSION - 1 })).status).toBe(426);
      // 端末のほうが新しい（サーバーの更新が遅れている）
      expect((await raw(action, { ...id(1), simV: SIM_VERSION + 1 })).body).toMatchObject({ error: 'server_old' });
    }
    expect((await raw('ranking', { cupId: null, pid: null })).status).toBe(200);
    expect((await raw('status', {})).status).toBe(200);
    // 今の版ならレースを始められる
    expect((await call(ctx, 'start', { ...id(1), blocked: [] })).status).toBe(200);
  });

  it('登録 → 出走券 → 再現した記録がランキングに載る。同じ券は2回使えない・書きかえた券はだめ', async () => {
    const { ctx } = setup();
    for (let i = 2; i <= 4; i++) expect((await call(ctx, 'register', { ...id(i), team: { name: `相手${i}`, runners: sampleRunners(`o${i}`, 78) } })).status).toBe(200);
    const reg = await call(ctx, 'register', { ...id(1), team: { name: '自分OB', runners: sampleRunners('me', 80) } });
    expect(reg.status).toBe(200);

    const st = await call(ctx, 'start', { ...id(1), blocked: [pidOf(4)] });
    expect(st.status).toBe(200);
    const { ticket, sig } = st.body as { ticket: string; sig: string };
    const t = parseTicket(ticket)!;
    expect(t.opponents.map((o) => o.pid).sort()).toEqual([pidOf(2), pidOf(3)]);

    const client = playOnClient(t);
    const sub = await call(ctx, 'submit', { ...id(1), ticket, sig, report: client.report });
    expect(sub.status).toBe(200);
    expect(sub.body).toMatchObject({ timeS: client.timeS, place: client.place, weekRank: 1, isBest: true });

    expect((await call(ctx, 'submit', { ...id(1), ticket, sig, report: client.report })).status).toBe(409);
    const forged = ticket.replace(`"cupId":"${t.cupId}"`, `"cupId":"2026-W01"`);
    expect((await call(ctx, 'submit', { ...id(1), ticket: forged, sig, report: client.report })).status).toBe(400);

    const rk = await call(ctx, 'ranking', { pid: pidOf(1) });
    expect(rk.body).toMatchObject({ me: { rank: 1, timeS: client.timeS }, entrants: 1, rows: [{ rank: 1, pid: pidOf(1), name: '自分OB', timeS: client.timeS }] });
  });

  it('鍵がちがうと他人のチームは書きかえられない', async () => {
    const { ctx } = setup();
    await call(ctx, 'register', { ...id(1), team: { name: 'A', runners: sampleRunners('a') } });
    const r = await call(ctx, 'register', { pid: pidOf(1), secret: secretOf(9), team: { name: 'B', runners: sampleRunners('b') } });
    expect(r.status).toBe(401);
  });

  it('通報が3人分たまると相手に選ばれない', async () => {
    const { ctx } = setup();
    for (let i = 1; i <= 5; i++) await call(ctx, 'register', { ...id(i), team: { name: `T${i}`, runners: sampleRunners(`r${i}`) } });
    for (const by of [2, 3]) expect((await call(ctx, 'report', { ...id(by), target: pidOf(5) })).body).toEqual({ hidden: false });
    expect((await call(ctx, 'report', { ...id(4), target: pidOf(5) })).body).toEqual({ hidden: true });
    const st = await call(ctx, 'start', id(1));
    const t = parseTicket((st.body as { ticket: string }).ticket)!;
    expect(t.opponents.map((o) => o.pid)).not.toContain(pidOf(5));
  });

  it('1日に走れる回数を超えるとだめ、日付が変わると戻る', async () => {
    const { ctx, clock } = setup();
    await call(ctx, 'register', { ...id(1), team: { name: 'A', runners: sampleRunners('a') } });
    for (let i = 0; i < 20; i++) expect((await call(ctx, 'start', id(1))).status).toBe(200);
    expect((await call(ctx, 'start', id(1))).status).toBe(429);
    clock.t += 86_400_000;
    expect((await call(ctx, 'start', id(1))).status).toBe(200);
  });
});

describe('オンライン駅伝：個人種目', () => {
  it('種目ごとに速いカードが変わる（スピード型は短い種目、スタミナ型は長い種目）', () => {
    const rest = { guts: 80, stability: 80, judgment: 80, uphill: 80, downhill: 80, heatTolerance: 80, coldTolerance: 80 };
    const speedy = { ...rest, speed: 95, stamina: 78 };
    const steady = { ...rest, speed: 78, stamina: 95 };
    expect(soloPredict(speedy, soloEvent('m1500'))).toBeLessThan(soloPredict(steady, soloEvent('m1500')));
    expect(soloPredict(speedy, soloEvent('m5000'))).toBeLessThan(soloPredict(steady, soloEvent('m5000')));
    expect(soloPredict(steady, soloEvent('half'))).toBeLessThan(soloPredict(speedy, soloEvent('half')));
    expect(soloPredict(steady, soloEvent('marathon'))).toBeLessThan(soloPredict(speedy, soloEvent('marathon')));
  });

  function setup(): ApiContext {
    const clock = { t: Date.UTC(2026, 11, 10, 3) };
    return { ...createContext(new MemoryStore(() => clock.t), 'test-secret'), now: () => clock.t };
  }
  // 端末と同じく、計算の版をつけて送る（HttpOnlineService）
  const call = (ctx: ApiContext, action: string, body: unknown) => handleOnline(ctx, action, { ...(body as object), simV: SIM_VERSION }, '1.2.3.4');
  const id = (n: number) => ({ pid: pidOf(n), secret: secretOf(n) });

  /** 端末で走る：途中でペースを上げ、残り1000m を切ったらスパート */
  function playSolo(t: SoloTicket): { report: SoloReport; timeS: number; place: number } {
    const session = buildSoloSession(WORLD, t);
    session.prepare();
    const viewer = session.start();
    const me = t.me.runner.id;
    let pushed = false;
    while (!viewer.done) {
      viewer.advance(5);
      const st = viewer.controlState(me);
      if (!st) continue;
      if (!pushed && st.remainingM < soloEvent(t.event).km * 600) pushed = viewer.command(me, 'pacePush');
      if (st.can.spurt && st.remainingM < 1000) viewer.command(me, 'spurt');
    }
    const row = session.qualifierResult()!.individuals.find((r) => r.runnerId === me)!;
    return { report: soloReportOf(viewer, me), timeS: row.timeS, place: row.place };
  }

  it('同じ出走券と操作なら、サーバーの再現は端末と同じタイムになる（全種目）', () => {
    const me = sampleTeam(pidOf(1), 82);
    const opp = sampleTeam(pidOf(2), 80);
    for (const ev of SOLO_EVENTS) {
      const t: SoloTicket = {
        v: 1,
        kind: 'solo',
        runId: 'r',
        cupId: '2026-W50',
        event: ev.id,
        pid: me.pid,
        issuedAt: 0,
        me: soloEntrantOf(me, 0),
        opponents: [{ ...soloEntrantOf(opp, 1), pid: opp.pid }],
      };
      const client = playSolo(t);
      expect(client.report.commands.length).toBeGreaterThan(0);
      const server = replaySolo(WORLD, t, client.report);
      expect(server.ok).toBe(true);
      if (server.ok) {
        expect(server.timeS).toBeCloseTo(client.timeS, 6);
        expect(server.place).toBe(client.place);
      }
      // 操作しないと別のタイムになる（操作が効いている）
      const idle = replaySolo(WORLD, t, { commands: [] });
      expect(idle.ok && idle.timeS !== client.timeS).toBe(true);
    }
  });

  it('障害は同じ選手の 3000m より遅い', () => {
    const me = sampleTeam(pidOf(1), 82);
    const time = (event: SoloTicket['event']) => {
      const r = replaySolo(WORLD, { v: 1, kind: 'solo', runId: 'r', cupId: '2026-W50', event, pid: me.pid, issuedAt: 0, me: soloEntrantOf(me, 0), opponents: [] }, { commands: [] });
      return r.ok ? r.timeS : 0;
    };
    expect(time('m3000sc')).toBeGreaterThan(time('m3000') * 1.02);
  });

  it('能力がすべて100で、よい特殊能力を全部持っても、操作なしなら現実の世界記録くらいまで（2026-12-25 の調整）', () => {
    const good = SPECIALS.filter((s) => s.color !== 'red').map((s) => s.id);
    const max = Object.fromEntries(Object.keys(sampleRunners('x', 80)[0].ability).map((k) => [k, 100])) as unknown as OnlineRunner['ability'];
    const me = { teamId: 'on-max', teamName: 'max', color: '#f00', runner: { id: 'on-max~s', name: 'max', ability: max, specials: good } };
    const time = (event: SoloTicket['event']) => {
      const r = replaySolo(WORLD, { v: 1, kind: 'solo', runId: 'r', cupId: '2026-W50', event, pid: 'p', issuedAt: 0, me, opponents: [] }, { commands: [] });
      return r.ok ? r.timeS : 0;
    };
    // 世界記録（2026年12月）：1500m 3:26.00、3000m障害 7:52.11、5000m 12:35.36、ハーフ 56:42
    expect(time('m1500')).toBeGreaterThan(206 * 0.99);
    expect(time('m3000sc')).toBeGreaterThan(472.11 * 0.99);
    expect(time('m5000')).toBeGreaterThan(755.36 * 0.99);
    expect(time('half')).toBeGreaterThan(3402 * 0.99);
  });

  it('API：個人の出走券 → 再現 → 種目ごとのランキング。駅伝の券とは取りかえられない', async () => {
    const ctx = setup();
    await call(ctx, 'register', { ...id(2), team: { name: '相手', runners: sampleRunners('o2', 79) } });
    await call(ctx, 'register', { ...id(1), team: { name: '自分OB', runners: sampleRunners('me', 80) } });
    const card = sampleRunners('me', 80)[3];
    expect((await call(ctx, 'solostart', { ...id(1), event: 'm800', runner: card })).status).toBe(400);
    expect((await call(ctx, 'solostart', { ...id(1), event: 'm5000', runner: { ...card, ability: { ...card.ability, speed: 150 } } })).status).toBe(400);
    const st = await call(ctx, 'solostart', { ...id(1), event: 'm5000', runner: card, label: 'ほかの名前' });
    expect(st.status).toBe(200);
    const { ticket, sig } = st.body as { ticket: string; sig: string };
    const t = parseSoloTicket(ticket)!;
    expect(t.me.runner.id).toBe(`on-${pidOf(1)}~s`);
    expect(t.me.runner.name).toBe(card.name);
    // チームを登録していれば、ランキングの名前はチーム名
    expect(t.me.teamName).toBe('自分OB');
    expect(t.opponents.map((o) => o.pid)).toEqual([pidOf(2)]);
    expect(parseTicket(ticket)).toBeNull();

    // 個人の券を駅伝の submit に出してもだめ
    expect((await call(ctx, 'submit', { ...id(1), ticket, sig, report: { order: [], directives: [] } })).status).toBe(400);

    const client = playSolo(t);
    const sub = await call(ctx, 'solosubmit', { ...id(1), ticket, sig, report: client.report });
    expect(sub.status).toBe(200);
    expect(sub.body).toMatchObject({ place: client.place, weekRank: 1, isBest: true });
    expect((sub.body as { timeS: number }).timeS).toBeCloseTo(client.timeS, 6);
    expect((await call(ctx, 'solosubmit', { ...id(1), ticket, sig, report: client.report })).status).toBe(409);

    const rk = await call(ctx, 'ranking', { pid: pidOf(1), event: 'm5000' });
    expect(rk.body).toMatchObject({ entrants: 1, rows: [{ rank: 1, name: '自分OB', runner: t.me.runner.name }] });
    expect((await call(ctx, 'ranking', { pid: pidOf(1), event: 'marathon' })).body).toMatchObject({ entrants: 0 });
    expect((await call(ctx, 'ranking', { pid: pidOf(1) })).body).toMatchObject({ entrants: 0 });

    // チームを消すと個人のランキングからも消える
    await call(ctx, 'unregister', id(1));
    expect((await call(ctx, 'ranking', { event: 'm5000' })).body).toMatchObject({ entrants: 0 });
  });

  it('API：チームを登録しなくても、選手カード1枚で走ってランキングに載る。名前がだめなら「OB」', async () => {
    const ctx = setup();
    await call(ctx, 'register', { ...id(2), team: { name: '相手', runners: sampleRunners('o2', 79) } });
    const card = { ...sampleRunners('solo', 82)[0], name: 'しね太郎' };
    const st = await call(ctx, 'solostart', { ...id(7), event: 'm1500', runner: card, label: '桜川大OB' });
    expect(st.status).toBe(200);
    const { ticket, sig } = st.body as { ticket: string; sig: string };
    const t = parseSoloTicket(ticket)!;
    expect(t.me.teamName).toBe('桜川大OB');
    expect(t.me.runner.name).toBe('OB選手1');
    const client = playSolo(t);
    const sub = await call(ctx, 'solosubmit', { ...id(7), ticket, sig, report: client.report });
    expect(sub.status).toBe(200);
    expect((await call(ctx, 'ranking', { pid: pidOf(7), event: 'm1500' })).body).toMatchObject({ me: { rank: 1 }, rows: [{ name: '桜川大OB', runner: 'OB選手1' }] });
    // 駅伝はチームが要る
    expect((await call(ctx, 'start', id(7))).status).toBe(400);
    // 使えない名前は「OB」
    const st2 = await call(ctx, 'solostart', { ...id(7), event: 'm1500', runner: card, label: 'くそ大OB' });
    expect(parseSoloTicket((st2.body as { ticket: string }).ticket)!.me.teamName).toBe('OB');
    // 記録を消せる
    expect((await call(ctx, 'unregister', id(7))).status).toBe(200);
    expect((await call(ctx, 'ranking', { event: 'm1500' })).body).toMatchObject({ entrants: 0 });
  });

  it('API：チーム名を変える（登録したチームと、今週の駅伝・個人のランキングの名前）。マイページ用に個人種目の今週の記録', async () => {
    const ctx = setup();
    const ng = prepareNgList(NG_WORDS);
    expect(checkTeamName('さくら走友会', ng)).toBeNull();
    expect(checkTeamName('', ng)).toBe('チーム名を入れてください');
    expect(checkTeamName('あいうえおかきくけこさ', ng)).toMatch(/字まで/);
    // チームを登録していない人：個人種目の名前が変わる
    const card = sampleRunners('rn', 80)[0];
    const st = await call(ctx, 'solostart', { ...id(8), event: 'm5000', runner: card, label: '桜川大OB' });
    const t = parseSoloTicket((st.body as { ticket: string }).ticket)!;
    const { ticket, sig } = st.body as { ticket: string; sig: string };
    expect((await call(ctx, 'solosubmit', { ...id(8), ticket, sig, report: playSolo(t).report })).status).toBe(200);
    expect((await call(ctx, 'rename', { ...id(8), name: 'くそチーム' })).status).toBe(400);
    expect((await call(ctx, 'rename', { ...id(9), name: 'さくら' })).status).toBe(401);
    expect((await call(ctx, 'rename', { ...id(8), name: 'さくら走友会' })).body).toEqual({ name: 'さくら走友会' });
    expect((await call(ctx, 'ranking', { event: 'm5000' })).body).toMatchObject({ rows: [{ name: 'さくら走友会' }] });
    // 登録したチームの名前も変わる
    await call(ctx, 'register', { ...id(8), team: { name: '前の名前', runners: sampleRunners('rn2', 80) } });
    await call(ctx, 'rename', { ...id(8), name: '新しい名前' });
    expect((await call(ctx, 'status', { pid: pidOf(8) })).body).toMatchObject({ myTeam: { name: '新しい名前' } });
    // detail をつけると、個人種目の今週の記録
    const detail = (await call(ctx, 'status', { pid: pidOf(8), detail: true })).body as { soloWeek: Record<string, { rank: number }> };
    expect(Object.keys(detail.soloWeek)).toEqual(['m5000']);
    expect(detail.soloWeek.m5000.rank).toBe(1);
    expect((await call(ctx, 'status', { pid: pidOf(8) })).body).not.toHaveProperty('soloWeek');
  });
});
