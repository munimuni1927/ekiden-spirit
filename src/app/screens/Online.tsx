/**
 * オンライン駅伝（spec 6-9・ui-design 5-23）：OBの選手カードで組んだチームを登録し、
 * ほかの人のチームと週替わりのニューイヤー駅伝を走る。オーダー・観戦・結果は大会モードの画面を使う。
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { BALANCE } from '../../core/balance';
import { cupIdOf, prevCupId } from '../../core/online/cup';
import { prepareNgList } from '../../core/online/ngwords';
import { buildCupSession, sanitizeTeam, teamStrength } from '../../core/online/team';
import { overallOf, rankOf } from '../../core/runner/ability';
import { formatTime } from '../../core/runner/performance';
import { parseTicket, type RankingData, type StatusData } from '../../core/services/online';
import { NG_WORDS, SPECIALS, UNIVERSITY_MAP } from '../../data';
import { WORLD } from '../../data/world';
import { Button } from '../components/Button';
import { SxHeader } from '../components/success/Rows';
import { Tabs } from '../components/Tabs';

import { useReady } from '../lib/ready';
import { navigate } from '../lib/router';
import { registerEntry } from '../lib/sessions';
import { showToast, useGame } from '../store/gameStore';
import { ensureIdentity, identityOf, onlineApi, onlineErrorText, updateOnline, useOnline, type OnlineRun } from '../store/onlineStore';

const B = BALANCE.online;
const NG = prepareNgList(NG_WORDS);
const SPECIAL_IDS = new Set(SPECIALS.map((s) => s.id));

type Tab = 'cup' | 'team' | 'ranking';

function abil(v: number): string {
  return `${rankOf(v)}${v}`;
}

/** 締め切りまでの残り（「あと2日」「あと5時間」） */
function leftText(endMs: number): string {
  const ms = endMs - Date.now();
  if (ms <= 0) return 'まもなく次の週';
  const h = Math.floor(ms / 3_600_000);
  return h >= 24 ? `あと${Math.floor(h / 24)}日` : `あと${Math.max(1, h)}時間`;
}

