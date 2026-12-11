/** 能力アップ（docs/ui-design.md 5-4）：＋で予定に積み、「決定！」でまとめて上げる */
import { useMemo, useState } from 'react';
import { playSe } from '../../audio/sound';
import { BALANCE } from '../../../core/balance';
import { rankOf } from '../../../core/runner/ability';
import { SuccessGame } from '../../../core/success/game';
import { ABILITY_KEYS, ABILITY_LABELS, type Ability } from '../../../core/types/runner';
import { EXP_KINDS, type ExpPoints } from '../../../core/types/success';
import { SUCCESS_DATA } from '../../../data/success';
import { Button } from '../../components/Button';
import { IconLock } from '../../components/Icons';
import { Modal } from '../../components/Modal';
import { SpecialChip } from '../../components/Parts';
import { Tabs } from '../../components/Tabs';
import { AbilityRow, SxHeader } from '../../components/success/Rows';
import { CostChips, ExpWallet, PopNumbers } from '../../components/success/Widgets';
import { useReady } from '../../lib/ready';
import { useGame } from '../../store/gameStore';

type PlanItem = { t: 'ab'; key: keyof Ability } | { t: 'sp'; id: string };

function cloneGame(g: SuccessGame): SuccessGame {
  return SuccessGame.load(SUCCESS_DATA, structuredClone(g.state));
}

