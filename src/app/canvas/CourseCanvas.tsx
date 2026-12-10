/**
 * コース図（Canvas）。docs/ui-design.md 5章。
 * 色・文字サイズはすべて CSS 変数（トークン）から読む。位置は毎フレーム、前の位置から次の位置へ補間する。
 */
import { useEffect, useRef, type MutableRefObject } from 'react';
import type { LiveStanding, ViewCourse } from '../../core/race/viewer';
import { clashesWithMyTeam } from '../lib/color';
import { cssPx, cssVar } from '../lib/motion';
import type { TeamInfo } from '../lib/teams';

/** 描画側が毎フレーム読む、レースの今の状態 */
export interface CanvasLive {
  standings: LiveStanding[];
  /** 画面全体を一気に更新した（スキップなど）ときに増やす。点を補間せずに置き直す */
  snapId: number;
  /** ブレーキ中のチーム */
  brakes: Set<string>;
  /** 自チームの表示順位（予選会など個人順位表のときに使う） */
  myRank: number | null;
  /** 見どころでゆっくり再生している */
  highlight?: boolean;
  /** 自チーム・先頭のタスキ渡しのスロー中 */
  relaySlow?: boolean;
  /** standings の時刻（レース内の秒）と、今この瞬間の時刻（小数。1秒の間をなめらかに動かすため） */
  t?: number;
  simT?: number;
  /** ゴールしたチームの総合タイム（秒。駅伝だけ） */
  finishS?: Map<string, number>;
}

export interface CourseCanvasProps {
  course: ViewCourse | null;
  live: MutableRefObject<CanvasLive>;
  kind: 'ekiden' | 'qualifier' | 'heats';
  myTeamId: string | null;
  teamInfo: ((id: string) => TeamInfo) | null;
  /** 速報地点など（区間の中継所とは別の縦線） */
  markers: { km: number; label: string }[];
  /** チームの代表位置に使う人数（予選会は上位10人の平均） */
  countedTop: number;
  wide: boolean;
  view: 'far' | 'near';
  noRipple: boolean;
  ariaLabel: string;
  loadingText: string;
  /** snapId の内容を1回描き終えたとき */
  onDrawn?(snapId: number): void;
}

interface Colors {
  bg: string;
  grid: string;
  fill: string;
  line: string;
  up: string;
  down: string;
  relay: string;
  label: string;
  labelStrong: string;
  section: string;
  ring: string;
  my: string;
  ink: string;
  brake: string;
  font: string;
  fs2xs: number;
}

function readColors(): Colors {
  return {
    bg: cssVar('--cv-bg'),
    grid: cssVar('--cv-grid'),
    fill: cssVar('--cv-terrain-fill'),
    line: cssVar('--cv-terrain-line'),
    up: cssVar('--cv-uphill'),
    down: cssVar('--cv-downhill'),
    relay: cssVar('--cv-relay'),
    label: cssVar('--cv-label'),
    labelStrong: cssVar('--cv-label-strong'),
    section: cssVar('--cv-section-active'),
    ring: cssVar('--cv-dot-ring'),
    my: cssVar('--cv-myteam'),
    ink: cssVar('--c-ink'),
    brake: cssVar('--c-down'),
    font: cssVar('--font-sans'),
    fs2xs: cssPx('--fs-2xs'),
  };
}

const PAD = { top: 22, bottom: 26, left: 8, right: 8 };
/** 標高の縦の幅の最低値（m）。平らな大会で起伏が大げさにならないように */
const MIN_ALT_SPAN = 60;
/** 「自チーム付近」で表示する前後の距離（km） */
const NEAR_HALF_KM = 5;
const STACK_STEP = 6;
/** 同じ場所に積む点の最大数。残りは「+N」の文字にする */
const STACK_MAX = 5;
const GRADE_STEEP = 0.02;

interface Item {
  key: string;
  km: number;
  rank: number;
  mine: boolean;
  color: string;
  short: string;
  brake: boolean;
}

