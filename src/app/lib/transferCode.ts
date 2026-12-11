/**
 * 引き継ぎコード：引き継ぎの包み（core/save/transfer.ts）を、コピーして貼れる1本の文字列にする。
 *   "EKD1." + base64url( deflate( JSON ) )   … 圧縮できるブラウザ（ふつうはこちら）
 *   "EKD0." + base64url( JSON )              … 圧縮の機能が無いときの予備
 * deflate には検査用の数（チェックサム）が入っているので、途中が欠けたコードは読み込めずにエラーになる。
 * 貼るときに入った空白・改行は無視する。
 */

const HEAD_DEFLATE = 'EKD1.';
const HEAD_PLAIN = 'EKD0.';

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) bin += String.fromCharCode(...bytes.subarray(i, i + step));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(s: string): Uint8Array {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function pipe(bytes: Uint8Array, stream: GenericTransformStream): Promise<Uint8Array> {
  const res = new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream as unknown as TransformStream<Uint8Array, Uint8Array>));
  return new Uint8Array(await res.arrayBuffer());
}

const canCompress = () => typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';

export async function encodeTransfer(value: unknown): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(value));
  if (canCompress()) return HEAD_DEFLATE + toBase64Url(await pipe(json, new CompressionStream('deflate')));
  return HEAD_PLAIN + toBase64Url(json);
}

/** コードを JSON の値に戻す。読めないときは Error（message は画面に出せる文） */
export async function decodeTransfer(text: string): Promise<unknown> {
  const s = text.replace(/\s+/g, '');
  const head = s.slice(0, HEAD_DEFLATE.length);
  const body = s.slice(HEAD_DEFLATE.length);
  if (head !== HEAD_DEFLATE && head !== HEAD_PLAIN) throw new Error('引き継ぎコードではありません（「EKD」で始まる文字をまるごと貼ってください）');
  if (!/^[A-Za-z0-9_-]*$/.test(body) || body.length === 0) throw new Error('コードに使えない文字が入っています。まるごとコピーし直してください');
  let bytes: Uint8Array;
  try {
    bytes = fromBase64Url(body);
    if (head === HEAD_DEFLATE) {
      if (!canCompress()) throw new Error('このブラウザでは読み込めません。ブラウザを新しくしてください');
      bytes = await pipe(bytes, new DecompressionStream('deflate'));
    }
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch (e) {
    if (e instanceof Error && e.message.startsWith('このブラウザ')) throw e;
    throw new Error('コードが途中で切れているか、こわれています。まるごとコピーし直してください');
  }
}
