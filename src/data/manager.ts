import type { ManagerData } from '../core/manager/game';
import type { TalkEventDef } from '../core/types/manager';
import { MEETS } from './index';
import talksJson from './manager/talks.json';
import { CAMPS } from './success';
import { WORLD } from './world';

const TALKS: TalkEventDef[] = (talksJson as unknown as { talks: TalkEventDef[] }).talks;

/** 監督モードに渡すデータ一式（合宿地は育成モードと同じ） */
export const MANAGER_DATA: ManagerData = { world: WORLD, meets: MEETS, camps: CAMPS, talks: TALKS };
