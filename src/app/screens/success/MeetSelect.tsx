/** 記録会の選択と結果（docs/ui-design.md 5-5） */
import { useMemo, useState } from 'react';
import { formatTime } from '../../../core/runner/performance';
import type { Change, SuccessGame } from '../../../core/success/game';
import { EVENT_LABELS, type MeetOption, type MeetRunResult } from '../../../core/success/meet';
import { formatTurnDate } from '../../../core/success/calendar';
import { Button } from '../../components/Button';
import { WeatherIcon } from '../../components/Icons';
import { Modal } from '../../components/Modal';
import { CondMeter, StaminaGauge } from '../../components/success/Gauges';
import { SxHeader } from '../../components/success/Rows';
import { AdBox, ChangeChips, PopNumbers } from '../../components/success/Widgets';
import { IconWarn } from '../../components/icons/success';
import { useReady } from '../../lib/ready';
import { meetShareRequest } from '../../share/build';
import { ShareRow } from '../../share/ShareRow';
import { useGame, showToast } from '../../store/gameStore';

const MARKS = [
  { min: 2, mark: '◎', cls: 'great', label: '相性 とても良い' },
  { min: 1, mark: '○', cls: 'good', label: '相性 良い' },
  { min: -1, mark: '△', cls: 'soso', label: '相性 ふつう' },
  { min: -99, mark: '×', cls: 'bad', label: '相性 悪い' },
];
function markOf(score: number) {
  return MARKS.find((m) => score >= m.min)!;
}

function Heat({ level }: { level: number }) {
  return (
    <span className="heat" role="img" aria-label={`レベル ${level}`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <i key={n} className={n <= level ? 'is-on' : ''} />
      ))}
    </span>
  );
}

