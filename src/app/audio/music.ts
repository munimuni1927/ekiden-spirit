/**
 * BGM の譜面（音を鳴らす部分とは分けた、ただの計算。テストできるように）。
 * 曲は自作：コード進行（4小節）から、ベース・和音・メロディを決まった型で作る。乱数は使わない（いつも同じ曲）。
 */

export type Theme = 'menu' | 'success' | 'race';

export interface ThemeDef {
  bpm: number;
  /** 1小節ごとのコード：根音（MIDI の音番号）と、根音からの音程（半音） */
  chords: { root: number; tones: number[] }[];
  /** メロディ：1小節を8つ（8分音符）に分けた、鳴らす位置と、コードの音の何番目か（-1 は休み） */
  melody: number[][];
  /** ベース：8分音符ごとに 1=根音、5=5度、0=休み */
  bass: number[];
  /** ドラム：8分音符ごとに k=キック、h=ハイハット、s=スネア（手拍子のような音）、-=休み */
  drums: string;
  /** 音色 */
  lead: OscillatorType;
  pad: OscillatorType;
}

const MAJ = [0, 4, 7];
const MIN = [0, 3, 7];

export const THEMES: Record<Theme, ThemeDef> = {
  // メニュー：ゆったり明るい（C → Am → F → G）
  menu: {
    bpm: 96,
    chords: [
      { root: 60, tones: MAJ },
      { root: 57, tones: MIN },
      { root: 53, tones: MAJ },
      { root: 55, tones: MAJ },
    ],
    melody: [
      [2, -1, 1, -1, 0, -1, 1, 2],
      [2, -1, -1, 1, 0, -1, -1, -1],
      [1, -1, 2, -1, 1, 0, -1, -1],
      [0, -1, 1, -1, 2, -1, -1, -1],
    ],
    bass: [1, 0, 0, 0, 5, 0, 0, 0],
    drums: 'k-h-k-h-',
    lead: 'triangle',
    pad: 'sine',
  },
  // 育成：はずむように（F → G → Em → Am）
  success: {
    bpm: 124,
    chords: [
      { root: 53, tones: MAJ },
      { root: 55, tones: MAJ },
      { root: 52, tones: MIN },
      { root: 57, tones: MIN },
    ],
    melody: [
      [0, 1, 2, -1, 2, 1, 2, -1],
      [0, 1, 2, -1, 1, -1, 0, -1],
      [2, -1, 1, 2, 0, -1, 1, -1],
      [1, 2, -1, 1, 0, -1, -1, -1],
    ],
    bass: [1, 0, 1, 5, 1, 0, 5, 0],
    drums: 'k-hsk-hs',
    lead: 'square',
    pad: 'triangle',
  },
  // レース：前へ進むように（Am → F → G → Em）
  race: {
    bpm: 140,
    chords: [
      { root: 57, tones: MIN },
      { root: 53, tones: MAJ },
      { root: 55, tones: MAJ },
      { root: 52, tones: MIN },
    ],
    melody: [
      [0, -1, 0, 1, -1, 2, -1, 1],
      [0, -1, 0, 1, -1, 2, 1, -1],
      [2, -1, 2, 1, -1, 0, -1, 1],
      [0, -1, -1, 1, 2, -1, 1, -1],
    ],
    bass: [1, 1, 5, 1, 1, 1, 5, 1],
    drums: 'khshkhsh',
    lead: 'sawtooth',
    pad: 'triangle',
  },
};

export interface Note {
  /** 小節の頭からの位置（8分音符の数） */
  step: number;
  midi: number;
  /** 長さ（8分音符の数） */
  len: number;
  part: 'lead' | 'bass' | 'pad';
}

/** その小節（0から。4小節でくり返す）で鳴らす音 */
export function barNotes(theme: Theme, bar: number): Note[] {
  const t = THEMES[theme];
  const c = t.chords[bar % t.chords.length];
  const out: Note[] = [];
  // 和音（小節の頭で、全体を伸ばす）
  for (const i of c.tones) out.push({ step: 0, midi: c.root + i, len: 8, part: 'pad' });
  // ベース（1オクターブ半下）
  t.bass.forEach((b, step) => {
    if (b) out.push({ step, midi: c.root - 24 + (b === 5 ? 7 : 0), len: 1, part: 'bass' });
  });
  // メロディ（1オクターブ上。次の音まで伸ばす）。2回目のくり返しは、コードの音を1つ上にずらして変化をつける
  const mel = t.melody[bar % t.melody.length];
  const shift = Math.floor(bar / t.chords.length) % 2;
  for (let step = 0; step < 8; step++) {
    const k = mel[step];
    if (k < 0) continue;
    let len = 1;
    while (step + len < 8 && mel[step + len] < 0 && len < 3) len++;
    const n = k + shift;
    const tone = c.tones[n % c.tones.length] + 12 * Math.floor(n / c.tones.length);
    out.push({ step, midi: c.root + 12 + tone, len, part: 'lead' });
  }
  return out;
}

/** 音番号 → 周波数（Hz） */
export function midiHz(m: number): number {
  return 440 * Math.pow(2, (m - 69) / 12);
}
