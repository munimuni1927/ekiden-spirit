/**
 * Vercel の関数 /api/online/*（scripts/vercel-output.ts がこのファイルを1つの JS にまとめる）。
 * 保存先は Upstash Redis（Vercel の Storage でつなぐと環境変数が入る）。無ければ「準備中」を返す。
 */
import { createContext, createNodeHandler } from './online/node';
import { upstashFromEnv } from './online/store';
import type { ApiContext } from './online/api';

let ctx: ApiContext | null | undefined;

function getContext(): ApiContext | null {
  if (ctx === undefined) {
    const store = upstashFromEnv(process.env);
    // 署名の鍵：ONLINE_SECRET があればそれ、無ければ保存先の鍵（外に出ない値）から作る
    const secret = process.env.ONLINE_SECRET || process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
    ctx = store && secret ? createContext(store, secret) : null;
  }
  return ctx;
}

export default createNodeHandler(getContext);
