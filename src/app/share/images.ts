/**
 * シェア画像を作る（spec 6-13、ui-design 5-27）。
 * - 結果の画像：大会名・自分の順位とタイム・上位の表・自分の走り
 * - 選手カードの画像：顔・名前・評価・能力・特殊能力・自己ベスト・主な実績
 * どちらも下にゲームの名前・アドレス・ハッシュタグ、プレイヤーのチーム名と称号を入れる。
 * react-dom/server（顔の SVG を文字にする）を使うので、シェアを押したときだけ読み込む（ShareButton が import() する）。
 */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Face } from '../components/face/Face';
import type { FaceParts } from '../lib/face';
import { background, chip, fitText, font, footer, H, LINE, newCanvas, palette, roundRectPath, stampBox, svgImage, token, toPng, W, type Palette } from './draw';

export interface ShareWho {
  teamName?: string | null;
  title?: string | null;
}

export interface ResultRow {
  rank: string;
  name: string;
  color: string;
  time: string;
  mine: boolean;
}

export interface ResultShareData {
  raceName: string;
  /** 大会名の下の小さい行（「育成モード 2年目」など） */
  sub: string;
  /** 大きい字（「総合優勝！」「3位」「通過！」） */
  verdict: string;
  /** 大きい字の左の札（「オンライン順位」。無ければ大きい字だけをまん中に） */
  verdictTag?: string;
  /** 優勝・通過・メダルなど、お祝いの色にする */
  celebrate: boolean;
  teamName: string;
  teamColor: string;
  /** タイム（formatTime 済み） */
  timeText: string;
  /** 表の見出し（「総合順位」など） */
  tableTitle: string;
  rows: ResultRow[];
  /** 自分の走りなどの1行（無ければ出さない） */
  note?: string;
  /** 判子の文字（「区間賞」「優勝」「通過」など。無ければ押さない） */
  stamp?: string;
  /** 判子の色（無ければたすきオレンジ） */
  stampColor?: string;
  /** 実況のひとこと（無ければ出さない） */
  quote?: string;
}

export interface CardShareData {
  name: string;
  /** 「◯◯大OB」 */
  uniLabel: string;
  uniColor: string;
  /** 総合評価のランク（S〜G）と点数 */
  rank: string;
  score: number;
  abilities: { label: string; value: number; rank: string }[];
  specials: { name: string; color: 'gold' | 'blue' | 'red' }[];
  pbs: { label: string; time: string }[];
  /** 主な実績（区間賞・日本代表など） */
  highlights: string[];
  face: FaceParts;
}

function rankColors(rank: string): { bg: string; fg: string } {
  const r = rank.toLowerCase();
  return { bg: token(`--c-rank-${r}-bg`, '#16181d'), fg: token(`--c-rank-${r}-fg`, '#ffffff') };
}

function onColor(p: Palette, color: string): string {
  // 明るさで墨か白かを決める（color.ts の textOn と同じ考え。ここは簡単な式）
  const m = /^#?([0-9a-f]{6})$/i.exec(color.trim());
  if (!m) return p.ink;
  const n = parseInt(m[1], 16);
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.6 ? p.ink : '#ffffff';
}

/** ランクの丸（判子） */
function rankStamp(ctx: CanvasRenderingContext2D, p: Palette, rank: string, cx: number, cy: number, r: number): void {
  const c = rankColors(rank);
  ctx.beginPath();
  ctx.arc(cx, cy + 6, r, 0, Math.PI * 2);
  ctx.fillStyle = p.ink;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = c.bg;
  ctx.fill();
  ctx.lineWidth = LINE;
  ctx.strokeStyle = p.ink;
  ctx.stroke();
  fitText(ctx, rank, cx, cy + r * 0.38, r * 1.6, Math.round(r * 1.15), { color: c.fg, align: 'center' });
}

/** タイムの文字（画面と同じ数字用の文字。等幅で見やすい） */
function numFont(px: number): string {
  return `900 ${px}px ${token('--font-num', 'ui-monospace, "SF Mono", Menlo, Consolas, monospace')}`;
}

/** 斜めの判子（「区間賞」「優勝」など）。外の太い輪と内の細い輪の二重丸 */
function hanko(ctx: CanvasRenderingContext2D, p: Palette, text: string, cx: number, cy: number, r: number, color: string): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((-12 * Math.PI) / 180);
  ctx.beginPath();
  ctx.arc(0, 6, r, 0, Math.PI * 2);
  ctx.fillStyle = p.ink;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = LINE;
  ctx.strokeStyle = p.ink;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, r - 14, 0, Math.PI * 2);
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  const px = text.length <= 2 ? Math.round(r * 0.78) : text.length === 3 ? Math.round(r * 0.56) : Math.round(r * 0.44);
  fitText(ctx, text, 0, px * 0.36, r * 1.5, px, { color: '#ffffff', align: 'center' });
  ctx.restore();
}

