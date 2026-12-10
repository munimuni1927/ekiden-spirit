import type { ManagerData } from '../core/manager/game';
import { MEETS } from './index';
import { WORLD } from './world';

/** 監督モードに渡すデータ一式 */
export const MANAGER_DATA: ManagerData = { world: WORLD, meets: MEETS };
