import type { SuccessData } from '../core/success/game';
import type { CampDef, ComboDef, CompanionDef, GameEventDef } from '../core/types/success';
import companionsJson from './success/companions.json';
import campsJson from './success/camps.json';
import eventsJson from './success/events.json';
import combosJson from './success/combos.json';
import { MEETS } from './index';
import { WORLD } from './world';

export const COMPANIONS: CompanionDef[] = (companionsJson as unknown as { companions: CompanionDef[] }).companions;
export const CAMPS: CampDef[] = (campsJson as unknown as { camps: CampDef[] }).camps;
export const COMBOS: ComboDef[] = (combosJson as unknown as { combos: ComboDef[] }).combos;
export const EVENTS: GameEventDef[] = (eventsJson as unknown as { events: GameEventDef[] }).events;

/** 育成モードに渡すデータ一式 */
export const SUCCESS_DATA: SuccessData = { world: WORLD, meets: MEETS, companions: COMPANIONS, camps: CAMPS, events: EVENTS, combos: COMBOS };
