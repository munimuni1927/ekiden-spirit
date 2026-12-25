/**
 * 実績（spec 6-13）を入れる前からある選手カードを、実績の出来事に直す。
 * 1.5 ではじめて開いたとき（セーブに achievements が無いとき）に1回だけ使い、今までの育成の成果を実績に入れる。
 * カードに残っているのは「第106回 箱嶺駅伝 5区 区間賞」のような文なので、大会名（JSON の names.short）で見分ける。
 */
import type { AchEvent } from '../../core/achievements/achievements';
import type { ObCard } from '../../core/save/save';
import { scoreRank } from '../../core/success/game';
import { RACES, SPECIALS_MAP } from '../../data';

/** 三大駅伝の名前 → 大会のキー */
const BIG: { race: string; short: string }[] = [
  { race: 'hakone', short: RACES.hakone.names.short },
  { race: 'izumo', short: RACES.izumo.names.short },
  { race: 'zennihon', short: RACES.zennihon.names.short },
];

function raceOf(text: string): string | null {
  // 「全国大学駅伝 関東地区選考会」などは三大駅伝に数えない
  if (text.includes('選考会') || text.includes('予選会')) return null;
  return BIG.find((b) => text.includes(b.short))?.race ?? null;
}

export function cardToEvents(card: ObCard): AchEvent[] {
  const r = card.runner;
  const records: { raceId: string; detail: string; marks: string[] }[] = [];
  const recordsSet: { id: string }[] = [];
  const out: AchEvent[] = [];
  let selected = 0;
  for (const a of card.achievements) {
    const leg = /(\d+)区 (区間賞|区間新)$/.exec(a);
    const race = raceOf(a);
    if (leg && race) records.push({ raceId: race, detail: `${leg[1]}区`, marks: [leg[2]] });
    else if (/[金銀銅]メダル$/.test(a) && !a.includes('団体')) records.push({ raceId: 'world', detail: '', marks: [a.slice(-4)] });
    else if (a.endsWith(' 日本新')) recordsSet.push({ id: 'nr' });
    else if (a.endsWith(' 学生新')) recordsSet.push({ id: 'student' });
    else if (a.endsWith('日本代表')) selected++;
    else if (a.endsWith('総合優勝') && race) out.push({ kind: 'race', mode: 'success', race, rank: 1 });
    else if (a.endsWith(' 通過') && a.includes('予選会')) out.push({ kind: 'race', mode: 'success', race: 'hakone-qualifier', rank: null, passed: true });
  }
  return [
    {
      kind: 'success_end',
      rank: scoreRank(card.overallScore),
      specials: r.specials.map((id) => ({ id, color: SPECIALS_MAP.get(id)?.color ?? '' })),
      pb: r.pb,
      records,
      recordsSet,
      selected,
    },
    ...out,
    { kind: 'enter', universityId: r.universityId },
  ];
}
