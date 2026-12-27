/** 育成モードを決まった方針で最後まで遊ぶ（テストとバランス確認用） */
import { autoAdvanceTo } from '../../src/core/success/autoplay';
import { TOTAL_TURNS } from '../../src/core/success/calendar';
import { SuccessGame } from '../../src/core/success/game';
import { overallOf, rankOf } from '../../src/core/runner/ability';
import { ABILITY_KEYS } from '../../src/core/types/runner';
import { SUCCESS_DATA } from '../../src/data/success';

export function autoPlay(universityId: string, seed: string, startYear = 2027) {
  const t0 = Date.now();
  const g = SuccessGame.create(SUCCESS_DATA, { universityId, startYear, seed });
  const startOverall = overallOf(g.state.player.ability);
  // 卒業後の世界選手権に選ばれたときは、4年目のあと（TOTAL_TURNS のターン）にその大会がある
  const s = autoAdvanceTo(g, TOTAL_TURNS + 1);
  const p = g.state.player;
  return {
    game: g,
    summary: {
      university: g.university.name,
      ms: Date.now() - t0,
      startOverall,
      overall: overallOf(p.ability),
      ranks: Object.fromEntries(ABILITY_KEYS.map((k) => [k, `${rankOf(p.ability[k])}${p.ability[k]}`])),
      specials: p.specials,
      pb: p.pb,
      score: g.finalScore(),
      ...s,
      records: g.state.records.map((r) => `${r.name} ${r.detail} ${r.rank}位`),
      achievements: g.state.achievements,
    },
  };
}
