/** 育成メイン（docs/ui-design.md 5-2）：HUD・舞台・状態・練習コマンド・下ナビ */
import { EVENT_LABELS } from '../../../core/success/meet';
import { playSe } from '../../audio/sound';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { formatTime } from '../../../core/runner/performance';
import { injuryRisk, type SuccessGame, type TrainingOutcome, type TrainingPreview } from '../../../core/success/game';
import { ABILITY_KEYS } from '../../../core/types/runner';
import { EXP_KINDS, TRAINING_IDS, TRAINING_LABELS, type TrainingId } from '../../../core/types/success';
import { Button } from '../../components/Button';
import { Modal } from '../../components/Modal';
import { AbilityList, IntlMark, SpecialChips } from '../../components/Parts';
import { Face } from '../../components/face/Face';
import { CalendarBody, CalendarSheet, Hud } from '../../components/success/Hud';
import { CondMeter, StaminaGauge } from '../../components/success/Gauges';
import { TextWindow } from '../../components/success/TextWindow';
import { AdBox, ChangeChips, ExpWallet, FaceBox, PopNumbers, EXP_SHORT } from '../../components/success/Widgets';
import { IconKnot, IconPeople, IconPerson, IconCalendar, IconUp, IconWarn, TrainIcon, IconFlag } from '../../components/icons/success';
import { animOff } from '../../lib/motion';
import { teamChipStyle } from '../../lib/color';
import { bondStage, BOND_LABELS, companionParts as companionPartsOf, playerParts, plansAt, RACE_NAMES, uniformOf } from '../../lib/successUi';
import { showToast, useGame } from '../../store/gameStore';
import type { RaceChoice } from '../../../core/race/session';
import { BACKGROUND_LABELS } from '../../../core/types/success';
import { GROWTH_LABELS } from '../../../core/types/runner';

const TALK: string[][] = [
  ['今日も走るぞ！', 'いい天気だな', 'まだまだ行ける'],
  ['体が重い…', 'ちょっと疲れたな', '少し休みたい'],
];

type SheetKind = 'plan' | 'mates' | 'player' | null;
type Sel = TrainingId | 'meet' | null;

function expBars(v: number): number {
  return v >= 10 ? 3 : v >= 5 ? 2 : 1;
}

function riskOf(pct: number): 'none' | 'mid' | 'high' {
  const r = injuryRisk(pct);
  return r === 2 ? 'high' : r === 1 ? 'mid' : 'none';
}

export interface HomeProps {
  game: SuccessGame;
  raceChoice: RaceChoice | null;
  raceInfoKind: 'team' | 'select' | 'bench' | 'none' | null;
  onAbility(): void;
  onMeet(): void;
  onRace(): void;
  onSpectate(): void;
  onMenu(): void;
  /** 練習・休養が終わったあと：イベントがあればイベントへ、なければ次のターンへ */
  afterAction(): void;
  /** 記録会が出られない週の「次はいつか」 */
  loading: boolean;
}

