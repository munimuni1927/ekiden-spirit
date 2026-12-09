/** 区間の性格（画面に出す主な能力を選ぶための分類）。表示用の目安で、シミュレーションには使わない */
import type { Ability } from '../../core/types/runner';

export type LegKind = 'up' | 'down' | 'flat';

/** 区間の始点と終点の標高差がこれ以上なら「山上り／山下り」とみなす（m） */
const MOUNTAIN_NET_M = 150;

export function legKind(elevation: readonly { km: number; altitude: number }[]): LegKind {
  if (elevation.length < 2) return 'flat';
  const net = elevation[elevation.length - 1].altitude - elevation[0].altitude;
  if (net >= MOUNTAIN_NET_M) return 'up';
  if (net <= -MOUNTAIN_NET_M) return 'down';
  return 'flat';
}

export const LEG_KIND_LABEL: Record<LegKind, string> = { up: '山上り', down: '山下り', flat: '平地' };

/** オーダー確認に出す「主な能力」3つ（キー・短い名前） */
export const MAIN_ABILITIES: Record<LegKind, { key: keyof Ability; short: string }[]> = {
  up: [
    { key: 'uphill', short: '上り' },
    { key: 'stamina', short: 'スタ' },
    { key: 'guts', short: '根性' },
  ],
  down: [
    { key: 'downhill', short: '下り' },
    { key: 'speed', short: 'スピ' },
    { key: 'stability', short: '安定' },
  ],
  flat: [
    { key: 'speed', short: 'スピ' },
    { key: 'stamina', short: 'スタ' },
    { key: 'stability', short: '安定' },
  ],
};
