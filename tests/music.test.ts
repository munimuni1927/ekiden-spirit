import { describe, expect, it } from 'vitest';
import { barNotes, midiHz, THEMES, type Theme } from '../src/app/audio/music';

describe('BGM の譜面', () => {
  it('どの曲も、16小節ぶん音が出て、音の高さが聞きやすい範囲に収まる', () => {
    for (const theme of Object.keys(THEMES) as Theme[]) {
      for (let bar = 0; bar < 16; bar++) {
        const notes = barNotes(theme, bar);
        expect(notes.some((n) => n.part === 'lead')).toBe(true);
        expect(notes.some((n) => n.part === 'bass')).toBe(true);
        for (const n of notes) {
          expect(n.step).toBeGreaterThanOrEqual(0);
          expect(n.step + n.len).toBeLessThanOrEqual(8);
          // ベースは 28（約41Hz）より上、メロディは 96（約1kHz）より下
          expect(n.midi).toBeGreaterThanOrEqual(28);
          expect(n.midi).toBeLessThanOrEqual(96);
        }
      }
    }
  });

  it('同じ小節はいつも同じ音（乱数を使わない）', () => {
    expect(barNotes('race', 5)).toEqual(barNotes('race', 5));
    expect(midiHz(69)).toBeCloseTo(440);
  });

  it('ドラムとベースの型は1小節＝8つ', () => {
    for (const t of Object.values(THEMES)) {
      expect(t.drums).toHaveLength(8);
      expect(t.bass).toHaveLength(8);
      for (const m of t.melody) expect(m).toHaveLength(8);
    }
  });
});