export function Home(p: HomeProps) {
  const { game } = p;
  const rev = useGame((s) => s.rev);
  const commit = useGame((s) => s.commit);
  const [sel, setSel] = useState<Sel>(null);
  const [phase, setPhase] = useState<'idle' | 'running' | 'result'>('idle');
  const [outcome, setOutcome] = useState<TrainingOutcome | null>(null);
  const [sheet, setSheet] = useState<SheetKind>(null);
  const [talk, setTalk] = useState<string | null>(null);
  const [shake, setShake] = useState(false);
  const timer = useRef(0);
  const talkN = useRef(0);
  const st = game.state;
  const player = st.player;
  const uni = game.university;

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const previews = useMemo(() => {
    const m = new Map<TrainingId, TrainingPreview>();
    for (const id of TRAINING_IDS) m.set(id, game.previewTraining(id));
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game, rev]);

  const camp = game.camp;
  const canAbility = ABILITY_KEYS.some((k) => game.canRaise(k)) || game.specialOptions().some((o) => o.canPay);
  const raceWeek = p.raceChoice !== null && (p.raceInfoKind === null || p.raceInfoKind === 'team' || p.raceInfoKind === 'select');
  const racePassive = p.raceChoice !== null && (p.raceInfoKind === 'bench' || p.raceInfoKind === 'none');

  // 記録会が出られない週の理由（次はいつか）
  const meetNone = useMemo(() => {
    if (!game.injured && !camp && !game.needsCampChoice && game.meetOptions().length > 0) return null;
    if (game.injured) return '怪我中';
    if (camp) return '合宿中';
    for (let k = 1; k < 24; k++) {
      const t = st.turn + k;
      if (t >= 96) break;
      if (plansAt(game, t).some((x) => x.kind === 'meet')) {
        const d = turnDateOf(game, t);
        return `次は${d.month}月${d.half === 0 ? '前半' : '後半'}`;
      }
    }
    return '予定なし';
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game, rev]);

  const tapCommand = (id: Sel) => {
    if (phase !== 'idle' || p.loading) return;
    if (sel === id) {
      if (id === 'meet') p.onMeet();
      else if (id) run(id);
    } else setSel(id);
  };

  const run = (id: TrainingId) => {
    if (game.trainingBlocked(id)) return;
    const o = game.train(id);
    commit();
    setSel(null);
    setOutcome(o);
    if (o.injuredTurns > 0) {
      setShake(true);
      window.setTimeout(() => setShake(false), 260);
    }
    // 結果が出るときの音：ケガは下がる音、コンボは きらきら、ふつうは上がる音
    const se = o.injuredTurns > 0 ? 'down' : o.combo ? 'great' : 'up';
    if (animOff()) {
      setPhase('result');
      playSe(se);
      return;
    }
    setPhase('running');
    timer.current = window.setTimeout(() => {
      setPhase('result');
      playSe(se);
    }, 1000);
  };

  const preview = sel && sel !== 'meet' ? previews.get(sel) : null;
  const bubble = talk;
  const doTalk = () => {
    const pool = TALK[st.stamina < 40 ? 1 : 0];
    talkN.current += 1;
    setTalk(pool[(st.turn + talkN.current) % pool.length]);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setTalk(null), 2000);
  };

  const showAdRecover = st.stamina < 50 && phase === 'idle' && !raceWeek;

  return (
    <div className={`sx-home ${shake ? 'is-shake' : ''}`}>
      <Hud game={game} camp={!!camp} onMenu={p.onMenu} onPlan={() => setSheet('plan')} />

      <section className={`stage ${camp ? 'stage--camp' : ''} ${phase === 'running' ? 'is-running' : ''}`} aria-label="舞台">
        <i className="stage__cloud stage__cloud--1" />
        <i className="stage__cloud stage__cloud--2" />
        <i className="stage__cloud stage__cloud--3" />
        <div className="stage__grass" />
        <div className="stage__track">
          <i className="stage__lane stage__lane--1" />
          <i className="stage__lane stage__lane--2" />
        </div>
        {showAdRecover && (
          <div className="stage__ad">
            <AdBox
              compact
              placement="stamina_recover"
              ctx={{ inRace: false, inEvent: false }}
              onReward={() => {
                const ch = game.grantAdReward('stamina_recover');
                commit();
                showToast(ch.map((c) => c.text).join(' ／ '));
              }}
            />
          </div>
        )}
        <button type="button" className="stage__bust" aria-label={`${player.name}（タップでひとこと）`} onClick={doTalk}>
          <Face parts={playerParts(game)} uniformColor={uni.color} cond={player.condition} stamina={st.stamina} injured={game.injured} />
        </button>
        {bubble && <div className="stage__bubble">{bubble}</div>}
        <div className="stage__name" style={teamChipStyle(uni.color) as CSSProperties}>
          <span>
            <b>{player.name}</b>
            <small>
              {player.grade}年 {uni.short}大
            </small>
          </span>
        </div>
        {phase === 'result' && outcome && (
          <>
            <PopNumbers changes={outcome.changes} className="stage__pops" />
            {outcome.companions.length > 0 && (
              <div className="stage__bond">
                {outcome.companions.slice(0, 2).map((cid) => {
                  const def = game.companionDef(cid);
                  if (!def) return null;
                  return (
                    <span key={cid} className="stage__bond-item">
                      <CompanionFace game={game} id={cid} size="sm" />
                      <em>+絆</em>
                    </span>
                  );
                })}
              </div>
            )}
          </>
        )}
      </section>

      <section className="status" aria-label="状態">
        <StaminaGauge value={st.stamina} cost={preview && preview.staminaDelta < 0 ? -preview.staminaDelta : 0} gain={preview && preview.staminaDelta > 0 ? preview.staminaDelta : 0} />
        <div className="status__row">
          <CondMeter cond={player.condition} />
          {game.injured ? <span className="chip chip--injury">怪我 あと{player.injury!.weeksLeft}ターン</span> : <span className="status__ok">怪我 なし</span>}
        </div>
        <ExpWallet exp={st.exp} />
      </section>

      {/* 行動の欄（練習のコマ・予想・結果）。ふだんは並びに影響しない（display: contents）。スマホの横向きでは右の列になる */}
      <div className="sx-act">
        {/* 行動済みなのに結果の表示が無いとき（読み込み直した・ほかの画面から戻った）でも先へ進めるようにする */}
        {phase === 'idle' && game.acted && (
          <section className="result-panel">
            <TextWindow small text="このターンの行動は終わりました。" label="行動済み" />
            <Button variant="primary" className="result-panel__next" onClick={() => p.afterAction()}>
              つぎへ！
            </Button>
          </section>
        )}

        {phase === 'idle' && !game.acted && raceWeek && (
          <section className="race-week">
            <div className="race-week__card">
              <IconFlag size={28} />
              <div>
                <small>今週は</small>
                <b>{RACE_NAMES(game.university.region)[p.raceChoice!]}</b>
              </div>
            </div>
            <Button variant="primary" onClick={p.onRace} loading={p.loading}>
              大会へ！
            </Button>
          </section>
        )}

        {phase === 'idle' && !game.acted && !raceWeek && (
          <>
            {racePassive && (
              <div className="race-pass">
                <span>今回の{RACE_NAMES(game.university.region)[p.raceChoice!]}はメンバー外です</span>
                <Button className="btn--small" onClick={p.onSpectate}>
                  応援に行く（観戦）
                </Button>
              </div>
            )}
            <div className="pred" id="pred-band" aria-live="polite">
              {preview ? (
                <>
                  <div className="pred__row">
                    <b className="pred__name">{preview.label}</b>
                    {preview.combo && <span className="pred__combo">コンボのチャンス「{preview.combo.name}」</span>}
                    <span className="pred__exp">
                      {EXP_KINDS.filter((k) => preview.exp[k] > 0).map((k) => (
                        <span key={k} className={`pred__x pred__x--${k}`}>
                          {EXP_SHORT[k]}+{preview.exp[k]}
                        </span>
                      ))}
                    </span>
                    <span className="pred__st">
                      体力 {preview.staminaDelta > 0 ? '+' : '−'}
                      {Math.abs(preview.staminaDelta)}
                    </span>
                    {preview.injuryPct > 0 && riskOf(preview.injuryPct) !== 'none' && (
                      <span className="pred__inj">
                        <IconWarn level={riskOf(preview.injuryPct) as 'mid' | 'high'} size={14} />
                        怪我 {preview.injuryPct}%
                      </span>
                    )}
                    <Button className="btn--small pred__go" onClick={() => run(preview.id)} disabled={!!game.trainingBlocked(preview.id)}>
                      決定
                    </Button>
                  </div>
                  {preview.companions.length > 0 && <div className="pred__mates">{preview.companions.map((c) => game.companionDef(c)?.name.split(' ')[0]).join('・')}と一緒　友情ボーナス</div>}
                </>
              ) : sel === 'meet' ? (
                <div className="pred__row">
                  <b className="pred__name">記録会</b>
                  <span className="pred__st">出る記録会を選びます</span>
                  <Button className="btn--small pred__go" onClick={p.onMeet}>
                    選ぶ
                  </Button>
                </div>
              ) : (
                <div className="pred__hint">練習を選ぼう（同じボタンをもう一度タップで決定）</div>
              )}
            </div>
            <div className="cmds" role="group" aria-label="練習">
              {TRAINING_IDS.map((id) => (
                <TrainButton key={id} game={game} id={id} pv={previews.get(id)!} selected={sel === id} blocked={game.trainingBlocked(id)} onTap={() => tapCommand(id)} />
              ))}
              <MeetButton selected={sel === 'meet'} reason={meetNone} onTap={() => tapCommand('meet')} />
            </div>
          </>
        )}

        {phase === 'running' && (
          <div className="running-note" role="status">
            トレーニング中…
          </div>
        )}

        {phase === 'result' && outcome && (
          <section className="result-panel">
            <TextWindow
              small
              text={
                outcome.injuredTurns > 0
                  ? '足に痛みが……'
                  : outcome.combo
                    ? `コンボ「${outcome.combo.name}」発動！ ${outcome.combo.note ?? ''}`
                    : outcome.id === 'rest'
                      ? 'ゆっくり休んだ！'
                      : `${TRAINING_LABELS[outcome.id]}をした！`
              }
              label="練習の結果"
            />
            <ChangeChips changes={outcome.changes} />
            <AdBox
              placement="exp_boost"
              ctx={{ inRace: false, inEvent: false }}
              onReward={() => {
                const ch = game.grantAdReward('exp_boost');
                commit();
                showToast(ch.map((c) => c.text).join(' ／ '));
              }}
            />
            <Button variant="primary" className="result-panel__next" onClick={() => p.afterAction()}>
              つぎへ！
            </Button>
          </section>
        )}
      </div>

      <nav className="gnav" aria-label="メニュー">
        <button type="button" className="gnav__btn" onClick={p.onAbility} disabled={phase !== 'idle'}>
          <IconUp size={26} />
          <span>能力アップ</span>
          {canAbility && <i className="gnav__dot" aria-label="上げられる能力があります" />}
        </button>
        <button type="button" className="gnav__btn" onClick={() => setSheet('mates')}>
          <IconPeople size={26} />
          <span>仲間</span>
        </button>
        <button type="button" className="gnav__btn" onClick={() => setSheet('player')}>
          <IconPerson size={26} />
          <span>選手</span>
        </button>
        <button type="button" className="gnav__btn" onClick={() => setSheet('plan')}>
          <IconCalendar size={26} />
          <span>予定</span>
        </button>
      </nav>

      <aside className="sx-side" aria-label="予定と仲間">
        <section className="sx-side__box">
          <h2 className="sx-side__h">予定</h2>
          <CalendarBody game={game} />
        </section>
        <section className="sx-side__box">
          <h2 className="sx-side__h">仲間</h2>
          <MatesList game={game} />
        </section>
      </aside>
      <CalendarSheet game={game} open={sheet === 'plan'} onClose={() => setSheet(null)} />
      <MatesSheet game={game} open={sheet === 'mates'} onClose={() => setSheet(null)} />
      <PlayerSheet game={game} open={sheet === 'player'} onClose={() => setSheet(null)} />
    </div>
  );
}

