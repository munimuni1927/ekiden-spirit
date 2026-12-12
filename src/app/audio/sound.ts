/**
 * 音（フェーズ4-10）：効果音とBGMを、ブラウザの Web Audio で合成して鳴らす（音のファイルは使わない。すべて自作）。
 * - 最初にどこかを触るまで、ブラウザは音を出させないので、最初のタップで鳴らせるようにする
 * - 画面が裏に回ったら止める（電池の節約）
 * - 設定（効果音・BGM のオンオフ、音量）は端末ごと（ui-settings）
 * 重くならないように：BGM は少し先の音だけを予約し（0.25秒ごと）、1音ごとに小さな発振器を作って鳴らし終えたら捨てる。
 */
import { barNotes, midiHz, THEMES, type Theme } from './music';

export type Se = 'tap' | 'count' | 'start' | 'relay' | 'pass' | 'win' | 'goal' | 'directive' | 'up' | 'great' | 'down' | 'event' | 'result';

export type Volume = 'low' | 'mid' | 'high';

export interface SoundPrefs {
  se: boolean;
  bgm: boolean;
  volume: Volume;
}

const VOLUME: Record<Volume, number> = { low: 0.35, mid: 0.65, high: 1 };
/** 全体の大きさに対する、効果音とBGMの大きさ */
const SE_GAIN = 0.55;
const BGM_GAIN = 0.16;
/** 大きな効果音（中継・優勝など）のあいだ、BGMを下げる割合と時間（秒） */
const DUCK_TO = 0.35;
const DUCK_S = 1.6;
/** 同じ効果音を続けて鳴らさない間（ミリ秒） */
const SE_GAP_MS: Partial<Record<Se, number>> = { tap: 70, pass: 1500, relay: 800 };
/** BGM：何秒先まで予約するか、何ミリ秒ごとに予約するか */
const LOOKAHEAD_S = 0.6;
const TICK_MS = 250;
/** BGM を切り替えるときのフェード（秒） */
const FADE_S = 0.8;

let prefs: SoundPrefs = { se: true, bgm: true, volume: 'mid' };
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let seBus: GainNode | null = null;
let bgmBus: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let unlocked = false;
const lastSe = new Map<Se, number>();
/** 雑音の読みはじめの位置（毎回ずらして、同じ音に聞こえないように） */
let noiseOfs = 0;

function audio(): AudioContext | null {
  if (ctx) return ctx;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  try {
    ctx = new AC();
  } catch {
    return null;
  }
  master = ctx.createGain();
  master.gain.value = VOLUME[prefs.volume];
  master.connect(ctx.destination);
  seBus = ctx.createGain();
  seBus.gain.value = SE_GAIN;
  seBus.connect(master);
  bgmBus = ctx.createGain();
  bgmBus.gain.value = BGM_GAIN;
  bgmBus.connect(master);
  // 雑音（ピストル・歓声・ハイハットに使う）1秒ぶん
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  let seed = 12345;
  for (let i = 0; i < d.length; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    d[i] = (seed / 0x7fffffff) * 2 - 1;
  }
  return ctx;
}

/** 設定を変える（画面の設定から） */
export function setSoundPrefs(p: SoundPrefs): void {
  prefs = p;
  if (ctx && master) master.gain.setTargetAtTime(VOLUME[p.volume], ctx.currentTime, 0.05);
  if (!p.bgm) stopBgm();
  else if (wantTheme && unlocked && playing?.theme !== wantTheme) startBgm(wantTheme);
}

/** 最初の操作で音を出せるようにする（アプリの起動時に1回呼ぶ） */
export function installSound(): void {
  const unlock = () => {
    if (!prefs.se && !prefs.bgm) return;
    const c = audio();
    if (!c) return;
    if (c.state === 'suspended') void c.resume();
    if (!unlocked) {
      unlocked = true;
      if (wantTheme && prefs.bgm) startBgm(wantTheme);
    }
  };
  window.addEventListener('pointerdown', unlock, { capture: true });
  window.addEventListener('keydown', unlock, { capture: true });
  // ボタン・タブを押したときの小さな音
  window.addEventListener(
    'click',
    (e) => {
      const el = e.target instanceof Element ? e.target.closest('button, [role="tab"], a') : null;
      if (el && !(el as HTMLButtonElement).disabled && !el.closest('[data-nosound]')) playSe('tap');
    },
    { capture: true },
  );
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden || adPaused) void ctx.suspend();
    else if (unlocked) void ctx.resume();
  });
}

let adPaused = false;
/** 広告を出している間は音を止める（広告の音とまざらないように） */
export function pauseSoundForAd(paused: boolean): void {
  adPaused = paused;
  if (!ctx) return;
  if (paused) void ctx.suspend();
  else if (unlocked && !document.hidden) void ctx.resume();
}

// ------------------------------------------------------------------ 音を作る部品

