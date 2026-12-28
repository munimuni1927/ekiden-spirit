/**
 * データ（JSON）の読み込み口。core や app はここから読む。
 * JSON の型推論は文字列リテラルを string に広げてしまうので、ここで型を付け直す。
 */
import type { EkidenData, MeetData, QualifierData, WorldRaceData } from '../core/types/data';
import type { SpecialAbilityDef } from '../core/types/runner';
import type { IntlNamePool, NamePool, University } from '../core/teams/generate';
import type { CommentaryTemplates } from '../core/commentary/commentary';

import hakone from './races/hakone.json';
import hakoneQualifier from './races/hakone-qualifier.json';
import zennihon from './races/zennihon.json';
import zennihonKantoSelection from './races/zennihon-kanto-selection.json';
import izumo from './races/izumo.json';
import newyear from './races/newyear.json';
import corporatesJson from './corporate/teams.json';
import worldStudentJson from './world/student.json';
import worldChampsJson from './world/champs.json';
import { worldTeams } from '../core/race/world';

import specialsJson from './abilities/specials.json';
import universitiesJson from './universities/fictional.json';
import namesJson from './names/ja.json';
import commentaryJson from './commentary/ja.json';
import ngWordsJson from './online/ngwords.json';
import soloRecordsJson from './online/records.json';
import achievementsJson from './achievements.json';
import shopJson from './shop.json';
import type { ShopItem } from '../core/shop/shop';
import newsJson from './news.json';
import hakone2027Json from './events/hakone-2027.json';
import type { PredictField } from '../core/events/newyear';
import scoutBannersJson from './scout/banners.json';
import intlNamesJson from './names/international.json';
import type { ScoutBanner } from '../core/gacha/scout';
import type { AchEventDef, AchievementDef } from '../core/achievements/achievements';

const meetModules = import.meta.glob<{ default: unknown }>('./meets/*.json', { eager: true });

export const RACES = {
  hakone: hakone as unknown as EkidenData,
  zennihon: zennihon as unknown as EkidenData,
  izumo: izumo as unknown as EkidenData,
  newyear: newyear as unknown as EkidenData,
} as const;

export const QUALIFIERS = {
  hakoneQualifier: hakoneQualifier as unknown as QualifierData,
  zennihonKantoSelection: zennihonKantoSelection as unknown as QualifierData,
} as const;

export const MEETS: MeetData[] = Object.values(meetModules)
  .map((m) => m.default as MeetData)
  .sort((a, b) => (a.occurrences[0]?.month ?? 0) - (b.occurrences[0]?.month ?? 0));

export const SPECIALS: SpecialAbilityDef[] = specialsJson as unknown as SpecialAbilityDef[];
export const SPECIALS_MAP: ReadonlyMap<string, SpecialAbilityDef> = new Map(SPECIALS.map((s) => [s.id, s]));

export const UNIVERSITIES: University[] = (universitiesJson as unknown as { universities: University[] }).universities;
/** 架空の実業団チーム（ニューイヤー駅伝） */
export const CORPORATES: University[] = (corporatesJson as unknown as { teams: University[] }).teams;

/** OB駅伝モードのプレイヤーのチーム（選手カードで組む） */
export const OB_TEAM: University = { id: 'ob', name: 'OB選抜', short: 'OB選抜', region: '実業団', tier: 'mid', strength: 0, color: '#ff6b1a' };

/** チーム ID → 表示用の情報（大学・実業団・OBチーム） */
/** 世界大会（日本代表）：世界学生大会のハーフ、卒業後の世界選手権の 10000m */
export const WORLD_RACES = {
  student: worldStudentJson as unknown as WorldRaceData,
  champs: worldChampsJson as unknown as WorldRaceData,
};
/** 世界大会に出る国（表示用。大学と同じ形） */
export const WORLD_TEAMS: University[] = [...new Map([...worldTeams(WORLD_RACES.student), ...worldTeams(WORLD_RACES.champs)].map((u) => [u.id, u])).values()];

export const UNIVERSITY_MAP: ReadonlyMap<string, University> = new Map([...UNIVERSITIES, ...CORPORATES, OB_TEAM, ...WORLD_TEAMS].map((u) => [u.id, u]));

/** 留学生の名前を作る音（スカウトの留学生ガチャ・大学の留学生） */
export const INTL_NAMES: IntlNamePool = intlNamesJson as unknown as IntlNamePool;
export const NAMES: NamePool = { ...(namesJson as unknown as NamePool), intl: INTL_NAMES };
/** スカウト（選手ガチャ）の種類。先頭が常設（spec 6-19） */
export const SCOUT_BANNERS: ScoutBanner[] = (scoutBannersJson as unknown as { banners: ScoutBanner[] }).banners;

export const COMMENTARY: CommentaryTemplates = commentaryJson as unknown as CommentaryTemplates;

/** オンライン駅伝：ほかの人に見える名前に使えない言葉（core/online/ngwords.ts の prepareNgList に渡す） */
export const NG_WORDS: string[] = (ngWordsJson as { words: string[] }).words;

/** オンラインの個人種目の目安の記録（種目 ID → 日本記録・学生記録の秒） */
export const SOLO_RECORDS: Record<string, { nr?: number; student?: number }> = (soloRecordsJson as { records: Record<string, { nr?: number; student?: number }> }).records;

/** 実績・称号（spec 6-13） */
export const ACHIEVEMENTS: AchievementDef[] = (achievementsJson as unknown as { achievements: AchievementDef[] }).achievements;
/** 期間限定の実績のイベント（新しい順に並べて見せる） */
export const ACH_EVENTS: AchEventDef[] = (achievementsJson as unknown as { events: AchEventDef[] }).events;

/** アプリを開いたときに出す更新内容のお知らせ（spec 6-21） */
export interface NewsData {
  id: string;
  title: string;
  items: NewsItem[];
}
export interface NewsItem {
  title: string;
  text: string;
  /** 見出しの横の札（例「期間限定」「NEW」） */
  tag?: string;
  /** 目立たせる項目の色（newyear＝紅、scout＝金、share＝青） */
  tone?: 'newyear' | 'scout' | 'share';
  /** 「見てみる」で開く画面 */
  route?: 'event' | 'scout' | 'cards' | 'shop' | 'success-new';
  /** ショップを出しているとき（iPhone 版）だけ見せる項目 */
  shopOnly?: boolean;
}
export const NEWS: NewsData = newsJson as NewsData;

/** お店の商品（アプリ内課金。spec 6-26） */
export const SHOP = shopJson as { supporterTitle: string; items: ShopItem[] };

/** 新春イベントの順位予想：実際の大会の出場校（名前はもじる。spec 6-18） */
export const PREDICT_FIELD: PredictField = hakone2027Json as unknown as PredictField;