/** 実況のふきだし（左に「実況」の札、下の左にしっぽ） */
function quoteBubble(ctx: CanvasRenderingContext2D, p: Palette, text: string, x: number, y: number, w: number, h: number): void {
  // しっぽ（上の結果の箱を指す）
  ctx.beginPath();
  ctx.moveTo(x + 120, y + 2);
  ctx.lineTo(x + 150, y - 26);
  ctx.lineTo(x + 176, y + 2);
  ctx.closePath();
  ctx.fillStyle = p.surface;
  ctx.fill();
  ctx.lineWidth = LINE;
  ctx.strokeStyle = p.ink;
  ctx.stroke();
  stampBox(ctx, p, x, y, w, h, p.surface, h / 2);
  // しっぽと箱のつなぎ目の線を消す
  ctx.fillStyle = p.surface;
  ctx.fillRect(x + 124, y - 2, 48, LINE + 4);
  const tagW = chip(ctx, p, '実況', x + 26, y + h / 2 - 24, { px: 28, h: 48, fill: p.brand, color: p.ink }) - (x + 26);
  fitText(ctx, text, x + 26 + tagW + 22, y + h / 2 + 13, w - tagW - 80, 36, { color: p.ink, weight: 900 });
}

export async function makeResultImage(d: ResultShareData, who: ShareWho): Promise<Blob> {
  const p = palette();
  const { canvas, ctx } = newCanvas();
  background(ctx, p, d.teamColor || p.brand);

  // 大会名
  fitText(ctx, d.raceName, 48, 132, W - 96, 72, { color: p.ink });
  fitText(ctx, d.sub, 48, 184, W - 96, 32, { color: p.ink2, weight: 700 });

  // 自分の結果（大きい字 → チームの札 → タイム → 自分の走り）
  const bx = 48;
  const by = 218;
  const bw = W - 96;
  const bh = d.note ? 448 : 400;
  stampBox(ctx, p, bx, by, bw, bh, d.celebrate ? p.myteam : p.surface, 28);
  if (d.verdictTag) {
    // 札＋大きい字（下のタイムの行と同じ並び）
    ctx.font = font(30, 900);
    const tagW = Math.ceil(ctx.measureText(d.verdictTag).width) + 36;
    const room = bw - 300 - tagW;
    let size = 132;
    ctx.font = font(size);
    while (size > 60 && ctx.measureText(d.verdict).width > room) ctx.font = font((size -= 4));
    const left = W / 2 - (tagW + 24 + ctx.measureText(d.verdict).width) / 2;
    chip(ctx, p, d.verdictTag, left, by + 140 - size * 0.36 - 26, { px: 30, h: 52, padX: 18, fill: p.brand, color: p.ink });
    fitText(ctx, d.verdict, left + tagW + 24, by + 140, room, size, { color: p.ink });
  } else fitText(ctx, d.verdict, W / 2, by + 140, bw - 300, 132, { color: p.ink, align: 'center' });
  ctx.font = font(42);
  const pillW = Math.min(bw - 160, Math.ceil(ctx.measureText(d.teamName).width) + 64);
  const px = W / 2 - pillW / 2;
  const py = by + 172;
  roundRectPath(ctx, px, py, pillW, 66, 33);
  ctx.fillStyle = d.teamColor || p.brand;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = p.ink;
  ctx.stroke();
  fitText(ctx, d.teamName, W / 2, py + 47, pillW - 40, 42, { color: onColor(p, d.teamColor || p.brand), align: 'center' });
  if (d.timeText) {
    // タイム：大きめの数字（大きい字よりは小さく）。左に小さい「タイム」の札
    const ty = by + 344;
    let size = 96;
    ctx.font = numFont(size);
    while (size > 56 && ctx.measureText(d.timeText).width > bw - 260) {
      size -= 4;
      ctx.font = numFont(size);
    }
    const tw = ctx.measureText(d.timeText).width;
    ctx.font = font(26, 900);
    const tagW = Math.ceil(ctx.measureText('タイム').width) + 32;
    const left = W / 2 - (tagW + 20 + tw) / 2;
    chip(ctx, p, 'タイム', left, ty - size * 0.36 - 22, { px: 26, h: 44, padX: 16, fill: p.ink, color: '#ffffff', border: p.ink });
    ctx.font = numFont(size);
    ctx.fillStyle = p.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(d.timeText, left + tagW + 20, ty);
  }
  if (d.note) fitText(ctx, d.note, W / 2, by + 410, bw - 80, 32, { color: p.ink2, weight: 700, align: 'center' });
  // 判子（箱の右上にはみ出して押す）
  if (d.stamp) hanko(ctx, p, d.stamp, bx + bw - 92, by + 46, 84, d.stampColor ?? p.brand);

  // 実況のひとこと
  let y = by + bh + 44;
  if (d.quote) {
    quoteBubble(ctx, p, d.quote, 48, y, bw, 92);
    y += 92 + 34;
  }

  // 表（上位と自分）
  const rowsBottom = H - 150 - 100;
  // 表が無いとき（相手の成績が残っていない）は、ここまで
  if (d.rows.length === 0) {
    footer(ctx, p, who);
    return toPng(canvas);
  }
  fitText(ctx, d.tableTitle, 48, y + 30, 600, 32, { color: p.ink });
  const listTop = y + 48;
  const rowH = Math.min(66, Math.floor((rowsBottom - listTop - 16) / Math.max(1, d.rows.length)));
  stampBox(ctx, p, 48, listTop, bw, rowH * d.rows.length + 16, p.surface, 20);
  d.rows.forEach((r, i) => {
    const ry = listTop + 8 + i * rowH;
    if (r.mine) {
      ctx.fillStyle = p.myteam;
      ctx.fillRect(48 + LINE / 2, ry, bw - LINE, rowH);
    } else if (i > 0) {
      ctx.fillStyle = p.line;
      ctx.fillRect(72, ry, bw - 48, 2);
    }
    const mid = ry + rowH / 2;
    // 順位の丸（1〜3位はメダルの色）
    const medal = r.rank === '1' ? token('--c-medal-1', '#f4c430') : r.rank === '2' ? token('--c-medal-2', '#cfd5de') : r.rank === '3' ? token('--c-medal-3', '#e0a46e') : p.surface2;
    ctx.beginPath();
    ctx.arc(110, mid, rowH * 0.36, 0, Math.PI * 2);
    ctx.fillStyle = medal;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = p.ink;
    ctx.stroke();
    fitText(ctx, r.rank, 110, mid + rowH * 0.15, rowH * 0.6, Math.round(rowH * 0.42), { color: p.ink, align: 'center' });
    // チームの色
    ctx.fillStyle = r.color || p.ink2;
    ctx.fillRect(160, ry + rowH * 0.2, 14, rowH * 0.6);
    fitText(ctx, r.name, 192, mid + rowH * 0.16, 560, Math.round(rowH * 0.46), { color: p.ink });
    fitText(ctx, r.time, W - 76, mid + rowH * 0.16, 260, Math.round(rowH * 0.44), { color: p.ink, align: 'right', weight: 700 });
  });

  footer(ctx, p, who);
  return toPng(canvas);
}

