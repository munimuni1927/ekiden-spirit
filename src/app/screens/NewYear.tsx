/**
 * 新春イベント（spec 6-18・ui-design 5-32）：選手ガチャ・お年玉・山上りタイムアタック・箱嶺の順位予想。
 * - 選手ガチャ：育成をしていない人でも、引いた選手カードで山上りなどに出られる（カードが無い人には、いちばん上に出す）
 * - お年玉：期間中、1日1回。経歴ガチャの券がもらえる
 * - 山上り：オンラインの個人種目の期間限定の種目（走るのはオンラインの画面）
 * - 順位予想：みんな同じシードの「今年の箱嶺」の1〜3位を予想して、答え合わせの日に結果を見る。端末の中だけで決まる
 */
import { useEffect, useMemo, useState } from 'react';
import {
  dateLabel,
  dateTimeLabel,
  NEWYEAR_ID,
  otoshidamaOpen,
  otoshidamaToday,
  PREDICT_SEASON,
  predictCloseMs,
  predictPhase,
  predictRevealMs,
  predictSeed,
  scorePrediction,
  yamaOpen,
  yamaUntilLabel,
  yamaVisible,
} from '../../core/events/newyear';
import { editionForYear, initialHakoneStandings } from '../../core/race/rules';
import { RaceSession } from '../../core/race/session';
import type { RaceViewer } from '../../core/race/viewer';
import { overallOf, rankOf } from '../../core/runner/ability';
import { formatTime } from '../../core/runner/performance';
import type { EventSave } from '../../core/save/save';
import { BALANCE } from '../../core/balance';
import { RACES } from '../../data';
import { WORLD } from '../../data/world';
import { playSe } from '../audio/sound';
import { Button } from '../components/Button';
import { Modal } from '../components/Modal';
import { SxHeader } from '../components/success/Rows';
import { nowMs } from '../lib/clock';
import { useReady } from '../lib/ready';
import { navigate } from '../lib/router';
import { usePreparedEntry } from '../lib/sessions';
import { showToast, useGame } from '../store/gameStore';
import { RunnerGachaCard } from '../components/event/RunnerGacha';
import { isGachaCard } from '../../core/events/runnerGacha';

const E = BALANCE.events.newyear;
const HAKONE = RACES.hakone.names.short;

type View = 'home' | 'predict' | 'answer';

export function NewYearScreen() {
  const loaded = useGame((s) => s.loaded);
  const save = useGame((s) => s.save);
  useGame((s) => s.rev);
  const [view, setView] = useState<View>('home');
  useReady(loaded);
  const ev: EventSave = save.events?.[NEWYEAR_ID] ?? {};
  // 育成のカードが無い人には、選手ガチャをいちばん上に（ガチャで引いたカードでは動かさない。引いた直後に場所が変わらないように）
  const gachaFirst = !save.obCards.some((c) => !isGachaCard(c));

  return (
    <div className="sx-root mg-root">
      <div className="sx-screen my-screen ny-screen">
        <SxHeader
          title={view === 'predict' ? `${HAKONE} 順位予想` : view === 'answer' ? '答え合わせ' : '新春イベント'}
          onBack={() => (view === 'home' ? navigate('modes') : setView('home'))}
          sub={<span className="mg-date">{view === 'home' ? '期間限定のイベント' : `第${editionLabel()}回 ${HAKONE}`}</span>}
        />
        {view === 'predict' ? (
          <PredictPanel ev={ev} onDone={() => setView('home')} />
        ) : view === 'answer' ? (
          <AnswerPanel ev={ev} />
        ) : (
          <>
            {gachaFirst && <RunnerGachaCard />}
            <OtoshidamaCard ev={ev} />
            <YamaCard />
            {!gachaFirst && <RunnerGachaCard />}
            <PredictCard ev={ev} onPredict={() => setView('predict')} onAnswer={() => setView('answer')} />
          </>
        )}
      </div>
    </div>
  );
}

function editionLabel(): number {
  // 年度の翌年の1月の大会
  return editionForYear(RACES.hakone.editionRule, PREDICT_SEASON + 1);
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
        <Button variant={open ? 'primary' : undefined} disabled={cards === 0} onClick={() => navigate('online', open ? { tab: 'solo', kind: 'yama' } : { tab: 'ranking', kind: 'yama' })}>
          {cards === 0 ? '選手ガチャで選手を手に入れよう' : open ? '走る・ランキング' : 'ランキングを見る'}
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
  return (
    <section className="my-card ny-card">
      <h2 className="my-card__title">
        {HAKONE} 順位予想
        <small>{phase === 'open' ? `締め切り ${dateTimeLabel(predictCloseMs())}` : phase === 'closed' ? `答え合わせ ${dateTimeLabel(predictRevealMs())}` : '答え合わせ中'}</small>
      </h2>
      <p className="ny-text">
        今年の{HAKONE}（みんな同じレース）の1位・2位・3位を予想しよう。優勝校を当てると経歴ガチャの券{E.predictWinTickets}枚、3校ぴったりならさらに{E.predictPerfectTickets}枚！
      </p>
      {picks.length === 3 && <PickList picks={picks} />}
      {phase === 'open' ? (
        <Button variant="primary" onClick={onPredict}>
          {picks.length === 3 ? '予想を変える' : '予想する'}
        </Button>
      ) : phase === 'closed' ? (
        <small className="my-note">{picks.length === 3 ? `答え合わせは ${dateTimeLabel(predictRevealMs())} から` : '予想の受付は終わりました'}</small>
      ) : (
        <Button variant="primary" onClick={onAnswer}>
          答え合わせ・レースを観る
        </Button>
      )}
    </section>
  );
}

