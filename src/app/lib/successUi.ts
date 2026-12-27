/**
 * 育成モードの画面で使う小さな計算（見た目のためのもの。ゲームのルールは core にある）。
 */
import type { RaceChoice } from '../../core/race/session';
import type { SuccessGame } from '../../core/success/game';
import { halfOfDateRule, meetsAt, TOTAL_TURNS, turnDate, turnInYearOf } from '../../core/success/calendar';
import type { Ability, Condition } from '../../core/types/runner';
import { EXP_KINDS, EXP_LABELS, type CompanionDef, type ExpKind } from '../../core/types/success';
import { SUCCESS_DATA } from '../../data/success';
import { SuccessGame as SG } from '../../core/success/game';
import { selectionNamesFor } from '../../core/race/season';
import { formatTime } from '../../core/runner/performance';
import { textOn } from './color';
import { partsFromCompanion, partsFromSeed, type FaceParts } from './face';

// ---------------------------------------------------------------- 絆

/** 絆の段階（0 知り合い / 1 仲間 / 2 相棒 / 3 最高）。計算は core の bondStage */
export const BOND_LABELS = ['知り合い', '仲間', '相棒', '最高'] as const;

export { bondStage } from '../../core/success/game';

// ---------------------------------------------------------------- 顔

const companionCache = new Map<string, FaceParts>();
export function companionParts(def: CompanionDef): FaceParts {
  let p = companionCache.get(def.id);
  if (!p) {
    p = partsFromCompanion(def);
    companionCache.set(def.id, p);
  }
  return p;
}

export function playerParts(game: SuccessGame): FaceParts {
  return partsFromSeed(game.state.faceSeed);
}

export function uniformOf(game: SuccessGame): string {
  return game.university.color;
}

// ---------------------------------------------------------------- 話し手（テキストウィンドウの名前帯）

export interface Speaker {
  id: string;
  name: string;
  sub: string;
  bg: string;
  fg: string;
  tone: 'me' | 'ally';
  parts: FaceParts;
  /** 顔の服の色（大学カラー） */
  uniform: string;
}

export function speakerOf(game: SuccessGame, id: string | undefined): Speaker | null {
  if (!id || id === 'narration') return null;
  const uni = uniformOf(game);
  if (id === 'me') {
    return { id, name: game.state.player.name, sub: `${game.state.player.grade}年`, bg: 'var(--c-myteam)', fg: 'var(--c-ink)', tone: 'me', parts: playerParts(game), uniform: uni };
  }
  const def = game.companionDef(id);
  if (!def) return null;
  const grade = game.companionGrade(def);
  const sub0 = def.role.includes('監督') ? '監督' : def.role.includes('マネージャー') ? 'マネージャー' : grade ? `${grade}年` : def.role;
  // 名前に役職が入っている（「大河内 監督」）ときは、役職をもう一度出さない
  const sub = def.name.includes(sub0) ? '' : sub0;
  const coach = def.role.includes('監督');
  const manager = def.role.includes('マネージャー');
  return {
    id,
    name: def.name,
    sub,
    bg: coach ? 'var(--c-ink)' : manager ? 'var(--c-brand)' : uni,
    fg: coach ? 'var(--c-on-ink)' : manager ? 'var(--c-on-brand)' : textOn(uni),
    tone: 'ally',
    parts: companionParts(def),
    uniform: uni,
  };
}

// ---------------------------------------------------------------- 変化の文字を数字にする

export interface PopItem {
  key: string;
  /** 「スピード」など */
  label: string;
  /** 「+5」。数字でない変化は null */
  num: string | null;
  text: string;
  /** CSS の色（var(...)） */
  color: string;
  down: boolean;
  /** ランクが変わった能力など、判子を付ける */
  stamp?: boolean;
}

const EXP_BY_LABEL: Record<string, ExpKind> = Object.fromEntries(EXP_KINDS.map((k) => [`${EXP_LABELS[k]}点`, k]));

/** game.ts の Change.text（「スピード点 +8」「体力 -18」「根性 +2」など）を、跳ねる数字の形に直す */
export function popOf(c: { text: string; good: boolean }, i: number): PopItem {
  const m = /^(.*?)\s([+-]\d+)$/.exec(c.text);
  if (!m) return { key: `${i}`, label: '', num: null, text: c.text, color: c.good ? 'var(--c-up)' : 'var(--c-down)', down: !c.good };
  const [, label, num] = m;
  const down = num.startsWith('-');
  const kind = EXP_BY_LABEL[label];
  let color = 'var(--c-brand)';
  if (kind) color = `var(--c-exp-${kind})`;
  else if (label === '体力') color = down ? 'var(--c-down)' : 'var(--c-hp-high)';
  if (down && !kind) color = 'var(--c-down)';
  return { key: `${i}`, label: kind ? label.replace('点', '') : label, num, text: c.text, color, down };
}

