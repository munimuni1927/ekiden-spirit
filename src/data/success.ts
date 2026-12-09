import type { SuccessData } from '../core/success/game';
import type { CampDef, ComboDef, CompanionDef, GameEventDef, RecordDef } from '../core/types/success';
import companionsJson from './success/companions.json';
import campsJson from './success/camps.json';
import eventsJson from './success/events.json';
import combosJson from './success/combos.json';
import recordsJson from './records.json';
import { MEETS } from './index';
import { WORLD } from './world';

export const COMPANIONS: CompanionDef[] = (companionsJson as unknown as { companions: CompanionDef[] }).companions;
export const CAMPS: CampDef[] = (campsJson as unknown as { camps: CampDef[] }).camps;
export const COMBOS: ComboDef[] = (combosJson as unknown as { combos: ComboDef[] }).combos;
/** 日本記録・学生記録（出典は records.json） */
export const RECORDS: RecordDef[] = (recordsJson as unknown as { records: RecordDef[] }).records;
export const EVENTS: GameEventDef[] = (eventsJson as unknown as { events: GameEventDef[] }).events;

/** 育成モードに渡すデータ一式 */
export const SUCCESS_DATA: SuccessData = { world: WORLD, meets: MEETS, companions: COMPANIONS, camps: CAMPS, events: EVENTS, combos: COMBOS, records: RECORDS };
