/**
 * オンライン駅伝（spec 6-9）のサーバーの中身。HTTP の形には依存しない（node.ts がつなぐ）。
 * 大事なこと：タイムは端末から受け取らない。出走券（署名つき）とオーダー・指示から、サーバーでレースを再現する。
 */
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { BALANCE } from '../../src/core/balance';
import { cupIdOf, cupLabel, cupRange, isCupId, jstDateKey } from '../../src/core/online/cup';
import { SIM_VERSION, simVersionOf } from '../../src/core/online/version';
import { cleanPicks, isYamaCupId, voteOpen, YAMA_CUP_ID, type PredictField, type VoteTally, yamaOpen, yamaRange, yamaUntilLabel } from '../../src/core/events/newyear';
import { bestRunnerIndex, replaySolo, soloEntrantOf, soloEntrantOfRunner, type SoloTicket } from '../../src/core/online/solo';
import { overallOf } from '../../src/core/runner/ability';
import {
  checkTeamName,
  isPid,
  isSecret,
  replayCup,
  sanitizeLabel,
  sanitizeRunner,
  sanitizeTeam,
  teamIdOf,
  teamStrength,
  type OnlineRunner,
  type OnlineTeam,
  type RaceTicket,
} from '../../src/core/online/team';
import type { WorldData } from '../../src/core/race/season';
import { isSoloEvent, SOLO_EVENTS, soloEvent, YAMA_EVENT, type SoloEventId } from '../../src/core/race/solo';
import type { CupInfo, MyTeamInfo, RankingData, RankingRow, StatusData } from '../../src/core/services/online';
import type { Store } from './store';

const B = BALANCE.online;
const SB = B.solo;
const DAY_S = 86_400;

export interface ApiContext {
  store: Store;
  /** 出走券に署名する鍵 */
  signKey: string;
  world: WorldData;
  /** 順位予想の出場校（みんなの予想） */
  predictField: PredictField;
  /** prepareNgList した使えない言葉 */
  ng: readonly string[];
  /** 実在する特殊能力の ID */
  specialIds: ReadonlySet<string>;
  now(): number;
}

export interface ApiResponse {
  status: number;
  body: unknown;
}

/** サーバーに残すチーム */
interface StoredTeam {
  pid: string;
  name: string;
  runners: OnlineRunner[];
  strength: number;
  updatedAt: number;
}

interface RankInfo {
  name: string;
  /** 個人種目：走った選手 */
  runner?: string;
  /** 個人種目：走った選手が留学生 */
  intl?: boolean;
  timeS: number;
  place: number;
  at: number;
}

/** 保存先のキーの名前 */
export const K = {
  auth: (pid: string) => `ek:auth:${pid}`,
  team: (pid: string) => `ek:team:${pid}`,
  teams: 'ek:teams',
  hidden: 'ek:hidden',
  reports: (pid: string) => `ek:reports:${pid}`,
  runs: (pid: string, day: string) => `ek:runs:${pid}:${day}`,
  newPlayers: (ip: string, day: string) => `ek:newp:${ip}:${day}`,
  used: (runId: string) => `ek:used:${runId}`,
  rank: (cup: string) => `ek:rank:${cup}`,
  rankInfo: (cup: string) => `ek:rinfo:${cup}`,
  /** 新春イベントの順位予想の答え（実際の総合順位の大学 ID の JSON 配列）。大会のあとに手で入れる（spec 6-18） */
  eventHakone: (eventId: string) => `ek:event:${eventId}:hakone`,
  /** みんなの予想（spec 6-24）：一人ひとりの予想（変えたときに数えなおすため）と、大学ごとの数 */
  eventVotes: (eventId: string) => `ek:event:${eventId}:votes`,
  eventTally: (eventId: string) => `ek:event:${eventId}:tally`,
  voteLock: (pid: string) => `ek:vlock:${pid}`,
  /** 個人種目 */
  soloRuns: (pid: string, day: string) => `ek:sruns:${pid}:${day}`,
  soloRank: (cup: string, ev: string) => `ek:srank:${cup}:${ev}`,
  soloRankInfo: (cup: string, ev: string) => `ek:srinfo:${cup}:${ev}`,
};

