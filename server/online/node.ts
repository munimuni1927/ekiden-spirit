/**
 * オンライン駅伝の API を Node の HTTP（req, res）につなぐ。Vercel の関数と、npm run dev のサーバーで使う。
 * 道は /api/online/<名前>（Vercel では ?action=<名前> にも書きかえられて届く）。
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createHash } from 'node:crypto';
import { prepareNgList } from '../../src/core/online/ngwords';
import { NG_WORDS, PREDICT_FIELD, SPECIALS } from '../../src/data';
import { WORLD } from '../../src/data/world';
import { handleOnline, type ApiContext } from './api';
import type { Store } from './store';

/** 送られてくる中身の大きさの上限（出走券に相手15チームの中身が入る） */
const MAX_BODY = 1_000_000;

/** アプリ版（Capacitor）の画面の出どころ。ここからの呼び出しを許す */
const APP_ORIGINS = new Set(['capacitor://localhost', 'https://localhost', 'http://localhost']);

export function createContext(store: Store, signSecret: string): ApiContext {
  return {
    store,
    // 環境変数の文字をそのまま鍵にせず、用途の名前をまぜて作り直す
    signKey: createHash('sha256').update(`ekispi-online-ticket:${signSecret}`).digest('hex'),
    world: WORLD,
    predictField: PREDICT_FIELD,
    ng: prepareNgList(NG_WORDS),
    specialIds: new Set(SPECIALS.map((s) => s.id)),
    now: () => Date.now(),
  };
}

function send(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new Error('too_large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/** 道から API の名前を取り出す */
export function actionOf(url: string): string {
  const u = new URL(url, 'http://x');
  const q = u.searchParams.get('action');
  if (q) return q;
  const parts = u.pathname.split('/').filter(Boolean);
  return parts[parts.length - 1] ?? '';
}

/** getContext が null なら「準備中」（保存先がまだつながっていない）を返す */
export function createNodeHandler(getContext: () => ApiContext | null) {
  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const origin = req.headers.origin;
    if (origin && APP_ORIGINS.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      res.setHeader('Access-Control-Max-Age', '86400');
    }
    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      return;
    }
    if (req.method !== 'POST') return send(res, 405, { error: 'method' });
    const ctx = getContext();
    if (!ctx) return send(res, 503, { error: 'not_configured' });
    let body: unknown;
    try {
      const text = await readBody(req);
      body = text ? JSON.parse(text) : {};
    } catch {
      return send(res, 400, { error: 'bad_json' });
    }
    const fwd = req.headers['x-forwarded-for'];
    const ip = (Array.isArray(fwd) ? fwd[0] : (fwd ?? '')).split(',')[0].trim() || req.socket.remoteAddress || '';
    try {
      const r = await handleOnline(ctx, actionOf(req.url ?? ''), body, ip);
      send(res, r.status, r.body);
    } catch (e) {
      console.error('[online]', e);
      send(res, 500, { error: 'server' });
    }
  };
}