function tone(at: number, freq: number, dur: number, type: OscillatorType, gain: number, out: AudioNode, opt: { to?: number; attack?: number; vib?: number } = {}): void {
  const c = ctx!;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, at);
  if (opt.to) o.frequency.exponentialRampToValueAtTime(opt.to, at + dur);
  if (opt.vib) {
    const lfo = c.createOscillator();
    const lg = c.createGain();
    lfo.frequency.value = 9;
    lg.gain.value = opt.vib;
    lfo.connect(lg).connect(o.frequency);
    lfo.start(at);
    lfo.stop(at + dur + 0.05);
  }
  const a = opt.attack ?? 0.005;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(gain, at + a);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(out);
  o.start(at);
  o.stop(at + dur + 0.02);
}

function noise(at: number, dur: number, gain: number, out: AudioNode, filter: { type: BiquadFilterType; freq: number; q?: number; to?: number }, attack = 0.003): void {
  const c = ctx!;
  const s = c.createBufferSource();
  s.buffer = noiseBuf;
  s.loop = true;
  const f = c.createBiquadFilter();
  f.type = filter.type;
  f.frequency.setValueAtTime(filter.freq, at);
  if (filter.to) f.frequency.exponentialRampToValueAtTime(filter.to, at + dur);
  f.Q.value = filter.q ?? 0.7;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(gain, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  s.connect(f).connect(g).connect(out);
  noiseOfs = (noiseOfs + 0.37) % 0.6;
  s.start(at, noiseOfs);
  s.stop(at + dur + 0.02);
}

/** 沿道の歓声（ふくらんで消える雑音） */
function cheer(at: number, dur: number, gain: number, out: AudioNode): void {
  noise(at, dur, gain, out, { type: 'bandpass', freq: 1100, q: 0.6, to: 900 }, dur * 0.35);
  noise(at + 0.05, dur * 0.9, gain * 0.6, out, { type: 'bandpass', freq: 2400, q: 1.2 }, dur * 0.3);
}

function duck(at: number): void {
  if (!bgmBus || !ctx) return;
  const g = bgmBus.gain;
  g.cancelScheduledValues(at);
  g.setTargetAtTime(BGM_GAIN * DUCK_TO, at, 0.05);
  g.setTargetAtTime(BGM_GAIN, at + DUCK_S, 0.4);
}

const N = (m: number) => midiHz(m);

/** 効果音を鳴らす（音が切ってあるとき・まだ触っていないときは何もしない） */
export function playSe(se: Se): void {
  if (!prefs.se || !unlocked) return;
  const c = audio();
  if (!c || !seBus || c.state !== 'running') return;
  const nowMs = performance.now();
  if (nowMs - (lastSe.get(se) ?? -1e9) < (SE_GAP_MS[se] ?? 40)) return;
  lastSe.set(se, nowMs);
  const t = c.currentTime + 0.01;
  const out = seBus;
  switch (se) {
    case 'tap':
      tone(t, 1250, 0.045, 'sine', 0.12, out, { to: 900 });
      break;
    case 'count':
      // スタートの秒読み：ピッ
      tone(t, 880, 0.12, 'square', 0.12, out);
      break;
    case 'start':
      // スタートのピストル：はじける雑音＋低い音、そのあと歓声
      noise(t, 0.25, 0.9, out, { type: 'highpass', freq: 900 });
      tone(t, 120, 0.2, 'sine', 0.6, out, { to: 50 });
      cheer(t + 0.15, 2.2, 0.25, out);
      duck(t);
      break;
    case 'relay':
      // タスキリレー：上がる2音のチャイムと歓声
      tone(t, N(76), 0.5, 'triangle', 0.35, out);
      tone(t + 0.14, N(81), 0.8, 'triangle', 0.35, out);
      tone(t + 0.14, N(88), 0.8, 'sine', 0.12, out);
      cheer(t, 1.8, 0.22, out);
      duck(t);
      break;
    case 'pass':
      // 抜いた：前へ伸びるような音
      tone(t, N(67), 0.22, 'square', 0.1, out, { to: N(79) });
      tone(t + 0.12, N(79), 0.25, 'triangle', 0.22, out);
      cheer(t, 1.2, 0.16, out);
      break;
    case 'win':
    case 'goal': {
      // 優勝・トップでゴール：ファンファーレ（ド・ミ・ソ・ド〜）と大きな歓声。ゴール（ふつう）は短め
      const big = se === 'win';
      const seq = big ? [60, 64, 67, 72] : [67, 72];
      seq.forEach((m, i) => {
        tone(t + i * 0.13, N(m + 12), 0.25, 'square', 0.12, out);
        tone(t + i * 0.13, N(m), 0.25, 'triangle', 0.2, out);
      });
      const end = t + seq.length * 0.13;
      [0, 4, 7].forEach((iv) => tone(end, N(72 + iv), big ? 1.6 : 0.9, 'triangle', 0.18, out, { attack: 0.02 }));
      tone(end, N(84), big ? 1.6 : 0.9, 'square', 0.06, out, { attack: 0.02, vib: 6 });
      cheer(t, big ? 3.2 : 1.8, big ? 0.35 : 0.22, out);
      duck(t);
      break;
    }
    case 'directive':
      // 監督の声かけ：笛のような高い音
      tone(t, 2100, 0.28, 'sine', 0.22, out, { vib: 60, attack: 0.01 });
      tone(t + 0.3, 2100, 0.12, 'sine', 0.18, out, { vib: 60 });
      break;
    case 'up':
      // 練習の成果：上がる3音
      [72, 76, 79].forEach((m, i) => tone(t + i * 0.07, N(m), 0.2, 'triangle', 0.25, out));
      break;
    case 'great':
      // コンボ・大成功：きらきら
      [72, 76, 79, 84, 88].forEach((m, i) => tone(t + i * 0.06, N(m), 0.3, 'triangle', 0.22, out));
      tone(t + 0.3, N(96), 0.5, 'sine', 0.1, out, { vib: 10 });
      break;
    case 'down':
      // ケガ・失敗：下がる音
      tone(t, N(64), 0.35, 'square', 0.12, out, { to: N(52) });
      tone(t + 0.25, N(52), 0.45, 'triangle', 0.2, out, { to: N(45) });
      break;
    case 'event':
      // イベント：ぽん
      tone(t, N(79), 0.12, 'sine', 0.25, out, { to: N(84) });
      tone(t + 0.1, N(84), 0.18, 'triangle', 0.18, out);
      break;
    case 'result':
      // 結果：落ち着いた3和音
      [0, 4, 7, 12].forEach((iv, i) => tone(t + i * 0.05, N(67 + iv), 0.9, 'triangle', 0.15, out, { attack: 0.02 }));
      break;
  }
}

// ------------------------------------------------------------------ BGM

let wantTheme: Theme | null = null;
let playing: { theme: Theme; bus: GainNode; timer: number; nextAt: number; step: number } | null = null;

/** BGM を変える（同じ曲なら何もしない）。null で止める */
export function setBgm(theme: Theme | null): void {
  wantTheme = theme;
  if (!theme) {
    stopBgm();
    return;
  }
  if (!prefs.bgm || !unlocked) return;
  if (playing?.theme === theme) return;
  startBgm(theme);
}

function stopBgm(): void {
  if (!playing || !ctx) return;
  const p = playing;
  playing = null;
  window.clearInterval(p.timer);
  p.bus.gain.setTargetAtTime(0.0001, ctx.currentTime, FADE_S / 4);
  window.setTimeout(() => p.bus.disconnect(), FADE_S * 1500);
}

function startBgm(theme: Theme): void {
  const c = audio();
  if (!c || !bgmBus) return;
  stopBgm();
  const bus = c.createGain();
  bus.gain.setValueAtTime(0.0001, c.currentTime);
  bus.gain.setTargetAtTime(1, c.currentTime + 0.1, FADE_S / 3);
  bus.connect(bgmBus);
  const p = { theme, bus, timer: 0, nextAt: c.currentTime + 0.15, step: 0 };
  const def = THEMES[theme];
  const eighth = 60 / def.bpm / 2;
  const schedule = () => {
    if (!ctx || playing !== p || ctx.state !== 'running') {
      if (ctx && playing === p) p.nextAt = Math.max(p.nextAt, ctx.currentTime + 0.05);
      return;
    }
    // 止まっていた（裏に回っていた）ときは、今から始め直す（まとめて鳴らさない）
    if (p.nextAt < ctx.currentTime - 0.2) p.nextAt = ctx.currentTime + 0.05;
    while (p.nextAt < ctx.currentTime + LOOKAHEAD_S) {
      const bar = Math.floor(p.step / 8);
      const st = p.step % 8;
      const at = p.nextAt;
      for (const n of barNotes(theme, bar)) {
        if (n.step !== st) continue;
        const dur = n.len * eighth;
        if (n.part === 'pad') tone(at, midiHz(n.midi), dur * 0.98, def.pad, 0.07, bus, { attack: 0.15 });
        else if (n.part === 'bass') tone(at, midiHz(n.midi), dur * 0.9, 'triangle', 0.3, bus);
        else tone(at, midiHz(n.midi), dur * 0.85, def.lead, def.lead === 'sine' || def.lead === 'triangle' ? 0.2 : 0.07, bus, { attack: 0.01 });
      }
      const d = def.drums[st];
      if (d === 'k') tone(at, 110, 0.16, 'sine', 0.5, bus, { to: 45 });
      else if (d === 'h') noise(at, 0.04, 0.08, bus, { type: 'highpass', freq: 7000 });
      else if (d === 's') noise(at, 0.1, 0.14, bus, { type: 'bandpass', freq: 1800, q: 0.8 });
      p.nextAt += eighth;
      p.step = (p.step + 1) % (8 * THEMES[theme].chords.length * 2);
    }
  };
  playing = p;
  p.timer = window.setInterval(schedule, TICK_MS);
  schedule();
}

/** 今の音の状態（確かめる用） */
export function soundState(): { ctx: AudioContextState | 'none'; unlocked: boolean; bgm: Theme | null } {
  return { ctx: ctx?.state ?? 'none', unlocked, bgm: playing?.theme ?? null };
}