/** 1つの IP から1日に作れる新しいプレイヤーの数（いたずらの大量登録を防ぐ） */
const NEW_PLAYERS_PER_IP = 30;

const ok = (body: unknown): ApiResponse => ({ status: 200, body });
const fail = (status: number, error: string, message?: string): ApiResponse => ({ status, body: { error, message } });

function sha256(s: string): string {
  return createHash('sha256').update(s).digest('hex');
}

export function signTicket(key: string, ticket: string): string {
  return createHmac('sha256', key).update(ticket).digest('base64url');
}

function sameSig(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

function cupInfo(id: string): CupInfo {
  // 新春イベントの山上りは、週ではなくイベントの期間でまとめる（spec 6-18）
  if (isYamaCupId(id)) return { id, label: `新春の期間（${yamaUntilLabel()}）`, ...yamaRange() };
  const { startMs, endMs } = cupRange(id);
  return { id, label: cupLabel(id), startMs, endMs };
}

function teamInfo(t: StoredTeam): MyTeamInfo {
  return { name: t.name, count: t.runners.length, strength: t.strength, updatedAt: t.updatedAt };
}

function parseJson<T>(s: string | null): T | null {
  if (!s) return null;
  try {
    return JSON.parse(s) as T;
  } catch {
    return null;
  }
}

function toOnlineTeam(t: StoredTeam): OnlineTeam {
  return { id: teamIdOf(t.pid), pid: t.pid, name: t.name, runners: t.runners, strength: t.strength };
}

/** 身分の確かめ。register のときだけ、はじめてのプレイヤーを作れる */
async function auth(ctx: ApiContext, body: Record<string, unknown>, create = false, ip = ''): Promise<{ pid: string } | ApiResponse> {
  const { pid, secret } = body;
  if (!isPid(pid) || !isSecret(secret)) return fail(400, 'bad_identity');
  const want = sha256(secret);
  const have = await ctx.store.get(K.auth(pid));
  if (have === null) {
    if (!create) return fail(401, 'unknown_player', 'チームが登録されていません');
    const day = jstDateKey(ctx.now());
    if (ip && (await ctx.store.incr(K.newPlayers(ip, day), 2 * DAY_S)) > NEW_PLAYERS_PER_IP) return fail(429, 'too_many', 'しばらくしてからもう一度ためしてください');
    if (!(await ctx.store.set(K.auth(pid), want, { nx: true }))) return fail(401, 'bad_identity');
    return { pid };
  }
  if (!sameSig(have, want)) return fail(401, 'bad_identity');
  return { pid };
}

const isResp = (x: unknown): x is ApiResponse => !!x && typeof x === 'object' && 'status' in x;

/** 通報がたまったチームを、相手の候補と今週のランキングから外す */
async function hideTeam(ctx: ApiContext, pid: string): Promise<void> {
  const cup = cupIdOf(ctx.now());
  await ctx.store.sadd(K.hidden, pid);
  await ctx.store.zrem(K.teams, pid);
  await ctx.store.zrem(K.rank(cup), pid);
  await ctx.store.hdel(K.rankInfo(cup), pid);
  await removeSoloRanks(ctx, cup, pid);
}

/** 今週の個人種目のランキング（と新春イベントの山上りのランキング）から外す */
async function removeSoloRanks(ctx: ApiContext, cup: string, pid: string): Promise<void> {
  for (const [c, ev] of [...SOLO_EVENTS.map((e) => [cup, e.id] as const), [YAMA_CUP_ID, YAMA_EVENT.id] as const]) {
    await ctx.store.zrem(K.soloRank(c, ev), pid);
    await ctx.store.hdel(K.soloRankInfo(c, ev), pid);
  }
}

async function status(ctx: ApiContext, body: Record<string, unknown>): Promise<ApiResponse> {
  const now = ctx.now();
  const cup = cupIdOf(now);
  const pid = isPid(body.pid) ? body.pid : null;
  const out: StatusData = { cup: cupInfo(cup), teamCount: await ctx.store.zcard(K.teams), myTeam: null, myBest: null, runsLeft: B.runsPerDay, soloRunsLeft: SB.runsPerDay };
  if (pid) {
    const team = parseJson<StoredTeam>(await ctx.store.get(K.team(pid)));
    if (team) out.myTeam = teamInfo(team);
    const best = await ctx.store.zscore(K.rank(cup), pid);
    if (best !== null) {
      const rank = (await ctx.store.zrank(K.rank(cup), pid)) ?? 0;
      out.myBest = { timeS: best, rank: rank + 1, entrants: await ctx.store.zcard(K.rank(cup)) };
    }
    const used = Number((await ctx.store.get(K.runs(pid, jstDateKey(now)))) ?? 0);
    out.runsLeft = Math.max(0, B.runsPerDay - used);
    const soloUsed = Number((await ctx.store.get(K.soloRuns(pid, jstDateKey(now)))) ?? 0);
    out.soloRunsLeft = Math.max(0, SB.runsPerDay - soloUsed);
    if (body.detail === true) {
      const week: NonNullable<StatusData['soloWeek']> = {};
      for (const ev of SOLO_EVENTS) {
        const rk = K.soloRank(cup, ev.id);
        const s = await ctx.store.zscore(rk, pid);
        if (s === null) continue;
        const r = (await ctx.store.zrank(rk, pid)) ?? 0;
        week[ev.id] = { timeS: s, rank: r + 1, entrants: await ctx.store.zcard(rk) };
      }
      out.soloWeek = week;
    }
  }
  return ok(out);
}

/**
 * チーム名を変える（マイページ）。登録したチームがあればその名前を、今週のランキング（駅伝・個人）に載っていればそこの名前も変える。
 * 登録していない人も、個人種目のランキングの名前が変わる
 */
async function rename(ctx: ApiContext, body: Record<string, unknown>): Promise<ApiResponse> {
  const bad = checkTeamName(body.name, ctx.ng);
  if (bad) return fail(400, 'bad_name', bad);
  const a = await auth(ctx, body);
  if (isResp(a)) return a;
  const name = (body.name as string).trim();
  const team = parseJson<StoredTeam>(await ctx.store.get(K.team(a.pid)));
  if (team) await ctx.store.set(K.team(a.pid), JSON.stringify({ ...team, name, updatedAt: ctx.now() }));
  const cup = cupIdOf(ctx.now());
  for (const key of [K.rankInfo(cup), ...SOLO_EVENTS.map((e) => K.soloRankInfo(cup, e.id)), K.soloRankInfo(YAMA_CUP_ID, YAMA_EVENT.id)]) {
    const [cur] = await ctx.store.hmget(key, [a.pid]);
    const info = parseJson<RankInfo>(cur);
    if (info) await ctx.store.hset(key, a.pid, JSON.stringify({ ...info, name }));
  }
  return ok({ name });
}

async function register(ctx: ApiContext, body: Record<string, unknown>, ip: string): Promise<ApiResponse> {
  // 形を先に確かめる（だめなら、新しいプレイヤーも作らない）
  const s = sanitizeTeam(body.team, ctx.ng, ctx.specialIds);
  if (!s.ok) return fail(400, 'bad_team', s.error);
  const a = await auth(ctx, body, true, ip);
  if (isResp(a)) return a;
  const team: StoredTeam = { pid: a.pid, name: s.name, runners: s.runners, strength: teamStrength(s.runners), updatedAt: ctx.now() };
  await ctx.store.set(K.team(a.pid), JSON.stringify(team));
  if (!(await ctx.store.sismember(K.hidden, a.pid))) await ctx.store.zadd(K.teams, team.strength, a.pid);
  return ok({ team: teamInfo(team), renamed: s.renamed });
}

async function unregister(ctx: ApiContext, body: Record<string, unknown>): Promise<ApiResponse> {
  const a = await auth(ctx, body);
  if (isResp(a)) return a;
  const cup = cupIdOf(ctx.now());
  const had = (await ctx.store.get(K.team(a.pid))) !== null;
  await ctx.store.del([K.team(a.pid)]);
  await ctx.store.zrem(K.teams, a.pid);
  await ctx.store.zrem(K.rank(cup), a.pid);
  await ctx.store.hdel(K.rankInfo(cup), a.pid);
  await removeSoloRanks(ctx, cup, a.pid);
  await setVote(ctx, a.pid, null);
  return ok({ removed: had });
}

/** 相手を選ぶ：強さの近いチームから。足りなければ幅を広げる */
async function pickOpponents(ctx: ApiContext, me: StoredTeam, blocked: Set<string>): Promise<OnlineTeam[]> {
  const usable = (ids: string[]) => ids.filter((id) => id !== me.pid && !blocked.has(id));
  let ids: string[] = [];
  for (const w of [B.strengthWindow, B.strengthWindow * 3]) {
    ids = usable(await ctx.store.zrangeByScore(K.teams, me.strength - w, me.strength + w, B.candidates));
    if (ids.length >= B.opponents) break;
  }
  if (ids.length < B.opponents) ids = usable((await ctx.store.zrange(K.teams, 0, B.candidates - 1)).map((x) => x.member));
  // 無作為に並べかえて先頭から
  for (let i = ids.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  const picked = ids.slice(0, B.opponents);
  const raw = await ctx.store.mget(picked.map(K.team));
  return raw
    .map((s) => parseJson<StoredTeam>(s))
    .filter((t): t is StoredTeam => !!t)
    .map(toOnlineTeam);
}

async function start(ctx: ApiContext, body: Record<string, unknown>): Promise<ApiResponse> {
  const a = await auth(ctx, body);
  if (isResp(a)) return a;
  const me = parseJson<StoredTeam>(await ctx.store.get(K.team(a.pid)));
  if (!me) return fail(400, 'no_team', 'チームが登録されていません');
  const now = ctx.now();
  const runs = await ctx.store.incr(K.runs(a.pid, jstDateKey(now)), 2 * DAY_S);
  if (runs > B.runsPerDay) return fail(429, 'daily_limit', `公式のレースは1日${B.runsPerDay}回までです`);
  const blocked = new Set(Array.isArray(body.blocked) ? body.blocked.filter(isPid).slice(0, 500) : []);
  const ticket: RaceTicket = {
    v: 1,
    runId: randomBytes(12).toString('base64url'),
    cupId: cupIdOf(now),
    pid: a.pid,
    issuedAt: now,
    me: toOnlineTeam(me),
    opponents: await pickOpponents(ctx, me, blocked),
  };
  const text = JSON.stringify(ticket);
  return ok({ ticket: text, sig: signTicket(ctx.signKey, text) });
}

async function submit(ctx: ApiContext, body: Record<string, unknown>): Promise<ApiResponse> {
  const a = await auth(ctx, body);
  if (isResp(a)) return a;
  const { ticket: text, sig } = body;
  if (typeof text !== 'string' || typeof sig !== 'string' || text.length > 600_000) return fail(400, 'bad_ticket');
  if (!sameSig(signTicket(ctx.signKey, text), sig)) return fail(400, 'bad_ticket', '出走券が正しくありません');
  const ticket = parseJson<RaceTicket>(text);
  if (!ticket || 'kind' in ticket || ticket.pid !== a.pid || !isCupId(ticket.cupId)) return fail(400, 'bad_ticket');
  const now = ctx.now();
  if (now > ticket.issuedAt + B.ticketHours * 3600_000) return fail(400, 'expired', '出走券の期限が切れました（24時間）');
  if (!(await ctx.store.set(K.used(ticket.runId), '1', { nx: true, exSec: (B.ticketHours + 1) * 3600 }))) return fail(409, 'used', 'このレースの記録はもう送ってあります');

  const r = replayCup(ctx.world, ticket, body.report);
  if (!r.ok) return fail(400, r.error, '記録を確かめられませんでした');

  const cup = ticket.cupId;
  const keep = B.keepCupDays * DAY_S;
  const hidden = await ctx.store.sismember(K.hidden, a.pid);
  const registered = (await ctx.store.get(K.team(a.pid))) !== null;
  const before = await ctx.store.zscore(K.rank(cup), a.pid);
  const isBest = before === null || r.timeS < before;
  if (!hidden && registered) {
    await ctx.store.zadd(K.rank(cup), r.timeS, a.pid, 'lt');
    if (isBest) {
      const info: RankInfo = { name: ticket.me.name, timeS: r.timeS, place: r.place, at: now };
      await ctx.store.hset(K.rankInfo(cup), a.pid, JSON.stringify(info));
    }
    await ctx.store.expire(K.rank(cup), keep);
    await ctx.store.expire(K.rankInfo(cup), keep);
  }
  const best = (await ctx.store.zscore(K.rank(cup), a.pid)) ?? r.timeS;
  const rank = await ctx.store.zrank(K.rank(cup), a.pid);
  return ok({ timeS: r.timeS, place: r.place, weekRank: rank === null ? 0 : rank + 1, entrants: await ctx.store.zcard(K.rank(cup)), bestTimeS: best, isBest });
}

async function ranking(ctx: ApiContext, body: Record<string, unknown>): Promise<ApiResponse> {
  if (body.event !== undefined && body.event !== null && !isSoloEvent(body.event)) return fail(400, 'bad_event');
  const ev = isSoloEvent(body.event) ? body.event : null;
  // 期間限定の種目（山上り）は、イベントの期間で1つのランキング
  const limited = ev !== null && soloEvent(ev).limited === true;
  const cup = limited ? YAMA_CUP_ID : isCupId(body.cupId) ? body.cupId : cupIdOf(ctx.now());
  const rankKey = ev ? K.soloRank(cup, ev) : K.rank(cup);
  const top = await ctx.store.zrange(rankKey, 0, B.rankingTop - 1);
  const infos = await ctx.store.hmget(
    ev ? K.soloRankInfo(cup, ev) : K.rankInfo(cup),
    top.map((x) => x.member),
  );
  const rows: RankingRow[] = top.map((x, i) => {
    const info = parseJson<RankInfo>(infos[i]);
    return { rank: i + 1, pid: x.member, name: info?.name ?? '?', ...(info?.runner ? { runner: info.runner } : {}), ...(info?.intl ? { intl: true } : {}), timeS: x.score, place: info?.place ?? 0 };
  });
  let me: RankingData['me'] = null;
  if (isPid(body.pid)) {
    const s = await ctx.store.zscore(rankKey, body.pid);
    const r = await ctx.store.zrank(rankKey, body.pid);
    if (s !== null && r !== null) me = { rank: r + 1, timeS: s };
  }
  const out: RankingData = { cup: cupInfo(cup), rows, me, entrants: await ctx.store.zcard(rankKey) };
  return ok(out);
}

/** 個人種目の相手：強さの近いチームから、その種目にいちばん合う選手を1人ずつ */
async function pickSoloOpponents(ctx: ApiContext, pid: string, strength: number, event: SoloEventId, blocked: Set<string>): Promise<SoloTicket['opponents']> {
  const usable = (ids: string[]) => ids.filter((id) => id !== pid && !blocked.has(id));
  let ids: string[] = [];
  for (const w of [B.strengthWindow, B.strengthWindow * 3]) {
    ids = usable(await ctx.store.zrangeByScore(K.teams, strength - w, strength + w, B.candidates));
    if (ids.length >= SB.opponents) break;
  }
  if (ids.length < SB.opponents) ids = usable((await ctx.store.zrange(K.teams, 0, B.candidates - 1)).map((x) => x.member));
  for (let i = ids.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  const raw = await ctx.store.mget(ids.slice(0, SB.opponents).map(K.team));
  return raw
    .map((s) => parseJson<StoredTeam>(s))
    .filter((t): t is StoredTeam => !!t && t.runners.length > 0)
    .map((t) => {
      const team = toOnlineTeam(t);
      return { ...soloEntrantOf(team, bestRunnerIndex(team, event, ctx.world)), pid: t.pid };
    });
}

/**
 * 個人種目の出走券。チームの登録はいらない（選手カード1枚を送る。はじめての人はここでプレイヤーを作る）。
 * ランキングに出す名前は、登録したチームがあればそのチーム名、なければ送られた名前（「◯◯大OB」）
 */
async function soloStart(ctx: ApiContext, body: Record<string, unknown>, ip: string): Promise<ApiResponse> {
  // 形を先に確かめる（だめなら、新しいプレイヤーも作らない）
  if (!isSoloEvent(body.event)) return fail(400, 'bad_event');
  const limited = soloEvent(body.event).limited === true;
  if (limited && !yamaOpen(ctx.now())) return fail(400, 'event_closed', 'この種目の期間は終わりました');
  const rr = sanitizeRunner(body.runner, 0, ctx.ng, ctx.specialIds);
  if (!rr.ok) return fail(400, 'bad_runner', rr.error);
  const a = await auth(ctx, body, true, ip);
  if (isResp(a)) return a;
  const team = parseJson<StoredTeam>(await ctx.store.get(K.team(a.pid)));
  const label = team?.name ?? sanitizeLabel(body.label, ctx.ng) ?? 'OB';
  const now = ctx.now();
  const runs = await ctx.store.incr(K.soloRuns(a.pid, jstDateKey(now)), 2 * DAY_S);
  if (runs > SB.runsPerDay) return fail(429, 'daily_limit', `個人種目の公式のレースは1日${SB.runsPerDay}回までです`);
  const blocked = new Set(Array.isArray(body.blocked) ? body.blocked.filter(isPid).slice(0, 500) : []);
  const ticket: SoloTicket = {
    v: 1,
    kind: 'solo',
    runId: randomBytes(12).toString('base64url'),
    cupId: limited ? YAMA_CUP_ID : cupIdOf(now),
    event: body.event,
    pid: a.pid,
    issuedAt: now,
    me: soloEntrantOfRunner(a.pid, label, rr.runner),
    opponents: await pickSoloOpponents(ctx, a.pid, overallOf(rr.runner.ability), body.event, blocked),
  };
  const text = JSON.stringify(ticket);
  return ok({ ticket: text, sig: signTicket(ctx.signKey, text) });
}

async function soloSubmit(ctx: ApiContext, body: Record<string, unknown>): Promise<ApiResponse> {
  const a = await auth(ctx, body);
  if (isResp(a)) return a;
  const { ticket: text, sig } = body;
  if (typeof text !== 'string' || typeof sig !== 'string' || text.length > 200_000) return fail(400, 'bad_ticket');
  if (!sameSig(signTicket(ctx.signKey, text), sig)) return fail(400, 'bad_ticket', '出走券が正しくありません');
  const ticket = parseJson<SoloTicket>(text);
  if (!ticket || ticket.kind !== 'solo' || ticket.pid !== a.pid || !isSoloEvent(ticket.event)) return fail(400, 'bad_ticket');
  // 期間限定の種目はイベントの ID、いつもの種目は週の ID でなければだめ
  if (soloEvent(ticket.event).limited ? !isYamaCupId(ticket.cupId) : !isCupId(ticket.cupId)) return fail(400, 'bad_ticket');
  const now = ctx.now();
  if (now > ticket.issuedAt + B.ticketHours * 3600_000) return fail(400, 'expired', '出走券の期限が切れました（24時間）');
  if (!(await ctx.store.set(K.used(ticket.runId), '1', { nx: true, exSec: (B.ticketHours + 1) * 3600 }))) return fail(409, 'used', 'このレースの記録はもう送ってあります');

  const r = replaySolo(ctx.world, ticket, body.report);
  if (!r.ok) return fail(400, r.error, '記録を確かめられませんでした');

  const cup = ticket.cupId;
  const rk = K.soloRank(cup, ticket.event);
  const ik = K.soloRankInfo(cup, ticket.event);
  const keep = B.keepCupDays * DAY_S;
  // 個人種目はチームを登録していなくてもランキングに載る（通報で隠された人は載らない）
  const hidden = await ctx.store.sismember(K.hidden, a.pid);
  const before = await ctx.store.zscore(rk, a.pid);
  const isBest = before === null || r.timeS < before;
  if (!hidden) {
    await ctx.store.zadd(rk, r.timeS, a.pid, 'lt');
    if (isBest) {
      const info: RankInfo = { name: ticket.me.teamName, runner: ticket.me.runner.name, ...(ticket.me.runner.international ? { intl: true } : {}), timeS: r.timeS, place: r.place, at: now };
      await ctx.store.hset(ik, a.pid, JSON.stringify(info));
    }
    await ctx.store.expire(rk, keep);
    await ctx.store.expire(ik, keep);
  }
  const best = (await ctx.store.zscore(rk, a.pid)) ?? r.timeS;
  const rank = await ctx.store.zrank(rk, a.pid);
  return ok({ timeS: r.timeS, place: r.place, weekRank: rank === null ? 0 : rank + 1, entrants: await ctx.store.zcard(rk), bestTimeS: best, isBest });
}

/** みんなの予想の保存を残す長さ（イベントが終わったら消えるように） */
const VOTE_KEEP_S = 60 * DAY_S;

/** 予想を入れかえる（null なら取り消す）。前の予想のぶんを引いてから足す */
async function setVote(ctx: ApiContext, pid: string, picks: readonly string[] | null): Promise<void> {
  const ev = ctx.predictField.eventId;
  const vk = K.eventVotes(ev);
  const tk = K.eventTally(ev);
  const cur = parseJson<string[]>((await ctx.store.hmget(vk, [pid]))[0]);
  if (!cur && !picks) return;
  if (cur && picks && cur.join() === picks.join()) return;
  if (picks) await ctx.store.hset(vk, pid, JSON.stringify(picks));
  else await ctx.store.hdel(vk, pid);
  for (let i = 0; i < 3; i++) {
    if (cur?.[i] === picks?.[i]) continue;
    if (cur) await ctx.store.hincrby(tk, `${i}:${cur[i]}`, -1);
    if (picks) await ctx.store.hincrby(tk, `${i}:${picks[i]}`, 1);
  }
  if (!cur || !picks) await ctx.store.hincrby(tk, 'n', picks ? 1 : -1);
  await ctx.store.expire(vk, VOTE_KEEP_S);
  await ctx.store.expire(tk, VOTE_KEEP_S);
}

async function voteTally(ctx: ApiContext): Promise<VoteTally> {
  const raw = await ctx.store.hgetall(K.eventTally(ctx.predictField.eventId));
  const out: VoteTally = { total: Math.max(0, Number(raw.n ?? 0)), place: [{}, {}, {}] };
  for (const t of ctx.predictField.teams) {
    for (let i = 0; i < 3; i++) {
      const n = Number(raw[`${i}:${t.id}`] ?? 0);
      if (n > 0) out.place[i][t.id] = n;
    }
  }
  return out;
}

/** みんなの予想：数だけを返す（だれがどう予想したかは返さない） */
async function votes(ctx: ApiContext, body: Record<string, unknown>): Promise<ApiResponse> {
  if (body.id !== ctx.predictField.eventId) return fail(400, 'bad_event');
  return ok(await voteTally(ctx));
}

/** 自分の予想を、みんなの予想に数える（何度でも入れかえられる）。ごほうびには関係しない */
async function vote(ctx: ApiContext, body: Record<string, unknown>, ip: string): Promise<ApiResponse> {
  if (body.id !== ctx.predictField.eventId) return fail(400, 'bad_event');
  if (!voteOpen(ctx.now())) return fail(400, 'event_closed', '予想の期間は終わりました');
  const picks = cleanPicks(body.picks, ctx.predictField);
  if (!picks) return fail(400, 'bad_picks');
  const a = await auth(ctx, body, true, ip);
  if (isResp(a)) return a;
  // 同じ人の予想が同時に届いて、二重に数えるのを防ぐ
  const lock = K.voteLock(a.pid);
  if (!(await ctx.store.set(lock, '1', { nx: true, exSec: 10 }))) return fail(429, 'busy', 'しばらくしてからもう一度ためしてください');
  try {
    await setVote(ctx, a.pid, picks);
  } finally {
    await ctx.store.del([lock]);
  }
  return ok(await voteTally(ctx));
}

/** 新春イベントの順位予想の答え。まだ入っていなければ hakone は null。古い端末でも呼べる（読むだけ） */
async function eventResult(ctx: ApiContext, body: Record<string, unknown>): Promise<ApiResponse> {
  const id = body.id;
  if (typeof id !== 'string' || !/^[a-z0-9-]{1,24}$/.test(id)) return fail(400, 'bad_event');
  const raw = await ctx.store.get(K.eventHakone(id));
  let hakone: string[] | null = null;
  if (raw) {
    try {
      const a: unknown = JSON.parse(raw);
      if (Array.isArray(a) && a.every((x) => typeof x === 'string')) hakone = (a as string[]).slice(0, 30);
    } catch {
      hakone = null;
    }
  }
  return ok({ hakone });
}

async function report(ctx: ApiContext, body: Record<string, unknown>): Promise<ApiResponse> {
  const a = await auth(ctx, body);
  if (isResp(a)) return a;
  const target = body.target;
  if (!isPid(target) || target === a.pid) return fail(400, 'bad_target');
  await ctx.store.sadd(K.reports(target), a.pid);
  const n = await ctx.store.scard(K.reports(target));
  const hidden = n >= B.reportsToHide;
  if (hidden) await hideTeam(ctx, target);
  return ok({ hidden });
}

/** 計算の版を確かめる操作（レースを始める・記録を送る）。ランキング・登録などは古い端末でも使える */
const RACE_ACTIONS: readonly string[] = ['start', 'submit', 'solostart', 'solosubmit'];

/** 古い端末にも出せるよう、文はサーバーから送る（端末は message があればそのまま出す） */
export const UPDATE_REQUIRED_MESSAGE = 'ゲームの計算が新しくなりました。アプリを最新の版に更新してください（ブラウザ版はページを読み込み直してください）';
export const SERVER_OLD_MESSAGE = 'サーバーの更新中です。しばらくしてから、もう一度ためしてください';

export const ACTIONS = ['status', 'register', 'unregister', 'start', 'submit', 'ranking', 'report', 'solostart', 'solosubmit', 'rename', 'event', 'vote', 'votes'] as const;
export type Action = (typeof ACTIONS)[number];

export function isAction(s: string): s is Action {
  return (ACTIONS as readonly string[]).includes(s);
}

/** 1つの API 呼び出し。body は JSON を読んだもの。ip は新しいプレイヤーの数の制限に使う */
export async function handleOnline(ctx: ApiContext, action: string, body: unknown, ip = ''): Promise<ApiResponse> {
  if (!isAction(action)) return fail(404, 'not_found');
  const b = body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  if (RACE_ACTIONS.includes(action)) {
    const v = simVersionOf(b);
    if (v < SIM_VERSION) return fail(426, 'update_required', UPDATE_REQUIRED_MESSAGE);
    if (v > SIM_VERSION) return fail(503, 'server_old', SERVER_OLD_MESSAGE);
  }
  switch (action) {
    case 'status':
      return status(ctx, b);
    case 'register':
      return register(ctx, b, ip);
    case 'unregister':
      return unregister(ctx, b);
    case 'start':
      return start(ctx, b);
    case 'submit':
      return submit(ctx, b);
    case 'ranking':
      return ranking(ctx, b);
    case 'report':
      return report(ctx, b);
    case 'solostart':
      return soloStart(ctx, b, ip);
    case 'rename':
      return rename(ctx, b);
    case 'solosubmit':
      return soloSubmit(ctx, b);
    case 'event':
      return eventResult(ctx, b);
    case 'vote':
      return vote(ctx, b, ip);
    case 'votes':
      return votes(ctx, b);
  }
}
