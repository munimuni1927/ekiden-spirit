/**
 * npm run dev のときのオンライン駅伝のサーバー（vite.config.ts がつなぐ）。保存先はメモリ（止めると消える）。
 * 開発中でも相手とランキングがあるように、見本のチームを何チームか入れておく。
 */
import { cupIdOf } from '../../src/core/online/cup';
import { teamStrength } from '../../src/core/online/team';
import { generateRoster } from '../../src/core/teams/generate';
import { OB_TEAM } from '../../src/data';
import { WORLD } from '../../src/data/world';
import { K } from './api';
import { createContext, createNodeHandler } from './node';
import { MemoryStore } from './store';

const store = new MemoryStore();
const ctx = createContext(store, 'dev-only-secret');

/** 見本の相手（架空の選手）。pid は決まった形（20字の英数字） */
async function seedSamples(): Promise<void> {
  const names = ['みほんOB', 'ためし走友会', 'テスト陸上部', 'デモ駅伝団', 'サンプルAC', '見本クラブ'];
  const cup = cupIdOf(Date.now());
  for (let i = 0; i < names.length; i++) {
    const pid = `devsample${String(i).padStart(11, '0')}`;
    const runners = generateRoster({ ...OB_TEAM, strength: 74 + i * 2 }, `dev-sample-${i}`, WORLD.names, WORLD.specials, 10).map((r) => ({
      name: r.name,
      ability: r.ability,
      specials: r.specials,
      pb: r.pb,
    }));
    const strength = teamStrength(runners);
    const timeS = 4 * 3600 + 50 * 60 + i * 37;
    await store.set(K.team(pid), JSON.stringify({ pid, name: names[i], runners, strength, updatedAt: Date.now() }));
    await store.zadd(K.teams, strength, pid);
    await store.zadd(K.rank(cup), timeS, pid);
    await store.hset(K.rankInfo(cup), pid, JSON.stringify({ name: names[i], timeS, place: 10 + i, at: Date.now() }));
  }
}

const ready = seedSamples();
const inner = createNodeHandler(() => ctx);

export async function handle(req: Parameters<typeof inner>[0], res: Parameters<typeof inner>[1]): Promise<void> {
  await ready;
  return inner(req, res);
}