export function CourseCanvas(props: CourseCanvasProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const P = useRef(props);
  P.current = props;

  useEffect(() => {
    const wrap = wrapRef.current!;
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext('2d')!;
    const colors = readColors();
    const size = { w: 0, h: 0, dpr: 1 };
    const disp = new Map<string, number>();
    let lastSnap = -1;
    let drawnSnap = -1;
    let last = performance.now();
    let raf = 0;

    const resize = () => {
      const r = wrap.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      size.w = Math.max(1, Math.round(r.width));
      size.h = Math.max(1, Math.round(r.height));
      size.dpr = dpr;
      canvas.width = Math.round(size.w * dpr);
      canvas.height = Math.round(size.h * dpr);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    const font = (weight: number, px: number) => `${weight} ${px}px ${colors.font}`;

    const draw = (now: number) => {
      const p = P.current;
      const { w, h, dpr } = size;
      const dt = Math.min(100, now - last);
      last = now;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = colors.bg;
      ctx.fillRect(0, 0, w, h);
      const course = p.course;
      if (!course || course.segments.length === 0) {
        ctx.fillStyle = cssVar('--c-on-bc-2');
        ctx.font = font(700, cssPx('--fs-sm'));
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(p.loadingText, w / 2, h / 2);
        return;
      }
      const live = p.live.current;
      const snapChanged = live.snapId !== lastSnap;
      lastSnap = live.snapId;

      // ---- 点（チーム）の位置を集める
      const items = collectItems(p, live);
      const seen = new Set<string>();
      for (const it of items) {
        seen.add(it.key);
        const cur = disp.get(it.key);
        const next = cur === undefined || snapChanged ? it.km : cur + (it.km - cur) * (1 - Math.exp(-dt / 90));
        disp.set(it.key, next);
        it.km = next;
      }
      for (const k of [...disp.keys()]) if (!seen.has(k)) disp.delete(k);
      const my = items.find((i) => i.mine) ?? null;

      // ---- 横軸：全体 or 自チーム付近
      const total = course.totalKm;
      let k0 = 0;
      let k1 = total;
      if (p.view === 'near' && total > NEAR_HALF_KM * 2) {
        const focus = my?.km ?? items.find((i) => i.rank === 1)?.km ?? 0;
        k0 = Math.max(0, Math.min(focus - NEAR_HALF_KM, total - NEAR_HALF_KM * 2));
        k1 = k0 + NEAR_HALF_KM * 2;
      }
      const plotW = w - PAD.left - PAD.right;
      const plotH = h - PAD.top - PAD.bottom;
      const x = (km: number) => PAD.left + ((km - k0) / (k1 - k0)) * plotW;

      // ---- 縦軸：その日の標高の最小〜最大（最低 60m 分）
      let lo = course.minAlt;
      let hi = course.maxAlt;
      if (hi - lo < MIN_ALT_SPAN) {
        const mid = (hi + lo) / 2;
        lo = mid - MIN_ALT_SPAN / 2;
        hi = mid + MIN_ALT_SPAN / 2;
      }
      const margin = (hi - lo) * 0.06;
      lo -= margin;
      hi += margin;
      const y = (a: number) => PAD.top + (1 - (a - lo) / (hi - lo)) * plotH;

      const profile: { km: number; alt: number }[] = [];
      for (const seg of course.segments) for (const e of seg.elevation) profile.push({ km: seg.startKm + e.km, alt: e.altitude });
      const altAt = (km: number): number => {
        if (profile.length === 0) return lo;
        if (km <= profile[0].km) return profile[0].alt;
        for (let i = 1; i < profile.length; i++) {
          if (km <= profile[i].km) {
            const a = profile[i - 1];
            const b = profile[i];
            const f = b.km === a.km ? 0 : (km - a.km) / (b.km - a.km);
            return a.alt + (b.alt - a.alt) * f;
          }
        }
        return profile[profile.length - 1].alt;
      };

      // ---- 目盛りの横線（標高 100m ごと）
      ctx.lineWidth = 1;
      ctx.strokeStyle = colors.grid;
      ctx.fillStyle = colors.label;
      ctx.font = font(400, colors.fs2xs);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      for (let a = Math.ceil(lo / 100) * 100; a <= hi; a += 100) {
        const gy = Math.round(y(a)) + 0.5;
        ctx.beginPath();
        ctx.moveTo(PAD.left, gy);
        ctx.lineTo(w - PAD.right, gy);
        ctx.stroke();
        ctx.fillText(`${a}m`, PAD.left + 2, gy - 1);
      }

      // ---- 自チームが走っている区間の帯
      const mySegIdx = my ? course.segments.findIndex((s) => my.km >= s.startKm && my.km < s.startKm + s.distanceKm) : -1;
      if (mySegIdx >= 0 && p.kind === 'ekiden') {
        const s = course.segments[mySegIdx];
        ctx.fillStyle = colors.section;
        ctx.fillRect(x(s.startKm), PAD.top, x(s.startKm + s.distanceKm) - x(s.startKm), plotH);
      }

      // ---- 地形の塗りと稜線
      ctx.beginPath();
      ctx.moveTo(x(profile[0].km), h - PAD.bottom);
      for (const pt of profile) ctx.lineTo(x(pt.km), y(pt.alt));
      ctx.lineTo(x(profile[profile.length - 1].km), h - PAD.bottom);
      ctx.closePath();
      ctx.fillStyle = colors.fill;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      for (let i = 1; i < profile.length; i++) {
        const a = profile[i - 1];
        const b = profile[i];
        if (b.km < k0 || a.km > k1) continue;
        const dKm = b.km - a.km;
        const grade = dKm > 0 ? (b.alt - a.alt) / (dKm * 1000) : 0;
        ctx.strokeStyle = grade >= GRADE_STEEP ? colors.up : grade <= -GRADE_STEEP ? colors.down : colors.line;
        ctx.beginPath();
        ctx.moveTo(x(a.km), y(a.alt));
        ctx.lineTo(x(b.km), y(b.alt));
        ctx.stroke();
      }

      // ---- 中継所の線・名前、区間名
      const segW = (plotW * (course.segments[0].distanceKm || 1)) / (k1 - k0);
      const showNames = p.view === 'near' || (p.wide ? segW >= 100 : false);
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1;
      ctx.strokeStyle = colors.relay;
      ctx.globalAlpha = 0.5;
      const lines: { km: number; label: string; marker: boolean }[] = [];
      course.segments.forEach((s, i) => {
        if (i < course.segments.length - 1) lines.push({ km: s.startKm + s.distanceKm, label: s.endPoint, marker: false });
      });
      for (const m of p.markers) lines.push({ ...m, marker: true });
      for (const l of lines) {
        if (l.km < k0 || l.km > k1) continue;
        const lx = Math.round(x(l.km)) + 0.5;
        ctx.beginPath();
        ctx.moveTo(lx, PAD.top - 4);
        ctx.lineTo(lx, h - PAD.bottom);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      ctx.fillStyle = colors.label;
      ctx.font = font(700, colors.fs2xs);
      ctx.textBaseline = 'alphabetic';
      for (const l of lines) {
        if (l.km < k0 || l.km > k1) continue;
        if (!l.marker && !showNames) continue;
        const text = l.label.replace(/中継所$/, '');
        const tw = ctx.measureText(text).width;
        const tx = Math.max(PAD.left + tw / 2, Math.min(w - PAD.right - tw / 2, x(l.km)));
        ctx.textAlign = 'center';
        ctx.fillText(text, tx, PAD.top - 8);
      }
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      course.segments.forEach((s, i) => {
        if (s.sectionNo === null) return;
        const a = Math.max(k0, s.startKm);
        const b = Math.min(k1, s.startKm + s.distanceKm);
        if (b <= a) return;
        ctx.fillStyle = i === mySegIdx ? colors.labelStrong : colors.label;
        ctx.font = font(700, colors.fs2xs);
        ctx.fillText(`${s.sectionNo}区`, (x(a) + x(b)) / 2, h - 9);
      });

      // ---- チームの点
      const placed: { x: number; y: number; w: number; h: number }[] = [];
      const overlaps = (r: { x: number; y: number; w: number; h: number }) =>
        placed.some((q) => r.x < q.x + q.w && r.x + r.w > q.x && r.y < q.y + q.h && r.y + r.h > q.y);

      // 先頭集団（予選会・選考会）：上位 20 人の白い小さな点
      if (p.kind !== 'ekiden') {
        ctx.fillStyle = colors.ring;
        live.standings.slice(0, 20).forEach((s) => {
          const key = `pack:${s.runnerId}`;
          const cur = disp.get(key);
          const km = cur === undefined || snapChanged ? s.posKm : cur + (s.posKm - cur) * (1 - Math.exp(-dt / 90));
          disp.set(key, km);
          if (km < k0 || km > k1) return;
          ctx.beginPath();
          ctx.arc(x(km), y(altAt(km)), 2, 0, Math.PI * 2);
          ctx.fill();
        });
      }

      // 重なり：同じ場所に3チーム以上いるときは縦に積む
      const allOthers = items.filter((i) => !i.mine && i.km >= k0 - 0.5 && i.km <= k1 + 0.5).sort((a, b) => x(a.km) - x(b.km));
      const stackOffset = new Map<string, number>();
      const hiddenKeys = new Set<string>();
      const plusAt = new Map<string, number>();
      const others = allOthers;
      for (let i = 0; i < others.length; ) {
        let j = i + 1;
        while (j < others.length && x(others[j].km) - x(others[j - 1].km) < STACK_STEP) j++;
        if (j - i >= 3) {
          const group = others.slice(i, j).sort((a, b) => a.rank - b.rank);
          group.forEach((g, n) => {
            if (n < STACK_MAX) stackOffset.set(g.key, n * STACK_STEP);
            else hiddenKeys.add(g.key);
          });
          if (group.length > STACK_MAX) plusAt.set(group[STACK_MAX - 1].key, group.length - STACK_MAX);
        }
        i = j;
      }
      const rOther = p.wide ? 5 : 4;
      const drawn = others.filter((i) => !hiddenKeys.has(i.key));
      const myR = 7;
      // 点の y は上端（ラベルの帯）より上に行かないよう止める
      const dotXY = (it: Item) => ({ cx: x(it.km), cy: Math.max(PAD.top + 6 + rOther, y(altAt(it.km)) - (stackOffset.get(it.key) ?? 0)) });

      // 自チームの個人（予選会・選考会）：細い縦棒
      if (p.kind !== 'ekiden' && p.myTeamId) {
        ctx.fillStyle = colors.my;
        for (const s of live.standings) {
          if (s.teamId !== p.myTeamId || s.posKm < k0 || s.posKm > k1) continue;
          ctx.fillRect(x(s.posKm) - 1, y(altAt(s.posKm)) - 10, 2, 10);
        }
      }

      for (const it of drawn) {
        const { cx, cy } = dotXY(it);
        ctx.beginPath();
        ctx.arc(cx, cy - rOther, rOther, 0, Math.PI * 2);
        ctx.fillStyle = it.color;
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = it.brake ? colors.brake : colors.ring;
        ctx.stroke();
        placed.push({ x: cx - rOther, y: cy - rOther * 2, w: rOther * 2, h: rOther * 2 });
      }

      // 自チームの吹き出しの位置を先に確保し、他チームの名前ラベルとぶつからないようにする
      let myBubble: { text: string; bx: number; by: number; bw: number; bh: number } | null = null;
      if (my && my.km >= k0 && my.km <= k1) {
        const cx = x(my.km);
        const cy = y(altAt(my.km));
        const text = `MY ${my.rank}位`;
        ctx.font = font(900, colors.fs2xs);
        const bw = ctx.measureText(text).width + 10;
        const bh = colors.fs2xs + 7;
        const bx = Math.max(PAD.left, Math.min(w - PAD.right - bw, cx - bw / 2));
        const by = Math.max(2, cy - myR * 2 - 6 - bh);
        myBubble = { text, bx, by, bw, bh };
        placed.push({ x: bx, y: by, w: bw, h: bh });
        placed.push({ x: cx - myR, y: cy - myR * 2, w: myR * 2, h: myR * 2 });
      }

      // 先頭の「TOP」と、近くを見るときの略称ラベル
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.font = font(700, colors.fs2xs);
      // 積みきれなかった分は「+N」
      ctx.fillStyle = colors.labelStrong;
      ctx.font = font(700, 11);
      for (const it of drawn) {
        const n = plusAt.get(it.key);
        if (!n) continue;
        const { cx, cy } = dotXY(it);
        const text = `+${n}`;
        const tw = ctx.measureText(text).width;
        // 点の右隣に出す（上は自チームの吹き出しやラベルと重なりやすい）
        ctx.textAlign = 'left';
        const ty = cy - rOther + 4;
        const r = { x: cx + rOther + 3, y: ty - 11, w: tw, h: 11 };
        // 自チームの吹き出しなどに重なるときは出さない
        if (overlaps(r)) {
          ctx.textAlign = 'center';
          continue;
        }
        ctx.fillText(text, r.x, ty);
        placed.push(r);
        ctx.textAlign = 'center';
      }
      ctx.font = font(700, colors.fs2xs);
      const leader = drawn.find((i) => i.rank === 1);
      if (leader) {
        const { cx, cy } = dotXY(leader);
        const tw = ctx.measureText('TOP').width;
        const r = { x: cx - tw / 2, y: cy - rOther * 2 - 12, w: tw, h: 11 };
        if (!overlaps(r)) {
          ctx.fillStyle = colors.labelStrong;
          ctx.fillText('TOP', cx, cy - rOther * 2 - 3);
          placed.push(r);
        }
      }
      if (p.view === 'near' && my) {
        const byDist = [...drawn].filter((i) => i.rank !== 1).sort((a, b) => Math.abs(a.km - my.km) - Math.abs(b.km - my.km));
        ctx.fillStyle = colors.label;
        for (const it of byDist) {
          const { cx, cy } = dotXY(it);
          const tw = ctx.measureText(it.short).width;
          const r = { x: cx - tw / 2, y: cy - rOther * 2 - 12, w: tw, h: 11 };
          if (overlaps(r)) continue;
          ctx.fillText(it.short, cx, cy - rOther * 2 - 3);
          placed.push(r);
        }
      }

      // 自チームは一番手前に
      if (my && my.km >= k0 - 0.5 && my.km <= k1 + 0.5) {
        const cx = x(my.km);
        const cy = y(altAt(my.km)) - myR;
        if (!p.noRipple) {
          const prog = (now % 1200) / 1200;
          ctx.beginPath();
          ctx.arc(cx, cy, myR + 9 * prog, 0, Math.PI * 2);
          ctx.globalAlpha = 0.6 * (1 - prog);
          ctx.lineWidth = 1.5;
          ctx.strokeStyle = colors.my;
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
        if (clashesWithMyTeam(my.color)) {
          ctx.beginPath();
          ctx.arc(cx, cy, myR + 3.2, 0, Math.PI * 2);
          ctx.lineWidth = 1;
          ctx.strokeStyle = colors.ink;
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.arc(cx, cy, myR, 0, Math.PI * 2);
        ctx.fillStyle = my.color;
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = my.brake ? colors.brake : colors.my;
        ctx.stroke();
        if (myBubble) {
          ctx.fillStyle = colors.my;
          ctx.fillRect(myBubble.bx, myBubble.by, myBubble.bw, myBubble.bh);
          ctx.fillStyle = colors.ink;
          ctx.font = font(900, colors.fs2xs);
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(myBubble.text, myBubble.bx + myBubble.bw / 2, myBubble.by + myBubble.bh / 2 + 0.5);
        }
      }

      if (live.snapId !== drawnSnap && items.length > 0) {
        drawnSnap = live.snapId;
        p.onDrawn?.(drawnSnap);
      }
    };

    const frame = (now: number) => {
      draw(now);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  return (
    <div ref={wrapRef} className="course-canvas">
      <canvas ref={canvasRef} role="img" aria-label={props.ariaLabel} />
    </div>
  );
}

/** 点にするものを集める（駅伝はチームごと、予選会・選考会は「チームの上位 n 人の平均位置」） */
function collectItems(p: CourseCanvasProps, live: CanvasLive): Item[] {
  const info = p.teamInfo;
  if (!info) return [];
  const mk = (teamId: string, km: number, rank: number): Item => {
    const t = info(teamId);
    return { key: teamId, km, rank, mine: teamId === p.myTeamId, color: t.color, short: t.short, brake: live.brakes.has(teamId) };
  };
  if (p.kind === 'ekiden') return live.standings.map((s) => mk(s.teamId, s.posKm, s.rank));
  const byTeam = new Map<string, number[]>();
  for (const s of live.standings) {
    const l = byTeam.get(s.teamId);
    if (l) l.push(s.posKm);
    else byTeam.set(s.teamId, [s.posKm]);
  }
  const teams = [...byTeam.entries()].map(([id, kms]) => {
    const top = kms.sort((a, b) => b - a).slice(0, p.countedTop);
    return { id, km: top.reduce((a, b) => a + b, 0) / top.length };
  });
  teams.sort((a, b) => b.km - a.km);
  return teams.map((t, i) => mk(t.id, t.km, t.id === p.myTeamId && live.myRank !== null ? live.myRank : i + 1));
}
