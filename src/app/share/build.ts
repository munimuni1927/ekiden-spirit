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
import { HASHTAG, token } from './draw';
import type { ResultRow, ShareWho } from './images';
import type { ShareRequest } from './ShareSheet';

/** 結果の表に出す行の数（自分が入っていなければ、もう1行足す） */
/** 表に出す上位の数（ほかに自分の行）。スマホで見ても読める大きさにするため少なめ */
const TABLE_ROWS = 3;
const MEDALS = ['金', '銀', '銅'] as const;

export function shareWho(save: SaveData): ShareWho {
  return { teamName: save.teamName ?? save.online?.teamName ?? null, title: titleText(normalizeAchievements(save.achievements), ACHIEVEMENTS) };
}

function stamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

/** 実況のひとこと：結果の種類ごとの言い回し（{team} はチーム名、{name} は選手名、{n} は順位） */
const QUOTES: Record<string, readonly string[]> = {
  win: ['強い！強すぎる！{team}、堂々のフィニッシュ！', 'ゴールテープを切ったのは{team}だ！', '{team}、歓喜の頂点へ！'],
  record: ['区間新記録！{name}、とんでもない走りだ！', '時計を見てください、{name}が記録を塗りかえた！'],
  award: ['{name}、区間トップの快走！', '流れを変えたのは{name}の区間賞の走り！'],
  medal: ['日の丸を背に、{team}がメダルをつかんだ！'],
  pass: ['{team}、歓喜の通過！本戦への切符をつかんだ！', '名前が呼ばれた！{team}、通過です！'],
  seed: ['{team}、シード権をもぎ取った！'],
  podium: ['{team}、表彰台！胸を張っていい走り！'],
  soloWin: ['{name}、ぶっちぎりの1着でフィニッシュ！', 'ラストの切れ味！{name}が先頭でゴール！'],
  soloTop: ['{name}、上位でフィニッシュ！{n}位！'],
  fail: ['あと一歩……！{team}、この悔しさを次へ！'],
  finish: ['最後まで襷をつないだ！{team}、完走！', '粘りの走りでゴールへ！{team}、次はもっと上へ！'],
  soloFinish: ['{name}、最後まで粘ってフィニッシュ！'],
};

/** 文字列から決まる番号（同じ結果なら同じ言い回し） */
function pickBy(seed: string, n: number): number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return n > 0 ? h % n : 0;
}

function quoteOf(kind: keyof typeof QUOTES, seed: string, v: { team?: string; name?: string; n?: number }): string {
  const list = QUOTES[kind];
  return list[pickBy(seed, list.length)]
    .split('{team}')
    .join(v.team ?? '')
    .split('{name}')
    .join(v.name ?? '')
    .split('{n}')
    .join(String(v.n ?? ''));
}

/** 判子の色：区間新などの記録はピンク、ほかは本物の判子と同じ朱色（優勝の黄色い箱の上でも目立つ） */
function stampColorOf(stamp: string): string {
  if (stamp.endsWith('新')) return token('--c-record', '#b5179e');
  return token('--c-down', '#d02f2f');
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
    const seedKey = `${raceName}:${me.name}:${rank}`;
    const qv = { team: me.name, name: myLeg?.name, n: rank ?? undefined };
    const stampText = myLeg?.isSectionRecord ? '区間新' : myLeg?.rank === 1 ? '区間賞' : rank === 1 ? '優勝' : seed ? 'シード' : rank !== null && rank <= 3 ? `${rank}位` : undefined;
    const quote = myLeg?.isSectionRecord
      ? quoteOf('record', seedKey, qv)
      : myLeg?.rank === 1
        ? quoteOf('award', seedKey, qv)
        : rank === 1
          ? quoteOf('win', seedKey, qv)
          : rank !== null && rank <= 3
            ? quoteOf('podium', seedKey, qv)
            : seed
              ? quoteOf('seed', seedKey, qv)
              : quoteOf('finish', seedKey, qv);
    return {
      kind: 'result',
      data: {
        raceName,
        sub,
        verdict,
        celebrate: rank === 1,
        teamName: me.name,
        teamColor: me.color,
        timeText: mine ? formatTime(mine.timeS) : '',
        tableTitle: '総合順位',
        rows,
        note,
        stamp: stampText,
        stampColor: stampText ? stampColorOf(stampText) : undefined,
        quote,
      },
      text: `${raceName}で${me.name}が${verdict.replace('！', '')}！${mine ? `（${formatTime(mine.timeS)}）` : ''}\n「${quote}」 ${HASHTAG}`,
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
      const seedKey = `${raceName}:${name}:${rank}`;
      const quote = rank === 1 ? quoteOf('soloWin', seedKey, { name }) : rank !== null && rank <= 3 ? quoteOf('soloTop', seedKey, { name, n: rank }) : quoteOf('soloFinish', seedKey, { name });
      const stampText = rank === 1 ? '1着' : rank !== null && rank <= 3 ? `${rank}位` : undefined;
      return {
        kind: 'result',
        data: {
          raceName,
          sub,
          verdict,
          celebrate: rank === 1,
          teamName: name,
          teamColor: me.color,
          timeText: row ? formatTime(row.timeS, tenths) : '',
          tableTitle: '順位',
          rows,
          stamp: stampText,
          stampColor: stampText ? stampColorOf(stampText) : undefined,
          quote,
        },
        text: `${raceName}を${row ? formatTime(row.timeS, tenths) : ''}で走って${verdict.replace('！', '')}！\n「${quote}」 ${HASHTAG}`,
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
    const seedKey = `${raceName}:${me.name}:${rank}`;
    const qv = { team: me.name, name: me1?.name, n: rank ?? undefined };
    const quote = world ? (medal ? quoteOf('medal', seedKey, qv) : quoteOf('finish', seedKey, qv)) : mine?.passed ? quoteOf('pass', seedKey, qv) : quoteOf('fail', seedKey, qv);
    const stampText = world ? (medal ? `${MEDALS[(rank ?? 1) - 1]}メダル` : undefined) : mine?.passed ? '通過' : undefined;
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
        stamp: stampText,
        stampColor: stampText ? stampColorOf(stampText) : undefined,
        quote,
      },
      text: `${raceName}で${me.name}が${verdict.replace('！', '')}！\n「${quote}」 ${HASHTAG}`,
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
