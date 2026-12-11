import { describe, expect, it } from 'vitest';
import { defaultSave, type SaveData } from '../src/core/save/save';
import { applyBundle, makeBundle, readBundle, summarizeSave } from '../src/core/save/transfer';
import { SuccessGame } from '../src/core/success/game';
import { SUCCESS_DATA } from '../src/data/success';
import { decodeTransfer, encodeTransfer } from '../src/app/lib/transferCode';
import { autoAdvanceTo } from '../src/core/success/autoplay';

const game = (seed: string) => SuccessGame.create(SUCCESS_DATA, { universityId: 'kikyo', startYear: 2027, seed });
const card = (seed: string) => game(seed).makeObCard('2030-03-31T00:00:00.000Z');

/** PC 側：カード3枚と育成の途中（2年目） */
function pcSave(): SaveData {
  const g = game('pc');
  autoAdvanceTo(g, 30);
  return { ...defaultSave(), obCards: [card('a'), card('b'), card('c')], success: g.state, obEkiden: { plays: 2, bestRank: 12, bestTimeS: 17000, history: [] } };
}

describe('セーブの引き継ぎ', () => {
  it('コードにして戻すと同じ中身になり、中身のまとめが出る', async () => {
    const save = pcSave();
    const faces = { [save.obCards[0].id]: 'face-a' };
    const code = await encodeTransfer(makeBundle(save, faces, '2026-12-12T00:00:00.000Z'));
    expect(code.startsWith('EKD1.')).toBe(true);
    // 貼るときに入る空白・改行は無視する
    const r = readBundle(await decodeTransfer(`  ${code.slice(0, 40)}\n${code.slice(40)}  `));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.bundle.save.obCards.map((c) => c.id)).toEqual(save.obCards.map((c) => c.id));
    expect(r.bundle.save.success?.turn).toBe(save.success!.turn);
    expect(r.bundle.cardFaces).toEqual(faces);
    expect(summarizeSave(r.bundle.save)).toEqual({ cards: 3, successYear: 2, successName: save.success!.player.name, managerYear: null, obPlays: 2 });
    // 圧縮でかなり短くなる（携帯でもコピーできる長さ）
    expect(code.length).toBeLessThan(JSON.stringify(save).length / 2);
  });

  it('こわれたコード・ほかのコードは読み込まない', async () => {
    const code = await encodeTransfer(makeBundle(pcSave(), {}, ''));
    await expect(decodeTransfer(code.slice(0, code.length - 30))).rejects.toThrow(/途中で切れている/);
    await expect(decodeTransfer('hello')).rejects.toThrow(/引き継ぎコードではありません/);
    expect(readBundle({ app: 'other', v: 1, save: defaultSave() }).ok).toBe(false);
    expect(readBundle({ app: 'ekiden-game', v: 99, save: defaultSave() }).ok).toBe(false);
    expect(readBundle(await decodeTransfer(await encodeTransfer({ app: 'ekiden-game', v: 1 })))).toMatchObject({ ok: false });
  });

  it('「カードだけ足す」は今のデータを残し、同じカードは足さない。「置きかえる」は広告の回数だけ残す', () => {
    const pc = pcSave();
    const bundle = makeBundle(pc, { [pc.obCards[1].id]: 'face-b' }, '');
    const phoneGame = game('phone');
    const phone: SaveData = { ...defaultSave(), obCards: [pc.obCards[0], card('p')], success: phoneGame.state, adLedger: { date: '2026-12-12', counts: { exp_boost: 2 } } as SaveData['adLedger'] };

    const add = applyBundle({ save: phone, cardFaces: { x: 'y' } }, bundle, 'addCards');
    expect(add.addedCards).toBe(2);
    expect(add.save.obCards.map((c) => c.id)).toEqual([pc.obCards[0].id, card('p').id, pc.obCards[1].id, pc.obCards[2].id]);
    expect(add.save.success).toBe(phone.success);
    expect(add.cardFaces).toEqual({ x: 'y', [pc.obCards[1].id]: 'face-b' });

    const rep = applyBundle({ save: phone, cardFaces: { x: 'y' } }, bundle, 'replace');
    expect(rep.save.obCards).toHaveLength(3);
    expect(rep.save.success?.turn).toBe(pc.success!.turn);
    expect(rep.save.adLedger).toEqual(phone.adLedger);
    expect(rep.cardFaces).toEqual({ [pc.obCards[1].id]: 'face-b' });
  });
});
