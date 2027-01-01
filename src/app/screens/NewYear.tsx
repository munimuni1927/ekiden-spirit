/**
 * 新春イベント（spec 6-18・ui-design 5-32）：お年玉・山上りタイムアタック・H根駅伝の順位予想。
 * - お年玉：期間中、1日1回。経歴ガチャの券がもらえる
 * - 山上り：オンラインの個人種目の期間限定の種目（走るのはオンラインの画面）
 * - 順位予想：実際の大会（名前をもじった「H根駅伝」）の1〜3位を予想して、答え合わせの日にサーバーから実際の結果を受け取る。当たるとスカウト万能券
 */
import { useEffect, useState } from 'react';
import {
  cleanTop,
  dateLabel,
  dateTimeLabel,
  isFullPrediction,
  NEWYEAR_ID,
  otoshidamaOpen,
  otoshidamaToday,
  predictCloseMs,
  predictPhase,
  predictRevealMs,
  scorePrediction,
  yamaOpen,
  yamaUntilLabel,
  yamaVisible,
} from '../../core/events/newyear';
import { formatTime } from '../../core/runner/performance';
import type { EventSave } from '../../core/save/save';
import { BALANCE } from '../../core/balance';
import { PREDICT_FIELD, RACES } from '../../data';
import { WORLD } from '../../data/world';
import { playSe } from '../audio/sound';
import { Button } from '../components/Button';
import { Modal } from '../components/Modal';
import { VoteBoard } from '../components/VoteBoard';
import { SxHeader } from '../components/success/Rows';
import { nowMs } from '../lib/clock';
import { useReady } from '../lib/ready';
import { navigate } from '../lib/router';
import { showToast, useGame } from '../store/gameStore';
import { onlineApi } from '../store/onlineStore';

const E = BALANCE.events.newyear;
const HAKONE = RACES.hakone.names.short;
/** 順位予想の大会（実際の大会をもじった名前「H根駅伝」） */
const RACE = PREDICT_FIELD.raceName;
/** 1位・2位・3位が当たったときの万能券の枚数 */
const PLACE: readonly number[] = E.predictPlaceWild;

/** 襷の色の見本（2色の襷は上下に分ける） */
function swatchBg(t: { color: string; color2?: string } | undefined): string | undefined {
  if (!t) return undefined;
  return t.color2 ? `linear-gradient(180deg, ${t.color} 50%, ${t.color2} 50%)` : t.color;
}

type View = 'home' | 'predict' | 'answer';

export function NewYearScreen() {
  const loaded = useGame((s) => s.loaded);
  const save = useGame((s) => s.save);
  useGame((s) => s.rev);
  const [view, setView] = useState<View>('home');
  useReady(loaded);
  const ev: EventSave = save.events?.[NEWYEAR_ID] ?? {};

  return (
    <div className="sx-root mg-root">
      <div className="sx-screen my-screen ny-screen">
        <SxHeader
          title={view === 'predict' ? `${RACE} 順位予想` : view === 'answer' ? '答え合わせ' : '新春イベント'}
          onBack={() => (view === 'home' ? navigate('modes') : setView('home'))}
          sub={<span className="mg-date">{view === 'home' ? '期間限定のイベント' : `第${PREDICT_FIELD.edition}回 ${RACE}`}</span>}
        />
        {view === 'predict' ? (
          <PredictPanel ev={ev} onDone={() => setView('home')} />
        ) : view === 'answer' ? (
          <AnswerPanel ev={ev} />
        ) : (
          <>
            <OtoshidamaCard ev={ev} />
            <YamaCard />
            <PredictCard ev={ev} onPredict={() => setView('predict')} onAnswer={() => setView('answer')} />
            {predictPhase(nowMs()) !== 'over' && <VoteBoard ev={ev} />}
          </>
        )}
      </div>
    </div>
  );
}

