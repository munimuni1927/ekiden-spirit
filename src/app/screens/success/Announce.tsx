/** 部内選考・メンバー発表（docs/ui-design.md 5-7）。中継パネルの暗い地で 1 行ずつ発表する */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { RaceSession } from '../../../core/race/session';
import { formatTime } from '../../../core/runner/performance';
import type { SuccessGame, TeamRaceInfo } from '../../../core/success/game';
import { Button } from '../../components/Button';
import { Modal } from '../../components/Modal';
import { IntlMark, RunnerFacts } from '../../components/Parts';
import { UNIVERSITY_MAP } from '../../../data';
import { FaceBox } from '../../components/success/Widgets';
import { TextWindow } from '../../components/success/TextWindow';
import { animOff, cssMs, useReducedMotion } from '../../lib/motion';
import { partsFromSeed } from '../../lib/face';
import { useReady } from '../../lib/ready';
import { playerParts, speakerOf, uniformOf } from '../../lib/successUi';
import { useGame } from '../../store/gameStore';

interface Row {
  label: string;
  sub?: string;
  runnerId: string | null;
  name: string;
  grade: number | null;
  isPlayer: boolean;
  /** 下剋上・大抜擢 */
  tag?: 'gekokujo' | 'bakuteki';
  /** 自己ベストを見る距離（km） */
  km?: number;
}

const TAG_LABEL = { gekokujo: '下剋上', bakuteki: '大抜擢' } as const;

/** 発表ボードの行を作る：駅伝は区間ごと、予選会は 1 人ずつ、選考会は組ごと */
function boardRows(game: SuccessGame, session: RaceSession, info: TeamRaceInfo): { rows: Row[]; reserves: string[]; upsets: { name: string; label: string }[] } {
  const sel = info.selection;
  const me = game.state.player.id;
  const gradeOf = (id: string) => sel.find((r) => r.runnerId === id)?.grade ?? session.runner(id)?.grade ?? null;
  const nameOf = (id: string) => sel.find((r) => r.runnerId === id)?.name ?? session.runnerName(id);
  const tagOf = (id: string | null) => {
    const t = sel.find((r) => r.runnerId === id)?.tag;
    return t === 'gekokujo' || t === 'bakuteki' ? t : undefined;
  };
  const selUpsets = sel.filter((r) => r.tag && !r.isPlayer).map((r) => ({ name: `${r.name}（${r.grade}年）`, label: r.tag === 'out' ? '外れた' : TAG_LABEL[r.tag as 'gekokujo' | 'bakuteki'] }));
  if (info.notEntered && info.participation === 'none') return { rows: [], reserves: [], upsets: [] };
  if (info.world) {
    // 世界大会：日本代表（自分のほかは架空の代表。学年は出さない）
    const rows = sel.map((r, i) => ({ label: `${i + 1}`, runnerId: r.runnerId, name: r.name, grade: r.isPlayer ? r.grade : null, isPlayer: r.isPlayer }));
    return { rows, reserves: [], upsets: [] };
  }
  if (session.ekidenData && session.myOrder().length > 0) {
    // 駅伝の区間：選考レースで区間に入った（下剋上）・大抜擢
    const oc = info.orderChanges;
    const orderTag = (id: string): Row['tag'] => (oc?.bakuteki === id ? 'bakuteki' : oc?.in.includes(id) ? 'gekokujo' : undefined);
    const who = (id: string) => `${nameOf(id)}（${gradeOf(id) ?? '-'}年）`;
    const upsets = oc
      ? [
          ...oc.in.filter((id) => id !== me).map((id) => ({ name: who(id), label: '区間入り' })),
          ...(oc.bakuteki && oc.bakuteki !== me ? [{ name: who(oc.bakuteki), label: '大抜擢' }] : []),
          ...oc.out.filter((id) => id !== me).map((id) => ({ name: who(id), label: '区間から外れた' })),
        ]
      : [];
    const courses = session.courses();
    const order = session.myOrder();
    const rows: Row[] = order.map((id, i) => ({
      label: courses[i]?.label ?? `${i + 1}区`,
      sub: courses[i] ? `${Math.round(courses[i].distanceM / 100) / 10}km` : undefined,
      km: courses[i] ? courses[i].distanceM / 1000 : undefined,
      runnerId: id,
      name: nameOf(id),
      grade: gradeOf(id),
      isPlayer: id === me,
      tag: orderTag(id),
    }));
    return { rows, reserves: session.myReserves().map((r) => (r.id === me ? `${r.name}（あなた）` : r.name)), upsets };
  }
  const chosen = sel.filter((r) => r.selected);
  if (info.choice === 'zennihon-kanto-selection') {
    const rows = chosen.map((r, i) => ({ label: `${Math.floor(i / 2) + 1}組`, runnerId: r.runnerId, name: r.name, grade: r.grade, isPlayer: r.isPlayer, tag: tagOf(r.runnerId) }));
    return { rows, reserves: sel.filter((r) => !r.selected).map((r) => r.name), upsets: selUpsets };
  }
  const rows = chosen.map((r, i) => ({ label: `${i + 1}`, runnerId: r.runnerId, name: r.name, grade: r.grade, isPlayer: r.isPlayer, tag: tagOf(r.runnerId) }));
  return { rows, reserves: sel.filter((r) => !r.selected).map((r) => r.name), upsets: selUpsets };
}

