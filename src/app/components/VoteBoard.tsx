/**
 * みんなの予想（spec 6-24・ui-design 5-37）：H根駅伝の順位予想を、全員ぶん大学ごとに数えて棒で見せる。
 * 名前や一人ひとりの予想は出さない。自分の予想がまだサーバーに無ければ、開いたときに送る。
 */
import { useEffect, useState } from 'react';
import { isFullPrediction, NEWYEAR_ID, voteOpen, voteRows, type VoteTally } from '../../core/events/newyear';
import type { EventSave } from '../../core/save/save';
import { PREDICT_FIELD } from '../../data';
import { nowMs } from '../lib/clock';
import { useGame } from '../store/gameStore';
import { ensureIdentity, onlineApi } from '../store/onlineStore';
import { Button } from './Button';

const SHORT = 5;

/** 自分の予想を（まだなら）送ってから、みんなの数をもらう */
async function loadTally(ev: EventSave): Promise<VoteTally | null> {
  const picks = ev.predict?.picks.slice(0, 3) ?? [];
  const key = picks.join();
  if (picks.length === 3 && ev.predictSent !== key && voteOpen(nowMs())) {
    const o = ensureIdentity();
    const r = await onlineApi.vote({ pid: o.pid, secret: o.secret }, PREDICT_FIELD.eventId, picks);
    if (r.ok) {
      useGame.getState().patchEvent(NEWYEAR_ID, { predictSent: key });
      return r.data;
    }
  }
  const r = await onlineApi.votes(PREDICT_FIELD.eventId);
  return r.ok ? r.data : null;
}

/** champion：実際の優勝校（答え合わせのあと）。当てた人の割合を出す */
export function VoteBoard({ ev, champion }: { ev: EventSave; champion?: string }) {
  const [tally, setTally] = useState<VoteTally | null>(null);
  const [state, setState] = useState<'loading' | 'error' | 'ok'>('loading');
  const [kind, setKind] = useState<'win' | 'top3'>('win');
  const [all, setAll] = useState(false);
  const [tries, setTries] = useState(0);
  const picksKey = ev.predict?.picks.slice(0, 3).join() ?? '';

  useEffect(() => {
    let alive = true;
    setState('loading');
    void loadTally(useGame.getState().save.events?.[NEWYEAR_ID] ?? {}).then((t) => {
      if (!alive) return;
      setTally(t);
      setState(t ? 'ok' : 'error');
    });
    return () => {
      alive = false;
    };
  }, [picksKey, tries]);

  const rows = tally ? voteRows(tally, PREDICT_FIELD, kind) : [];
  const mine = ev.predict?.picks.slice(0, kind === 'win' ? 1 : 3) ?? [];
  // 自分が選んだ大学が上位に入っていなくても見えるように、下に足す
  const shown = all ? rows : rows.filter((r, i) => (i < SHORT && r.count > 0) || mine.includes(r.id));
  const max = Math.max(1, ...rows.map((r) => r.percent));
  const hit = champion && tally && tally.total > 0 ? Math.round(((tally.place[0][champion] ?? 0) / tally.total) * 100) : null;

  return (
    <section className="my-card ny-card">
      <h2 className="my-card__title">
        みんなの予想
        <small>{tally ? `${tally.total.toLocaleString()}人` : ''}</small>
      </h2>
      {state === 'loading' && !tally ? (
        <p className="ny-text">集計を読み込んでいます…</p>
      ) : state === 'error' ? (
        <>
          <p className="ny-text">集計を読み込めませんでした</p>
          <Button onClick={() => setTries((n) => n + 1)}>もう一度</Button>
        </>
      ) : tally && tally.total === 0 ? (
        <p className="ny-text">まだ予想がありません。いちばんのりで予想しよう！</p>
      ) : (
        <>
          {hit !== null && (
            <p className="ny-text">
              優勝校を当てた人は <b>{hit}%</b>
            </p>
          )}
          <div className="ny-votetabs" role="group" aria-label="集計の種類">
            <button type="button" aria-pressed={kind === 'win'} onClick={() => setKind('win')}>
              優勝予想
            </button>
            <button type="button" aria-pressed={kind === 'top3'} onClick={() => setKind('top3')}>
              3位以内
            </button>
          </div>
          <ol className="ny-votes">
            {shown.map((r) => {
              const t = PREDICT_FIELD.teams.find((x) => x.id === r.id)!;
              return (
                <li key={r.id} className={mine.includes(r.id) ? 'is-mine' : ''}>
                  <span className="ny-votes__name">
                    <b>{t.name}</b>
                    {mine.includes(r.id) && <small>あなた</small>}
                  </span>
                  <span className="ny-votes__num num">
                    <b>{r.percent}%</b>
                    <small>{r.count.toLocaleString()}人</small>
                  </span>
                  <span className="ny-votes__bar" aria-hidden="true">
                    <i style={{ width: `${(r.percent / max) * 100}%`, background: t.color }} />
                  </span>
                </li>
              );
            })}
          </ol>
          <button type="button" className="ny-progress__btn ny-votes__more" onClick={() => setAll(!all)}>
            {all ? '上位だけにする' : `${PREDICT_FIELD.teams.length}校ぜんぶ見る`}
          </button>
        </>
      )}
      <small className="my-note">
        {isFullPrediction(ev.predict?.picks ?? [], PREDICT_FIELD) ? '1〜3位の予想だけを数えています。' : ''}
        予想は名前を出さずに、人数だけを数えます
      </small>
    </section>
  );
}