/** お年玉（1日1回・経歴ガチャの券） */
function OtoshidamaCard({ ev }: { ev: EventSave }) {
  const tickets = useGame((s) => s.save.gachaTickets ?? 0);
  const [got, setGot] = useState<number | null>(null);
  const now = nowMs();
  const today = otoshidamaToday(now, ev.otoshidama ?? []);
  const open = otoshidamaOpen(now);
  const before = now < Date.parse(E.otoshidamaFrom);
  const claim = () => {
    const t = otoshidamaToday(nowMs(), ev.otoshidama ?? []);
    if (!t) return;
    const g = useGame.getState();
    g.addGachaTickets(t.tickets);
    g.patchEvent(NEWYEAR_ID, { otoshidama: [...(ev.otoshidama ?? []), t.day] });
    g.trackAch([{ kind: 'event', add: ['event.otoshidama'] }]);
    playSe('win');
    setGot(t.tickets);
  };
  return (
    <section className="my-card ny-card ny-card--otoshidama">
      <h2 className="my-card__title">
        お年玉
        <small>
          {dateLabel(Date.parse(E.otoshidamaFrom))}〜{dateLabel(Date.parse(E.otoshidamaTo) - 86_400_000)}・1日1回
        </small>
      </h2>
      <div className="ny-otoshi">
        <span className="ny-pochi" aria-hidden="true">
          <i />
        </span>
        <p>
          {before
            ? `元日から毎日、経歴ガチャの券がもらえます（元日は${E.otoshidamaTickets[0]}枚）`
            : today
              ? `今日のお年玉：経歴ガチャの券 ${today.tickets}枚`
              : open
                ? '今日のお年玉は受け取りました。また明日！'
                : 'お年玉の期間は終わりました'}
        </p>
      </div>
      {today && (
        <Button variant="primary" onClick={claim}>
          お年玉を受け取る
        </Button>
      )}
      <small className="my-note">
        経歴ガチャの券 <b>{tickets}</b>枚（育成モードの「選手をつくる」で、無料の回数のあとに使えます）
      </small>
      <Modal
        open={got !== null}
        onClose={() => setGot(null)}
        title="お年玉！"
        actions={
          <Button variant="primary" onClick={() => setGot(null)}>
            OK
          </Button>
        }
      >
        <div className="ny-gift">
          <span className="ny-pochi ny-pochi--big" aria-hidden="true">
            <i />
          </span>
          <b>経歴ガチャの券 ×{got}</b>
          <small>育成モードの「選手をつくる」で使えます</small>
        </div>
      </Modal>
    </section>
  );
}

/** 山上りタイムアタック（走るのはオンラインの個人種目の画面） */
function YamaCard() {
  const best = useGame((s) => s.save.online?.bests?.yama);
  const cards = useGame((s) => s.save.obCards.length);
  const now = Date.now();
  if (!yamaVisible(now) && !best) return null;
  const open = yamaOpen(now);
  return (
    <section className="my-card ny-card">
      <h2 className="my-card__title">
        山上りタイムアタック
        <small>{open ? yamaUntilLabel() : '期間は終わりました'}</small>
      </h2>
      <p className="ny-text">
        {HAKONE}の山上りの区間（{WORLD.hakone.sections.find((s) => s.no === 5)?.distanceKm}
        km）を、選手カード1枚で走るオンラインの期間限定の種目。期間中のいちばん良いタイムでランキング。上り適性の高い選手が有利！
      </p>
      <div className="ny-row">
        <span>
          <small>あなたのベスト</small>
          <b>{best ? formatTime(best.timeS) : '-'}</b>
        </span>
        <Button
          variant={open ? 'primary' : undefined}
          onClick={() => (cards === 0 && open ? navigate('scout') : navigate('online', open ? { tab: 'solo', kind: 'yama' } : { tab: 'ranking', kind: 'yama' }))}
        >
          {cards === 0 && open ? 'スカウトで選手をもらう（無料）' : open ? '走る・ランキング' : 'ランキングを見る'}
        </Button>
      </div>
      <small className="my-note">1時間12分以内で称号「山のぼり名人」。もっと速いと…？</small>
    </section>
  );
}