export async function makeCardImage(d: CardShareData, who: ShareWho): Promise<Blob> {
  const p = palette();
  const { canvas, ctx } = newCanvas();
  background(ctx, p, d.uniColor);

  const cx = 48;
  const cy = 70;
  const cw = W - 96;
  const ch = H - 150 - 90 - cy;
  stampBox(ctx, p, cx, cy, cw, ch, p.surface, 32);
  // 上の帯（大学の色）
  ctx.save();
  roundRectPath(ctx, cx, cy, cw, ch, 32);
  ctx.clip();
  ctx.fillStyle = d.uniColor;
  ctx.fillRect(cx, cy, cw, 130);
  ctx.restore();
  ctx.fillStyle = p.ink;
  ctx.fillRect(cx, cy + 130, cw, LINE);
  fitText(ctx, d.uniLabel, cx + 40, cy + 86, cw - 260, 52, { color: onColor(p, d.uniColor) });
  rankStamp(ctx, p, d.rank, cx + cw - 100, cy + 100, 74);

  // 顔
  const fx = cx + 40;
  const fy = cy + 170;
  const fs = 300;
  stampBox(ctx, p, fx, fy, fs, fs, p.surface2, 28);
  try {
    const svg = renderToStaticMarkup(createElement(Face, { parts: d.face, uniformColor: d.uniColor, size: fs, expression: 'smile' }));
    const img = await svgImage(svg);
    ctx.save();
    roundRectPath(ctx, fx + 3, fy + 3, fs - 6, fs - 6, 26);
    ctx.clip();
    ctx.drawImage(img, fx, fy, fs, fs);
    ctx.restore();
  } catch {
    // 顔が描けなくても、ほかは出す
  }

  // 名前・点数・自己ベスト
  const rx = fx + fs + 40;
  const rw = cx + cw - 40 - rx;
  fitText(ctx, d.name, rx, fy + 70, rw, 72, { color: p.ink });
  fitText(ctx, `総合 ${d.score.toLocaleString('ja-JP')}点`, rx, fy + 132, rw, 42, { color: p.ink2, weight: 700 });
  d.pbs.forEach((pb, i) => {
    const y = fy + 196 + i * 48;
    fitText(ctx, pb.label, rx, y, 200, 32, { color: p.ink2, weight: 700 });
    fitText(ctx, pb.time, rx + rw, y, rw - 200, 36, { color: p.ink, align: 'right' });
  });

  // 能力（3列）
  const ay = fy + fs + 44;
  const colW = Math.floor((cw - 80) / 3);
  d.abilities.forEach((a, i) => {
    const x = cx + 40 + (i % 3) * colW;
    const y = ay + Math.floor(i / 3) * 76;
    const c = rankColors(a.rank);
    roundRectPath(ctx, x, y, colW - 16, 62, 14);
    ctx.fillStyle = p.surface2;
    ctx.fill();
    fitText(ctx, a.label, x + 16, y + 42, colW - 150, 30, { color: p.ink2, weight: 700 });
    // ランクの札と数値
    roundRectPath(ctx, x + colW - 132, y + 10, 44, 42, 8);
    ctx.fillStyle = c.bg;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = p.ink;
    ctx.stroke();
    fitText(ctx, a.rank, x + colW - 110, y + 43, 40, 32, { color: c.fg, align: 'center' });
    fitText(ctx, String(a.value), x + colW - 30, y + 44, 80, 34, { color: p.ink, align: 'right' });
  });

  // 特殊能力（入るだけ。入りきらない分は「ほかn個」）
  const sy0 = ay + Math.ceil(d.abilities.length / 3) * 76 + 24;
  const spColors = {
    gold: { bg: token('--c-sp-gold-bg', '#ffe9a8'), fg: token('--c-sp-gold-fg', '#16181d') },
    blue: { bg: token('--c-sp-blue-bg', '#d9ecff'), fg: token('--c-sp-blue-fg', '#0b4a8b') },
    red: { bg: token('--c-sp-red-bg', '#fde0dd'), fg: token('--c-sp-red-fg', '#a11d1d') },
  } as const;
  const mark = { gold: '★', blue: '◆', red: '▼' } as const;
  let x = cx + 40;
  let y = sy0;
  const maxX = cx + cw - 40;
  const spBottom = cy + ch - (d.highlights.length ? 130 : 40);
  let shown = 0;
  for (const s of d.specials) {
    const label = `${mark[s.color]}${s.name}`;
    ctx.font = font(28);
    const w = ctx.measureText(label).width + 36;
    if (x + w > maxX) {
      x = cx + 40;
      y += 58;
    }
    if (y + 46 > spBottom) break;
    x = chip(ctx, p, label, x, y, { px: 28, fill: spColors[s.color].bg, color: spColors[s.color].fg }) + 10;
    shown++;
  }
  if (shown < d.specials.length && y + 46 <= spBottom + 58) fitText(ctx, `ほか${d.specials.length - shown}個`, maxX, y + 34, 200, 26, { color: p.ink2, align: 'right', weight: 700 });
  if (d.specials.length === 0) fitText(ctx, '特殊能力なし', cx + 40, y + 34, 400, 28, { color: p.ink2, weight: 700 });

  // 主な実績
  if (d.highlights.length) {
    const hy = cy + ch - 110;
    ctx.fillStyle = p.line;
    ctx.fillRect(cx + 40, hy, cw - 80, 3);
    fitText(ctx, d.highlights.slice(0, 2).join('　'), cx + 40, hy + 52, cw - 80, 34, { color: p.ink });
    if (d.highlights.length > 2) fitText(ctx, d.highlights.slice(2, 4).join('　'), cx + 40, hy + 96, cw - 80, 30, { color: p.ink2, weight: 700 });
  }

  footer(ctx, p, who);
  return toPng(canvas);
}
