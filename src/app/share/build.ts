/**
 * シェア画像（spec 6-13）の中身を、ゲームのデータから組み立てる。描くのは images.ts。
 * ここは軽い（react-dom/server を読まない）ので、画面からふつうに import してよい。
 */
import { normalizeAchievements, titleText } from '../../core/achievements/achievements';
import type { QualifierResult } from '../../core/race/qualifier';
import type { RaceSession } from '../../core/race/session';
import { rankOf } from '../../core/runner/ability';
import { formatTime } from '../../core/runner/performance';
import type { ObCard, SaveData } from '../../core/save/save';
import { scoreRank } from '../../core/success/game';
import { ABILITY_KEYS, ABILITY_LABELS } from '../../core/types/runner';
import type { EkidenResult } from '../../core/types/race';
import { ACHIEVEMENTS, SPECIALS_MAP, UNIVERSITY_MAP } from '../../data';
import { sortSpecials } from '../components/Parts';
import type { FaceParts } from '../lib/face';
import type { TeamInfo } from '../lib/teams';
import { HASHTAG } from './draw';
import type { ResultRow, ShareWho } from './images';
import type { ShareRequest } from './ShareSheet';

/** 結果の表に出す行の数（自分が入っていなければ、もう1行足す） */
const TABLE_ROWS = 7;
const MEDALS = ['金', '銀', '銅'] as const;

export function shareWho(save: SaveData): ShareWho {
  return { teamName: save.teamName ?? save.online?.teamName ?? null, title: titleText(normalizeAchievements(save.achievements), ACHIEVEMENTS) };
}

function stamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

/** 上位 n 行＋（入っていなければ）自分の行 */
function pickRows<T>(list: T[], isMine: (x: T) => boolean): T[] {
  const top = list.slice(0, TABLE_ROWS);
  const mine = list.find(isMine);
  return mine && !top.includes(mine) ? [...top, mine] : top;
}

export interface ResultShareArgs {
  session: RaceSession;
  ekiden: EkidenResult | null;
  qual: QualifierResult | null;
  myTeamId: string | null;
  info: (id: string) => TeamInfo;
  /** 「育成モード 2年目」など */
  modeLabel: string;
  /** 自分の選手（育成の主人公・個人種目の選手）。区間の成績を1行出す */
  meRunnerId?: string | null;
}

