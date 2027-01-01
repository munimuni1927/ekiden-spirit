/** 経歴ガチャ（spec 6-17）：レア度・出やすさ・入学時の特殊能力 */
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/core/balance';
import { rewardFor } from '../src/core/ads/ledger';
import { profileRarity, profileSpecial, rollProfile, SuccessGame } from '../src/core/success/game';
import { BACKGROUND_IDS, BACKGROUND_LABELS, BACKGROUND_NOTES } from '../src/core/types/success';
import { SUCCESS_DATA } from '../src/data/success';

const B = BALANCE.success.backgrounds;

describe('経歴ガチャ', () => {
  it('どの経歴にもレア度・名前・説明があり、出やすさの合計は 1', () => {
    const sum = BACKGROUND_IDS.reduce((a, id) => a + B[id].weight, 0);
    expect(sum).toBeCloseTo(1, 6);
    for (const id of BACKGROUND_IDS) {
      expect(['SSR', 'SR', 'R', 'N']).toContain(profileRarity(id));
      expect(BACKGROUND_LABELS[id]).toBeTruthy();
      expect(BACKGROUND_NOTES[id]).toBeTruthy();
    }
    // レア度ごとの割合：SSR 11%（うち留学生 3%）・SR 25%・R 27%・N 37%
    const share = (r: string) => BACKGROUND_IDS.filter((id) => profileRarity(id) === r).reduce((a, id) => a + B[id].weight, 0);
    expect(share('SSR')).toBeCloseTo(0.11, 6);
    expect(share('SR')).toBeCloseTo(0.25, 6);
    expect(share('R')).toBeCloseTo(0.27, 6);
    expect(share('N')).toBeCloseTo(0.37, 6);
  });

  it('引いた結果はシードで決まり、たくさん引くと出やすさどおりにばらける', () => {
    expect(rollProfile('g:1')).toEqual(rollProfile('g:1'));
    const n = 4000;
    const count: Record<string, number> = {};
    for (let i = 0; i < n; i++) {
      const r = profileRarity(rollProfile(`many:${i}`).background);
      count[r] = (count[r] ?? 0) + 1;
    }
    expect(count.SSR / n).toBeGreaterThan(0.08);
    expect(count.SSR / n).toBeLessThan(0.14);
    expect(count.N / n).toBeGreaterThan(0.32);
    expect(count.N / n).toBeLessThan(0.42);
  });

  it('入学時の特殊能力は特殊能力のデータにあり、選手が持って入学する', () => {
    for (const id of BACKGROUND_IDS) {
      const sp = profileSpecial(id);
      if (!sp) continue;
      expect(SUCCESS_DATA.world.specialsMap.has(sp)).toBe(true);
      const g = SuccessGame.create(SUCCESS_DATA, { universityId: 'kikyo', startYear: 2027, seed: `sp-${id}`, background: id });
      expect(g.state.player.specials).toContain(sp);
    }
    const plain = SuccessGame.create(SUCCESS_DATA, { universityId: 'kikyo', startYear: 2027, seed: 'sp-n', background: 'prefecture' });
    expect(plain.state.player.specials).toEqual([]);
  });

  it('山あいの町の経歴は上りが強い', () => {
    const m = SuccessGame.create(SUCCESS_DATA, { universityId: 'kikyo', startYear: 2027, seed: 'mt', background: 'mountain' });
    const p = SuccessGame.create(SUCCESS_DATA, { universityId: 'kikyo', startYear: 2027, seed: 'mt', background: 'prefecture' });
    expect(m.state.player.ability.uphill).toBeGreaterThan(p.state.player.ability.uphill);
  });

  it('無料の回数と、広告でもう1回引ける回数がある', () => {
    expect(BALANCE.success.profileFreeDraws).toBeGreaterThanOrEqual(1);
    expect(BALANCE.ads.dailyLimit.profile_draw).toBeGreaterThanOrEqual(1);
    expect(rewardFor('profile_draw')).toEqual({ kind: 'profileDraw' });
  });
});