function PickList({ picks, top }: { picks: readonly string[]; top?: readonly string[] }) {
  return (
    <ol className="ny-picks">
      {picks.map((id, i) => {
        const u = WORLD.universities.find((x) => x.id === id);
        const hit = top ? (top[i] === id ? 'is-exact' : top.slice(0, 3).includes(id) ? 'is-in' : 'is-miss') : '';
        return (
          <li key={i} className={hit}>
            <span className={`ny-place ny-place--${i + 1}`}>{i + 1}位</span>
            <i className="ny-swatch" style={{ background: u?.color }} aria-hidden="true" />
            <b>{u?.name ?? id}</b>
            {top && <small>{hit === 'is-exact' ? '的中！' : hit === 'is-in' ? '3位以内' : 'はずれ'}</small>}
          </li>
        );
      })}
    </ol>
  );
}

/** 出場校と前評判（上位10人の総合の平均） */
interface FieldTeam {
  id: string;
  name: string;
  color: string;
  power: number;
  prev: number | null;
}

/** 順位予想：出場校から1〜3位を選ぶ */
function PredictPanel({ ev, onDone }: { ev: EventSave; onDone(): void }) {
  const { entry, ready } = usePreparedEntry('hakone', PREDICT_SEASON, predictSeed());
  const [picks, setPicks] = useState<string[]>(ev.predict?.picks ?? []);
  const field = useMemo<FieldTeam[]>(() => {
    if (!ready) return [];
    const s = entry.session;
    const prev = initialHakoneStandings(WORLD.universities);
    return s
      .teams()
      .filter((t) => t.ranked)
      .map((t) => {
        const u = s.university(t.teamId);
        const top10 = (s.rosters.get(t.teamId) ?? [])
          .map((r) => overallOf(r.ability))
          .sort((a, b) => b - a)
          .slice(0, 10);
        const power = top10.length ? top10.reduce((a, b) => a + b, 0) / top10.length : 0;
        const p = prev.indexOf(t.teamId);
        return { id: t.teamId, name: u?.name ?? t.teamId, color: u?.color ?? '#888', power, prev: p >= 0 && p < 10 ? p + 1 : null };
      })
      .sort((a, b) => b.power - a.power);
  }, [entry, ready]);
  const closed = predictPhase(nowMs()) !== 'open' || ev.predictSeen;

  const toggle = (id: string) => {
    playSe('tap');
    setPicks((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : cur.length >= 3 ? cur : [...cur, id]));
  };
  const submit = () => {
    if (picks.length !== 3 || closed) return;
    const g = useGame.getState();
    const first = !ev.predict;
    g.patchEvent(NEWYEAR_ID, { predict: { picks, at: new Date().toISOString() } });
    if (first) g.trackAch([{ kind: 'event', add: ['event.predict'] }]);
    showToast(`予想しました！ 答え合わせは ${dateTimeLabel(predictRevealMs())} から`);
    onDone();
  };

  if (!ready) return <p className="mg-note ol-wait">出場校を集めています…</p>;
  return (
    <>
      <div className="ny-slots" aria-label="あなたの予想">
        {[0, 1, 2].map((i) => {
          const t = field.find((f) => f.id === picks[i]);
          return (
            <span key={i} className={`ny-slot ${t ? 'is-set' : ''}`}>
              <small className={`ny-place ny-place--${i + 1}`}>{i + 1}位</small>
              <b>{t ? t.name : '？'}</b>
            </span>
          );
        })}
      </div>
      <p className="mg-note ny-hint">{closed ? '予想の受付は終わりました' : '1位から順にタップ。もう一度タップで外せます。前評判は部員の上位10人の力から'}</p>
      <ul className="mg-list ny-field">
        {field.map((t, i) => {
          const at = picks.indexOf(t.id);
          return (
            <li key={t.id}>
              <button type="button" className={`mg-row mg-row--pick ${at >= 0 ? 'is-on' : ''}`} aria-pressed={at >= 0} disabled={closed} onClick={() => toggle(t.id)}>
                <span className={`mg-check ${at >= 0 ? `ny-place--${at + 1}` : ''}`} aria-hidden="true">
                  {at >= 0 ? at + 1 : ''}
                </span>
                <i className="ny-swatch" style={{ background: t.color }} aria-hidden="true" />
                <span className="mg-row__who">
                  <b>
                    <span className="mg-row__name">{t.name}</span>
                  </b>
                  <small>
                    前評判 {i + 1}位・戦力 {rankOf(t.power)}（{t.power.toFixed(1)}）{t.prev ? `・前回 ${t.prev}位` : '・予選会から'}
                  </small>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {!closed && (
        <div className="bottom-bar ol-bar">
          <Button variant="primary" disabled={picks.length !== 3} onClick={submit}>
            {picks.length === 3 ? 'この予想で決める' : `あと${3 - picks.length}校えらぶ`}
          </Button>
        </div>
      )}
    </>
  );
}

/** 答え合わせの結果（重いので1回だけ計算して取っておく） */
let answerCache: { key: string; top: string[]; times: Map<string, number> } | null = null;

function runPredictRace(): { top: string[]; times: Map<string, number> } {
  const key = `${PREDICT_SEASON}:${predictSeed()}`;
  if (answerCache?.key === key) return answerCache;
  const s = new RaceSession({ world: WORLD, choice: 'hakone', season: PREDICT_SEASON, seed: predictSeed() });
  s.prepare();
  // 観戦（team=none）と同じく、応援するチームなし
  s.setMyTeam(null);
  let v: RaceViewer | null = s.start();
  while (v) {
    v.skipToEnd();
    v = s.nextDay();
  }
  const overall = (s.ekidenResult()?.overall ?? []).filter((t) => t.rank !== null).sort((a, b) => a.rank! - b.rank!);
  answerCache = { key, top: overall.map((t) => t.teamId), times: new Map(overall.map((t) => [t.teamId, t.timeS])) };
  return answerCache;
}

/** 答え合わせ：総合の上位10校と、予想の当たり・ごほうび */
function AnswerPanel({ ev }: { ev: EventSave }) {
  const [res, setRes] = useState<{ top: string[]; times: Map<string, number> } | null>(null);
  useEffect(() => {
    // 読み込み中の表示が出てから重い計算をする
    const id = window.setTimeout(() => setRes(runPredictRace()), 60);
    return () => window.clearTimeout(id);
  }, []);
  const picks = ev.predict?.picks ?? [];
  const score = res && picks.length === 3 ? scorePrediction(picks, res.top) : null;

  // はじめて答え合わせを見たら、ごほうびを渡す（このあとは予想を変えられない）
  useEffect(() => {
    if (!res) return;
    const g = useGame.getState();
    const cur = g.save.events?.[NEWYEAR_ID] ?? {};
    if (cur.predictRewarded || !cur.predict) {
      if (!cur.predictSeen) g.patchEvent(NEWYEAR_ID, { predictSeen: true });
      return;
    }
    const sc = scorePrediction(cur.predict.picks, res.top);
    g.patchEvent(NEWYEAR_ID, { predictSeen: true, predictRewarded: true });
    if (sc.tickets > 0) g.addGachaTickets(sc.tickets);
    const add = [...(sc.win ? ['event.predictWin'] : []), ...(sc.perfect ? ['event.predictPerfect'] : [])];
    if (add.length > 0) g.trackAch([{ kind: 'event', add }]);
    playSe(sc.win ? 'win' : 'up');
  }, [res]);

  if (!res) return <p className="mg-note ol-wait">今年の{HAKONE}を走らせています…</p>;
  const top1 = res.times.get(res.top[0]) ?? 0;
  return (
    <>
      {picks.length === 3 ? (
        <section className={`my-card ny-card ny-score ${score?.win ? 'is-win' : ''}`}>
          <h2 className="my-card__title">
            あなたの予想
            <small>{score ? (score.perfect ? 'ぴったり的中！' : score.win ? '優勝校 的中！' : `3位以内に${score.inTop3}校`) : ''}</small>
          </h2>
          <PickList picks={picks} top={res.top} />
          {score && score.tickets > 0 && <b className="ny-reward">ごほうび：経歴ガチャの券 {score.tickets}枚</b>}
        </section>
      ) : (
        <p className="mg-note">今回は予想していません</p>
      )}
      <section className="my-card ny-card">
        <h2 className="my-card__title">
          総合順位
          <small>上位10校</small>
        </h2>
        <ol className="ny-result">
          {res.top.slice(0, 10).map((id, i) => {
            const u = WORLD.universities.find((x) => x.id === id);
            const t = res.times.get(id) ?? 0;
            return (
              <li key={id} className={picks.includes(id) ? 'is-picked' : ''}>
                <span className={`ny-rankno ${i < 3 ? `ny-rankno--${i + 1}` : ''}`}>{i + 1}</span>
                <i className="ny-swatch" style={{ background: u?.color }} aria-hidden="true" />
                <b>{u?.name ?? id}</b>
                <span className="ny-result__time">
                  {formatTime(t)}
                  <small>{i === 0 ? '' : `+${formatTime(t - top1)}`}</small>
                </span>
              </li>
            );
          })}
        </ol>
        <Button variant="primary" onClick={() => navigate('watch', { race: 'hakone', season: PREDICT_SEASON, seed: predictSeed(), team: 'none' })}>
          このレースを観る
        </Button>
      </section>
    </>
  );
}
