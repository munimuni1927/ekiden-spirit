/**
 * 新春イベントの順位予想の答え（実際の H根駅伝の総合順位）を、オンラインのサーバーの保存先（Upstash）に入れる（spec 6-18）。
 * 大会が終わったら（1/3 の夕方）、総合の順に大学の ID（src/data/events/hakone-2027.json の id）を並べて動かす：
 *
 *   KV_REST_API_URL=... KV_REST_API_TOKEN=... npx vite-node scripts/set-hakone-result.ts aoyama kokugakuin juntendo ...
 *
 * 出場20校ぜんぶを並べる（総合順位ぜんぶの予想の答え合わせに使うため。途中棄権の大学は最後に）。ID がまちがっていたり、足りなかったりしたら何も入れずに止まる。引数なしなら今入っている答えを見せる。
 * Upstash の画面（Data Browser の CLI）で `SET ek:event:2027ny:hakone '["aoyama","kokugakuin",...]'` と打っても同じ。
 */
import { cleanTop } from '../src/core/events/newyear';
import { PREDICT_FIELD } from '../src/data';
import { K } from '../server/online/api';
import { upstashFromEnv } from '../server/online/store';

const store = upstashFromEnv(process.env);
if (!store) {
  console.error('KV_REST_API_URL と KV_REST_API_TOKEN（または UPSTASH_REDIS_REST_URL / _TOKEN）を入れて動かしてください');
  process.exit(1);
}
const key = K.eventHakone(PREDICT_FIELD.eventId);
const ids = process.argv.slice(2);
if (ids.length === 0) {
  console.log(key, '=', await store.get(key));
  process.exit(0);
}
const bad = ids.filter((id) => !PREDICT_FIELD.teams.some((t) => t.id === id));
const top = cleanTop(ids, PREDICT_FIELD);
if (bad.length > 0 || !top || top.length !== ids.length || top.length !== PREDICT_FIELD.teams.length) {
  console.error(`ID がまちがっているか、重なっているか、${PREDICT_FIELD.teams.length}校に足りません：`, bad.join(', ') || `${ids.length}校`);
  console.error('使える ID：', PREDICT_FIELD.teams.map((t) => `${t.id}（${t.short}）`).join(' '));
  process.exit(1);
}
await store.set(key, JSON.stringify(top));
console.log('入れました：', top.map((id, i) => `${i + 1}位 ${PREDICT_FIELD.teams.find((t) => t.id === id)?.short}`).join('、'));
