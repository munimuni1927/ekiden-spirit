/**
 * 実況テキスト。core はレースのイベントを出すだけで、文章は data/commentary のテンプレートから作る。
 */
import { formatGap, formatTime } from '../runner/performance';
import type { Rng } from '../rng';
import type { Directive, RaceEvent } from '../types/race';

export interface CommentaryTemplates {
  start: string[];
  pass: string[];
  follow: string[];
  drop: string[];
  brake: string[];
  spurt: string[];
  relayTop: string[];
  relay: string[];
  kuriage: string[];
  finishTop: string[];
  finish: string[];
  sectionRecord: string[];
  split: string[];
  directive: Record<Directive, string[]>;
  /** 自分で操作したとき（ペースの切り替えは実況しない） */
  command?: Partial<Record<'attack' | 'follow' | 'spurt', string[]>>;
  /** 絆リレー（{runner} が {from} からタスキを受けた） */
  bondRelay?: string[];
}

/** 名前を引くための情報（UI 側で用意する） */
export interface CommentaryContext {
  label: string;
  runnerName(runnerId: string): string;
  teamName(teamId: string): string;
  /** relay イベントのときの、トップとの差（秒） */
  gapToLeader?(teamId: string, sectionNo: number): number;
  /** 中継所の名前 */
  relayPoint?(sectionNo: number): string;
}

export function fillTemplate(tpl: string, vars: Record<string, string | number>): string {
  return tpl.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

/** イベント1つを実況の1文にする。実況しないイベントは null */
export function describeEvent(e: RaceEvent, ctx: CommentaryContext, tpl: CommentaryTemplates, rng: Rng): string | null {
  const say = (list: string[] | undefined, vars: Record<string, string | number>) =>
    list && list.length > 0 ? fillTemplate(rng.pick(list), { label: ctx.label, ...vars }) : null;
  switch (e.type) {
    case 'start':
      return say(tpl.start, {});
    case 'pass':
      return say(tpl.pass, {
        team: ctx.teamName(e.teamId),
        runner: ctx.runnerName(e.runnerId),
        target: ctx.runnerName(e.passedRunnerId),
        targetTeam: ctx.teamName(e.passedTeamId),
      });
    case 'follow':
    case 'drop':
      return say(tpl[e.type], {
        team: ctx.teamName(e.teamId),
        runner: ctx.runnerName(e.runnerId),
        target: ctx.runnerName(e.targetRunnerId),
        targetTeam: ctx.teamName(e.targetTeamId),
      });
    case 'brake':
    case 'spurt':
      return say(tpl[e.type], { team: ctx.teamName(e.teamId), runner: ctx.runnerName(e.runnerId) });
    case 'relay': {
      const vars = {
        team: ctx.teamName(e.teamId),
        runner: ctx.runnerName(e.runnerId),
        section: `${e.sectionNo}区`,
        rank: e.rank,
        time: formatTime(e.sectionTimeS),
        gap: formatGap(ctx.gapToLeader?.(e.teamId, e.sectionNo) ?? 0),
        point: ctx.relayPoint?.(e.sectionNo) ?? '中継所',
      };
      return say(e.rank === 1 ? tpl.relayTop : tpl.relay, vars);
    }
    case 'kuriage':
      return say(tpl.kuriage, { team: ctx.teamName(e.teamId), point: ctx.relayPoint?.(e.sectionNo) ?? '中継所' });
    case 'finish':
      return say(e.rank === 1 ? tpl.finishTop : tpl.finish, {
        team: ctx.teamName(e.teamId),
        runner: ctx.runnerName(e.runnerId),
        rank: e.rank,
        time: formatTime(e.totalS),
      });
    case 'sectionRecord':
      return say(tpl.sectionRecord, {
        team: ctx.teamName(e.teamId),
        runner: ctx.runnerName(e.runnerId),
        section: `${e.sectionNo}区`,
        time: formatTime(e.timeS),
      });
    case 'split':
      return say(tpl.split, {
        km: e.atKm,
        team: e.teamIds[0] ? ctx.teamName(e.teamIds[0]) : '',
        others: e.teamIds
          .slice(1, 4)
          .map((id) => ctx.teamName(id))
          .join('、'),
      });
    case 'directive':
      return say(tpl.directive[e.kind], { team: ctx.teamName(e.teamId), runner: ctx.runnerName(e.runnerId) });
    case 'command':
      if (e.kind !== 'attack' && e.kind !== 'follow' && e.kind !== 'spurt') return null;
      return say(tpl.command?.[e.kind], { team: ctx.teamName(e.teamId), runner: ctx.runnerName(e.runnerId) });
    case 'bondRelay':
      return say(tpl.bondRelay, { team: ctx.teamName(e.teamId), runner: ctx.runnerName(e.runnerId), from: ctx.runnerName(e.fromRunnerId) });
  }
}

export interface FeedFilterContext {
  /** そのチームの今の表示順位 */
  rankOf(teamId: string): number | null;
  myTeamId: string | null;
  /** シード・通過の境目 */
  borderRank: number | null;
}

/**
 * 実況に流すイベントを選ぶ（抜いた・ついて行くなどは数が多いので、
 * 上位争い・自分のチーム・シード争いに関係するものだけにする）。
 */
export function isNotable(e: RaceEvent, ctx: FeedFilterContext): boolean {
  const mine = (id: string) => id === ctx.myTeamId;
  const rank = (id: string) => ctx.rankOf(id) ?? 999;
  const nearBorder = (id: string) => ctx.borderRank !== null && Math.abs(rank(id) - ctx.borderRank) <= 1;
  switch (e.type) {
    case 'start':
    case 'kuriage':
    case 'sectionRecord':
    case 'split':
    case 'brake':
    case 'directive':
    case 'bondRelay':
      return true;
    case 'command':
      return e.kind === 'attack' || e.kind === 'follow' || e.kind === 'spurt';
    case 'relay':
      return e.rank <= 3 || mine(e.teamId) || nearBorder(e.teamId);
    case 'finish':
      return e.rank <= 3 || mine(e.teamId) || nearBorder(e.teamId) || (ctx.borderRank !== null && e.rank === ctx.borderRank + 1);
    case 'pass':
      return mine(e.teamId) || mine(e.passedTeamId) || rank(e.teamId) <= 3 || nearBorder(e.teamId);
    case 'follow':
    case 'drop':
      return mine(e.teamId) || rank(e.teamId) <= 2;
    case 'spurt':
      return mine(e.teamId) || rank(e.teamId) === 1;
  }
}
