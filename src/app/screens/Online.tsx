/**
 * オンライン駅伝（spec 6-9・ui-design 5-23）：OBの選手カードで組んだチームを登録し、
 * ほかの人のチームと週替わりのニューイヤー駅伝を走る。オーダー・観戦・結果は大会モードの画面を使う。
 * 個人種目（spec 6-10）：登録したチームの選手1人で 1500m〜マラソンを走る（自分で操作する）。
 */
import { IntlMark } from '../components/Parts';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { BALANCE } from '../../core/balance';
import { cupIdOf, prevCupId } from '../../core/online/cup';
import { prepareNgList } from '../../core/online/ngwords';
import { buildSoloSession } from '../../core/online/solo';
import { buildCupSession, sanitizeTeam, teamStrength, type OnlineRunner } from '../../core/online/team';
import { SOLO_EVENTS, soloEvent, soloHillCourse, soloPredict, YAMA_EVENT, type SoloEventDef, type SoloEventId } from '../../core/race/solo';
import { yamaOpen, yamaUntilLabel, yamaVisible } from '../../core/events/newyear';
import { overallOf, rankOf } from '../../core/runner/ability';
import { formatTime } from '../../core/runner/performance';
import { parseSoloTicket, parseTicket, type RankingData, type RankingRow, type StatusData } from '../../core/services/online';
import { NG_WORDS, RACES, SOLO_RECORDS, SPECIALS, UNIVERSITY_MAP } from '../../data';
import { WORLD } from '../../data/world';
import { Button } from '../components/Button';
import { SxHeader } from '../components/success/Rows';
import { Tabs } from '../components/Tabs';

import { useReady } from '../lib/ready';
import { currentParams, navigate } from '../lib/router';
import { registerEntry } from '../lib/sessions';
import { rankingShareRequest } from '../share/build';
import { ShareRow } from '../share/ShareRow';
import { showToast, useGame } from '../store/gameStore';
import { canAddIntl, oneIntl } from '../lib/intl';
import { ensureIdentity, identityOf, onlineApi, onlineErrorText, updateOnline, useOnline, type OnlineRun } from '../store/onlineStore';

const B = BALANCE.online;
const S = B.solo;
const NG = prepareNgList(NG_WORDS);
const SPECIAL_IDS = new Set(SPECIALS.map((s) => s.id));

type Tab = 'cup' | 'solo' | 'team' | 'ranking';
type Kind = 'ekiden' | SoloEventId;
const TABS: Tab[] = ['ranking', 'cup', 'solo', 'team'];

/** 走れる個人種目（期間中は新春イベントの山上りを足す。spec 6-18） */
function soloEventsNow(): SoloEventDef[] {
  return yamaOpen(Date.now()) ? [...SOLO_EVENTS, YAMA_EVENT] : [...SOLO_EVENTS];
}

/** ランキングを見られる種目（山上りは期間が終わってからも少し見られる） */
function rankingKinds(): Kind[] {
  return ['ekiden', ...SOLO_EVENTS.map((e) => e.id), ...(yamaVisible(Date.now()) ? [YAMA_EVENT.id] : [])];
}

function isKind(s: string | null): s is Kind {
  return !!s && (rankingKinds() as string[]).includes(s);
}

/** 山上りの区間記録（箱嶺のデータ） */
const YAMA_RECORD_S = RACES.hakone.sections.find((s) => s.no === YAMA_EVENT.hakoneSection)?.reference?.recordS;