export function Announce({
  game,
  session,
  info,
  onGo,
  onSpectate,
  onTrain,
}: {
  game: SuccessGame;
  session: RaceSession;
  info: TeamRaceInfo;
  /** 出走する（大会前の確認へ） */
  onGo(): void;
  onSpectate(): void;
  onTrain(): void;
}) {
  const { rows, reserves, upsets } = useMemo(() => boardRows(game, session, info), [game, session, info]);
  const runnerOf = (id: string | null) => (id ? session.runner(id) : undefined);
  // 予選会・選考会・世界大会は1人あたりの距離（自己ベストの種目を決める）
  const defaultKm = info.choice === 'zennihon-kanto-selection' || info.choice === 'world-champs' ? 10 : 21.0975;
  const reduced = useReducedMotion();
  const fastFx = useGame((s) => s.ui.fastFx);
  const instant = animOff() || reduced;
  const out = info.participation === 'none' && info.notEntered ? info.notEntered : null;
  const [phase, setPhase] = useState<'intro' | 'reveal' | 'outro'>(instant || out ? 'outro' : 'intro');
  const [shown, setShown] = useState(instant ? rows.length : 0);
  const [drum, setDrum] = useState(0);
  const [stamped, setStamped] = useState(instant);
  const [shake, setShake] = useState(false);
  const [review, setReview] = useState(false);
  const timers = useRef<number[]>([]);
  const coach = speakerOf(game, 'coach');
  const chosen = info.participation === 'team' || info.participation === 'select';
  const myRow = rows.find((r) => r.isPlayer) ?? null;
  const gameName = info.name;
  useReady(true);

  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  };
  useEffect(() => () => timers.current.forEach(window.clearTimeout), []);

  // 1 行ずつ出す。自分の行の直前は「ため」（点が 3 つ順に点く）→ 判子
  useEffect(() => {
    if (phase !== 'reveal') return;
    if (shown >= rows.length) {
      later(() => setPhase('outro'), cssMs('--dur-reveal'));
      return;
    }
    const next = rows[shown];
    if (next.isPlayer && !stamped) {
      const wait = fastFx ? 0 : cssMs('--dur-drumroll');
      if (wait > 0) {
        for (let i = 1; i <= 3; i++) later(() => setDrum(i), (wait / 3) * i - wait / 3);
      }
      later(() => {
        setDrum(0);
        setShown(shown + 1);
        setStamped(true);
        setShake(true);
        later(() => setShake(false), 220);
      }, wait);
      return;
    }
    later(() => setShown(shown + 1), cssMs('--dur-reveal'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, shown]);

  const showAll = () => {
    timers.current.forEach(window.clearTimeout);
    setDrum(0);
    setShown(rows.length);
    setStamped(true);
    setPhase('outro');
  };

  const first = game.state.player.name.split(' ')[0];
  const myTag = info.selection.find((r) => r.isPlayer)?.tag;
  const oc = info.orderChanges;
  const me = game.state.player.id;
  const outroText = info.world && !out
    ? game.state.player.international
      ? `${first}、母国の代表だ。大学で積んだ練習を、世界に見せてこい。`
      : `${first}、日の丸を背負って走ってこい。相手は世界だ。`
    : out
    ? out.seeded
      ? 'うちはシード校だ。本番に向けて、しっかり力をためておけ。'
      : '悔しいが、これが今の力だ。この悔しさを次にぶつけろ。'
    : info.reserve
      ? oc?.out.includes(me)
        ? `${first}、選考レースの走りを見て、区間からは外した。今回は補欠だ。悔しさを次にぶつけろ。`
        : `${first}、登録メンバーには入れたが、今回は補欠だ。次は区間を任せられる力をつけろ。`
    : chosen && oc?.bakuteki === me
      ? `${first}、区間に大抜擢だ。タイムだけなら補欠だった。お前の伸びしろに賭ける。`
    : chosen && oc?.in.includes(me)
      ? `選考レースの走りで区間を勝ち取ったな、${first}。結果で応えろ。`
    : chosen && myTag === 'bakuteki'
      ? `${first}、大抜擢だ。タイムだけなら外れていた。お前の伸びしろに賭ける。`
      : chosen && myTag === 'gekokujo'
        ? `選考レースで先輩を食ったな、${first}。下剋上だ。結果で応えろ。`
        : !chosen && myTag === 'out'
          ? `${first}、選考レースで抜かれたな。今回は外す。この悔しさを忘れるな。`
          : chosen
    ? myRow
      ? /[区組]$/.test(myRow.label)
        ? `${myRow.label}は、${first}。お前に任せる。`
        : `${gameName}は、${first}。お前も走れ。`
      : 'メンバーに入った。しっかり準備しろ。'
    : '今回はメンバーから外れてもらう。次を目指して力をつけろ。';

  return (
    <div className={`announce ${shake ? 'is-shake' : ''}`}>
      <header className="announce__head">
        <b>{gameName}</b>
        <span>{out ? (out.seeded ? 'シード校' : '出場ならず') : info.reserve && phase === 'outro' ? '補欠' : info.world ? `${UNIVERSITY_MAP.get(info.myTeamId)?.name ?? '日本'}代表` : 'メンバー発表'}</span>
        {phase === 'reveal' && shown >= 1 && (
          <Button className="btn--small announce__all" onClick={showAll}>
            すべて表示
          </Button>
        )}
      </header>

      {out && (
        <div className={`announce__notin ${out.seeded ? 'is-seeded' : ''}`}>
          <b>{out.seeded ? '今回は走りません' : '出場できません'}</b>
          <p>{out.reason}</p>
          <small>応援に行って観戦するか、練習して次に備えよう</small>
        </div>
      )}
      {info.participation === 'select' && info.notEntered && phase !== 'intro' && (
        <p className="announce__select">大学は出場できなかったが、連合チームのメンバーに選ばれた</p>
      )}
      {!out && (
      <ol className={`board ${rows.length > 6 ? 'board--many' : ''}`} aria-label="メンバー表">
        {rows.length === 0 && <li className="board__none">出場校の発表待ち…</li>}
        {rows.map((r, i) => {
          const open = i < shown;
          const waiting = i === shown && drum > 0 && r.isPlayer;
          return (
            <li key={`${r.label}${i}`} className={`board__row ${open ? 'is-open' : ''} ${open && r.isPlayer ? 'is-me' : ''}`}>
              <span className="board__sect">
                <b>{r.label}</b>
                {r.sub && <small>{r.sub}</small>}
              </span>
              <span className="board__who">
                {open ? (
                  <>
                    <FaceBox
                      parts={r.isPlayer ? playerParts(game) : partsFromSeed(r.runnerId ?? r.name)}
                      uniform={uniformOf(game)}
                      size="sm"
                      tone={r.isPlayer ? 'me' : 'other'}
                    />
                    <b>{r.name}</b>
                    <IntlMark on={runnerOf(r.runnerId)?.international} />
                    {r.grade && <small>{r.grade}年</small>}
                    {r.isPlayer && <span className="my-chip">MY</span>}
                    {runnerOf(r.runnerId) && <RunnerFacts compact className="board__facts" runner={runnerOf(r.runnerId)!} focusKm={r.km ?? defaultKm} />}
                    {r.tag && <span className={`upset-chip upset-chip--${r.tag}`}>{TAG_LABEL[r.tag]}</span>}
                  </>
                ) : (
                  <span className="board__q">
                    ？？？
                    {waiting && (
                      <span className="board__drum" aria-hidden="true">
                        {[1, 2, 3].map((n) => (
                          <i key={n} className={n <= drum ? 'is-on' : ''} />
                        ))}
                      </span>
                    )}
                  </span>
                )}
              </span>
              {open && r.isPlayer && stamped && (
                <span className="stamp stamp--sect" aria-hidden="true">
                  {r.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
      )}

      {phase === 'outro' && !out && upsets.length > 0 && (
        <p className="announce__upsets">
          <b>選考レースで入れかわり</b>
          {upsets.slice(0, 4).map((r) => (
            <span key={r.label + r.name}>
              {r.label}：{r.name}
            </span>
          ))}
          {upsets.length > 4 && <span>ほか{upsets.length - 4}人</span>}
        </p>
      )}

      {phase === 'outro' && !out && reserves.length > 0 && (
        <p className="announce__reserve">
          <b>{session.ekidenData ? '補欠' : '補欠・メンバー外'}</b>
          {reserves.slice(0, 8).join('、')}
          {reserves.length > 8 ? ` ほか${reserves.length - 8}人` : ''}
        </p>
      )}

      {phase === 'outro' && info.reserve && (
        <div className="announce__res">
          <b>登録メンバー入り ・ 今回は補欠</b>
          <small>区間は走りません。応援に行ってチームを支えるか、練習して次に備えよう</small>
        </div>
      )}
      {phase === 'outro' && !chosen && !out && !info.reserve && (
        <div className="announce__out">
          <b>今回はメンバー外</b>
          <small>いまは力をつけるときです。次の機会に向けて練習しよう</small>
        </div>
      )}

      <div className="announce__foot">
        {phase === 'intro' && coach && (
          <TextWindow speaker={coach} text={`${gameName}のメンバーを発表する。タイムだけでなく、選考レースの走りも見て決めた。名前を呼ばれたら、前に出ろ。`} onNext={() => setPhase('reveal')} label="監督の前置き" />
        )}
        {phase === 'reveal' && <div className="announce__wait">発表中…</div>}
        {phase === 'outro' && (
          <>
            {coach && <TextWindow speaker={coach} text={outroText} label="監督のひとこと" />}
            {!out && (
              <button type="button" className="announce__review" onClick={() => setReview(true)}>
                選考のふり返り
              </button>
            )}
            {chosen ? (
              <Button variant="primary" onClick={onGo}>
                よし、いくぞ！
              </Button>
            ) : (
              <div className="announce__btns">
                <Button onClick={onSpectate}>応援に行く（観戦）</Button>
                <Button variant="primary" onClick={onTrain}>
                  練習する
                </Button>
              </div>
            )}
          </>
        )}
      </div>

      <Modal open={review} onClose={() => setReview(false)} title="選考のふり返り">
        <ReviewTable game={game} info={info} />
      </Modal>
    </div>
  );
}

function ReviewTable({ game, info }: { game: SuccessGame; info: TeamRaceInfo }) {
  const me = info.selection.find((r) => r.isPlayer);
  const border = info.selection[info.slots - 1];
  return (
    <div className="review">
      {me && (
        <p className="review__sum">
          あなたの順位 <b>{me.rank}位</b>（定員 {info.slots}人）
          {!me.selected && border && <span>　定員との差 {Math.max(0, me.scoreS - border.scoreS)}秒</span>}
          {me.injured && <span>　怪我のため選考外</span>}
          {me.intlOver && <span>　留学生の人数の上限で外れました</span>}
        </p>
      )}
      <table className="review__table">
        <thead>
          <tr>
            <th>順</th>
            <th>名前</th>
            <th>評価タイム</th>
          </tr>
        </thead>
        <tbody>
          {info.selection.slice(0, 20).map((r) => (
            <tr key={r.runnerId} className={`${r.isPlayer ? 'is-me' : ''} ${r.selected ? 'is-in' : ''}`}>
              <td>{r.rank}</td>
              <td>
                {r.name}
                <IntlMark on={r.international} /> <small>{r.grade}年</small> {r.selected ? '◎' : r.injured ? '怪我' : r.intlOver ? '枠外' : ''}
                {r.tag && <small className="review__tag">{r.tag === 'out' ? '外れた' : TAG_LABEL[r.tag]}</small>}
              </td>
              <td className="num">{formatTime(r.scoreS)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted">評価は「その距離の走力」を、持ちタイムと監督の評価（いま {Math.round(game.state.coachEval)}）で少し補正した予想タイムに、選考レース（調子で上下）の結果を入れたものです。監督が下級生を大抜擢することもあります</p>
    </div>
  );
}
