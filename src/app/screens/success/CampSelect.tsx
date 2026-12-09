/** 夏合宿の合宿地選択（docs/ui-design.md 5-6） */
import { useEffect, useState } from 'react';
import { BALANCE } from '../../../core/balance';
import type { SuccessGame } from '../../../core/success/game';
import { EXP_KINDS, TRAINING_IDS, TRAINING_LABELS, type CampDef, type ExpKind } from '../../../core/types/success';
import { Button } from '../../components/Button';
import { SxHeader } from '../../components/success/Rows';
import { EXP_SHORT } from '../../components/success/Widgets';
import { CampArt, IconWarn } from '../../components/icons/success';
import { animOff } from '../../lib/motion';
import { useReady } from '../../lib/ready';
import { useGame } from '../../store/gameStore';

const T = BALANCE.success.trainings;

/** 合宿地で伸びやすい経験点（練習ごとの倍率 × 練習の経験点 を足して、上位 2 つを 1〜3 本の棒にする） */
function growthOf(c: CampDef): { kind: ExpKind; bars: number }[] {
  const sum: Record<ExpKind, number> = { speed: 0, endurance: 0, technique: 0, mental: 0 };
  for (const id of TRAINING_IDS) {
    if (id === 'rest') continue;
    const mul = c.trainingMul[id] ?? BALANCE.success.campMulDefault;
    for (const k of EXP_KINDS) sum[k] += T[id].exp[k] * mul;
  }
  const max = Math.max(...EXP_KINDS.map((k) => sum[k]));
  return EXP_KINDS.map((k) => ({ kind: k, v: sum[k] }))
    .sort((a, b) => b.v - a.v)
    .slice(0, 2)
    .map((x) => ({ kind: x.kind, bars: x.v >= max * 0.85 ? 3 : x.v >= max * 0.6 ? 2 : 1 }));
}

function specialLine(c: CampDef): string | null {
  const best = TRAINING_IDS.filter((id) => (c.trainingMul[id] ?? 0) > 0).sort((a, b) => (c.trainingMul[b] ?? 0) - (c.trainingMul[a] ?? 0))[0];
  return best ? `特別：${TRAINING_LABELS[best]}の伸び ×${c.trainingMul[best]}` : '特別：どの練習もまんべんなく伸びる';
}

export function CampSelect({ game, onDone }: { game: SuccessGame; onDone(): void }) {
  const commit = useGame((s) => s.commit);
  const [sel, setSel] = useState<string | null>(null);
  const [banner, setBanner] = useState(false);
  useReady(true);

  useEffect(() => {
    if (!banner) return;
    const id = window.setTimeout(onDone, animOff() ? 0 : 1600);
    return () => window.clearTimeout(id);
  }, [banner, onDone]);

  const go = () => {
    if (!sel) return;
    game.chooseCamp(sel);
    commit();
    setBanner(true);
  };

  return (
    <div className="sx-screen campsel">
      <SxHeader title="夏合宿 行き先を選ぶ" right={<span className="chip">残り{game.date.half === 0 ? 2 : 1}ターン</span>} />
      <ul className="campsel__list">
        {game.data.camps.map((c) => {
          const g = growthOf(c);
          const stamina = c.staminaMul > 1.05 ? '多い' : c.staminaMul < 0.95 ? '少ない' : 'ふつう';
          const risk = c.staminaMul >= 1.1 ? 'mid' : null;
          return (
            <li key={c.id}>
              <button type="button" className={`campcard ${sel === c.id ? 'is-selected' : ''}`} aria-pressed={sel === c.id} onClick={() => setSel(c.id)}>
                <CampArt id={c.id} />
                <span className="campcard__body">
                  <b className="campcard__name">{c.name}</b>
                  <span className="campcard__grow">
                    伸びる
                    {g.map((x) => (
                      <span key={x.kind} className={`campcard__bars campcard__bars--${x.kind}`}>
                        {EXP_SHORT[x.kind]}
                        {Array.from({ length: x.bars }, (_, i) => (
                          <i key={i} />
                        ))}
                      </span>
                    ))}
                  </span>
                  <span className="campcard__stat">
                    体力の減り {stamina}
                    {risk && (
                      <>
                        <IconWarn level="mid" size={14} /> 怪我 中
                      </>
                    )}
                  </span>
                  <span className="campcard__special">{specialLine(c)}</span>
                  <small className="campcard__desc">{c.description}</small>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="bottom-bar">
        <Button variant="primary" disabled={!sel} onClick={go}>
          ここで合宿する！
        </Button>
      </div>
      {banner && (
        <div className="show-banner" role="status">
          <span>夏合宿 スタート！</span>
        </div>
      )}
    </div>
  );
}
