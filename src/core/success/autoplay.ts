/**
 * 育成モードを決まった方針で自動で進める（テスト・バランス確認・スクリーンショット用）。
 */
import type { Ability } from '../types/runner';
import type { TrainingId } from '../types/success';
import type { SuccessGame } from './game';

const TRAININGS: TrainingId[] = ['interval', 'long', 'pace', 'hill', 'strength', 'jog'];
const RAISE_ORDER: (keyof Ability)[] = ['speed', 'stamina', 'guts', 'stability', 'judgment', 'uphill', 'downhill', 'heatTolerance', 'coldTolerance'];

export interface AutoStats {
  meets: number;
  races: number;
  events: number;
  injuries: number;
}

function clearEvents(g: SuccessGame, s: AutoStats): void {
  for (let ev = g.nextEvent(); ev; ev = g.nextEvent()) {
    g.resolveEvent(ev.def.choices ? 0 : undefined);
    s.events++;
  }
}

/** 1ターン分を自動で遊ぶ（行動→イベント→能力アップ→次のターン） */
export function autoTurn(g: SuccessGame, s: AutoStats = { meets: 0, races: 0, events: 0, injuries: 0 }): AutoStats {
  if (g.state.finished) return s;
  clearEvents(g, s);
  if (g.needsCampChoice) g.chooseCamp(g.data.camps[g.date.year % g.data.camps.length].id);
  const race = g.teamRaceChoice() ? g.prepareTeamRace() : null;
  if (race && (race.info.participation === 'team' || race.info.participation === 'select')) {
    g.finishTeamRace();
    s.races++;
  } else if (!g.injured && g.state.stamina >= 45 && g.date.month !== 8 && g.state.turn % 3 === 0 && g.meetOptions().some((o) => o.canEnter)) {
    g.enterMeet(g.meetOptions().find((o) => o.canEnter)!.key);
    s.meets++;
  } else {
    let t: TrainingId = 'rest';
    if (!g.injured && g.state.stamina >= 40) {
      t = [...TRAININGS].sort((a, b) => (g.state.lineup[b]?.length ?? 0) - (g.state.lineup[a]?.length ?? 0))[0];
      if ((g.state.lineup[t]?.length ?? 0) === 0) t = TRAININGS[g.state.turn % TRAININGS.length];
    }
    if (g.train(t).injuredTurns > 0) s.injuries++;
  }
  clearEvents(g, s);
  // 経験点を使う：スピード・スタミナ優先、他はそれより5低いところまで
  for (let i = 0; i < 300; i++) {
    const a = g.state.player.ability;
    const k = RAISE_ORDER.find((x) => g.canRaise(x) && (x === 'speed' || x === 'stamina' || a[x] < Math.min(a.speed, a.stamina) - 5));
    if (!k) break;
    g.raiseAbility(k);
  }
  for (const o of g.specialOptions()) if (o.canPay && o.kind === 'learn' && o.hint) g.learnSpecial(o.def.id);
  g.advance();
  return s;
}

/** turn まで自動で進める */
export function autoAdvanceTo(g: SuccessGame, turn: number): AutoStats {
  const s: AutoStats = { meets: 0, races: 0, events: 0, injuries: 0 };
  while (!g.state.finished && g.state.turn < turn) autoTurn(g, s);
  return s;
}
