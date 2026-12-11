import type { WorldData } from '../core/race/season';
import { WORLD_RACES, CORPORATES, NAMES, QUALIFIERS, RACES, SPECIALS, SPECIALS_MAP, UNIVERSITIES } from './index';

/** core のシーズン処理に渡す、ゲーム全体のデータ */
export const WORLD: WorldData = {
  universities: UNIVERSITIES,
  names: NAMES,
  specials: SPECIALS,
  specialsMap: SPECIALS_MAP,
  hakone: RACES.hakone,
  hakoneQualifier: QUALIFIERS.hakoneQualifier,
  zennihon: RACES.zennihon,
  zennihonKantoSelection: QUALIFIERS.zennihonKantoSelection,
  izumo: RACES.izumo,
  newyear: RACES.newyear,
  corporates: CORPORATES,
  worldStudent: WORLD_RACES.student,
  worldChamps: WORLD_RACES.champs,
};
