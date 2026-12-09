/**
 * 顔の部品の決め方（docs/ui-design.md 3章）。
 * 選手は id（faceSeed）から Rng で部品を引く。Math.random は使わない。
 * 仲間は companions.json の look（部品の番号）を使う。
 */
import { Rng } from '../../core/rng';
import type { CompanionDef } from '../../core/types/success';
import { nearestToken } from './color';

export interface FaceParts {
  /** 輪郭 0〜3 */
  contour: number;
  /** 髪型 0〜9 選手 / 10〜12 マネージャー */
  hair: number;
  /** 髪色 1〜6（トークン --c-hair-N） */
  hairColor: number;
  /** 肌色 1〜5 */
  skin: number;
  eyes: number;
  brows: number;
  mouth: number;
  nose: number;
  glasses?: boolean;
  /** 年配（目の下にしわ） */
  elder?: boolean;
  /** 服装：選手（ユニフォーム＋襷）／ 監督（ジャージ）／ マネージャー（ポロシャツ） */
  outfit: 'runner' | 'coach' | 'manager';
}

export type Expression = 'smile' | 'angry' | 'surprised' | 'sad' | 'serious';

export function partsFromSeed(seed: string): FaceParts {
  const r = Rng.fromSeed(`face:${seed}`);
  return {
    contour: r.int(0, 3),
    hair: r.int(0, 9),
    hairColor: r.weighted([1, 2, 3, 4, 5], (n) => (n <= 2 ? 3 : 1)),
    skin: r.int(1, 5),
    eyes: r.int(0, 5),
    brows: r.int(0, 4),
    mouth: r.int(0, 4),
    nose: r.int(0, 1),
    outfit: 'runner',
  };
}

export function partsFromCompanion(def: CompanionDef): FaceParts {
  const l = def.look;
  const coach = def.role.includes('監督');
  const manager = def.role.includes('マネージャー');
  const seedParts = partsFromSeed(def.id);
  return {
    contour: seedParts.contour,
    hair: manager ? 10 + (l.hair % 3) : l.hair % 10,
    hairColor: coach ? 6 : nearestToken('--c-hair', 5, l.hairColor),
    skin: nearestToken('--c-skin', 5, l.skin),
    eyes: l.eyes % 6,
    brows: (l.brows ?? 0) % 5,
    mouth: coach ? 1 : seedParts.mouth,
    nose: seedParts.nose,
    glasses: l.glasses,
    elder: coach,
    outfit: coach ? 'coach' : manager ? 'manager' : 'runner',
  };
}

/** 数値の部品の上限（作り直しのテスト・一覧用） */
export const HAIR_COUNT = 13;

/** 走者の顔（タイトルのランナー用）：seed から作る */
export function runnerParts(seed: string): FaceParts {
  return partsFromSeed(seed);
}
