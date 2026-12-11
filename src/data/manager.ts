import type { ManagerData } from '../core/manager/game';
import { MEETS } from './index';
import { CAMPS } from './success';
import { WORLD } from './world';

/** 監督モードに渡すデータ一式（合宿地は育成モードと同じ） */
export const MANAGER_DATA: ManagerData = { world: WORLD, meets: MEETS, camps: CAMPS };