export function AbilityUp({ game, onBack }: { game: SuccessGame; onBack(): void }) {
  const commit = useGame((s) => s.commit);
  const [tab, setTab] = useState<'base' | 'special'>('base');
  const [plan, setPlan] = useState<PlanItem[]>([]);
  const [confirmBack, setConfirmBack] = useState(false);
  const [result, setResult] = useState<{ changes: { text: string; good: boolean }[]; specials: string[]; rankUps: string[] } | null>(null);
  useReady(true);

  // 予定を反映した複製（本物のゲームは決定するまで変えない）
  const pv = useMemo(() => {
    const g = cloneGame(game);
    for (const it of plan) {
      if (it.t === 'ab') g.raiseAbility(it.key);
      else g.learnSpecial(it.id);
    }
    return g;
  }, [game, plan]);

  const have = pv.state.exp;
  const spent = useMemo(() => {
    const s = {} as ExpPoints;
    for (const k of EXP_KINDS) s[k] = Math.max(0, game.state.exp[k] - have[k]);
    return s;
  }, [game, have]);
  const countOf = (k: keyof Ability) => plan.filter((p) => p.t === 'ab' && p.key === k).length;

  const plus = (k: keyof Ability) => {
    if (pv.canRaise(k)) setPlan([...plan, { t: 'ab', key: k }]);
  };
  const minus = (k: keyof Ability) => {
    const i = plan.map((p) => p.t === 'ab' && p.key === k).lastIndexOf(true);
    if (i >= 0) setPlan(plan.filter((_, n) => n !== i));
  };
  const toggleSpecial = (id: string) => {
    if (plan.some((p) => p.t === 'sp' && p.id === id)) setPlan(plan.filter((p) => !(p.t === 'sp' && p.id === id)));
    else setPlan([...plan, { t: 'sp', id }]);
  };

  const decide = () => {
    const before = { ...game.state.player.ability };
    const specBefore = new Set(game.state.player.specials);
    const changes: { text: string; good: boolean }[] = [];
    const specials: string[] = [];
    for (const it of plan) {
      if (it.t === 'ab') game.raiseAbility(it.key);
      else if (game.learnSpecial(it.id)) {
        const def = game.specials.get(it.id);
        if (def) {
          specials.push(it.id);
          changes.push({ text: `特殊能力「${def.name}」を${specBefore.has(it.id) ? '直した' : '習得'}！`, good: true });
        }
      }
    }
    const rankUps: string[] = [];
    for (const k of ABILITY_KEYS) {
      const d = game.state.player.ability[k] - before[k];
      if (d > 0) {
        changes.push({ text: `${ABILITY_LABELS[k]} +${d}`, good: true });
        if (rankOf(before[k]) !== rankOf(game.state.player.ability[k])) rankUps.push(`${ABILITY_LABELS[k]} ${rankOf(before[k])}→${rankOf(game.state.player.ability[k])}`);
      }
    }
    commit();
    setPlan([]);
    if (changes.length) playSe(rankUps.length || specials.length ? 'great' : 'up');
    setResult({ changes, specials, rankUps });
  };

  const back = () => (plan.length > 0 ? setConfirmBack(true) : onBack());

  // 特殊能力：取れる → 経験点が足りない の順
  const opts = useMemo(() => {
    const list = pv.specialOptions();
    return [...list].sort((a, b) => Number(b.canPay) - Number(a.canPay) || Number(b.hint) - Number(a.hint));
  }, [pv]);
  const planned = new Set(plan.filter((p) => p.t === 'sp').map((p) => (p as { t: 'sp'; id: string }).id));
  // 予定に入れた特殊能力は、複製では取得済みなので一覧に出ない。元のゲームの一覧から出し直す
  const baseOpts = useMemo(() => game.specialOptions(), [game]);
  const rows = baseOpts
    .map((o) => {
      const inPlan = planned.has(o.def.id);
      const live = opts.find((x) => x.def.id === o.def.id);
      return { ...o, inPlan, canPay: inPlan ? true : (live?.canPay ?? false) };
    })
    .sort((a, b) => Number(b.canPay) - Number(a.canPay) || Number(b.hint) - Number(a.hint));
  const discount = Math.round((1 - BALANCE.success.specialHintDiscount) * 100);

  return (
    <div className="sx-screen ability">
      <SxHeader title="能力アップ" onBack={back} />
      <div className="ability__wallet">
        <ExpWallet exp={have} spent={spent} />
      </div>
      <Tabs<'base' | 'special'>
        label="能力の種類"
        options={[
          { id: 'base', label: '基礎能力' },
          { id: 'special', label: '特殊能力' },
        ]}
        value={tab}
        onChange={setTab}
      />
      <div className="ability__list" role="tabpanel">
        {tab === 'base' &&
          ABILITY_KEYS.map((k) => (
            <AbilityRow
              key={k}
              k={k}
              value={game.state.player.ability[k]}
              planned={pv.state.player.ability[k]}
              cost={pv.abilityCost(k)}
              have={have}
              canPlus={pv.canRaise(k)}
              canMinus={countOf(k) > 0}
              onPlus={() => plus(k)}
              onMinus={() => minus(k)}
            />
          ))}
        {tab === 'special' && (
          <>
            {rows.length === 0 && <p className="empty-note">いま取れる・直せる特殊能力はありません</p>}
            {rows.map((o) => {
              const lock = !o.canPay && !o.inPlan;
              return (
                <div key={o.def.id} className={`sprow ${o.inPlan ? 'is-planned' : ''} ${lock ? 'is-lack' : ''}`}>
                  <div className="sprow__main">
                    <SpecialChip id={o.def.id} />
                    {o.hint && <span className="sprow__hint">ヒント −{discount}%</span>}
                    <p className="sprow__desc">{o.def.description}</p>
                    <CostChips cost={o.cost} have={have} />
                  </div>
                  <Button className="btn--small sprow__btn" disabled={lock} onClick={() => toggleSpecial(o.def.id)}>
                    {lock && <IconLock size={16} />}
                    {o.inPlan ? '取り消す' : o.kind === 'remove' ? '直す' : '取る'}
                  </Button>
                </div>
              );
            })}
          </>
        )}
      </div>
      <div className="bottom-bar ability__foot">
        <Button className="ability__undo" disabled={plan.length === 0} onClick={() => setPlan([])}>
          元に戻す
        </Button>
        <Button variant="primary" disabled={plan.length === 0} onClick={decide}>
          決定！
        </Button>
      </div>

      <Modal
        open={confirmBack}
        confirm
        onClose={() => setConfirmBack(false)}
        title="戻りますか？"
        actions={
          <>
            <Button variant="primary" onClick={onBack}>
              戻る
            </Button>
            <Button variant="ghost" onClick={() => setConfirmBack(false)}>
              やめる
            </Button>
          </>
        }
      >
        <p>決定していない分は消えます</p>
      </Modal>

      {result && (
        <div className="ability-result" role="dialog" aria-label="能力が上がった">
          <div className="ability-result__stage">
            {result.specials.length > 0 && (
              <div className="ability-result__stamp">
                {result.specials.map((id) => (
                  <span key={id} className="ability-result__chip">
                    <SpecialChip id={id} />
                  </span>
                ))}
                <span className="ability-result__rays" aria-hidden="true">
                  {Array.from({ length: 8 }, (_, i) => (
                    <i key={i} style={{ '--a': `${i * 45}deg` } as React.CSSProperties} />
                  ))}
                </span>
              </div>
            )}
            <PopNumbers changes={result.changes} className="ability-result__pops" />
            {result.rankUps.length > 0 && (
              <ul className="ability-result__ranks">
                {result.rankUps.map((r) => (
                  <li key={r}>ランクアップ！ {r}</li>
                ))}
              </ul>
            )}
          </div>
          <Button variant="primary" onClick={() => setResult(null)}>
            つづける
          </Button>
        </div>
      )}
    </div>
  );
}
