/**
 * 世界大会（日本代表）：国をチームとして、予選会と同じ一斉スタートで走る。
 * 外国の選手は架空の名前で、国ごとの level から能力を作る（実在の選手名は使わない）。
 */
import { BALANCE } from '../balance';
import { Rng } from '../rng';
import { clampStat } from '../runner/ability';
import { estimatePbs, generateAbility, generateName, rollCondition, type University } from '../teams/generate';
import type { WorldRaceData } from '../types/data';
import type { SimParticipant } from '../types/race';
import type { Runner } from '../types/runner';

const W = BALANCE.world;

/** 表示用：出場する国（日本を含む）を大学と同じ形にする */
export function worldTeams(data: WorldRaceData): University[] {
  const u = (id: string, name: string, color: string, strength: number): University => ({ id, name, short: name, region: '世界', tier: 'mid', strength, color });
  return [u(data.japan.id, data.japan.name, data.japan.color, data.japan.mateLevel), ...data.countries.map((c) => u(c.id, c.name, c.color, c.level))];
}

/** 架空の日本代表（自分のほかの代表）。名前は日本の名前の組から */
export function japanMates(data: WorldRaceData, seed: string, pool: { surnames: string[]; givenNames: string[] }, count = data.japan.mates): Runner[] {
  const rng = Rng.fromSeed(`${seed}:jpn:${data.id}`);
  const used = new Set<string>();
  const out: Runner[] = [];
  for (let i = 0; i < count; i++) {
    const a = generateAbility(rng, data.japan.mateLevel + W.mateSpread * (count - 1 - i));
    out.push({
      id: `${data.japan.id}-${data.id}-${i + 1}`,
      name: generateName(rng, pool, used),
      universityId: data.japan.id,
      grade: 4,
      ability: { ...a, speed: clampStat(a.speed), stamina: clampStat(a.stamina) },
      specials: [],
      condition: 0,
      fatigue: 0,
      pb: estimatePbs(rng, a),
    });
  }
  return out;
}

/** generateName の「姓 名」を表示の形にする（欧米などは「名・姓」） */
function foreignName(n: string, familyFirst: boolean): string {
  const [sur, giv] = n.split(' ');
  return familyFirst ? `${sur}・${giv}` : `${giv}・${sur}`;
}

/** 外国の選手。国の level のまわりにばらつかせる（1 人目がその国のエース） */
export function countryRunners(data: WorldRaceData, seed: string): Map<string, Runner[]> {
  const m = new Map<string, Runner[]>();
  for (const c of data.countries) {
    const rng = Rng.fromSeed(`${seed}:world:${data.id}:${c.id}`);
    const pool = data.namePools[c.names] ?? Object.values(data.namePools)[0];
    const used = new Set<string>();
    const list: Runner[] = [];
    for (let i = 0; i < c.runners; i++) {
      const lv = c.level - W.countrySpread * i;
      const a = generateAbility(rng, lv);
      list.push({
        id: `${c.id}-${data.id}-${i + 1}`,
        name: foreignName(generateName(rng, pool, used), pool.familyFirst === true),
        universityId: c.id,
        grade: 4,
        ability: a,
        specials: [],
        condition: 0,
        fatigue: 0,
        pb: estimatePbs(rng, a),
      });
    }
    m.set(c.id, list);
  }
  return m;
}

/** 走る選手（国ごと。日本が先頭）。rosters には日本（自分＋代表）と各国の選手が入っている */
export function worldStarters(
  data: WorldRaceData,
  seed: string,
  rosters: ReadonlyMap<string, readonly Runner[]>,
  conditionOf: (rng: Rng, r: Runner) => Runner['condition'] = (rng, r) => rollCondition(rng, r.ability.stability),
): { teamId: string; runners: SimParticipant[] }[] {
  const ids = [data.japan.id, ...data.countries.map((c) => c.id)];
  return ids.map((teamId) => {
    const list = rosters.get(teamId) ?? [];
    const rng = Rng.fromSeed(`${seed}:wcond:${data.id}:${teamId}`);
    return {
      teamId,
      runners: list.slice(0, data.format.maxStartersPerTeam).map((r) => ({
        runnerId: r.id,
        teamId,
        name: r.name,
        ability: r.ability,
        specials: r.specials,
        condition: conditionOf(rng, r),
        ...(r.bondWith ? { bondWith: r.bondWith } : {}),
      })),
    };
  });
}
