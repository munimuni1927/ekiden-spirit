/** 観戦画面の部品：テロップ・実況ティッカー・指示の帯・操作バー・実況の一覧 */
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { BALANCE } from '../../../core/balance';
import type { LiveStanding, RaceViewer } from '../../../core/race/viewer';
import { SKY_LABELS } from '../../../core/course/weather';
import { formatTime } from '../../../core/runner/performance';
import type { ControlState, Directive, RunnerCommand } from '../../../core/types/race';
import { Button, IconButton } from '../../components/Button';
import { IconPause, IconPlay, IconSkip, WeatherIcon, WindArrow } from '../../components/Icons';
import { Tabs } from '../../components/Tabs';
import { UniPill } from '../../components/Parts';
import { clockText } from '../../lib/format';
import type { TeamInfo } from '../../lib/teams';
import { COMMAND_LABEL, DIRECTIVE_LABEL, SPEED_LABEL, type FeedItem, type FeedKind, type Speed } from './useRaceRunner';

// ------------------------------------------------------------------ テロップ

export function Telop({ viewer, t }: { viewer: RaceViewer | null; t: number }) {
  const w = viewer?.weather;
  return (
    <div className="telop">
      <div className="telop__name">
        <span className="telop__title">
          {(() => {
            const m = /^(第d+回)s*(.*)$/.exec(viewer?.title ?? '');
            return m ? (
              <>
                <small>{m[1]}</small>
                {m[2]}
              </>
            ) : (
              (viewer?.title ?? '読み込み中')
            );
          })()}
        </span>
        {viewer?.dayLabel && <span className="chip chip--day">{viewer.dayLabel}</span>}
      </div>
      <div className="telop__clock" role="timer" aria-label={`経過時間 ${clockText(t)}`}>
        {clockText(t)}
      </div>
      <div className="telop__weather" aria-label={w ? `天気 ${SKY_LABELS[w.sky]}、気温${Math.round(w.tempC)}度、風速${Math.round(w.windMs)}メートル` : undefined}>
        {w && (
          <>
            <WeatherIcon sky={w.sky} />
            <span>{Math.round(w.tempC)}℃</span>
            <WindArrow fromDeg={w.windFromDeg} />
            <span>{Math.round(w.windMs)}m</span>
          </>
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ 実況

const FEED_LABEL: Record<FeedKind, string> = { normal: '', record: '区間新', top: '首位', brake: 'ブレーキ', my: 'MY', directive: '指示' };

function FeedChip({ kind }: { kind: FeedKind }) {
  return FEED_LABEL[kind] ? <span className={`feed-chip feed-chip--${kind}`}>{FEED_LABEL[kind]}</span> : null;
}

/** 最新1件だけの実況（タップで実況タブへ） */
export function Ticker({ item, onOpen }: { item: FeedItem | undefined; onOpen(): void }) {
  return (
    <button type="button" className={`ticker ticker--${item?.kind ?? 'normal'}`} onClick={onOpen} aria-label="実況を開く">
      <span className="ticker__play" aria-hidden="true">
        ▶
      </span>
      <span key={item?.id ?? 0} className="ticker__text">
        {item ? (
          <>
            <FeedChip kind={item.kind} />
            {item.text}
          </>
        ) : (
          'スタートをお待ちください'
        )}
      </span>
    </button>
  );
}

/** 実況の一覧（新しいものが上） */
export function FeedList({ feed, speed, srText }: { feed: FeedItem[]; speed: Speed; srText: string }) {
  return (
    <>
      <ol className="feed" aria-label="実況" aria-live={speed === 1 ? 'polite' : 'off'}>
        {feed.length === 0 && <li className="feed__empty">実況はスタートしてから流れます</li>}
        {feed.map((f) => (
          <li key={f.id} className={`feed__item feed__item--${f.kind}`}>
            <span className="feed__time">{formatTime(f.t)}</span>
            <span className="feed__text">
              <FeedChip kind={f.kind} />
              {f.text}
            </span>
          </li>
        ))}
      </ol>
      {/* 4x・16x は読み上げが追いつかないので、強調の種類だけを別の領域に流す */}
      <div className="visually-hidden" aria-live="polite">
        {speed > 1 ? srText : ''}
      </div>
    </>
  );
}

// ------------------------------------------------------------------ 監督の指示

const DIRECTIVES: Directive[] = ['push', 'hold', 'chase'];

export function DirectiveBand({
  team,
  row,
  rank,
  playing,
  flash,
  onDirective,
  face,
}: {
  face?: ReactNode;
  team: TeamInfo;
  row: LiveStanding | null;
  rank: number | null;
  playing: boolean;
  flash: Directive | null;
  onDirective(k: Directive): void;
}) {
  const total = row?.directivesMax ?? BALANCE.sim.directivesPerSection;
  const left = row?.directivesLeft ?? 0;
  const running = !!row && !row.finished && row.sectionNo !== null;
  const enabled = running && playing && left > 0;
  return (
    <section className="directive" aria-label="監督の指示">
      <div className="directive__head">
        {face}
        <UniPill team={team} my />
        <span className="directive__who">{running ? `${row!.sectionNo}区 ${row!.runnerName}` : row?.finished ? 'ゴール' : '待機中'}</span>
        {rank !== null && <span className="directive__rank">現在 {rank}位</span>}
        <span className="directive__left" aria-label={`残り${left}回`}>
          {left === 0 && running ? (
            <small>この区間の指示は終わり</small>
          ) : (
            <>
              <small>残り</small>
              {Array.from({ length: total }, (_, i) => (
                <i key={i} className={i < left ? 'is-left' : ''} aria-hidden="true" />
              ))}
            </>
          )}
        </span>
      </div>
      <div className="directive__btns">
        {DIRECTIVES.map((k) => (
          <button
            key={k}
            type="button"
            className={`btn btn--secondary directive__btn ${flash === k ? 'is-flash' : ''} ${row?.activeDirective === k ? 'is-active' : ''}`}
            disabled={!enabled}
            onClick={() => onDirective(k)}
          >
            {DIRECTIVE_LABEL[k]}
            {row?.activeDirective === k && <small className="directive__fx">効果中</small>}
          </button>
        ))}
      </div>
    </section>
  );
}

/** 育成モード：自分が走っているあいだ、指示の帯の代わりに出す操作パネル */
export function PlayerControlPanel({
  face,
  team,
  row,
  rank,
  st,
  playing,
  onCommand,
}: {
  face?: ReactNode;
  team: TeamInfo;
  row: LiveStanding | null;
  rank: number | null;
  st: ControlState;
  playing: boolean;
  onCommand(k: RunnerCommand): void;
}) {
  const energy = Math.round(st.energy * 100);
  const tired = st.energy < BALANCE.sim.fatigueThreshold;
  const spirit = Math.round(st.spirit);
  const gap = (m: number | null) => (m === null ? '—' : `${Math.round(m)}m`);
  const PACES: RunnerCommand[] = ['paceHold', 'paceNormal', 'pacePush'];
  const ACTS: ('attack' | 'follow' | 'spurt')[] = ['attack', 'follow', 'spurt'];
  const active = { attack: st.attacking, follow: st.following, spurt: st.spurting };
  return (
    <section className="directive pctl" aria-label="自分の走りを操作">
      <div className="directive__head">
        {face}
        <span className="pctl__pill">
          <UniPill team={team} my />
        </span>
        <span className="directive__who">{row?.sectionNo ? `${row.sectionNo}区 ` : ''}あなた</span>
        {rank !== null && <span className="directive__rank">{rank}位</span>}
        <span className="pctl__rest">
          残り {(st.remainingM / 1000).toFixed(1)}km
          <small className="pctl__gaps">
            前 {gap(st.aheadM)}
            <span className="pctl__behind"> 後 {gap(st.behindM)}</span>
          </small>
        </span>
        {st.bondBoost > 0 && <span className="pctl__bond">絆リレー</span>}
      </div>
      <div className="pctl__gauges">
        <div className={`pctl__gauge pctl__gauge--energy ${tired ? 'is-low' : ''}`} aria-label={`体力 ${energy}`}>
          <span className="pctl__glabel">体力</span>
          <span className="pctl__bar">
            <i style={{ width: `${energy}%` }} />
          </span>
          <b>{energy}</b>
        </div>
        <div className="pctl__gauge pctl__gauge--spirit" aria-label={`気力 ${spirit}`}>
          <span className="pctl__glabel">気力</span>
          <span className="pctl__bar">
            <i style={{ width: `${spirit}%` }} />
          </span>
          <b>{spirit}</b>
        </div>
      </div>
      <div className="pctl__pace" role="group" aria-label="ペース">
        {PACES.map((k, i) => (
          <button key={k} type="button" className={`pctl__pacebtn ${st.pace === i - 1 ? 'is-on' : ''}`} aria-pressed={st.pace === i - 1} disabled={!playing} onClick={() => onCommand(k)}>
            {COMMAND_LABEL[k]}
          </button>
        ))}
      </div>
      <div className="directive__btns">
        {ACTS.map((k) => (
          <button key={k} type="button" className={`btn btn--secondary directive__btn ${active[k] ? 'is-active' : ''}`} disabled={!playing || !st.can[k]} onClick={() => onCommand(k)}>
            {COMMAND_LABEL[k]}
            {active[k] ? <small className="directive__fx">効果中</small> : <small className="pctl__cost">気力{st.costs[k]}</small>}
          </button>
        ))}
      </div>
    </section>
  );
}

/** 予選会・選考会：自チームの選手の位置の帯（指示はない） */
export function MyRunnersBand({
  team,
  standings,
  myTeamId,
  rank,
  label,
  rankWord = 'チーム ',
}: {
  team: TeamInfo;
  standings: LiveStanding[];
  myTeamId: string;
  rank: number | null;
  label: string;
  /** 順位の前の言葉（個人種目は空） */
  rankWord?: string;
}) {
  const mine = standings.filter((s) => s.teamId === myTeamId);
  const ref = useRef<HTMLUListElement>(null);
  const [limit, setLimit] = useState(mine.length);
  // 入りきらない分は「+N」にまとめる（全部描いて幅を測り、はみ出す分を隠す）
  useLayoutEffect(() => {
    const ul = ref.current;
    if (!ul) return;
    const lis = Array.from(ul.querySelectorAll<HTMLElement>('li[data-chip]'));
    const cw = ul.clientWidth;
    const reserve = 44;
    let n = lis.length;
    if (lis.length > 0 && lis[lis.length - 1].offsetLeft + lis[lis.length - 1].offsetWidth > cw) {
      n = lis.filter((li) => li.offsetLeft + li.offsetWidth <= cw - reserve).length;
    }
    if (n !== limit) setLimit(n);
  });
  const hidden = Math.max(0, mine.length - limit);
  return (
    <section className="directive directive--runners" aria-label="自チームの選手">
      <div className="directive__head">
        <UniPill team={team} my />
        <span className="directive__who">{label}</span>
        {rank !== null && (
          <span className="directive__rank">
            {rankWord}
            {rank}位
          </span>
        )}
      </div>
      <ul className="runner-strip" ref={ref}>
        {mine.map((s, i) => (
          <li key={s.runnerId ?? s.runnerName} data-chip className={`${s.finished ? 'is-done' : ''} ${i >= limit ? 'is-hidden' : ''}`} aria-hidden={i >= limit ? 'true' : undefined}>
            <b>{s.rank}</b>
            <span>{s.runnerName}</span>
          </li>
        ))}
        {hidden > 0 && <li className="runner-strip__more">+{hidden}</li>}
        {mine.length === 0 && <li className="muted">スタート前</li>}
      </ul>
    </section>
  );
}

// ------------------------------------------------------------------ 操作バー

const SPEEDS = ([1, 4, 16] as const).map((s) => ({ id: String(s), label: SPEED_LABEL[s] }));

export function Controls({
  playing,
  done,
  hasNext,
  speed,
  onTogglePlay,
  onSpeed,
  onSkip,
  onNextDay,
  onResult,
  onSkipToMe,
}: {
  playing: boolean;
  done: boolean;
  hasNext: boolean;
  speed: Speed;
  onTogglePlay(): void;
  onSpeed(s: Speed): void;
  onSkip(): void;
  onNextDay(): void;
  onResult(): void;
  /** 自分の選手が走り始めるところまで進める（出せるときだけ） */
  onSkipToMe?: () => void;
}) {
  return (
    <div className="controls">
      <IconButton label={playing ? '一時停止' : '再生'} className="controls__play" onClick={onTogglePlay} disabled={done}>
        {playing ? <IconPause size={26} /> : <IconPlay size={26} />}
      </IconButton>
      <Tabs onPanel label="再生速度" options={SPEEDS.map((s) => ({ id: s.id, label: s.label }))} value={String(speed)} onChange={(id) => onSpeed(Number(id) as Speed)} />
      {/* 自分の選手がこのあと走るときは「結果へ」のかわりに「自分の番へ」（自分が走り終えたら「結果へ」にもどる） */}
      {onSkipToMe && !done ? (
        <Button variant="primary" className="controls__tome" onClick={onSkipToMe} aria-label="自分の番まで進める">
          自分の番へ <IconSkip size={16} />
        </Button>
      ) : done ? (
        <Button variant="primary" className="controls__next" onClick={hasNext ? onNextDay : onResult}>
          {hasNext ? '復路へ' : '結果へ'}
        </Button>
      ) : (
        <Button variant="ghost" className="controls__skip" onClick={onSkip} aria-label="結果へ">
          <span className="controls__skiplabel">結果へ</span> <IconSkip size={18} />
        </Button>
      )}
    </div>
  );
}