/** 順位予想の入口 */
function PredictCard({ ev, onPredict, onAnswer }: { ev: EventSave; onPredict(): void; onAnswer(): void }) {
  const phase = predictPhase(nowMs());
  if (phase === 'over' && !ev.predict) return null;
  const picks = ev.predict?.picks ?? [];
  const done = picks.length >= 3;
  const full = isFullPrediction(picks, PREDICT_FIELD);
  return (
    <section className="my-card ny-card">
      <h2 className="my-card__title">
        {RACE} 順位予想
        <small>{phase === 'open' ? `締め切り ${dateTimeLabel(predictCloseMs())}` : phase === 'closed' ? `答え合わせ ${dateTimeLabel(predictRevealMs())}` : '答え合わせ中'}</small>
      </h2>
      <p className="ny-text">
        お正月の本物の大学駅伝（第{PREDICT_FIELD.edition}回 {RACE}）の順位を予想しよう。当たった順位ごとに<b>スカウト万能券</b>（どのスカウトでも引ける券）：1位 {PLACE[0]}枚・2位 {PLACE[1]}枚・3位{' '}
        {PLACE[2]}
        枚、3つとも当たればさらに{E.predictPerfectWild}枚。総合順位を{PREDICT_FIELD.teams.length}校ぜんぶ当てたら<b>{E.predictAllWild}枚</b>！
      </p>
      {done && <PickList picks={picks.slice(0, 3)} />}
      {done && <small className="my-note">{full ? `総合順位 ${PREDICT_FIELD.teams.length}校ぜんぶ予想ずみ` : '1〜3位を予想ずみ（4位から下も予想できます）'}</small>}
      {phase === 'open' ? (
        <Button variant="primary" onClick={onPredict}>
          {done ? '予想を変える' : '予想する'}
        </Button>
      ) : phase === 'closed' ? (
        <small className="my-note">{done ? `答え合わせは ${dateTimeLabel(predictRevealMs())} から` : '予想の受付は終わりました'}</small>
      ) : (
        <Button variant="primary" onClick={onAnswer}>
          答え合わせ
        </Button>
      )}
    </section>
  );
}

const teamOf = (id: string) => PREDICT_FIELD.teams.find((t) => t.id === id);

function PickList({ picks, top }: { picks: readonly string[]; top?: readonly string[] }) {
  return (
    <ol className="ny-picks">
      {picks.map((id, i) => {
        const u = teamOf(id);
        const hit = top ? (top[i] === id ? 'is-exact' : top.slice(0, 3).includes(id) ? 'is-in' : 'is-miss') : '';
        return (
          <li key={i} className={hit}>
            <span className={`ny-place ny-place--${i + 1}`}>{i + 1}位</span>
            <i className="ny-swatch" style={{ background: swatchBg(u) }} aria-hidden="true" />
            <b>{u?.name ?? id}</b>
            {top && <small>{hit === 'is-exact' ? '的中！' : hit === 'is-in' ? '3位以内' : 'はずれ'}</small>}
          </li>
        );
      })}
    </ol>
  );
}

/** 一覧の並び：シード校（前回の順位）→ 予選会（予選会の順位） */
const FIELD = [...PREDICT_FIELD.teams].sort((a, b) => (a.prev ?? 100 + (a.qual ?? 50)) - (b.prev ?? 100 + (b.qual ?? 50)));

