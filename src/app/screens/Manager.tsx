/**
 * 監督モードの画面（docs/spec.md 6-3）。監督室（グループごとの練習・記録会・次の大会）、部員一覧、
 * 大会の登録メンバー、大会の結果、夏合宿・スカウト・年度のふり返り（4-4b）、声かけ・相談・信頼（4-4c）、終わりのまとめ。
 * 大会の観戦・オーダー・結果は、大会モードの画面（order / watch / result）をそのまま使う。
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { BALANCE } from '../../core/balance';
import { ManagerGame, type ManagerMeetRow, type ManagerRaceInfo } from '../../core/manager/game';
import type { RaceSession } from '../../core/race/session';
import { overallOf, rankOf } from '../../core/runner/ability';
import { formatTime } from '../../core/runner/performance';
import { formatTurnDate } from '../../core/success/calendar';
import { GROUP_IDS, GROUP_LABELS, type GroupId, type YearReview } from '../../core/types/manager';
import { CONDITION_LABELS } from '../../core/types/runner';
import { TRAINING_IDS, TRAINING_LABELS } from '../../core/types/success';
import { UNIVERSITY_MAP } from '../../data';
import { Button, IconButton } from '../components/Button';
import { GuideSheet, useGuide } from '../components/GuideSheet';
import { IconInfo } from '../components/Icons';
import { Modal } from '../components/Modal';
import { IntlMark, RunnerFacts } from '../components/Parts';
import { SxHeader } from '../components/success/Rows';
import { useReady } from '../lib/ready';
import { currentParams, navigate } from '../lib/router';
import { registerEntry, sessionKey } from '../lib/sessions';
import { showToast, useGame } from '../store/gameStore';

type View = 'home' | 'roster' | 'race' | 'raceresult' | 'scout';

export function ManagerScreen() {
  const loaded = useGame((s) => s.loaded);
  const game = useGame((s) => s.manager);
  const resume = useGame((s) => s.resumeManager);
  useGame((s) => s.rev);
  useEffect(() => {
    if (loaded && !game && !resume()) navigate('manager-new', {}, true);
  }, [loaded, game, resume]);
  if (!game) return <div className="sx-screen sx-blank" aria-busy="true" />;
  return <ManagerMain game={game} />;
}

function ManagerMain({ game }: { game: ManagerGame }) {
  const commit = useGame((s) => s.commitManager);
  const link = useGame((s) => s.managerRace);
  const [view, setView] = useState<View>(() => (currentParams().get('view') === 'raceresult' && useGame.getState().managerRace?.result ? 'raceresult' : 'home'));
  const [loading, setLoading] = useState<string | null>(null);
  const [race, setRace] = useState<{ session: RaceSession; info: ManagerRaceInfo } | null>(null);
  const [meetRows, setMeetRows] = useState<{ title: string; rows: ManagerMeetRow[] } | null>(null);
  useReady(!loading);
  const review = game.state.finished ? null : game.state.pendingReview;

  const withLoading = useCallback((msg: string, fn: () => void) => {
    setLoading(msg);
    window.setTimeout(() => {
      try {
        fn();
      } finally {
        setLoading(null);
      }
    }, 50);
  }, []);

  const advance = () =>
    withLoading('次へ進めています…', () => {
      const r = game.advance();
      commit();
      setRace(null);
      const t = r.changes.slice(0, 2).map((c) => c.text);
      if (t.length) showToast(t.join('／'));
      setView('home');
    });

  const toRace = () =>
    withLoading('大会の準備中…（出場校を決めています）', () => {
      const r = game.prepareRace();
      if (!r) return;
      setRace(r);
      setView('race');
    });

  const runWatch = (r: { session: RaceSession; info: ManagerRaceInfo }) => {
    const season = game.date.season;
    const seed = `manager-${game.state.seed}-${game.state.turn}`;
    registerEntry(r.info.choice, season, seed, r.session);
    useGame.getState().setManagerRace({ choice: r.info.choice, season, seed, key: sessionKey(r.info.choice, season, seed) });
    const team = r.info.participation === 'team' ? r.info.myTeamId : null;
    navigate(r.session.ekidenData && team ? 'order' : 'watch', { race: r.info.choice, season, seed, team });
  };

  let body;
  if (game.state.finished) body = <Ending game={game} />;
  else if (view === 'roster') body = <Roster game={game} onBack={() => setView('home')} onChange={commit} />;
  else if (view === 'scout') body = <Scout game={game} onBack={() => setView('home')} onChange={commit} />;
  else if (view === 'race' && race)
    body = (
      <RaceEntry
        game={game}
        race={race}
        onBack={() => setView('home')}
        onDecide={(ids) =>
          withLoading('メンバーを登録しています…', () => {
            const r = game.prepareRace(ids);
            if (!r) return;
            setRace(r);
            runWatch(r);
          })
        }
        onWatch={() => runWatch(race)}
        onSkip={advance}
      />
    );
  else if (view === 'raceresult' && link?.result) body = <RaceResultView game={game} onNext={advance} />;
  else
    body = (
      <Home
        game={game}
        onRoster={() => setView('roster')}
        onScout={() => setView('scout')}
        onRace={toRace}
        onAdvance={advance}
        onMeet={(key, group) => {
          const rows = game.runMeet(key, group);
          commit();
          const opt = game.state.log[game.state.log.length - 1]?.text ?? '記録会';
          setMeetRows({ title: opt, rows });
        }}
        onChange={commit}
      />
    );

  return (
    <div className="sx-root mg-root">
      {body}
      {loading && (
        <div className="sx-loading" role="status" aria-live="polite">
          <span className="sx-loading__dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <b>{loading}</b>
        </div>
      )}
      {review && view === 'home' && (
        <Modal
          open
          onClose={() => {
            game.closeReview();
            commit();
            // スカウトpt（spec 6-19）：1年を終えたごほうび（同じ年は1回だけ）
            useGame.getState().payManagerYear(`${game.state.seed}:${review.year}`);
          }}
          title={`${review.year}年目のふり返り`}
        >
          <ReviewBody review={review} />
        </Modal>
      )}
      <Modal open={!!meetRows} onClose={() => setMeetRows(null)} title="記録会の結果">
        {meetRows && <MeetTable title={meetRows.title} rows={meetRows.rows} />}
      </Modal>
    </div>
  );
}

// ---------------------------------------------------------------- 監督室

function Home({
  game,
  onRoster,
  onScout,
  onRace,
  onAdvance,
  onMeet,
  onChange,
}: {
  game: ManagerGame;
  onRoster(): void;
  onScout(): void;
  onRace(): void;
  onAdvance(): void;
  onMeet(key: string, group: GroupId): void;
  onChange(): void;
}) {
  const d = game.date;
  const uni = UNIVERSITY_MAP.get(game.state.universityId);
  const next = game.nextRace();
  const raceNow = !!game.raceChoice() && !game.raceDone;
  const groups = game.groups();
  const meets = game.meetOptions();
  const [meetKeyRaw, setMeetKey] = useState<string | null>(null);
  const meetKey = meets.some((m) => m.key === meetKeyRaw) ? meetKeyRaw : null;
  const meetOpt = meets.find((m) => m.key === meetKey);
  const meetsDone = Object.entries(game.meetsDone()) as [GroupId, string][];
  /** グループのいちばん速い持ちタイム（選んだ記録会の種目） */
  const groupBest = (g: GroupId) => {
    if (!meetOpt) return null;
    const ts = st.members.filter((m) => m.group === g && m.runner.pb[meetOpt.event] !== undefined).map((m) => m.runner.pb[meetOpt.event]!);
    return ts.length ? Math.min(...ts) : null;
  };
  const [editing, setEditing] = useState<GroupId | null>(null);
  const [campPick, setCampPick] = useState(false);
  const left = game.yearsLeft;
  const st = game.state;
  const camp = game.camp;
  const campOpen = !raceNow && game.campOpen;
  const scoutOpen = !raceNow && game.scoutOpen;
  const consult = game.consult;
  const [consultOpen, setConsultOpen] = useState(false);
  const logs = game.state.log.slice(-4).reverse();
  const guide = useGuide('manager');

  return (
    <div className="sx-screen mg-home">
      <SxHeader
        title={`${uni?.name ?? ''} 監督室`}
        onBack={() => navigate('modes')}
        right={
          <IconButton label="遊び方" className="screen-header__help" onClick={guide.show}>
            <IconInfo />
          </IconButton>
        }
        sub={
          <span className="mg-date">
            <b>{formatTurnDate(d)}</b>
            {left !== null && <small>{`残り${left}年`}</small>}
          </span>
        }
      />
      <div className="mg-status">
        <span className="mg-status__goal">
          <small>今年の目標</small>
          <b>{st.goal.text}</b>
        </span>
        <span>
          <small>評判</small>
          <b>{game.reputationLabel}</b>
        </span>
        <span>
          <small>予算</small>
          <b>{st.budget.toLocaleString()}万</b>
        </span>
      </div>
      <div className={`mg-next ${raceNow ? 'is-now' : ''}`}>
        {next ? (
          <>
            <span>{next.turnsAway === 0 ? '今週は' : `あと${next.turnsAway}ターン`}</span>
            <b>{next.name}</b>
          </>
        ) : (
          <span>しばらく大会はありません</span>
        )}
      </div>

      {!raceNow && (
        <section className="mg-groups" aria-label="グループごとの練習">
          {groups.map((g) => (
            <button key={g.group} type="button" className={`mg-group mg-group--${g.group}`} onClick={() => setEditing(g.group)}>
              <span className="mg-group__name">
                <b>{g.group}</b>
                <small>
                  {g.label} {g.count}人{g.injured > 0 ? `（怪我${g.injured}）` : ''}
                </small>
              </span>
              <span className="mg-group__train">{TRAINING_LABELS[g.training]}</span>
              <span className="mg-group__stats">
                <span className="mg-bar" aria-label={`体力 ${g.stamina}`}>
                  <i style={{ width: `${g.stamina}%` }} className={g.stamina < BALANCE.manager.tiredLine ? 'is-low' : ''} />
                </span>
                <small>
                  体力{g.stamina}（{g.staminaDelta > 0 ? '+' : ''}
                  {g.staminaDelta}）怪我{g.injuryPct}%
                </small>
              </span>
            </button>
          ))}
        </section>
      )}

      {consult && (
        <button type="button" className="mg-event mg-event--talk" onClick={() => setConsultOpen(true)}>
          <b>相談：{consult.member.runner.name}が来ている</b>
          <small>答えずに進むと信頼が下がる</small>
        </button>
      )}

      {(campOpen || scoutOpen || (camp && d.month === 8 && !raceNow)) && (
        <div className="mg-events">
          {campOpen && (
            <button type="button" className="mg-event" onClick={() => setCampPick(true)}>
              <b>夏合宿の場所を決める</b>
              <small>8月の練習がよく伸びる（{BALANCE.manager.campCost}万円）</small>
            </button>
          )}
          {!campOpen && camp && d.month === 8 && !raceNow && (
            <div className="mg-event is-done">
              <b>夏合宿中：{camp.name}</b>
              <small>練習の伸びが大きい</small>
            </div>
          )}
          {scoutOpen && (
            <button type="button" className="mg-event mg-event--scout" onClick={onScout}>
              <b>
                スカウト（勧誘 {game.scoutAsked}/{BALANCE.manager.scoutMaxAsk}）
              </b>
              <small>高校生を誘う。返事は2月</small>
            </button>
          )}
        </div>
      )}

      {!raceNow && (meets.length > 0 || meetsDone.length > 0) && (
        <section className="mg-meet" aria-label="記録会">
          <h2 className="band-title">今週の記録会</h2>
          {meetsDone.length > 0 && (
            <p className="mg-meet__done">
              {meetsDone.map(([g, key]) => (
                <span key={g}>
                  {g}：{game.meetLabel(key) || '出場済み'}
                </span>
              ))}
            </p>
          )}
          <div className="mg-chips">
            {meets.map((m) => (
              <button key={m.key} type="button" className={`mg-chip ${meetKey === m.key ? 'is-on' : ''}`} aria-pressed={meetKey === m.key} onClick={() => setMeetKey(m.key)}>
                {m.label}
              </button>
            ))}
          </div>
          {meetKey && (
            <div className="mg-meetgos">
              {game.meetGroupsOpen().map((g) => {
                const best = groupBest(g);
                return (
                  <button key={g} type="button" className="mg-meetgo" onClick={() => onMeet(meetKey, g)} aria-label={`${g}グループ（${GROUP_LABELS[g]}）を出す`}>
                    <b>
                      {g}を出す<small>{game.meetCount(g)}人</small>
                    </b>
                    <small>{best !== null ? `最速 ${formatTime(best)}` : '記録なし'}</small>
                  </button>
                );
              })}
            </div>
          )}
          {meets.length > 0 && <small className="muted">グループごとに別の記録会に出せます。出たグループは、このターンは練習しません</small>}
        </section>
      )}

      {logs.length > 0 && (
        <ul className="mg-log" aria-label="最近のできごと">
          {logs.map((l, i) => (
            <li key={i} className={l.good ? 'is-good' : ''}>
              {l.text}
            </li>
          ))}
        </ul>
      )}

      <div className="mg-actions">
        <Button onClick={onRoster}>部員・声かけ</Button>
        {raceNow ? (
          <Button variant="primary" onClick={onRace}>
            大会へ！
          </Button>
        ) : (
          <Button variant="primary" onClick={onAdvance}>
            練習して次へ
          </Button>
        )}
      </div>

      <GuideSheet id="manager" open={guide.open} onClose={guide.close} />
      <Modal open={consultOpen && !!consult} onClose={() => setConsultOpen(false)} title="部員の相談">
        {consult && (
          <div className="mg-consult">
            <p className="mg-consult__text">{consult.text}</p>
            <small className="muted">
              {consult.member.runner.grade}年・{GROUP_LABELS[consult.member.group]}・信頼{Math.round(consult.member.trust)}
            </small>
            <div className="mg-trains">
              {consult.def.choices.map((c, i) => {
                const p = game.consultChance(i);
                return (
                  <button
                    key={i}
                    type="button"
                    className="mg-train mg-train--camp"
                    onClick={() => {
                      const r = game.answerConsult(i);
                      onChange();
                      setConsultOpen(false);
                      showToast(r.text);
                    }}
                  >
                    <b>{c.label}</b>
                    <small>{p === null ? '' : `うまくいく見込み ${p}%`}</small>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </Modal>

      <Modal open={campPick} onClose={() => setCampPick(false)} title="夏合宿の場所">
        <div className="mg-trains">
          {game.campOptions().map(({ def, cost, canPay }) => (
            <button
              key={def.id}
              type="button"
              className="mg-train mg-train--camp"
              disabled={!canPay}
              onClick={() => {
                game.chooseCamp(def.id);
                onChange();
                setCampPick(false);
              }}
            >
              <b>{def.name}</b>
              <small>
                {campNote(def.trainingMul)}・{cost}万円{canPay ? '' : '（予算が足りない）'}
              </small>
            </button>
          ))}
        </div>
      </Modal>

      <Modal open={editing !== null} onClose={() => setEditing(null)} title={editing ? `${editing}（${GROUP_LABELS[editing]}）の練習` : ''}>
        {editing && (
          <div className="mg-trains">
            {TRAINING_IDS.map((t) => {
              const def = BALANCE.success.trainings[t];
              return (
                <button
                  key={t}
                  type="button"
                  className={`mg-train ${game.state.plan[editing] === t ? 'is-on' : ''}`}
                  onClick={() => {
                    game.setPlan(editing, t);
                    onChange();
                    setEditing(null);
                  }}
                >
                  <b>{TRAINING_LABELS[t]}</b>
                  <small>
                    体力{def.stamina > 0 ? '+' : ''}
                    {def.stamina}・{trainingNote(t)}
                  </small>
                </button>
              );
            })}
          </div>
        )}
      </Modal>
    </div>
  );
}

/** 合宿地の得意な練習 */
function campNote(mul: Partial<Record<string, number>>): string {
  const good = Object.entries(mul)
    .filter(([, v]) => (v ?? 0) >= 1.5)
    .map(([k]) => TRAINING_LABELS[k as keyof typeof TRAINING_LABELS]);
  return good.length ? `${good.join('・')}がよく伸びる` : 'どの練習もほどよく伸び、疲れにくい';
}

// ---------------------------------------------------------------- スカウト

function Scout({ game, onBack, onChange }: { game: ManagerGame; onBack(): void; onChange(): void }) {
  const [, setTick] = useState(0);
  const list = game.scoutList();
  const M = BALANCE.manager;
  const full = game.scoutAsked >= M.scoutMaxAsk;
  return (
    <div className="sx-screen mg-scout">
      <SxHeader title="スカウト" onBack={onBack} sub={<span className="mg-date">{`勧誘 ${game.scoutAsked}/${M.scoutMaxAsk}人・予算 ${game.state.budget.toLocaleString()}万`}</span>} />
      <p className="mg-note">1人 {M.scoutCost}万円。返事は2月に出て、来てくれた選手は4月に入部します（足りない人数は一般入部）。評判が高いほど来てくれやすい</p>
      <ul className="mg-list">
        {list.map((c) => {
          const r = c.runner;
          const canAsk = c.asked || (!full && game.state.budget >= M.scoutCost);
          return (
            <li key={c.id} className={`mg-row ${c.asked ? 'is-asked' : ''}`}>
              <span className="mg-row__who">
                <b>
                  {r.name}{' '}
                  <span className="mg-stars" aria-label={`有望さ ${c.stars}`}>
                    {'★'.repeat(c.stars)}
                  </span>
                </b>
                <small>
                  総合{abil(overallOf(r.ability))} 速{abil(r.ability.speed)} 持{abil(r.ability.stamina)}
                  {r.pb.m5000 ? ` 5千 ${formatTime(r.pb.m5000)}` : ''}
                </small>
                <small>来てくれる見込み：{chanceLabel(c.chance)}</small>
              </span>
              <Button
                className={`btn--small mg-ask ${c.asked ? 'is-on' : ''}`}
                variant={c.asked ? 'ghost' : 'primary'}
                disabled={!canAsk}
                aria-pressed={c.asked}
                onClick={() => {
                  if (game.toggleScout(c.id)) {
                    onChange();
                    setTick((x) => x + 1);
                  }
                }}
              >
                {c.asked ? '勧誘中' : '勧誘する'}
              </Button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function chanceLabel(p: number): string {
  return p >= 0.7 ? '高い' : p >= 0.45 ? 'ふつう' : p >= 0.25 ? '低い' : 'とても低い';
}

// ---------------------------------------------------------------- 年度のふり返り

function ReviewBody({ review }: { review: YearReview }) {
  const races = review.results.filter((r) => r.entered);
  const repDiff = review.repTo - review.repFrom;
  return (
    <div className="mg-review">
      <div className={`mg-review__goal ${review.goal.achieved ? 'is-good' : ''}`}>
        <small>目標「{review.goal.text}」</small>
        <b>{review.goal.achieved ? '達成！' : '届かず'}</b>
      </div>
      <ul className="mg-years">
        {races.length ? (
          races.map((r, i) => (
            <li key={i}>
              <b>{r.name.replace(/大学駅伝|駅伝/g, '')}</b>
              {r.passed !== undefined ? (r.passed ? '通過' : '敗退') : `${r.rank}位`}
            </li>
          ))
        ) : (
          <li>大会に出られなかった</li>
        )}
      </ul>
      <p className="mg-review__nums">
        評判 {review.repFrom} → <b>{review.repTo}</b>（{repDiff >= 0 ? '+' : ''}
        {repDiff}）・来年の予算 <b>{review.budget.toLocaleString()}万</b>
      </p>
      {review.graduates.length > 0 && (
        <p className="mg-review__nums">
          卒業 {review.graduates.length}人：{review.graduates.slice(0, 4).join('、')}
          {review.graduates.length > 4 ? ` ほか${review.graduates.length - 4}人` : ''}
        </p>
      )}
      {review.freshmen.length > 0 && (
        <p className="mg-review__nums">
          新入生 {review.freshmen.length}人：
          {review.freshmen
            .filter((x) => x.stars !== null)
            .map((x) => `${x.name}${'★'.repeat(x.stars!)}`)
            .join('、') || 'スカウトで来た選手はいない'}
        </p>
      )}
    </div>
  );
}

/** 能力：ランクの字と数字（例 A83） */
function abil(v: number): string {
  return `${rankOf(v)}${v}`;
}

function trainingNote(t: string): string {
  switch (t) {
    case 'jog':
      return 'スタミナを少し';
    case 'pace':
      return 'スピードとスタミナ';
    case 'interval':
      return 'スピード';
    case 'hill':
      return '上り下り';
    case 'long':
      return 'スタミナ・根性';
    case 'strength':
      return '安定感・根性';
    default:
      return '体力が戻る';
  }
}

// ---------------------------------------------------------------- 部員

function Roster({ game, onBack, onChange }: { game: ManagerGame; onBack(): void; onChange(): void }) {
  const [, setTick] = useState(0);
  const [talkTo, setTalkTo] = useState<string | null>(null);
  const list = game.roster();
  const talkMember = talkTo ? list.find((m) => m.runner.id === talkTo) : undefined;
  const change = (id: string, g: GroupId) => {
    game.setGroup(id, g);
    onChange();
    setTick((x) => x + 1);
  };
  return (
    <div className="sx-screen mg-roster">
      <SxHeader title={`部員 ${list.length}人`} onBack={onBack} sub={<span className="mg-date">{`声かけ あと${game.talksLeft}人（名前を押す）`}</span>} />
      <Button
        className="btn--small"
        onClick={() => {
          game.autoGroups();
          onChange();
          setTick((x) => x + 1);
        }}
      >
        強い順にグループ分けしなおす
      </Button>
      <ul className="mg-list">
        {list.map((m) => {
          const r = m.runner;
          return (
            <li key={r.id} className={`mg-row ${r.injury ? 'is-hurt' : ''}`}>
              <button type="button" className="mg-row__who mg-row__talk" onClick={() => setTalkTo(r.id)} aria-label={`${r.name}に声をかける`}>
                <b>
                  <span className="mg-row__name">{r.name}</span>
                  <IntlMark on={r.international} />
                  <TrustBadge trust={m.trust} />
                </b>
                <small>
                  {r.grade}年 総合{abil(overallOf(r.ability))} 速{abil(r.ability.speed)} 持{abil(r.ability.stamina)}
                </small>
                <small>{r.injury ? `怪我 あと${r.injury.weeksLeft}ターン` : `体力${Math.round(m.stamina)} ${CONDITION_LABELS[r.condition]}`}</small>
                <RunnerFacts runner={r} />
              </button>
              <span className="mg-seg" role="radiogroup" aria-label={`${r.name}のグループ`}>
                {GROUP_IDS.map((g) => (
                  <button key={g} type="button" role="radio" aria-checked={m.group === g} className={m.group === g ? 'is-on' : ''} onClick={() => change(r.id, g)}>
                    {g}
                  </button>
                ))}
              </span>
            </li>
          );
        })}
      </ul>
      <Modal open={!!talkMember} onClose={() => setTalkTo(null)} title={talkMember ? `${talkMember.runner.name}に声をかける` : ''}>
        {talkMember && (
          <div className="mg-consult">
            <p className="mg-trust">
              <span>信頼 {Math.round(talkMember.trust)}</span>
              <span className="mg-bar" aria-hidden="true">
                <i style={{ width: `${talkMember.trust}%` }} />
              </span>
              <small>レース中の指示 {game.directivesFor(talkMember.runner.id)}回まで</small>
            </p>
            {!game.canTalk(talkMember.runner.id) && <small className="muted">{game.talksLeft > 0 ? 'このターンはもう声をかけた' : 'このターンはもう声をかけられない'}</small>}
            <div className="mg-trains">
              {game.talkOptions(talkMember.runner.id).map((o) => (
                <button
                  key={o.kind}
                  type="button"
                  className="mg-train mg-train--camp"
                  disabled={!game.canTalk(talkMember.runner.id)}
                  onClick={() => {
                    const r = game.talk(talkMember.runner.id, o.kind);
                    onChange();
                    setTalkTo(null);
                    setTick((x) => x + 1);
                    showToast(r.text);
                  }}
                >
                  <b>{o.label}</b>
                  <small>{o.note}</small>
                </button>
              ))}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

/** 信頼の札：指示の回数（1〜3）を丸の数で */
function TrustBadge({ trust }: { trust: number }) {
  const [a, b] = BALANCE.manager.trustDirective;
  const n = trust < a ? 1 : trust < b ? 2 : 3;
  return (
    <span className={`mg-trustb is-${n}`} aria-label={`信頼${Math.round(trust)}`}>
      <small className="mg-trustb__l">信頼</small>
      {'●'.repeat(n)}
      {'○'.repeat(3 - n)}
    </span>
  );
}

// ---------------------------------------------------------------- 大会の登録メンバー

function RaceEntry({
  game,
  race,
  onBack,
  onDecide,
  onWatch,
  onSkip,
}: {
  game: ManagerGame;
  race: { session: RaceSession; info: ManagerRaceInfo };
  onBack(): void;
  onDecide(ids: string[]): void;
  onWatch(): void;
  onSkip(): void;
}) {
  const info = race.info;
  const focusKm = game.entrySpec(info.choice).km;
  const [ids, setIds] = useState<string[]>(info.entry);
  const list = useMemo(
    () => [...game.roster()].sort((a, b) => Number(ids.includes(b.runner.id)) - Number(ids.includes(a.runner.id)) || overallOf(b.runner.ability) - overallOf(a.runner.ability)),
    [game, ids],
  );
  if (info.participation === 'none' && info.notEntered) {
    const out = info.notEntered;
    return (
      <div className="sx-screen mg-race">
        <SxHeader title={info.name} onBack={onBack} />
        <div className={`announce__notin mg-notin ${out.seeded ? 'is-seeded' : ''}`}>
          <b>{out.seeded ? '今回は走りません' : '出場できません'}</b>
          <p>{out.reason}</p>
        </div>
        <div className="mg-actions">
          <Button onClick={onWatch}>観戦する</Button>
          <Button variant="primary" onClick={onSkip}>
            練習して次へ
          </Button>
        </div>
      </div>
    );
  }
  // 留学生の人数の上限（spec 6-25）
  const intlMax = game.entrySpec(info.choice).intlMax ?? Infinity;
  const isIntlId = (id: string) => !!game.state.members.find((x) => x.runner.id === id)?.runner.international;
  const toggle = (id: string) => {
    if (!ids.includes(id) && isIntlId(id) && ids.filter(isIntlId).length >= intlMax) {
      showToast(`留学生を登録できるのは${intlMax}人までです`);
      return;
    }
    setIds((x) => (x.includes(id) ? x.filter((y) => y !== id) : x.length < info.slots ? [...x, id] : x));
  };
  const full = ids.length === info.slots;
  const groupOf = (id: string) => game.state.members.find((x) => x.runner.id === id)?.group;
  const PRESETS: { label: string; groups?: GroupId[] }[] = [
    { label: 'おすすめ' },
    { label: 'A中心', groups: ['A'] },
    { label: 'B中心', groups: ['B'] },
    { label: 'C中心', groups: ['C'] },
    { label: 'B・C', groups: ['B', 'C'] },
  ];
  return (
    <div className="sx-screen mg-race">
      <SxHeader title={`${info.name} 登録メンバー`} onBack={onBack} sub={<span className="mg-count">{`${ids.length} / ${info.slots}人`}</span>} />
      <div className="mg-chips mg-preset" role="group" aria-label="グループでまとめて選ぶ">
        {PRESETS.map((p) => (
          <button key={p.label} type="button" className="mg-chip" onClick={() => setIds(game.autoEntry(info.choice, p.groups))}>
            {p.label}
          </button>
        ))}
      </div>
      <small className="muted mg-preset__note">グループを押すと、そのグループから速い順に選びます（足りない分はほかから）。大会のあと、走らなかったグループは記録会に出せます</small>
      <ul className="mg-list">
        {list.map((m) => {
          const r = m.runner;
          const on = ids.includes(r.id);
          const hurt = !!r.injury;
          return (
            <li key={r.id}>
              <button type="button" className={`mg-row mg-row--pick ${on ? 'is-on' : ''} ${hurt ? 'is-hurt' : ''}`} aria-pressed={on} disabled={hurt} onClick={() => toggle(r.id)}>
                <span className="mg-check" aria-hidden="true">
                  {on ? '✓' : ''}
                </span>
                <span className="mg-row__who">
                  <b>
                    <span className="mg-grp">{groupOf(r.id)}</span>
                    <span className="mg-row__name">{r.name}</span>
                    <IntlMark on={r.international} />
                    <TrustBadge trust={game.state.members.find((x) => x.runner.id === r.id)?.trust ?? 0} />
                  </b>
                  <small>
                    {r.grade}年 総合{abil(overallOf(r.ability))} 速{abil(r.ability.speed)} 持{abil(r.ability.stamina)} {hurt ? '怪我' : CONDITION_LABELS[r.condition]}
                  </small>
                  <RunnerFacts runner={r} focusKm={focusKm} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="bottom-bar">
        <Button variant="primary" disabled={!full} onClick={() => onDecide(ids)}>
          {full ? (race.session.ekidenData ? 'このメンバーで登録（オーダーへ）' : 'このメンバーで出場') : `あと${info.slots - ids.length}人選んでください`}
        </Button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- 大会の結果

function RaceResultView({ game, onNext }: { game: ManagerGame; onNext(): void }) {
  const r = game.state.results[game.state.results.length - 1];
  if (!r) return null;
  const head = !r.entered ? '出場なし' : r.passed !== undefined ? `${r.rank ?? '-'}位　${r.passed ? '通過！' : '敗退'}` : `総合 ${r.rank ?? '-'}位`;
  const good = r.passed ?? (r.rank !== null && r.rank <= 10);
  return (
    <div className="sx-screen mg-result">
      <SxHeader title={r.name} />
      <div className={`mg-result__head ${good ? 'is-good' : ''}`}>
        <b>{head}</b>
      </div>
      {r.highlights.length > 0 && (
        <ul className="mg-log">
          {r.highlights.map((h) => (
            <li key={h} className="is-good">
              {h}
            </li>
          ))}
        </ul>
      )}
      <div className="mg-actions">
        <Button variant="primary" onClick={onNext}>
          次へ
        </Button>
      </div>
    </div>
  );
}

function MeetTable({ title, rows }: { title: string; rows: ManagerMeetRow[] }) {
  return (
    <div className="mg-meetres">
      <p>{title}</p>
      <table className="review__table">
        <tbody>
          {rows.map((r) => (
            <tr key={r.runnerId}>
              <td>
                {r.name} <small>{r.grade}年</small>
              </td>
              <td className="num">{formatTime(r.timeS)}</td>
              <td>{r.pb ? '自己ベスト' : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------- おわり

function Ending({ game }: { game: ManagerGame }) {
  const clear = useGame((s) => s.clearManager);
  const byYear = new Map<number, typeof game.state.results>();
  for (const r of game.state.results) byYear.set(r.year, [...(byYear.get(r.year) ?? []), r]);
  const wins = game.state.results.filter((r) => r.entered && r.rank === 1 && r.passed === undefined).length;
  const goals = new Map(game.state.reviews.map((r) => [r.year, !!r.goal.achieved]));
  return (
    <div className="sx-screen mg-ending">
      <SxHeader title="監督生活のまとめ" />
      <div className="mg-result__head is-good">
        <b>{game.state.years}年間おつかれさまでした</b>
        <small>
          三大駅伝の優勝 {wins}回・目標達成 {[...goals.values()].filter(Boolean).length}/{goals.size}年・評判 {game.reputationLabel}
        </small>
      </div>
      <ul className="mg-years">
        {[...byYear.entries()].map(([y, rs]) => (
          <li key={y}>
            <b>{y}年目</b>
            {goals.get(y) !== undefined && <span className={`mg-goalmark ${goals.get(y) ? 'is-good' : ''}`}>{goals.get(y) ? '目標達成' : '未達'}</span>}
            {rs
              .filter((r) => r.entered)
              .map((r) => `${r.name.replace(/大学駅伝|駅伝/g, '')} ${r.passed !== undefined ? (r.passed ? '通過' : '敗退') : `${r.rank}位`}`)
              .join('・') || '出場なし'}
          </li>
        ))}
      </ul>
      <div className="mg-actions">
        <Button onClick={() => navigate('modes')}>モード選択へ</Button>
        <Button
          variant="primary"
          onClick={() => {
            clear();
            navigate('manager-new');
          }}
        >
          新しく始める
        </Button>
      </div>
    </div>
  );
}