export function OnlineScreen() {
  const save = useGame((s) => s.save);
  useGame((s) => s.rev);
  const online = save.online;
  const [tab, setTab] = useState<Tab>(online?.teamName ? 'cup' : 'team');
  const [status, setStatus] = useState<StatusData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  useReady(status !== null || error !== null);

  const refresh = useCallback(async () => {
    const r = await onlineApi.status(identityOf(useGame.getState().save.online));
    if (r.ok) {
      setStatus(r.data);
      setError(null);
    } else setError(onlineErrorText(r.error, r.message));
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const registered = !!status?.myTeam;

  const run = async () => {
    const o = ensureIdentity();
    setBusy('相手のチームを集めています…');
    const r = await onlineApi.start({ pid: o.pid, secret: o.secret }, o.blocked);
    if (!r.ok) {
      setBusy(null);
      showToast(onlineErrorText(r.error, r.message));
      void refresh();
      return;
    }
    const ticket = parseTicket(r.data.ticket);
    if (!ticket) {
      setBusy(null);
      showToast('出走券を読めませんでした');
      return;
    }
    // レースを組むのは重いので、読み込み中が出てから
    window.setTimeout(() => {
      try {
        const session = buildCupSession(WORLD, ticket);
        session.prepare();
        const entry = registerEntry('newyear', session.season, session.seed, session);
        useOnline.getState().setRun({ key: entry.key, start: r.data, result: null, error: null, sending: false });
        navigate('order', { race: 'newyear', season: session.season, seed: session.seed, team: ticket.me.id });
      } finally {
        setBusy(null);
      }
    }, 50);
  };

  return (
    <div className="sx-root mg-root">
      <div className="sx-screen ol-screen">
        <SxHeader
          title="オンライン駅伝"
          onBack={() => navigate('modes')}
          sub={<span className="mg-date">{status ? `今週の大会 ${status.cup.label}（${leftText(status.cup.endMs)}）` : 'みんなのOBチームと走る'}</span>}
        />
        <Tabs<Tab>
          label="オンライン駅伝の画面"
          options={[
            { id: 'cup', label: '今週の大会' },
            { id: 'team', label: 'チーム' },
            { id: 'ranking', label: 'ランキング' },
          ]}
          value={tab}
          onChange={setTab}
        />
        {error && !status ? (
          <div className="ol-offline">
            <b>つながりません</b>
            <p>{error}</p>
            <Button onClick={() => void refresh()}>もう一度</Button>
          </div>
        ) : tab === 'cup' ? (
          <CupPanel status={status} registered={registered} onRun={run} onTeam={() => setTab('team')} disabled={!!busy} />
        ) : tab === 'team' ? (
          <TeamPanel status={status} onDone={() => void refresh().then(() => setTab('cup'))} onRemoved={() => void refresh()} setBusy={setBusy} />
        ) : (
          <RankingPanel pid={online?.pid ?? null} blocked={online?.blocked ?? []} />
        )}
      </div>
      {busy && (
        <div className="sx-loading" role="status" aria-live="polite">
          <span className="sx-loading__dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <b>{busy}</b>
        </div>
      )}
    </div>
  );
}

function CupPanel({ status, registered, onRun, onTeam, disabled }: { status: StatusData | null; registered: boolean; onRun(): void; onTeam(): void; disabled: boolean }) {
  if (!status) return <p className="mg-note ol-wait">読み込んでいます…</p>;
  const best = status.myBest;
  return (
    <div className="ol-panel">
      <div className="mg-status ol-stats">
        <span>
          <small>今週のベスト</small>
          <b>{best ? formatTime(best.timeS) : '-'}</b>
        </span>
        <span>
          <small>今週の順位</small>
          <b>{best ? `${best.rank}位 / ${best.entrants}` : '-'}</b>
        </span>
        <span>
          <small>今日あと</small>
          <b>{status.runsLeft}回</b>
        </span>
      </div>
      <div className="ol-howto">
        <b>遊び方</b>
        <ul>
          <li>コースはニューイヤー駅伝（7区間100km）。天気と調子は今週ずっと同じです</li>
          <li>相手はほかの人が登録したOBチーム（強さが近い{B.opponents}チームまで）と実業団。走るたびに選び直します</li>
          <li>その週のいちばん良い総合タイムでランキングに載ります。毎週月曜0時に新しい大会</li>
          <li>タイムはサーバーが同じレースを再現して確かめます。オーダーと監督の指示がそのまま効きます</li>
        </ul>
        <small>登録チーム {status.teamCount}</small>
      </div>
      <div className="bottom-bar ol-bar">
        {registered ? (
          <Button variant="primary" disabled={disabled || status.runsLeft <= 0} onClick={onRun}>
            {status.runsLeft > 0 ? '今週の大会を走る' : '今日はここまで（明日また走れます）'}
          </Button>
        ) : (
          <Button variant="primary" onClick={onTeam}>
            まずチームを登録する
          </Button>
        )}
      </div>
    </div>
  );
}

function TeamPanel({ status, onDone, onRemoved, setBusy }: { status: StatusData | null; onDone(): void; onRemoved(): void; setBusy(s: string | null): void }) {
  const save = useGame((s) => s.save);
  const cards = useMemo(() => [...save.obCards].sort((a, b) => overallOf(b.runner.ability) - overallOf(a.runner.ability)), [save.obCards]);
  const saved = save.online;
  const [name, setName] = useState(saved?.teamName ?? '');
  const [ids, setIds] = useState<string[]>(() => {
    const keep = (saved?.cardIds ?? []).filter((id) => cards.some((c) => c.id === id));
    return keep.length >= B.minRunners ? keep : cards.slice(0, B.maxRunners).map((c) => c.id);
  });
  const [confirmRemove, setConfirmRemove] = useState(false);
  const picked = cards.filter((c) => ids.includes(c.id));
  const strength = teamStrength(picked.map((c) => c.runner));
  const my = status?.myTeam ?? null;

  const toggle = (id: string) => setIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : cur.length >= B.maxRunners ? cur : [...cur, id]));

  if (cards.length < B.minRunners) {
    return (
      <div className="announce__notin ob-locked">
        <b>まだ登録できません</b>
        <p>
          選手カードが{B.minRunners}枚たまると、OBのチームを登録してオンライン駅伝に出られます（今 {cards.length}枚）。育成モードで選手を卒業させるとカードが増えます。
        </p>
        <Button variant="primary" onClick={() => navigate('success')}>
          育成モードへ
        </Button>
      </div>
    );
  }

  const submit = async () => {
    const upload = { name: name.trim(), runners: picked.map((c) => ({ name: c.runner.name, ability: c.runner.ability, specials: c.runner.specials, pb: c.runner.pb })) };
    // 端末でも先に確かめる（サーバーも同じ確かめをする）
    const pre = sanitizeTeam(upload, NG, SPECIAL_IDS);
    if (!pre.ok) {
      showToast(pre.error);
      return;
    }
    const o = ensureIdentity();
    setBusy('チームを登録しています…');
    const r = await onlineApi.register({ pid: o.pid, secret: o.secret }, upload);
    setBusy(null);
    if (!r.ok) {
      showToast(onlineErrorText(r.error, r.message));
      return;
    }
    updateOnline({ teamName: upload.name, cardIds: picked.map((c) => c.id) });
    const re = r.data.renamed.map((i) => picked[i]?.runner.name).filter(Boolean);
    showToast(re.length > 0 ? `登録しました（${re.join('・')} は使えない言葉があるので、別の名前で出ます）` : '登録しました');
    onDone();
  };

  const remove = async () => {
    const id = identityOf(save.online);
    setConfirmRemove(false);
    if (!id) return;
    setBusy('登録を取り消しています…');
    const r = await onlineApi.unregister(id);
    setBusy(null);
    if (!r.ok) {
      showToast(onlineErrorText(r.error, r.message));
      return;
    }
    updateOnline({ teamName: undefined, cardIds: undefined });
    showToast('登録を取り消しました');
    onRemoved();
  };

  return (
    <div className="ol-panel">
      {my && (
        <div className="ol-myteam">
          <span>
            <small>登録中のチーム</small>
            <b>{my.name}</b>
          </span>
          <span>
            <small>人数</small>
            <b>{my.count}人</b>
          </span>
          <span>
            <small>強さ</small>
            <b>{my.strength}</b>
          </span>
          {confirmRemove ? (
            <span className="ol-confirm">
              <small>今週の記録も消えます。取り消しますか？</small>
              <span className="ol-confirm__btns">
                <Button onClick={() => setConfirmRemove(false)}>やめる</Button>
                <Button onClick={() => void remove()}>取り消す</Button>
              </span>
            </span>
          ) : (
            <button type="button" className="ol-link" onClick={() => setConfirmRemove(true)}>
              登録を取り消す
            </button>
          )}
        </div>
      )}
      <label className="field ol-name">
        <span className="field__label">チーム名（{B.teamNameMax}字まで）</span>
        <input className="input" value={name} maxLength={B.teamNameMax} placeholder="例：さくら走友会" onChange={(e) => setName(e.target.value)} aria-label="チーム名" />
      </label>
      <p className="mg-note">
        チーム名と、選んだ選手の名前・能力は、ほかの人に見えます（
        <a href="./privacy.html" target="_blank" rel="noopener">
          プライバシーポリシー
        </a>
        ）。{B.minRunners}〜{B.maxRunners}人をえらんでください。
      </p>
      <p className="mg-note ob-count">
        {ids.length} / {B.maxRunners}人　強さ {strength || '-'}
      </p>
      <ul className="mg-list">
        {cards.map((c) => {
          const r = c.runner;
          const on = ids.includes(c.id);
          const uni = UNIVERSITY_MAP.get(r.universityId);
          return (
            <li key={c.id}>
              <button type="button" className={`mg-row mg-row--pick ${on ? 'is-on' : ''}`} aria-pressed={on} onClick={() => toggle(c.id)}>
                <span className="mg-check" aria-hidden="true">
                  {on ? '✓' : ''}
                </span>
                <span className="mg-row__who">
                  <b>
                    <span className="mg-row__name">{r.name}</span>
                    <small className="ob-uni">{uni?.short ?? ''}OB</small>
                  </b>
                  <small>
                    総合{abil(overallOf(r.ability))} 速{abil(r.ability.speed)} 持{abil(r.ability.stamina)} 上{abil(r.ability.uphill)}
                  </small>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="bottom-bar ol-bar">
        <Button variant="primary" disabled={ids.length < B.minRunners || name.trim().length === 0} onClick={() => void submit()}>
          {ids.length < B.minRunners
            ? `あと${B.minRunners - ids.length}人えらぶ`
            : name.trim().length === 0
              ? 'チーム名を入れる'
              : my
                ? `登録しなおす（${ids.length}人）`
                : `このチームで登録（${ids.length}人）`}
        </Button>
      </div>
    </div>
  );
}

function RankingPanel({ pid, blocked }: { pid: string | null; blocked: string[] }) {
  const [week, setWeek] = useState<'this' | 'prev'>('this');
  const [data, setData] = useState<RankingData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const cupId = useMemo(() => (week === 'this' ? cupIdOf(Date.now()) : prevCupId(cupIdOf(Date.now()))), [week]);

  useEffect(() => {
    let alive = true;
    setData(null);
    void onlineApi.ranking(cupId, pid).then((r) => {
      if (!alive) return;
      if (r.ok) {
        setData(r.data);
        setError(null);
      } else setError(onlineErrorText(r.error, r.message));
    });
    return () => {
      alive = false;
    };
  }, [cupId, pid]);

  const hide = (target: string) => {
    const o = ensureIdentity();
    if (!o.blocked.includes(target)) updateOnline({ blocked: [...o.blocked, target].slice(-500) });
    setMenu(null);
    showToast('このチームを非表示にしました（相手にも選ばれません）');
  };

  const report = async (target: string) => {
    const o = ensureIdentity();
    setMenu(null);
    const r = await onlineApi.report({ pid: o.pid, secret: o.secret }, target);
    if (!r.ok) {
      showToast(r.error === 'unknown_player' ? '通報するには、先にチームを登録してください' : onlineErrorText(r.error, r.message));
      return;
    }
    if (!o.blocked.includes(target)) updateOnline({ blocked: [...o.blocked, target].slice(-500) });
    showToast('通報しました。このチームは非表示になります');
  };

  return (
    <div className="ol-panel">
      <Tabs<'this' | 'prev'>
        label="週"
        className="ol-weektabs"
        options={[
          { id: 'this', label: '今週' },
          { id: 'prev', label: '先週' },
        ]}
        value={week}
        onChange={setWeek}
      />
      {error ? (
        <p className="mg-note">{error}</p>
      ) : !data ? (
        <p className="mg-note ol-wait">読み込んでいます…</p>
      ) : (
        <>
          <p className="mg-note">
            {data.cup.label}　{data.entrants}チーム{data.me ? `　あなたは ${data.me.rank}位（${formatTime(data.me.timeS)}）` : ''}
          </p>
          {data.rows.length === 0 ? (
            <p className="mg-note ol-empty">まだ記録がありません。最初の1チームになろう！</p>
          ) : (
            <ol className="ol-rank">
              {data.rows.map((r) => {
                const mine = r.pid === pid;
                const hidden = blocked.includes(r.pid);
                return (
                  <li key={r.pid} className={`ol-rank__row ${mine ? 'is-me' : ''}`}>
                    <span className="ol-rank__no">{r.rank}</span>
                    <span className="ol-rank__name">{hidden ? '（非表示のチーム）' : r.name}</span>
                    <span className="ol-rank__time">{formatTime(r.timeS)}</span>
                    {!mine && !hidden && (
                      <span className="ol-rank__more">
                        <button type="button" className="ol-dots" aria-label={`${r.name} の通報・非表示`} aria-expanded={menu === r.pid} onClick={() => setMenu(menu === r.pid ? null : r.pid)}>
                          …
                        </button>
                        {menu === r.pid && (
                          <span className="ol-menu" role="menu">
                            <button type="button" role="menuitem" onClick={() => hide(r.pid)}>
                              非表示にする
                            </button>
                            <button type="button" role="menuitem" onClick={() => void report(r.pid)}>
                              名前がひどいので通報
                            </button>
                          </span>
                        )}
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
        </>
      )}
    </div>
  );
}

/** 結果画面の上に出す、公式記録の箱 */
export function OnlineResultBox({ run, onRetry }: { run: OnlineRun; onRetry(): void }) {
  const r = run.result;
  return (
    <section className={`ol-result ${r?.isBest ? 'is-best' : ''}`} aria-live="polite">
      {r ? (
        <>
          <b className="ol-result__title">{r.isBest ? '今週の自己ベスト！' : '公式記録'}</b>
          <span className="ol-result__time">{formatTime(r.timeS)}</span>
          <small>
            このレース {r.place}位　今週 {r.weekRank}位 / {r.entrants}チーム{!r.isBest ? `（ベスト ${formatTime(r.bestTimeS)}）` : ''}
          </small>
        </>
      ) : run.error ? (
        <>
          <b className="ol-result__title">記録を送れませんでした</b>
          <small>{run.error}</small>
          <Button onClick={onRetry}>もう一度送る</Button>
        </>
      ) : (
        <>
          <b className="ol-result__title">公式記録を確かめています…</b>
          <small>サーバーが同じレースを再現しています</small>
        </>
      )}
    </section>
  );
}