/** 個人種目のトラック種目は 0.1 秒まで出す */
function soloTime(timeS: number, event: SoloEventId | null | undefined): string {
  return formatTime(timeS, !!event && soloEvent(event).surface === 'track');
}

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
  // セーブ（端末の番号・カード・チーム名）を読み終わるまで待つ（この画面で再読み込みしたとき、読む前に問い合わせて「未登録」に見えていた）
  const loaded = useGame((s) => s.loaded);
  const save = useGame((s) => s.save);
  useGame((s) => s.rev);
  const online = save.online;
  // はじめはランキング（マイページから種目を指定して開くこともある）
  const [tab, setTab] = useState<Tab>(() => {
    const t = currentParams().get('tab');
    return (TABS as string[]).includes(t ?? '') ? (t as Tab) : 'ranking';
  });
  const [kind, setKind] = useState<Kind>(() => {
    const k = currentParams().get('kind');
    return isKind(k) ? k : 'ekiden';
  });
  const [soloEv, setSoloEv] = useState<SoloEventId>(kind === 'ekiden' ? 'm5000' : kind);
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
    if (loaded) void refresh();
  }, [loaded, refresh]);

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

  const runSolo = async (event: SoloEventId, runner: OnlineRunner, label: string) => {
    const o = ensureIdentity();
    setBusy('相手の選手を集めています…');
    const r = await onlineApi.soloStart({ pid: o.pid, secret: o.secret }, event, runner, label, o.blocked);
    if (!r.ok) {
      setBusy(null);
      showToast(onlineErrorText(r.error, r.message));
      void refresh();
      return;
    }
    const ticket = parseSoloTicket(r.data.ticket);
    if (!ticket) {
      setBusy(null);
      showToast('出走券を読めませんでした');
      return;
    }
    window.setTimeout(() => {
      try {
        const session = buildSoloSession(WORLD, ticket);
        session.prepare();
        const entry = registerEntry('online-solo', session.season, session.seed, session);
        useOnline.getState().setRun({ key: entry.key, start: r.data, solo: { event, runnerId: ticket.me.runner.id, runnerName: ticket.me.runner.name }, result: null, error: null, sending: false });
        navigate('watch', { race: 'online-solo', season: session.season, seed: session.seed, team: ticket.me.teamId });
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
            { id: 'ranking', label: 'ランキング' },
            { id: 'cup', label: '駅伝' },
            { id: 'solo', label: '個人' },
            { id: 'team', label: 'チーム' },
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
        ) : tab === 'solo' ? (
          <SoloPanel status={status} event={soloEv} setEvent={setSoloEv} onRun={(ev, r, label) => void runSolo(ev, r, label)} disabled={!!busy} />
        ) : tab === 'team' ? (
          <TeamPanel key={loaded ? 'loaded' : 'wait'} status={status} onDone={() => void refresh().then(() => setTab('cup'))} onRemoved={() => void refresh()} setBusy={setBusy} />
        ) : (
          <RankingPanel
            pid={online?.pid ?? null}
            myName={status?.myTeam?.name ?? save.teamName ?? 'あなた'}
            blocked={online?.blocked ?? []}
            kind={kind}
            setKind={setKind}
            onRun={(k) => {
              if (k === 'ekiden') setTab('cup');
              else {
                setSoloEv(k);
                setTab('solo');
              }
            }}
          />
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
          <li>コースは{RACES.newyear.names.short}（7区間100km）。天気と調子は今週ずっと同じです</li>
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

function SoloPanel({
  status,
  event,
  setEvent,
  onRun,
  disabled,
}: {
  status: StatusData | null;
  event: SoloEventId;
  setEvent(e: SoloEventId): void;
  onRun(event: SoloEventId, runner: OnlineRunner, label: string): void;
  disabled: boolean;
}) {
  const cards = useGame((s) => s.save.obCards);
  const online = useGame((s) => s.save.online);
  const teamName = useGame((s) => s.save.teamName);
  const [confirmErase, setConfirmErase] = useState(false);
  const [pick, setPick] = useState<string | null>(null);
  const ev = soloEvent(event);
  // その種目の目安のタイムが速い順（いちばん上が「おすすめ」）。山上りは坂も入れる
  const list = useMemo(() => {
    const hill = soloHillCourse(WORLD, ev);
    return cards.map((c) => ({ c, t: soloPredict(c.runner.ability, ev, hill) })).sort((x, y) => x.t - y.t);
  }, [cards, ev]);
  const chosen = list.find((x) => x.c.id === pick) ?? list[0];
  const rec = SOLO_RECORDS[event] ?? {};
  if (!status) return <p className="mg-note ol-wait">読み込んでいます…</p>;
  if (list.length === 0) {
    return (
      <div className="announce__notin ob-locked">
        <b>まだ走れません</b>
        <p>個人種目は、選手カードの選手1人で走ります。スカウト（はじめての10連は無料）か、育成モードで選手を卒業させると、カードが手に入ります。</p>
        <Button variant="primary" onClick={() => navigate('scout')}>
          スカウトへ
        </Button>
        <Button onClick={() => navigate('success')}>育成モードへ</Button>
      </div>
    );
  }
  const uniOf = (id: string) => UNIVERSITY_MAP.get(id)?.short ?? '';
  // ランキングの名前：チームを登録していればそのチーム名（サーバーが決める）、なければマイページのチーム名か「◯◯大OB」
  const label = teamName ?? `${uniOf(chosen.c.runner.universityId)}OB`;
  const shownAs = status.myTeam?.name ?? label;
  // チームを登録していない人が、個人種目の記録をサーバーから消す（登録している人はチームのタブの「登録を取り消す」）
  const erase = async () => {
    setConfirmErase(false);
    const id = identityOf(online);
    if (!id) return;
    const r = await onlineApi.unregister(id);
    if (r.ok) showToast('今週の個人種目の記録を消しました');
    else showToast(r.error === 'unknown_player' ? '消す記録はありません' : onlineErrorText(r.error, r.message));
  };
  const run = () => {
    const r = chosen.c.runner;
    onRun(event, { name: r.name, ability: r.ability, specials: r.specials, pb: r.pb }, label);
  };
  return (
    <div className="ol-panel">
      <div className="ol-events" role="radiogroup" aria-label="種目">
        {soloEventsNow().map((e) => (
          <button
            key={e.id}
            type="button"
            role="radio"
            aria-checked={e.id === event}
            className={`ol-ev ${e.limited ? 'ol-ev--limited' : ''} ${e.id === event ? 'is-on' : ''}`}
            onClick={() => setEvent(e.id)}
          >
            {e.short}
            {e.limited && <i className="ol-ev__tag">期間限定</i>}
          </button>
        ))}
      </div>
      <p className="mg-note ol-evinfo">
        <b>{ev.label}</b>
        <span>
          {ev.hakoneSection ? `${RACES.hakone.names.short}の山上り・${yamaUntilLabel()}` : ev.surface === 'track' ? 'トラック' : '道路'}・{S.field[event]}人
        </span>
        {ev.hakoneSection && YAMA_RECORD_S && <span>区間記録 {formatTime(YAMA_RECORD_S)}</span>}
        {rec.nr && <span>日本記録 {soloTime(rec.nr, event)}</span>}
        {rec.student && <span>学生記録 {soloTime(rec.student, event)}</span>}
      </p>
      <ul className="mg-list ol-runners">
        {list.map(({ c, t }, i) => {
          const r = c.runner;
          const on = c.id === chosen.c.id;
          return (
            <li key={c.id}>
              <button type="button" className={`mg-row mg-row--pick ${on ? 'is-on' : ''}`} aria-pressed={on} onClick={() => setPick(c.id)}>
                <span className="mg-check" aria-hidden="true">
                  {on ? '✓' : ''}
                </span>
                <span className="mg-row__who">
                  <b>
                    <span className="mg-row__name">{r.name}</span>
                    <IntlMark on={r.international} />
                    <small className="ob-uni">{uniOf(r.universityId)}OB</small>
                    {i === 0 && <small className="ol-best">おすすめ</small>}
                  </b>
                  <small>
                    目安 {formatTime(t)}　速{abil(r.ability.speed)} 持{abil(r.ability.stamina)}
                    {ev.steeple ? ` 上${abil(r.ability.uphill)} 安${abil(r.ability.stability)}` : ev.hakoneSection ? ` 上${abil(r.ability.uphill)}` : ` 根${abil(r.ability.guts)}`}
                  </small>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="ol-howto">
        <b>遊び方</b>
        <ul>
          <li>選手カードから1人をえらんで、自分で操作して走ります（ペース・仕掛ける・ついていく・スパート）。チームの登録はいりません</li>
          <li>
            相手はほかの人の選手（{S.opponents}人まで）と招待選手。種目ごとに、その週のいちばん良いタイムでランキングに載ります（名前は「{shownAs}」）。駅伝とは別に1日{S.runsPerDay}回まで
          </li>
          {ev.steeple && <li>3000m障害は、上り適性と安定感が高いほど障害で遅れにくくなります</li>}
          {ev.limited && (
            <li>
              新春イベントの期間限定（{yamaUntilLabel()}）。{RACES.hakone.names.short}の山上りの区間（{YAMA_EVENT.km}
              km・高低差およそ800m）を走ります。上り適性が高いほど速く、ランキングは週ではなく期間中のいちばん良いタイム
            </li>
          )}
        </ul>
        {online &&
          !status.myTeam &&
          (confirmErase ? (
            <span className="ol-confirm">
              <small>今週の個人種目の記録をサーバーから消しますか？</small>
              <span className="ol-confirm__btns">
                <Button onClick={() => setConfirmErase(false)}>やめる</Button>
                <Button onClick={() => void erase()}>消す</Button>
              </span>
            </span>
          ) : (
            <button type="button" className="ol-link" onClick={() => setConfirmErase(true)}>
              個人種目の記録を消す
            </button>
          ))}
      </div>
      <div className="bottom-bar ol-bar">
        <Button variant="primary" disabled={disabled || status.soloRunsLeft <= 0} onClick={run}>
          {status.soloRunsLeft > 0 ? `${ev.label}を走る（今日あと${status.soloRunsLeft}回）` : '今日はここまで（明日また走れます）'}
        </Button>
      </div>
    </div>
  );
}

function TeamPanel({ status, onDone, onRemoved, setBusy }: { status: StatusData | null; onDone(): void; onRemoved(): void; setBusy(s: string | null): void }) {
  const save = useGame((s) => s.save);
  const cards = useMemo(() => [...save.obCards].sort((a, b) => overallOf(b.runner.ability) - overallOf(a.runner.ability)), [save.obCards]);
  const saved = save.online;
  // はじめはマイページのチーム名（なければ前に登録した名前）
  const [name, setName] = useState(save.teamName ?? saved?.teamName ?? '');
  const [ids, setIds] = useState<string[]>(() => {
    const keep = (saved?.cardIds ?? []).filter((id) => cards.some((c) => c.id === id));
    return oneIntl(keep.length >= B.minRunners ? keep : cards.slice(0, B.maxRunners).map((c) => c.id), cards);
  });
  const [confirmRemove, setConfirmRemove] = useState(false);
  const picked = cards.filter((c) => ids.includes(c.id));
  const strength = teamStrength(picked.map((c) => c.runner));
  const my = status?.myTeam ?? null;

  const toggle = (id: string) =>
    setIds((cur) => {
      if (cur.includes(id)) return cur.filter((x) => x !== id);
      if (cur.length >= B.maxRunners) return cur;
      if (!canAddIntl(cur, id, cards)) {
        showToast('留学生は1チーム1人までです');
        return cur;
      }
      return [...cur, id];
    });

  if (cards.length < B.minRunners) {
    return (
      <div className="announce__notin ob-locked">
        <b>まだ登録できません</b>
        <p>
          選手カードが{B.minRunners}枚たまると、OBのチームを登録してオンライン駅伝に出られます（今 {cards.length}枚）。スカウトか、育成モードで選手を卒業させるとカードが増えます。
        </p>
        <Button variant="primary" onClick={() => navigate('scout')}>
          スカウトへ
        </Button>
        <Button onClick={() => navigate('success')}>育成モードへ</Button>
      </div>
    );
  }

  const submit = async () => {
    const upload = {
      name: name.trim(),
      runners: picked.map((c) => ({ name: c.runner.name, ability: c.runner.ability, specials: c.runner.specials, pb: c.runner.pb, ...(c.runner.international ? { international: true } : {}) })),
    };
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
    // 登録した名前をマイページのチーム名にもする（OB駅伝と同じ名前になる）
    useGame.getState().setTeamName(upload.name);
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
                    <IntlMark on={r.international} />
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

/** ランキング（ui-design 5-23・5-24）。オンライン駅伝の画面のはじめ */
function RankingPanel({
  pid,
  myName,
  blocked,
  kind,
  setKind,
  onRun,
}: {
  pid: string | null;
  /** 50位より下のとき、自分の行に出す名前 */
  myName: string;
  blocked: string[];
  kind: Kind;
  setKind(k: Kind): void;
  onRun(k: Kind): void;
}) {
  const [week, setWeek] = useState<'this' | 'prev'>('this');
  const [data, setData] = useState<RankingData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const cupId = useMemo(() => (week === 'this' ? cupIdOf(Date.now()) : prevCupId(cupIdOf(Date.now()))), [week]);
  const solo = kind === 'ekiden' ? null : kind;
  // 期間限定の種目（山上り）は週ではなく期間で1つのランキング
  const limited = !!solo && soloEvent(solo).limited === true;
  const canRun = limited ? yamaOpen(Date.now()) : week === 'this';
  const unit = solo ? '人' : 'チーム';
  const label = solo ? (limited ? `新春 ${soloEvent(solo).label}` : soloEvent(solo).label) : `駅伝（${RACES.newyear.names.short}）`;
  const t = (timeS: number) => soloTime(timeS, solo);

  useEffect(() => {
    let alive = true;
    setData(null);
    setError(null);
    void onlineApi.ranking(cupId, pid, solo ?? undefined).then((r) => {
      if (!alive) return;
      if (r.ok) setData(r.data);
      else setError(onlineErrorText(r.error, r.message));
    });
    return () => {
      alive = false;
    };
  }, [cupId, pid, solo]);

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
      showToast(r.error === 'unknown_player' ? '通報するには、先にオンラインで1回走ってください' : onlineErrorText(r.error, r.message));
      return;
    }
    if (!o.blocked.includes(target)) updateOnline({ blocked: [...o.blocked, target].slice(-500) });
    showToast('通報しました。このチームは非表示になります');
  };

  const top = data?.rows[0]?.timeS ?? 0;
  const meShown = !!data?.me && data.rows.some((r) => r.pid === pid);

  const share = () => {
    if (!data?.me) return null;
    const mine = data.rows.find((r) => r.pid === pid);
    return rankingShareRequest({
      label,
      period: data.cup.label,
      span: limited ? '' : week === 'this' ? '今週' : '先週',
      solo: !!solo,
      name: mine?.runner ?? mine?.name ?? myName,
      me: data.me,
      entrants: data.entrants,
      rows: data.rows.map((r) => ({ rank: r.rank, name: blocked.includes(r.pid) ? '（非表示）' : (r.runner ?? r.name), timeS: r.timeS, mine: r.pid === pid })),
      time: t,
    });
  };

  const row = (r: RankingRow, mine: boolean) => {
    const hidden = blocked.includes(r.pid);
    const main = hidden ? '（非表示）' : (r.runner ?? r.name);
    const sub = hidden ? '' : r.runner ? r.name : '';
    return (
      <li key={r.pid} className={`ol-rank__row ${mine ? 'is-me' : ''} ${r.rank <= 3 ? `is-top is-top${r.rank}` : ''}`}>
        <span className="ol-rank__no">{r.rank}</span>
        <span className="ol-rank__who">
          <b>
            {main}
            {!hidden && <IntlMark on={r.intl} />}
            {mine && <i className="ol-rank__you">あなた</i>}
          </b>
          {sub && <small>{sub}</small>}
        </span>
        <span className="ol-rank__time">
          <b>{t(r.timeS)}</b>
          <small>{r.rank === 1 ? 'トップ' : `+${t(r.timeS - top)}`}</small>
        </span>
        {!mine && !hidden ? (
          <span className="ol-rank__more">
            <button type="button" className="ol-dots" aria-label={`${main} の通報・非表示`} aria-expanded={menu === r.pid} onClick={() => setMenu(menu === r.pid ? null : r.pid)}>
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
        ) : (
          <span className="ol-rank__more" />
        )}
      </li>
    );
  };

  return (
    <div className="ol-panel ol-rankpanel">
      <div className="ol-kinds" role="radiogroup" aria-label="ランキングの種目">
        {rankingKinds().map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={k === kind}
            className={`ol-ev ${k !== 'ekiden' && soloEvent(k).limited ? 'ol-ev--limited' : ''} ${k === kind ? 'is-on' : ''}`}
            onClick={() => setKind(k)}
          >
            {k === 'ekiden' ? '駅伝' : soloEvent(k).short}
          </button>
        ))}
      </div>
      <div className="ol-rankhead">
        <span className="ol-rankhead__title">
          <b>{label}</b>
          <small>{data ? `${data.cup.label}・${data.entrants}${unit}` : ' '}</small>
        </span>
        {limited ? (
          <span className="ol-seg ol-seg--limited">期間限定</span>
        ) : (
          <span className="ol-seg" role="radiogroup" aria-label="週">
            {(['this', 'prev'] as const).map((w) => (
              <button key={w} type="button" role="radio" aria-checked={week === w} className={week === w ? 'is-on' : ''} onClick={() => setWeek(w)}>
                {w === 'this' ? '今週' : '先週'}
              </button>
            ))}
          </span>
        )}
      </div>
      <div className="ol-mebar">
        {data?.me ? (
          <span className="ol-mebar__rec">
            <small>あなた</small>
            <b>
              {data.me.rank}
              <i>位</i>
            </b>
            <small>
              / {data.entrants}
              {unit}
            </small>
            <span className="ol-mebar__time">{t(data.me.timeS)}</span>
          </span>
        ) : (
          <span className="ol-mebar__rec">
            <small>{limited || week === 'this' ? 'あなたの記録はまだありません' : '先週の記録はありません'}</small>
          </span>
        )}
        {canRun && (
          <Button variant="primary" onClick={() => onRun(kind)}>
            {solo ? `${soloEvent(solo).short}を走る` : '駅伝を走る'}
          </Button>
        )}
      </div>
      {data?.me && <ShareRow make={share} />}
      {error ? (
        <p className="mg-note">{error}</p>
      ) : !data ? (
        <p className="mg-note ol-wait">読み込んでいます…</p>
      ) : data.rows.length === 0 ? (
        <p className="mg-note ol-empty">まだ記録がありません。最初の1{unit === '人' ? '人' : 'チーム'}になろう！</p>
      ) : (
        <ol className="ol-rank">
          {data.rows.map((r) => row(r, r.pid === pid))}
          {data.me && !meShown && pid && (
            <>
              <li className="ol-rank__gap" aria-hidden="true">
                …
              </li>
              {row({ rank: data.me.rank, pid, name: myName, timeS: data.me.timeS, place: 0 }, true)}
            </>
          )}
        </ol>
      )}
    </div>
  );
}

/** 結果画面の、自分の順位の下に出す公式記録の箱（タイムとオンラインの順位。すぐ下にシェアのボタン） */
export function OnlineResultBox({ run, onRetry }: { run: OnlineRun; onRetry(): void }) {
  const r = run.result;
  const limited = !!run.solo && soloEvent(run.solo.event).limited === true;
  return (
    <section className={`ol-result ${r?.isBest ? 'is-best' : ''}`} aria-live="polite">
      {r ? (
        <>
          <b className="ol-result__title">{r.isBest ? (limited ? '期間の自己ベスト！' : '今週の自己ベスト！') : '公式記録'}</b>
          <span className="ol-result__time">{soloTime(r.timeS, run.solo?.event)}</span>
          {r.weekRank > 0 && (
            <span className="ol-result__rank">
              <i>オンライン順位</i>
              <b>{r.weekRank}位</b>
            </span>
          )}
          <small>
            {limited ? '期間' : '今週'} {r.entrants}
            {run.solo ? '人' : 'チーム'}中{!r.isBest ? `（ベスト ${soloTime(r.bestTimeS, run.solo?.event)}）` : ''}　このレース {r.place}位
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