/** 順位予想：出場校から1〜3位を選ぶ */
function PredictPanel({ ev, onDone }: { ev: EventSave; onDone(): void }) {
  const [picks, setPicks] = useState<string[]>(ev.predict?.picks ?? []);
  const closed = predictPhase(nowMs()) !== 'open' || ev.predictSeen;

  const total = FIELD.length;
  // 1位から順にタップ。のこり1校になったら、最後の1校は自動で入れる
  const toggle = (id: string) => {
    playSe('tap');
    setPicks((cur) => {
      if (cur.includes(id)) return cur.filter((x) => x !== id);
      const next = [...cur, id];
      if (next.length === total - 1) next.push(...FIELD.filter((t) => !next.includes(t.id)).map((t) => t.id));
      return next;
    });
  };
  /** 4位から下を、一覧の順（シード校の前回の順 → 予選会の順）でうめる */
  const fillRest = () => {
    playSe('tap');
    setPicks((cur) => [...cur, ...FIELD.filter((t) => !cur.includes(t.id)).map((t) => t.id)]);
  };
  const full = picks.length === total;
  const submit = () => {
    if (picks.length < 3 || closed) return;
    const g = useGame.getState();
    const first = !ev.predict;
    g.patchEvent(NEWYEAR_ID, { predict: { picks, at: new Date().toISOString() } });
    if (first) g.trackAch([{ kind: 'event', add: ['event.predict'] }]);
    showToast(`${full ? '総合順位ぜんぶを' : ''}予想しました！ 答え合わせは ${dateTimeLabel(predictRevealMs())} から`);
    onDone();
  };

  return (
    <>
      <div className="ny-slots" aria-label="あなたの予想">
        {[0, 1, 2].map((i) => {
          const t = teamOf(picks[i] ?? '');
          return (
            <span key={i} className={`ny-slot ${t ? 'is-set' : ''}`}>
              <small className={`ny-place ny-place--${i + 1}`}>{i + 1}位</small>
              <b>{t ? t.short : '？'}</b>
            </span>
          );
        })}
      </div>
      <p className="mg-note ny-hint">
        {closed
          ? '予想の受付は終わりました'
          : `第${PREDICT_FIELD.edition}回 ${RACE}の出場${total}校。1位から順にタップ（もう一度タップで外す）。3校で決められます。続けて${total}位までタップすると総合順位ぜんぶの予想に（ぜんぶ当たると万能券${E.predictAllWild}枚）`}
      </p>
      {!closed && picks.length > 0 && (
        <div className="ny-progress">
          <span className="num">
            総合順位 <b>{picks.length}</b> / {total}校
          </span>
          {picks.length >= 3 && !full && (
            <button type="button" className="ny-progress__btn" onClick={fillRest}>
              残りを一覧の順で入れる
            </button>
          )}
          <button type="button" className="ny-progress__btn" onClick={() => setPicks([])}>
            やり直す
          </button>
        </div>
      )}
      <ul className="mg-list ny-field">
        {FIELD.map((t) => {
          const at = picks.indexOf(t.id);
          return (
            <li key={t.id}>
              <button type="button" className={`mg-row mg-row--pick ${at >= 0 ? 'is-on' : ''}`} aria-pressed={at >= 0} disabled={closed} onClick={() => toggle(t.id)}>
                <span className={`mg-check ${at >= 0 ? `ny-place--${at + 1}` : ''}`} aria-hidden="true">
                  {at >= 0 ? at + 1 : ''}
                </span>
                <i className="ny-swatch" style={{ background: swatchBg(t) }} aria-hidden="true" />
                <span className="mg-row__who">
                  <b>
                    <span className="mg-row__name">{t.name}</span>
                  </b>
                  <small>{t.prev ? `シード校・前回 ${t.prev}位` : `予選会 ${t.qual}位で出場`}</small>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <small className="my-note ny-credit">大学名・大会名は、実際の名前をもじって出しています</small>
      {!closed && (
        <div className="bottom-bar ol-bar">
          <Button variant="primary" disabled={picks.length < 3} onClick={submit}>
            {picks.length < 3 ? `あと${3 - picks.length}校えらぶ` : full ? '総合順位ぜんぶの予想で決める' : '1〜3位の予想で決める'}
          </Button>
        </div>
      )}
    </>
  );
}

/** 答え合わせ：実際の総合順位（サーバーから）と、予想の当たり・ごほうび */
function AnswerPanel({ ev }: { ev: EventSave }) {
  const [top, setTop] = useState<string[] | null>(() => cleanTop(ev.predictTop, PREDICT_FIELD));
  const [state, setState] = useState<'loading' | 'wait' | 'error' | 'ok'>(top ? 'ok' : 'loading');
  const load = () => {
    setState('loading');
    void onlineApi.eventResult(PREDICT_FIELD.eventId).then((r) => {
      if (!r.ok) {
        setState('error');
        return;
      }
      const t = cleanTop(r.data.hakone, PREDICT_FIELD);
      if (!t) {
        setState('wait');
        return;
      }
      useGame.getState().patchEvent(NEWYEAR_ID, { predictTop: t });
      setTop(t);
      setState('ok');
    });
  };
  useEffect(() => {
    if (!top) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const picks = ev.predict?.picks ?? [];
  const score = top && picks.length >= 3 ? scorePrediction(picks, top) : null;

  // はじめて答え合わせを見たら、ごほうびを渡す（このあとは予想を変えられない）
  useEffect(() => {
    if (!top) return;
    const g = useGame.getState();
    const cur = g.save.events?.[NEWYEAR_ID] ?? {};
    if (cur.predictRewarded || !cur.predict) {
      if (!cur.predictSeen) g.patchEvent(NEWYEAR_ID, { predictSeen: true });
      return;
    }
    const sc = scorePrediction(cur.predict.picks, top);
    g.patchEvent(NEWYEAR_ID, { predictSeen: true, predictRewarded: true });
    if (sc.wild > 0) g.addWildTickets(sc.wild);
    const add = [...(sc.win ? ['event.predictWin'] : []), ...(sc.perfect ? ['event.predictPerfect'] : []), ...(sc.all ? ['event.predictAll'] : [])];
    if (add.length > 0) g.trackAch([{ kind: 'event', add }]);
    playSe(sc.exact > 0 ? 'win' : 'up');
  }, [top]);

  if (!top) {
    return (
      <section className="my-card ny-card">
        <h2 className="my-card__title">答え合わせ</h2>
        <p className="ny-text">
          {state === 'loading'
            ? '結果を確かめています…'
            : state === 'wait'
              ? `${RACE}の結果はまだ届いていません。レースが終わってしばらくすると見られます`
              : 'つながりませんでした。電波のよいところで、もう一度ためしてください'}
        </p>
        {picks.length >= 3 && <PickList picks={picks.slice(0, 3)} />}
        {state !== 'loading' && <Button onClick={load}>もう一度確かめる</Button>}
      </section>
    );
  }
  return (
    <>
      {score ? (
        <section className={`my-card ny-card ny-score ${score.exact > 0 ? 'is-win' : ''}`}>
          <h2 className="my-card__title">
            あなたの予想
            <small>{score.all ? '総合順位 完全的中！' : score.perfect ? 'ぴったり的中！' : score.exact > 0 ? `${score.exact}つの順位が的中！` : `3位以内に${score.inTop3}校`}</small>
          </h2>
          <PickList picks={picks.slice(0, 3)} top={top} />
          {score.full && (
            <small className="my-note">
              総合順位：{top.length}校のうち {score.fullExact}校が順位ぴったり
            </small>
          )}
          {score.wild > 0 ? (
            <>
              <b className="ny-reward">ごほうび：スカウト万能券 {score.wild}枚</b>
              <Button variant="primary" onClick={() => navigate('scout')}>
                スカウトで使う
              </Button>
            </>
          ) : (
            <small className="my-note">1〜3位のどれかが当たると、スカウト万能券がもらえました。また来年！</small>
          )}
        </section>
      ) : (
        <p className="mg-note">今回は予想していません</p>
      )}
      <VoteBoard ev={ev} champion={top[0]} />
      <section className="my-card ny-card">
        <h2 className="my-card__title">
          総合順位
          <small>
            第{PREDICT_FIELD.edition}回 {RACE}
          </small>
        </h2>
        <ol className="ny-result">
          {top.map((id, i) => {
            const u = teamOf(id);
            const mine = picks.indexOf(id);
            const cls = score?.full ? (mine === i ? 'is-exact' : '') : mine >= 0 && mine < 3 ? 'is-picked' : '';
            return (
              <li key={id} className={cls}>
                <span className={`ny-rankno ${i < 3 ? `ny-rankno--${i + 1}` : ''}`}>{i + 1}</span>
                <i className="ny-swatch" style={{ background: swatchBg(u) }} aria-hidden="true" />
                <b>{u?.name ?? id}</b>
                {score?.full && mine >= 0 && <small>{mine === i ? 'ぴったり' : `予想 ${mine + 1}位`}</small>}
              </li>
            );
          })}
        </ol>
      </section>
    </>
  );
}