export function MeetSelect({ game, onBack, afterAction }: { game: SuccessGame; onBack(): void; afterAction(): void }) {
  const commit = useGame((s) => s.commit);
  // 出られるものを先に並べる（スマホでスクロールしなくても選べるように）
  const options = useMemo(() => [...game.meetOptions()].sort((a, b) => Number(b.canEnter) - Number(a.canEnter)), [game]);
  const [pick, setPick] = useState<MeetOption | null>(null);
  const [res, setRes] = useState<{ result: MeetRunResult; changes: Change[] } | null>(null);
  useReady(true);
  const st = game.state;
  const d = game.date;

  const enter = () => {
    if (!pick) return;
    const r = game.enterMeet(pick.key);
    commit();
    setPick(null);
    setRes(r);
  };

  if (res) return <MeetResult game={game} res={res} afterAction={afterAction} />;

  return (
    <div className="sx-screen meetsel">
      <SxHeader title="記録会を選ぶ" onBack={onBack} right={<span className="chip">{formatTurnDate(d).replace(/^\d年目 /, '')}</span>} />
      <div className="meetsel__state">
        <StaminaGauge value={st.stamina} />
        <CondMeter cond={st.player.condition} />
      </div>
      <ul className="meetsel__list">
        {options.length === 0 && <li className="empty-note">いま出られる記録会はありません</li>}
        {options.map((o) => {
          const m = markOf(o.compat.score);
          const w = o.forecast;
          return (
            <li key={o.key}>
              <button type="button" className={`meetcard ${o.canEnter ? '' : 'is-blocked'}`} disabled={!o.canEnter} onClick={() => setPick(o)} aria-label={`${o.name} ${EVENT_LABELS[o.event]}`}>
                <span className="meetcard__main">
                  <span className="meetcard__title">
                    <b>{o.name}</b>
                    <small>
                      {EVENT_LABELS[o.event]} {o.surface === 'track' ? 'トラック' : 'ロード'}
                    </small>
                  </span>
                  <span className="meetcard__wx">
                    <em className="tag-forecast">予報</em>
                    <WeatherIcon sky={w.sky} size={18} />
                    {Math.round(w.tempC)}℃ 湿{Math.round(w.humidity)}% 風{Math.round(w.windMs)}m {o.isNight ? '夜' : '昼'}
                  </span>
                  <span className="meetcard__lv">
                    レベル <Heat level={Math.max(1, 5 - o.heatIndex)} />
                    <span className="meetcard__std">
                      {o.heatLabel} 基準 {formatTime(o.targetTimeS)}
                      {o.canEnter ? ' ✓' : ''}
                    </span>
                  </span>
                  {o.blockedReason && <span className="meetcard__blocked">{o.blockedReason}</span>}
                  {o.mates.length > 0 && (
                    <span className="meetcard__mates">
                      同じ組：{o.mates.map((m) => `${m.name.split(' ')[0]}（${m.grade}年）`).join('・')}
                      <small>　一緒に走ると記録が出やすい</small>
                    </span>
                  )}
                  <span className="meetcard__reasons">
                    {o.compat.reasons.slice(0, 3).map((r, i) => (
                      <span key={i} className={`reason ${r.good ? 'reason--good' : 'reason--bad'}`}>
                        {r.good ? '＋' : '−'} {r.text}
                      </span>
                    ))}
                  </span>
                </span>
                <span className={`meetcard__mark meetcard__mark--${m.cls}`} aria-label={m.label}>
                  <b>{m.mark}</b>
                  <small>相性</small>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="bottom-bar">
        <Button onClick={onBack}>今週は練習する</Button>
      </div>

      <Modal
        open={pick !== null}
        onClose={() => setPick(null)}
        title={pick ? `${pick.name} ${EVENT_LABELS[pick.event]}` : ''}
        actions={
          <>
            <Button variant="primary" onClick={enter}>
              出場する！
            </Button>
            <Button variant="ghost" onClick={() => setPick(null)}>
              やめる
            </Button>
          </>
        }
      >
        {pick && (
          <div className="meetconfirm">
            <p>
              <WeatherIcon sky={pick.forecast.sky} size={18} /> 予報 {Math.round(pick.forecast.tempC)}℃ ／ 湿度{Math.round(pick.forecast.humidity)}% ／ 風{Math.round(pick.forecast.windMs)}
              m（当日少し変わります）
            </p>
            <p>
              相性 <b className={`mark mark--${markOf(pick.compat.score).cls}`}>{markOf(pick.compat.score).mark}</b>
            </p>
            {st.stamina < 50 && (
              <p className="warn-line">
                <IconWarn level="mid" size={18} /> 疲れが残っています。調子が下がるかもしれません
              </p>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

function MeetResult({ game, res, afterAction }: { game: SuccessGame; res: { result: MeetRunResult; changes: Change[]; marks?: string[] }; afterAction(): void }) {
  const commit = useGame((s) => s.commit);
  const { result: r } = res;
  const [extra, setExtra] = useState<Change[]>([]);
  useReady(true);
  const n = r.rows.length;
  const newRecords = (res.marks ?? []).filter((m) => m.endsWith('新'));
  // 届いていない記録のうち、いちばん近いもの
  const nextRecord = game
    .recordsFor(r.option.event)
    .filter((x) => x.timeS < r.player.timeS)
    .sort((a, b) => b.timeS - a.timeS)[0];
  const top = r.rows.slice(0, 5);
  const showRows = top.some((x) => x.runnerId === r.player.runnerId) ? top : [...top, r.player];
  return (
    <div className="sx-screen meetres">
      <SxHeader title="記録会の結果" />
      <div className="meetres__main">
        <div className="meetres__place">
          <b>{r.player.place}</b>
          <small>着 / {n}人</small>
        </div>
        <div className="meetres__time">
          <b className="num">{formatTime(r.player.timeS, true)}</b>
          <small>
            {r.option.name} {EVENT_LABELS[r.option.event]} {r.option.heatLabel}
          </small>
          {r.newPb && (
            <span className="stamp stamp--pb" aria-label="自己ベスト更新">
              PB
            </span>
          )}
        </div>
      </div>
      {newRecords.length > 0 ? (
        <p className="meetres__record is-new" role="status">
          {newRecords.join('・')}！
        </p>
      ) : (
        nextRecord && (
          <p className="meetres__record">
            {nextRecord.def.label}（{formatTime(nextRecord.timeS, true)}）まで あと {(r.player.timeS - nextRecord.timeS).toFixed(1)}秒
          </p>
        )
      )}
      <PopNumbers changes={[...res.changes, ...extra]} className="meetres__pops" />
      <ol className="meetres__rows">
        {showRows.map((x) => (
          <li key={x.runnerId} className={x.runnerId === r.player.runnerId ? 'is-me' : ''}>
            <span className="meetres__rank">{x.place}</span>
            <span className="meetres__name">{x.runnerId === r.player.runnerId ? `${x.name}（あなた）` : '他の選手'}</span>
            <span className="num">{formatTime(x.timeS, true)}</span>
          </li>
        ))}
      </ol>
      <ChangeChips changes={[...res.changes, ...extra]} />
      <ShareRow make={() => meetShareRequest(r, res.marks ?? [], game.state.player.universityId, `育成モード ${game.date.year}年目`)} />
      <AdBox
        placement="meet_bonus"
        ctx={{ inRace: false, inEvent: false }}
        onReward={() => {
          const ch = game.grantAdReward('meet_bonus');
          commit();
          setExtra(ch);
          showToast('ごほうびの経験点をもらった！');
        }}
      />
      <div className="meetres__next">
        <Button variant="primary" onClick={afterAction}>
          育成にもどる
        </Button>
      </div>
    </div>
  );
}
