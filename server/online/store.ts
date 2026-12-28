/**
 * オンライン駅伝のサーバーの保存先。本番は Upstash Redis（REST）、テストと開発はメモリ。
 * Redis の命令のうち、使うものだけを型つきで持つ。
 */

export interface ScoredMember {
  member: string;
  score: number;
}

export interface Store {
  get(key: string): Promise<string | null>;
  mget(keys: string[]): Promise<(string | null)[]>;
  /** nx：まだ無いときだけ置く。置けたら true */
  set(key: string, value: string, opts?: { exSec?: number; nx?: boolean }): Promise<boolean>;
  del(keys: string[]): Promise<void>;
  /** 1足す。はじめて作ったときは exSec 秒で消えるようにする */
  incr(key: string, exSec: number): Promise<number>;
  expire(key: string, sec: number): Promise<void>;
  /** lt：今より小さいときだけ書きかえる */
  zadd(key: string, score: number, member: string, mode?: 'lt'): Promise<void>;
  zrem(key: string, member: string): Promise<void>;
  zscore(key: string, member: string): Promise<number | null>;
  /** 小さい順の位置（0始まり） */
  zrank(key: string, member: string): Promise<number | null>;
  zcard(key: string): Promise<number>;
  /** 小さい順に start〜stop（stop を含む） */
  zrange(key: string, start: number, stop: number): Promise<ScoredMember[]>;
  zrangeByScore(key: string, min: number, max: number, limit: number): Promise<string[]>;
  hset(key: string, field: string, value: string): Promise<void>;
  hmget(key: string, fields: string[]): Promise<(string | null)[]>;
  hdel(key: string, field: string): Promise<void>;
  /** 数を足す（引くときは負の数） */
  hincrby(key: string, field: string, by: number): Promise<void>;
  hgetall(key: string): Promise<Record<string, string>>;
  sadd(key: string, member: string): Promise<void>;
  scard(key: string): Promise<number>;
  sismember(key: string, member: string): Promise<boolean>;
}

type Val = { kind: 'str'; v: string } | { kind: 'zset'; v: Map<string, number> } | { kind: 'hash'; v: Map<string, string> } | { kind: 'set'; v: Set<string> };

/** メモリの保存先（テスト・npm run dev 用。プロセスが終わると消える） */
export class MemoryStore implements Store {
  private readonly data = new Map<string, { val: Val; expiresAt: number | null }>();

  constructor(private readonly now: () => number = () => Date.now()) {}

  private live(key: string): Val | null {
    const e = this.data.get(key);
    if (!e) return null;
    if (e.expiresAt !== null && e.expiresAt <= this.now()) {
      this.data.delete(key);
      return null;
    }
    return e.val;
  }

  private ofKind<K extends Val['kind']>(key: string, kind: K, create: boolean): Extract<Val, { kind: K }> | null {
    const v = this.live(key);
    if (v) {
      if (v.kind !== kind) throw new Error(`WRONGTYPE ${key}`);
      return v as Extract<Val, { kind: K }>;
    }
    if (!create) return null;
    const fresh = (kind === 'zset' ? { kind, v: new Map() } : kind === 'hash' ? { kind, v: new Map() } : kind === 'set' ? { kind, v: new Set() } : { kind, v: '' }) as Extract<Val, { kind: K }>;
    this.data.set(key, { val: fresh, expiresAt: null });
    return fresh;
  }

  private sorted(key: string): ScoredMember[] {
    const z = this.ofKind(key, 'zset', false);
    if (!z) return [];
    return [...z.v.entries()].map(([member, score]) => ({ member, score })).sort((a, b) => a.score - b.score || (a.member < b.member ? -1 : a.member > b.member ? 1 : 0));
  }

  async get(key: string) {
    return this.ofKind(key, 'str', false)?.v ?? null;
  }
  async mget(keys: string[]) {
    return Promise.all(keys.map((k) => this.get(k)));
  }
  async set(key: string, value: string, opts: { exSec?: number; nx?: boolean } = {}) {
    if (opts.nx && this.live(key)) return false;
    this.data.set(key, { val: { kind: 'str', v: value }, expiresAt: opts.exSec ? this.now() + opts.exSec * 1000 : null });
    return true;
  }
  async del(keys: string[]) {
    for (const k of keys) this.data.delete(k);
  }
  async incr(key: string, exSec: number) {
    const cur = await this.get(key);
    const n = (cur ? Number(cur) : 0) + 1;
    const e = this.data.get(key);
    this.data.set(key, { val: { kind: 'str', v: String(n) }, expiresAt: cur && e ? e.expiresAt : this.now() + exSec * 1000 });
    return n;
  }
  async expire(key: string, sec: number) {
    const e = this.data.get(key);
    if (e && this.live(key)) e.expiresAt = this.now() + sec * 1000;
  }
  async zadd(key: string, score: number, member: string, mode?: 'lt') {
    const z = this.ofKind(key, 'zset', true)!;
    const cur = z.v.get(member);
    if (mode === 'lt' && cur !== undefined && cur <= score) return;
    z.v.set(member, score);
  }
  async zrem(key: string, member: string) {
    this.ofKind(key, 'zset', false)?.v.delete(member);
  }
  async zscore(key: string, member: string) {
    return this.ofKind(key, 'zset', false)?.v.get(member) ?? null;
  }
  async zrank(key: string, member: string) {
    const i = this.sorted(key).findIndex((x) => x.member === member);
    return i < 0 ? null : i;
  }
  async zcard(key: string) {
    return this.ofKind(key, 'zset', false)?.v.size ?? 0;
  }
  async zrange(key: string, start: number, stop: number) {
    const all = this.sorted(key);
    return all.slice(start, stop < 0 ? all.length + stop + 1 : stop + 1);
  }
  async zrangeByScore(key: string, min: number, max: number, limit: number) {
    return this.sorted(key)
      .filter((x) => x.score >= min && x.score <= max)
      .slice(0, limit)
      .map((x) => x.member);
  }
  async hset(key: string, field: string, value: string) {
    this.ofKind(key, 'hash', true)!.v.set(field, value);
  }
  async hmget(key: string, fields: string[]) {
    const h = this.ofKind(key, 'hash', false);
    return fields.map((f) => h?.v.get(f) ?? null);
  }
  async hdel(key: string, field: string) {
    this.ofKind(key, 'hash', false)?.v.delete(field);
  }
  async hincrby(key: string, field: string, by: number) {
    const h = this.ofKind(key, 'hash', true)!;
    h.v.set(field, String(Number(h.v.get(field) ?? 0) + by));
  }
  async hgetall(key: string) {
    return Object.fromEntries(this.ofKind(key, 'hash', false)?.v ?? []);
  }
  async sadd(key: string, member: string) {
    this.ofKind(key, 'set', true)!.v.add(member);
  }
  async scard(key: string) {
    return this.ofKind(key, 'set', false)?.v.size ?? 0;
  }
  async sismember(key: string, member: string) {
    return this.ofKind(key, 'set', false)?.v.has(member) ?? false;
  }
}

