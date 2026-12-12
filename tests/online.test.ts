import { describe, expect, it } from 'vitest';
import { cupIdOf, cupLabel, cupRange, cupSeason, prevCupId } from '../src/core/online/cup';
import { containsNg, prepareNgList } from '../src/core/online/ngwords';
import { buildCupSession, replayCup, runReportOf, sanitizeTeam, teamStrength, type OnlineRunner, type OnlineTeam, type RaceTicket } from '../src/core/online/team';
import type { EkidenDayViewer } from '../src/core/race/viewer';
import { parseTicket } from '../src/core/services/online';
import { generateRoster } from '../src/core/teams/generate';
import { NG_WORDS, OB_TEAM, SPECIALS } from '../src/data';
import { WORLD } from '../src/data/world';
import { handleOnline, type ApiContext } from '../server/online/api';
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
  const call = (ctx: ApiContext, action: string, body: unknown) => handleOnline(ctx, action, body, '1.2.3.4');
  const id = (n: number) => ({ pid: pidOf(n), secret: secretOf(n) });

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
