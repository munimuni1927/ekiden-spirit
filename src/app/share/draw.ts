/**
 * シェア画像（spec 6-13、ui-design 5-27）を Canvas に描くための道具。
 * 見た目は「襷ポップ」（紙色の地・墨の太い輪郭・ずらした判子影・-12° の襷の帯）。色はトークン（tokens.css）から読む。
 */

/** 画像の大きさ（縦長 4:5。X・Instagram のタイムラインで切れずに出る） */
export const W = 1080;
export const H = 1350;
/** 輪郭の太さ・判子影のずれ */
export const LINE = 6;
const STAMP = 8;

export const GAME_NAME = '爆走！駅伝部';
export const GAME_SUB = '〜大学駅伝育成〜';
export const GAME_URL = 'ekispi.munimuniq.com';
export const HASHTAG = '#バクエキ';
/** 投稿に付けるアドレス */
export const SHARE_URL = `https://${GAME_URL}/`;

/** トークンの色を読む（読めないときは予備の色） */
export function token(name: string, fallback: string): string {
  if (typeof document === 'undefined') return fallback;
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

export interface Palette {
  paper: string;
  surface: string;
  surface2: string;
  ink: string;
  ink2: string;
  line: string;
  brand: string;
  myteam: string;
  myteamSoft: string;
  award: string;
  bc: string;
  onBc: string;
  onBc2: string;
  record: string;
}

export function palette(): Palette {
  return {
    paper: token('--c-paper', '#f7f3e8'),
    surface: token('--c-surface', '#ffffff'),
    surface2: token('--c-surface-2', '#eeeadf'),
    ink: token('--c-ink', '#16181d'),
    ink2: token('--c-ink-2', '#555b68'),
    line: token('--c-line', '#d9d3c5'),
    brand: token('--c-brand', '#ff6b1a'),
    myteam: token('--c-myteam', '#ffd43b'),
    myteamSoft: token('--c-myteam-soft', '#fff5cc'),
    award: token('--c-award', '#f4c430'),
    bc: token('--c-bc', '#10162a'),
    onBc: token('--c-on-bc', '#f5f7ff'),
    onBc2: token('--c-on-bc-2', '#a9b3cf'),
    record: token('--c-record', '#b5179e'),
  };
}

let fontCache: string | null = null;
/** 画面と同じ文字の種類 */
export function fontFamily(): string {
  if (fontCache) return fontCache;
  fontCache = token('--font-sans', 'system-ui, -apple-system, "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans JP", Meiryo, sans-serif');
  return fontCache;
}

export function font(px: number, weight = 900): string {
  return `${weight} ${px}px ${fontFamily()}`;
}

export function newCanvas(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas 2d が使えません');
  return { canvas, ctx };
}

export function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/** 判子影つきの箱（墨の輪郭） */
export function stampBox(ctx: CanvasRenderingContext2D, p: Palette, x: number, y: number, w: number, h: number, fill: string, r = 24, shadow = true): void {
  if (shadow) {
    roundRectPath(ctx, x, y + STAMP, w, h, r);
    ctx.fillStyle = p.ink;
    ctx.fill();
  }
  roundRectPath(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = LINE;
  ctx.strokeStyle = p.ink;
  ctx.stroke();
}

/** 横幅に入るように文字を小さくして描く。描いた文字の幅を返す */
export function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxW: number,
  px: number,
  opts: { weight?: number; color: string; align?: CanvasTextAlign; minPx?: number; baseline?: CanvasTextBaseline },
): number {
  let size = px;
  const min = opts.minPx ?? Math.round(px * 0.45);
  ctx.font = font(size, opts.weight);
  while (size > min && ctx.measureText(text).width > maxW) {
    size -= 2;
    ctx.font = font(size, opts.weight);
  }
  ctx.fillStyle = opts.color;
  ctx.textAlign = opts.align ?? 'left';
  ctx.textBaseline = opts.baseline ?? 'alphabetic';
  let t = text;
  // それでも入らなければ末尾を「…」にする
  if (ctx.measureText(t).width > maxW) {
    while (t.length > 1 && ctx.measureText(`${t}…`).width > maxW) t = t.slice(0, -1);
    t = `${t}…`;
  }
  ctx.fillText(t, x, y);
  return ctx.measureText(t).width;
}

/** チップ（角丸の札）。右端の x を返す */
export function chip(
  ctx: CanvasRenderingContext2D,
  p: Palette,
  text: string,
  x: number,
  y: number,
  opts: { px?: number; fill: string; color: string; border?: string; padX?: number; h?: number },
): number {
  const px = opts.px ?? 30;
  const h = opts.h ?? Math.round(px * 1.6);
  const padX = opts.padX ?? Math.round(px * 0.6);
  ctx.font = font(px, 900);
  const w = Math.ceil(ctx.measureText(text).width) + padX * 2;
  roundRectPath(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = opts.fill;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = opts.border ?? p.ink;
  ctx.stroke();
  ctx.fillStyle = opts.color;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + padX, y + h / 2 + 1);
  return x + w;
}

/** 紙の地と、上の斜めの襷の帯 */
export function background(ctx: CanvasRenderingContext2D, p: Palette, sash: string): void {
  ctx.fillStyle = p.paper;
  ctx.fillRect(0, 0, W, H);
  // 上の帯（チーム・大学の色）。右端に -12° の襷の切りこみを2本
  ctx.fillStyle = sash;
  ctx.fillRect(0, 0, W, 30);
  ctx.fillStyle = p.ink;
  ctx.fillRect(0, 30, W, LINE);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, 30);
  ctx.clip();
  ctx.fillStyle = p.paper;
  for (const x of [W - 150, W - 110]) {
    ctx.beginPath();
    ctx.moveTo(x, 30);
    ctx.lineTo(x + 14, 30);
    ctx.lineTo(x + 14 + 30 * Math.tan((12 * Math.PI) / 180) * 4, 0);
    ctx.lineTo(x + 30 * Math.tan((12 * Math.PI) / 180) * 4, 0);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/** 下の帯：ゲームの名前・アドレス・ハッシュタグ、プレイヤーのチーム名と称号 */
export function footer(ctx: CanvasRenderingContext2D, p: Palette, who: { teamName?: string | null; title?: string | null }): void {
  const top = H - 150;
  ctx.fillStyle = p.bc;
  ctx.fillRect(0, top, W, 150);
  ctx.fillStyle = p.brand;
  ctx.fillRect(0, top, W, 10);
  fitText(ctx, GAME_NAME, 48, top + 78, 430, 52, { color: p.onBc });
  fitText(ctx, GAME_SUB, 48, top + 120, 430, 28, { color: p.onBc2, weight: 700 });
  fitText(ctx, HASHTAG, W - 48, top + 74, 480, 34, { color: p.myteam, align: 'right' });
  fitText(ctx, GAME_URL, W - 48, top + 118, 480, 28, { color: p.onBc2, weight: 700, align: 'right' });
  // チーム名と称号（あるときだけ）は帯のすぐ上
  const parts: string[] = [];
  if (who.teamName) parts.push(`チーム「${who.teamName}」`);
  let x = 48;
  const y = top - 70;
  if (parts.length) x = Math.max(x, 48 + fitText(ctx, parts[0], 48, y + 38, 560, 34, { color: p.ink }) + 20);
  if (who.title) chip(ctx, p, `称号 ${who.title}`, Math.min(x, W - 420), y, { px: 28, fill: p.myteam, color: p.ink });
}

/** SVG の文字（var(--x) を今の色に置きかえたもの）を画像にする */
export function svgImage(svg: string): Promise<HTMLImageElement> {
  const css = getComputedStyle(document.documentElement);
  let s = svg.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*([^)]+))?\)/g, (_m, name: string, fb?: string) => css.getPropertyValue(name).trim() || fb?.trim() || '#000');
  if (!/xmlns=/.test(s)) s = s.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('SVG を読めませんでした'));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(s)}`;
  });
}

export function toPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('画像を作れませんでした'))), 'image/png'));
}
