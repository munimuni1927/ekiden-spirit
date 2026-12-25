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

export async function makeResultImage(d: ResultShareData, who: ShareWho): Promise<Blob> {
  const p = palette();
  const { canvas, ctx } = newCanvas();
  background(ctx, p, d.teamColor || p.brand);

  // 大会名
  fitText(ctx, d.raceName, 48, 150, W - 96, 76, { color: p.ink });
  fitText(ctx, d.sub, 48, 206, W - 96, 34, { color: p.ink2, weight: 700 });

  // 自分の結果
  const bx = 48;
  const by = 246;
  const bw = W - 96;
  const bh = d.note ? 400 : 350;
  stampBox(ctx, p, bx, by, bw, bh, d.celebrate ? p.myteam : p.surface, 28);
  fitText(ctx, d.verdict, W / 2, by + 150, bw - 80, 136, { color: d.celebrate ? p.ink : p.ink, align: 'center' });
  // チームの札
  ctx.font = font(44);
  const pillW = Math.min(bw - 120, Math.ceil(ctx.measureText(d.teamName).width) + 64);
  const px = W / 2 - pillW / 2;
  const py = by + 186;
  roundRectPath(ctx, px, py, pillW, 70, 35);
  ctx.fillStyle = d.teamColor || p.brand;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = p.ink;
  ctx.stroke();
  fitText(ctx, d.teamName, W / 2, py + 50, pillW - 40, 44, { color: onColor(p, d.teamColor || p.brand), align: 'center' });
  if (d.timeText) fitText(ctx, d.timeText, W / 2, by + 328, bw - 80, 66, { color: p.ink, align: 'center' });
  if (d.note) fitText(ctx, d.note, W / 2, by + 380, bw - 80, 32, { color: p.ink2, weight: 700, align: 'center' });

  // 表
  const ty = by + bh + 40;
  const rowsBottom = H - 150 - 100;
  fitText(ctx, d.tableTitle, 48, ty + 34, 600, 34, { color: p.ink });
  const listTop = ty + 56;
  const rowH = Math.min(64, Math.floor((rowsBottom - listTop) / Math.max(1, d.rows.length)));
  stampBox(ctx, p, 48, listTop, bw, rowH * d.rows.length + 16, p.surface, 20);
  d.rows.forEach((r, i) => {
    const y = listTop + 8 + i * rowH;
    if (r.mine) {
      ctx.fillStyle = p.myteam;
      ctx.fillRect(48 + LINE / 2, y, bw - LINE, rowH);
    } else if (i > 0) {
      ctx.fillStyle = p.line;
      ctx.fillRect(72, y, bw - 48, 2);
    }
    const mid = y + rowH / 2;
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
    ctx.fillRect(160, y + rowH * 0.2, 14, rowH * 0.6);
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