function turnDateOf(game: SuccessGame, turn: number) {
  const year = Math.floor(turn / 24) + 1;
  const ty = turn % 24;
  const m0 = Math.floor(ty / 2);
  return { year, month: ((m0 + 3) % 12) + 1, half: (ty % 2) as 0 | 1, season: game.state.startYear + year - 1 };
}

// ---------------------------------------------------------------- 練習コマンドボタン

export function CompanionFace({ game, id, size }: { game: SuccessGame; id: string; size: 'xs' | 'sm' | 'md' | 'lg' }) {
  const def = game.companionDef(id);
  if (!def) return null;
  const stage = bondStage(game.bondOf(id));
  return <FaceBox parts={companionPartsOf(def)} uniform={uniformOf(game)} size={size} ring={`--c-bond-${stage}`} mark={stage === 3 ? <IconKnot size={size === 'xs' ? 12 : 16} /> : undefined} />;
}

function TrainButton({ game, id, pv, selected, blocked, onTap }: { game: SuccessGame; id: TrainingId; pv: TrainingPreview; selected: boolean; blocked: string | null; onTap(): void }) {
  const risk = id === 'rest' ? 'none' : riskOf(pv.injuryPct);
  const mates = pv.companions;
  const reason = blocked
    ? blocked.includes('怪我')
      ? '怪我中'
      : blocked.includes('大会')
        ? '大会の週'
        : blocked.includes('合宿')
          ? '合宿地を選ぼう'
          : blocked.includes('イベント')
            ? 'イベント中'
            : '今は不可'
    : null;
  return (
    <div className="cmd-wrap">
      {mates.length > 0 && !blocked && (
        <span className="cmd__mates" aria-hidden="true">
          {mates.slice(0, 3).map((c) => (
            <CompanionFace key={c} game={game} id={c} size="xs" />
          ))}
          {mates.length > 3 && <b className="cmd__more">+{mates.length - 3}</b>}
        </span>
      )}
      <button
        type="button"
        className={`cmd ${selected ? 'is-selected' : ''} ${id === 'rest' ? 'cmd--rest' : ''} ${mates.length > 1 ? 'cmd--friend' : ''} ${risk === 'high' ? 'cmd--risk-high' : ''} ${blocked ? 'is-blocked' : ''}`}
        aria-pressed={selected}
        aria-describedby={selected ? 'pred-band' : undefined}
        disabled={!!blocked}
        onClick={onTap}
      >
        {risk !== 'none' && (
          <span className="cmd__risk">
            <IconWarn level={risk} size={16} />
          </span>
        )}
        {id !== 'rest' && <span className="cmd__lv">Lv{pv.level}</span>}
        {pv.combo && !blocked && (
          <span className="cmd__combo" title={`コンボのチャンス：${pv.combo.name}`}>
            連
          </span>
        )}
        <TrainIcon id={id} size={32} className="cmd__icon" />
        <span className="cmd__label">{TRAINING_LABELS[id]}</span>
        {blocked ? (
          <span className="cmd__reason">{reason}</span>
        ) : (
          <span className="cmd__bars" aria-hidden="true">
            {EXP_KINDS.filter((k) => pv.exp[k] >= 4).map((k) => (
              <span key={k} className="cmd__bar-group">
                {Array.from({ length: expBars(pv.exp[k]) }, (_, i) => (
                  <i key={i} style={{ background: `var(--c-exp-${k})` }} />
                ))}
              </span>
            ))}
          </span>
        )}
      </button>
    </div>
  );
}