/** Upstash Redis（REST API）。url と token は Vercel の Storage でつなぐと入る環境変数 */
export class UpstashStore implements Store {
  constructor(
    private readonly url: string,
    private readonly token: string,
  ) {}

  private async cmd(args: (string | number)[]): Promise<unknown> {
    const res = await fetch(this.url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args.map(String)),
    });
    const json = (await res.json()) as { result?: unknown; error?: string };
    if (!res.ok || json.error) throw new Error(`redis: ${json.error ?? res.status}`);
    return json.result;
  }

  async get(key: string) {
    return (await this.cmd(['GET', key])) as string | null;
  }
  async mget(keys: string[]) {
    if (keys.length === 0) return [];
    return (await this.cmd(['MGET', ...keys])) as (string | null)[];
  }
  async set(key: string, value: string, opts: { exSec?: number; nx?: boolean } = {}) {
    const args: (string | number)[] = ['SET', key, value];
    if (opts.exSec) args.push('EX', opts.exSec);
    if (opts.nx) args.push('NX');
    return (await this.cmd(args)) === 'OK';
  }
  async del(keys: string[]) {
    if (keys.length > 0) await this.cmd(['DEL', ...keys]);
  }
  async incr(key: string, exSec: number) {
    const n = Number(await this.cmd(['INCR', key]));
    if (n === 1) await this.cmd(['EXPIRE', key, exSec]);
    return n;
  }
  async expire(key: string, sec: number) {
    await this.cmd(['EXPIRE', key, sec]);
  }
  async zadd(key: string, score: number, member: string, mode?: 'lt') {
    await this.cmd(mode === 'lt' ? ['ZADD', key, 'LT', score, member] : ['ZADD', key, score, member]);
  }
  async zrem(key: string, member: string) {
    await this.cmd(['ZREM', key, member]);
  }
  async zscore(key: string, member: string) {
    const v = await this.cmd(['ZSCORE', key, member]);
    return v === null || v === undefined ? null : Number(v);
  }
  async zrank(key: string, member: string) {
    const v = await this.cmd(['ZRANK', key, member]);
    return v === null || v === undefined ? null : Number(v);
  }
  async zcard(key: string) {
    return Number(await this.cmd(['ZCARD', key]));
  }
  async zrange(key: string, start: number, stop: number) {
    const flat = (await this.cmd(['ZRANGE', key, start, stop, 'WITHSCORES'])) as string[];
    const out: ScoredMember[] = [];
    for (let i = 0; i + 1 < flat.length; i += 2) out.push({ member: flat[i], score: Number(flat[i + 1]) });
    return out;
  }
  async zrangeByScore(key: string, min: number, max: number, limit: number) {
    return (await this.cmd(['ZRANGE', key, min, max, 'BYSCORE', 'LIMIT', 0, limit])) as string[];
  }
  async hset(key: string, field: string, value: string) {
    await this.cmd(['HSET', key, field, value]);
  }
  async hmget(key: string, fields: string[]) {
    if (fields.length === 0) return [];
    return (await this.cmd(['HMGET', key, ...fields])) as (string | null)[];
  }
  async hdel(key: string, field: string) {
    await this.cmd(['HDEL', key, field]);
  }
  async hincrby(key: string, field: string, by: number) {
    await this.cmd(['HINCRBY', key, field, by]);
  }
  async hgetall(key: string) {
    const flat = (await this.cmd(['HGETALL', key])) as string[];
    const out: Record<string, string> = {};
    for (let i = 0; i + 1 < flat.length; i += 2) out[flat[i]] = flat[i + 1];
    return out;
  }
  async sadd(key: string, member: string) {
    await this.cmd(['SADD', key, member]);
  }
  async scard(key: string) {
    return Number(await this.cmd(['SCARD', key]));
  }
  async sismember(key: string, member: string) {
    return Number(await this.cmd(['SISMEMBER', key, member])) === 1;
  }
}

/** 環境変数から Upstash の保存先を作る（Vercel の Upstash 連携は KV_REST_API_*、Upstash 直のときは UPSTASH_REDIS_REST_*） */
export function upstashFromEnv(env: Record<string, string | undefined>): UpstashStore | null {
  const url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL;
  const token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? new UpstashStore(url, token) : null;
}