export function resultShareRequest(a: ResultShareArgs): ShareRequest | null {
  const { session, ekiden, qual, myTeamId, info } = a;
  if (!myTeamId) return null;
  const solo = session.solo;
  const tenths = solo?.event.surface === 'track';
  const me = info(myTeamId);
  const raceName = session.title || '大会';
  // 大会名（session.title）に回数が入っているので、下の行はモードだけ
  const sub = a.modeLabel;

  if (ekiden) {
    const mine = ekiden.overall.find((t) => t.teamId === myTeamId);
    const rank = mine?.rank ?? null;
    const seed = ekiden.nextSeeds.includes(myTeamId);
    const verdict = rank === 1 ? '総合優勝！' : rank !== null ? `総合${rank}位` : '完走';
    const rows: ResultRow[] = pickRows(ekiden.overall, (t) => t.teamId === myTeamId).map((t) => ({
      rank: t.rank !== null ? String(t.rank) : 'OP',
      name: info(t.teamId).name,
      color: info(t.teamId).color,
      time: formatTime(t.timeS),
      mine: t.teamId === myTeamId,
    }));
    const legs = ekiden.days.flatMap((d) => d.sections).filter((s) => s.teamId === myTeamId);
    const myLeg = a.meRunnerId ? legs.find((s) => s.runnerId === a.meRunnerId) : undefined;
    const awards = legs.filter((s) => s.rank === 1).length;
    const note = myLeg
      ? `${myLeg.name} ${myLeg.sectionNo}区 ${myLeg.rank === 1 ? '区間賞' : myLeg.rank ? `区間${myLeg.rank}位` : ''} ${formatTime(myLeg.timeS)}${myLeg.isSectionRecord ? ' 区間新！' : ''}`
      : [awards > 0 ? `区間賞 ×${awards}` : '', seed && rank !== 1 ? 'シード権獲得' : ''].filter(Boolean).join('　') || undefined;
    return {
      kind: 'result',
      data: { raceName, sub, verdict, celebrate: rank === 1, teamName: me.name, teamColor: me.color, timeText: mine ? formatTime(mine.timeS) : '', tableTitle: '総合順位', rows, note },
      text: `${raceName}で${me.name}が${verdict.replace('！', '')}！ ${HASHTAG}`,
      fileName: `bakueki-result-${stamp()}.png`,
    };
  }

  if (qual) {
    if (solo) {
      const myId = solo.myRunnerId ?? '';
      const row = qual.individuals.find((r) => r.runnerId === myId);
      const rank = row?.place ?? null;
      const name = session.runnerName(myId);
      const verdict = rank === 1 ? '優勝！' : rank !== null ? `${rank}位` : '完走';
      const rows: ResultRow[] = pickRows(qual.individuals, (r) => r.runnerId === myId).map((r) => ({
        rank: String(r.place),
        name: r.name,
        color: info(r.teamId).color,
        time: formatTime(r.timeS, tenths),
        mine: r.runnerId === myId,
      }));
      return {
        kind: 'result',
        data: { raceName, sub, verdict, celebrate: rank === 1, teamName: name, teamColor: me.color, timeText: row ? formatTime(row.timeS, tenths) : '', tableTitle: '順位', rows },
        text: `${raceName}を${row ? formatTime(row.timeS, tenths) : ''}で走って${verdict.replace('！', '')}！ ${HASHTAG}`,
        fileName: `bakueki-result-${stamp()}.png`,
      };
    }
    const mine = qual.teams.find((t) => t.teamId === myTeamId);
    const rank = mine?.rank ?? null;
    const world = !!session.worldData;
    const medal = world && rank !== null && rank <= 3 ? `${MEDALS[rank - 1]}メダル！` : '';
    const verdict = world ? medal || (rank !== null ? `${rank}位` : '完走') : mine?.passed ? '通過！' : rank !== null ? `${rank}位` : '完走';
    const rows: ResultRow[] = pickRows(qual.teams, (t) => t.teamId === myTeamId).map((t) => ({
      rank: t.rank !== null ? String(t.rank) : '-',
      name: info(t.teamId).name,
      color: info(t.teamId).color,
      time: t.totalS !== null ? formatTime(t.totalS) : '',
      mine: t.teamId === myTeamId,
    }));
    const me1 = a.meRunnerId ? qual.individuals.find((r) => r.runnerId === a.meRunnerId) : undefined;
    const note = me1 ? `${me1.name} 個人${me1.place}位 ${formatTime(me1.timeS)}` : !world && rank !== null && mine?.passed ? `${rank}位で通過` : undefined;
    return {
      kind: 'result',
      data: {
        raceName,
        sub,
        verdict,
        celebrate: world ? !!medal : !!mine?.passed,
        teamName: me.name,
        teamColor: me.color,
        timeText: mine?.totalS != null ? formatTime(mine.totalS) : '',
        tableTitle: world ? '順位' : 'チームの順位',
        rows,
        note,
      },
      text: `${raceName}で${me.name}が${verdict.replace('！', '')}！ ${HASHTAG}`,
      fileName: `bakueki-result-${stamp()}.png`,
    };
  }
  return null;
}

/** 選手カードの主な実績（区間賞の数と、優勝・代表・メダル・記録） */
function highlightsOf(card: ObCard): string[] {
  const out: string[] = [];
  const awards = card.achievements.filter((a) => a.includes('区間賞')).length;
  if (awards > 0) out.push(`区間賞 ×${awards}`);
  const keys = ['日本新', '学生新', '金メダル', '銀メダル', '銅メダル', '日本代表', '総合優勝', '区間新'];
  for (const a of card.achievements) {
    if (keys.some((k) => a.includes(k)) && !out.includes(a)) out.push(a);
  }
  return out.slice(0, 4);
}

export function cardShareRequest(card: ObCard, face: FaceParts): ShareRequest {
  const r = card.runner;
  const uni = UNIVERSITY_MAP.get(r.universityId);
  const rank = scoreRank(card.overallScore);
  const specials = sortSpecials(r.specials)
    .map((id) => SPECIALS_MAP.get(id))
    .filter((d): d is NonNullable<typeof d> => !!d)
    .map((d) => ({ name: d.name, color: d.color }));
  const pbs: { label: string; time: string }[] = [];
  if (r.pb.m5000) pbs.push({ label: '5000m', time: formatTime(r.pb.m5000, true) });
  if (r.pb.m10000) pbs.push({ label: '10000m', time: formatTime(r.pb.m10000, true) });
  if (r.pb.half) pbs.push({ label: 'ハーフ', time: formatTime(r.pb.half) });
  return {
    kind: 'card',
    data: {
      name: r.name,
      uniLabel: `${uni?.short ?? ''}大OB`,
      uniColor: uni?.color ?? '#555b68',
      rank,
      score: card.overallScore,
      abilities: ABILITY_KEYS.map((k) => ({ label: ABILITY_LABELS[k], value: r.ability[k], rank: rankOf(r.ability[k]) })),
      specials,
      pbs,
      highlights: highlightsOf(card),
      face,
    },
    text: `育てた選手「${r.name}」総合評価${rank}（${card.overallScore.toLocaleString('ja-JP')}点） ${HASHTAG}`,
    fileName: `bakueki-card-${stamp()}.png`,
  };
}