function MeetButton({ selected, reason, onTap }: { selected: boolean; reason: string | null; onTap(): void }) {
  const blocked = reason !== null;
  return (
    <div className="cmd-wrap">
      <button type="button" className={`cmd ${selected ? 'is-selected' : ''} ${blocked ? 'is-blocked' : ''}`} aria-pressed={selected} disabled={blocked} onClick={onTap}>
        <TrainIcon id="meet" size={32} className="cmd__icon" />
        <span className="cmd__label">記録会</span>
        {blocked ? <span className="cmd__reason">{reason}</span> : <span className="cmd__bars cmd__bars--meet">出場できる</span>}
      </button>
    </div>
  );
}

// ---------------------------------------------------------------- シート

function MatesSheet({ game, open, onClose }: { game: SuccessGame; open: boolean; onClose(): void }) {
  return (
    <Modal open={open} onClose={onClose} title="仲間">
      <MatesList game={game} />
    </Modal>
  );
}

function MatesList({ game }: { game: SuccessGame }) {
  const rev = useGame((s) => s.rev);
  const list = game.data.companions.filter((c) => game.companionGrade(c) !== null || c.grade > 4);
  return (
    <ul className="mates" key={rev}>
      {list.map((c) => {
        const bond = game.bondOf(c.id);
        const stage = bondStage(bond);
        const g = game.companionGrade(c);
        return (
          <li key={c.id} className="mate">
            <CompanionFace game={game} id={c.id} size="md" />
            <span className="mate__text">
              <b>{c.name}</b>
              <small>
                {c.role}
                {g ? `（${g}年）` : ''}
              </small>
              <span className="mate__bond">
                <em className={`mate__stage mate__stage--${stage}`}>{BOND_LABELS[stage]}</em>
                <span className="mate__bar">
                  <i style={{ width: `${bond}%` }} />
                </span>
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export function PlayerSheet({ game, open, onClose }: { game: SuccessGame; open: boolean; onClose(): void }) {
  const p = game.state.player;
  return (
    <Modal open={open} onClose={onClose} title="選手">
      <div className="psheet">
        <div className="psheet__head">
          <FaceBox parts={playerParts(game)} uniform={uniformOf(game)} size="lg" tone="me" thick cond={p.condition} stamina={game.state.stamina} />
          <div>
            <b className="psheet__name">
              {p.name}
              <IntlMark on={p.international} full />
            </b>
            <small>
              {game.university.name} {p.grade}年
            </small>
            <CondMeter cond={p.condition} small />
          </div>
        </div>
        <p className="psheet__profile">
          {BACKGROUND_LABELS[game.state.background ?? 'prefecture']}
          <span className={`profile__growth profile__growth--${p.growth ?? 'normal'}`}>{GROWTH_LABELS[p.growth ?? 'normal']}</span>
        </p>
        <AbilityList ability={p.ability} keys={ABILITY_KEYS} />
        <h3 className="psheet__h">特殊能力</h3>
        {p.specials.length > 0 ? <SpecialChips ids={p.specials} max={20} onTap={(n, d) => showToast(`${n}：${d}`)} /> : <p className="muted">まだありません</p>}
        <h3 className="psheet__h">持ちタイム</h3>
        <dl className="psheet__pb">
          {(['m5000', 'm10000', 'half'] as const).map((ev) => (
            <div key={ev}>
              <dt>{EVENT_LABELS[ev]}</dt>
              <dd>{p.pb[ev] ? formatTime(p.pb[ev]!, ev !== 'half') : '—'}</dd>
              {game.recordsFor(ev).map((r) => (
                <small key={r.def.id} className={`psheet__rec${r.mine ? ' is-mine' : ''}`}>
                  {r.def.label} {formatTime(r.timeS, ev !== 'half')}
                  {r.mine && '（あなた）'}
                </small>
              ))}
            </div>
          ))}
        </dl>
      </div>
    </Modal>
  );
}
