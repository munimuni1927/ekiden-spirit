/**
 * 監督モードの画面（docs/spec.md 6-3）。監督室（グループごとの練習・記録会・次の大会）、部員一覧、
 * 大会の登録メンバー、大会の結果、終わりのまとめ。
 * 大会の観戦・オーダー・結果は、大会モードの画面（order / watch / result）をそのまま使う。
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { BALANCE } from '../../core/balance';
import { ManagerGame, type ManagerMeetRow, type ManagerRaceInfo } from '../../core/manager/game';
import type { RaceSession } from '../../core/race/session';
import { overallOf, rankOf } from '../../core/runner/ability';
import { formatTime } from '../../core/runner/performance';
import { formatTurnDate } from '../../core/success/calendar';
import { GROUP_IDS, GROUP_LABELS, type GroupId } from '../../core/types/manager';
import { CONDITION_LABELS } from '../../core/types/runner';
import { TRAINING_IDS, TRAINING_LABELS } from '../../core/types/success';
import { UNIVERSITY_MAP } from '../../data';
import { Button } from '../components/Button';
import { Modal } from '../components/Modal';
import { SxHeader } from '../components/success/Rows';
import { useReady } from '../lib/ready';
import { currentParams, navigate } from '../lib/router';
import { registerEntry, sessionKey } from '../lib/sessions';
import { showToast, useGame } from '../store/gameStore';

type View = 'home' | 'roster' | 'race' | 'raceresult';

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
  onRace,
  onAdvance,
  onMeet,
  onChange,
}: {
  game: ManagerGame;
  onRoster(): void;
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
  const [meetKey, setMeetKey] = useState<string | null>(null);
  const [editing, setEditing] = useState<GroupId | null>(null);
  const left = game.yearsLeft;
  const logs = game.state.log.slice(-4).reverse();

  return (
    <div className="sx-screen mg-home">
      <SxHeader
        title={`${uni?.name ?? ''} 監督室`}
        onBack={() => navigate('modes')}
        sub={
          <span className="mg-date">
            <b>{formatTurnDate(d)}</b>
            {left !== null && <small>{`残り${left}年`}</small>}
          </span>
        }
      />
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

      {!raceNow && meets.length > 0 && (
        <section className="mg-meet" aria-label="記録会">
          <h2 className="band-title">今週の記録会</h2>
          <div className="mg-chips">
            {meets.map((m) => (
              <button key={m.key} type="button" className={`mg-chip ${meetKey === m.key ? 'is-on' : ''}`} aria-pressed={meetKey === m.key} onClick={() => setMeetKey(m.key)}>
                {m.label}
              </button>
            ))}
          </div>
          {meetKey && (
            <div className="mg-chips">
              {GROUP_IDS.map((g) => (
                <Button key={g} className="btn--small" onClick={() => onMeet(meetKey, g)}>
                  {g}（{GROUP_LABELS[g]}）を出す
                </Button>
              ))}
            </div>
          )}
          <small className="muted">出たグループは、このターンは練習しません</small>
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
        <Button onClick={onRoster}>部員を見る</Button>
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
  const list = game.roster();
  const change = (id: string, g: GroupId) => {
    game.setGroup(id, g);
    onChange();
    setTick((x) => x + 1);
  };
  return (
    <div className="sx-screen mg-roster">
      <SxHeader title={`部員 ${list.length}人`} onBack={onBack} />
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
              <span className="mg-row__who">
                <b>{r.name}</b>
                <small>
                  {r.grade}年 総合{abil(overallOf(r.ability))} 速{abil(r.ability.speed)} 持{abil(r.ability.stamina)}
                </small>
                <small>
                  {r.injury ? `怪我 あと${r.injury.weeksLeft}ターン` : `体力${Math.round(m.stamina)} ${CONDITION_LABELS[r.condition]}`}
                  {r.pb.m10000 ? ` 1万 ${formatTime(r.pb.m10000)}` : ''}
                  {r.pb.half ? ` ハーフ ${formatTime(r.pb.half)}` : ''}
                </small>
              </span>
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
    </div>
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
  const [ids, setIds] = useState<string[]>(info.entry);
  const list = useMemo(() => [...game.roster()].sort((a, b) => Number(ids.includes(b.runner.id)) - Number(ids.includes(a.runner.id)) || overallOf(b.runner.ability) - overallOf(a.runner.ability)), [game, ids]);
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
  const toggle = (id: string) => setIds((x) => (x.includes(id) ? x.filter((y) => y !== id) : x.length < info.slots ? [...x, id] : x));
  const full = ids.length === info.slots;
  return (
    <div className="sx-screen mg-race">
      <SxHeader title={`${info.name} 登録メンバー`} onBack={onBack} sub={<span className="mg-count">{`${ids.length} / ${info.slots}人`}</span>} />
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
                  <b>{r.name}</b>
                  <small>
                    {r.grade}年 総合{abil(overallOf(r.ability))} 速{abil(r.ability.speed)} 持{abil(r.ability.stamina)} {hurt ? '怪我' : CONDITION_LABELS[r.condition]}
                  </small>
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
  return (
    <div className="sx-screen mg-ending">
      <SxHeader title="監督生活のまとめ" />
      <div className="mg-result__head is-good">
        <b>{game.state.years}年間おつかれさまでした</b>
        <small>三大駅伝の優勝 {wins}回</small>
      </div>
      <ul className="mg-years">
        {[...byYear.entries()].map(([y, rs]) => (
          <li key={y}>
            <b>{y}年目</b>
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