// ---------------------------------------------------------------- 暦・予定

/** 大会の名前。region（自分の大学の地区）が関東以外なら、全日本の選考会はその地区の選考会の名前 */
export const RACE_NAMES = (region?: string): Record<RaceChoice, string> => {
  const w = SUCCESS_DATA.world;
  return {
    hakone: w.hakone.names.short,
    izumo: w.izumo.names.short,
    zennihon: w.zennihon.names.short,
    'hakone-qualifier': w.hakoneQualifier.names.short,
    'zennihon-kanto-selection': selectionNamesFor(w, region ?? '関東').short,
    newyear: w.newyear?.names.short ?? '',
    'world-student': w.worldStudent?.names.short ?? '',
    'world-champs': w.worldChamps?.names.short ?? '',
    'online-solo': 'オンライン個人',
  };
};

export interface PlanItem {
  kind: 'race' | 'meet' | 'camp';
  name: string;
}

/** ある年（1〜4）の何ターン目（0〜23）に何があるか。ターンだけ差し替えた複製で調べる（ゲームの状態は変えない） */
export function plansAt(game: SuccessGame, turn: number): PlanItem[] {
  const probe = SG.load(SUCCESS_DATA, { ...game.state, turn });
  const out: PlanItem[] = [];
  const choice = probe.teamRaceChoice();
  if (choice) out.push({ kind: 'race', name: RACE_NAMES(game.university.region)[choice] });
  const d = turnDate(turn, game.state.startYear);
  // 世界学生大会：出られる学年の夏に「代表なら」と出しておく（選ばれなかった年は出さない）
  const ws = SUCCESS_DATA.world.worldStudent;
  if (!choice && ws && turn < TOTAL_TURNS && d.turnInYear === turnInYearOf(ws.dateRule.month, halfOfDateRule(ws.dateRule))) {
    const grade = game.state.player.grade + (d.year - game.date.year);
    if ((ws.selection.grades ?? []).includes(grade) && game.state.world?.[`world-student:${d.year}`]?.selected !== false) out.push({ kind: 'race', name: `${ws.names.short}（代表なら）` });
  }
  if (d.month === 8) out.push({ kind: 'camp', name: '夏合宿' });
  // 地区の対校戦は、自分の大学の地区のものだけ
  const region = game.university.region;
  for (const m of meetsAt(
    SUCCESS_DATA.meets.filter((x) => !x.entry.region || x.entry.region === region),
    d,
  ))
    out.push({ kind: 'meet', name: m.meet.names.short });
  return out;
}

/** いちばん近い予定（今のターンを含む）。大会 > 合宿 > 記録会 の順に目立たせる */
export function nextPlan(game: SuccessGame): { item: PlanItem; inTurns: number } | null {
  const horizon = game.afterGraduation ? 1 : Math.min(24, game.turnsLeft);
  for (let k = 0; k < horizon; k++) {
    const list = plansAt(game, game.state.turn + k);
    const pick = list.find((p) => p.kind === 'race') ?? list.find((p) => p.kind === 'camp') ?? list.find((p) => p.kind === 'meet');
    if (pick) return { item: pick, inTurns: k };
  }
  return null;
}

export const COND_KEY: Record<Condition, string> = { 2: 'p2', 1: 'p1', 0: '0', [-1]: 'm1', [-2]: 'm2' };

/** タイムの表示（14:32.1 / 1:04:21） */
export function timeText(s: number, tenths = true): string {
  return formatTime(s, tenths);
}

/** 総合評価の点数 → ランク文字（計算は core の scoreRank） */
export { scoreRank as evalRank } from '../../core/success/game';

/** 能力の短い名前（カードの「得意」に使う） */
export const ABILITY_SHORT: Record<keyof Ability, string> = {
  speed: 'スピ',
  stamina: 'スタ',
  guts: '根性',
  uphill: '上り',
  downhill: '下り',
  stability: '安定',
  judgment: '判断',
  heatTolerance: '暑さ',
  coldTolerance: '寒さ',
};
