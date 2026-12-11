/** 観戦画面の順位表（駅伝／個人／チーム）と、予選会の通過順位の速報カード */
import { Fragment, useRef, useState } from 'react';
import type { LiveStanding } from '../../../core/race/viewer';
import { formatTime } from '../../../core/runner/performance';
import { IconCheck } from '../../components/Icons';
import { ColorMark, UniPill } from '../../components/Parts';
import { useFlip } from '../../lib/flip';
import { gapText, paceText } from '../../lib/format';
import { teamWord, type TeamInfo } from '../../lib/teams';
import { DIRECTIVE_LABEL, type BoardRow, type RankChange, type SplitBoard } from './useRaceRunner';

function Delta({ c, now }: { c: RankChange | undefined; now: number }) {
  if (!c || c.delta === 0 || c.until <= now) return null;
  const up = c.delta > 0;
  return (
    <span className={`delta ${up ? 'delta--up' : 'delta--down'}`}>
      <span aria-hidden="true">{up ? '▲' : '▼'}</span>
      <span className="visually-hidden">{up ? '順位アップ' : '順位ダウン'}</span>
      {Math.abs(c.delta)}
    </span>
  );
}

/** シード・通過ラインの線とラベル */
function BorderRow({ cols, label }: { cols: number; label: string }) {
  return (
    <tr className="border-row" aria-hidden="true">
      <td colSpan={cols}>
        <div className="border-line">
          <span className="border-line__label">{label}</span>
        </div>
      </td>
    </tr>
  );
}

// ------------------------------------------------------------------ 駅伝

export function EkidenTable({
  rows,
  info,
  myTeamId,
  gradeOf,
  changes,
  relays,
  nowMs,
  borderRank,
  borderLabel,
  flipSlow,
}: {
  rows: LiveStanding[];
  info: (id: string) => TeamInfo;
  myTeamId: string | null;
  gradeOf(runnerId: string | null): number | null;
  changes: Map<string, RankChange>;
  relays: Map<string, number>;
  nowMs: number;
  borderRank: number | null;
  borderLabel: string;
  /** 16x のときは並び替えのアニメを短くする */
  flipSlow: boolean;
}) {
  const ref = useRef<HTMLTableSectionElement>(null);
  useFlip(ref, [rows.map((r) => r.teamId).join()], { duration: flipSlow ? '--dur-slow' : '--dur-base' });
  return (
    <table className="rank-table">
      <thead>
        <tr>
          <th scope="col" className="c-rank">
            順
          </th>
          <th scope="col" className="c-mark">
            <span className="visually-hidden">色</span>
          </th>
          <th scope="col" className="c-team">
            {teamWord()}
          </th>
          <th scope="col" className="c-sec">
            区間
          </th>
          <th scope="col" className="c-gap">
            差
          </th>
          <th scope="col" className="c-pace">
            /km
          </th>
        </tr>
      </thead>
      <tbody ref={ref}>
        {rows.map((s) => {
          const t = info(s.teamId);
          const my = s.teamId === myTeamId;
          const ch = changes.get(s.teamId);
          const flash = ch && ch.flashDir && ch.flashUntil > nowMs ? `flash-${ch.flashDir}` : '';
          const relayTo = relays.get(s.teamId);
          const grade = gradeOf(s.runnerId);
          return (
            <Fragment key={s.teamId}>
              <tr data-flip={my ? undefined : s.teamId} className={`rank-row ${my ? 'is-my' : ''} ${s.finished ? 'is-done' : ''} ${flash}`} aria-current={my ? 'true' : undefined}>
                <td className="c-rank">
                  <span className="rank-num">
                    {s.rank}
                    {s.finished && <IconCheck size={12} className="rank-check" />}
                  </span>
                  <Delta c={ch} now={nowMs} />
                </td>
                <td className="c-mark">
                  <ColorMark color={t.color} />
                </td>
                <td className="c-team">
                  <span className="team-name">
                    {t.name}
                    {my && <span className="my-chip">MY</span>}
                    {!s.ranked && <span className="chip chip--op">OP</span>}
                  </span>
                  <span className="runner-line">
                    {s.runnerName ? `${s.runnerName}${grade ? `（${grade}年）` : ''}` : ''}
                    {s.activeDirective && !s.finished && <span className="chip chip--fx">効果中 {DIRECTIVE_LABEL[s.activeDirective]}</span>}
                    {s.braking && !s.finished && <span className="chip chip--brake">失速</span>}
                  </span>
                </td>
                <td className="c-sec">
                  {relayTo ? <span className="relay-now">→{relayTo}区</span> : s.finished || s.sectionNo === null ? '' : `${s.sectionNo}区`}
                </td>
                <td className="c-gap">
                  {s.kuriage ? (
                    <>
                      <span className="chip chip--kuriage">繰上</span>
                      <span className="gap-small">{gapText(s.gapS, s.rank)}</span>
                    </>
                  ) : (
                    <span className={s.gapS <= 0.05 && s.rank <= 1 ? 'gap-top' : ''}>{gapText(s.gapS, s.rank)}</span>
                  )}
                </td>
                <td className="c-pace">{s.finished ? '' : paceText(s.paceSPerKm)}</td>
              </tr>
              {borderRank !== null && s.ranked && s.officialRank === borderRank && <BorderRow cols={6} label={borderLabel} />}
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}

// ------------------------------------------------------------------ 個人（予選会・選考会の先頭集団）

export function IndividualTable({
  rows,
  info,
  myTeamId,
}: {
  rows: LiveStanding[];
  info: (id: string) => TeamInfo;
  myTeamId: string | null;
}) {
  return (
    <table className="rank-table rank-table--indiv">
      <thead>
        <tr>
          <th scope="col" className="c-rank">
            順
          </th>
          <th scope="col" className="c-pill">
            {teamWord()}
          </th>
          <th scope="col" className="c-team">
            走者
          </th>
          <th scope="col" className="c-gap">
            差
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((s) => {
          const my = s.teamId === myTeamId;
          return (
            <tr key={s.runnerId ?? s.rank} className={`rank-row ${my ? 'is-my' : ''} ${s.finished ? 'is-done' : ''}`} aria-current={my ? 'true' : undefined}>
              <td className="c-rank">
                <span className="rank-num">
                  {s.rank}
                  {s.finished && <IconCheck size={12} className="rank-check" />}
                </span>
              </td>
              <td className="c-pill">
                <UniPill team={info(s.teamId)} />
              </td>
              <td className="c-team">
                <span className="team-name">{s.runnerName}</span>
              </td>
              <td className="c-gap">
                <span className={s.gapS <= 0.05 && s.rank <= 1 ? 'gap-top' : ''}>{gapText(s.gapS, s.rank)}</span>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

// ------------------------------------------------------------------ チーム順位

export function TeamBoardTable({
  rows,
  info,
  myTeamId,
  borderRank,
  borderLabel,
  empty,
}: {
  rows: BoardRow[];
  info: (id: string) => TeamInfo;
  myTeamId: string | null;
  borderRank: number;
  borderLabel: string;
  empty: string;
}) {
  const ref = useRef<HTMLTableSectionElement>(null);
  useFlip(ref, [rows.map((r) => r.teamId).join()]);
  if (rows.length === 0) return <p className="empty-note">{empty}</p>;
  return (
    <table className="rank-table rank-table--team">
      <thead>
        <tr>
          <th scope="col" className="c-rank">
            順
          </th>
          <th scope="col" className="c-mark">
            <span className="visually-hidden">色</span>
          </th>
          <th scope="col" className="c-team">
            {teamWord()}
          </th>
          <th scope="col" className="c-gap">
            合計
          </th>
          <th scope="col" className="c-delta">
            変動
          </th>
        </tr>
      </thead>
      <tbody ref={ref}>
        {rows.map((r) => {
          const t = info(r.teamId);
          const my = r.teamId === myTeamId;
          return (
            <Fragment key={r.teamId}>
              <tr data-flip={my ? undefined : r.teamId} className={`rank-row ${my ? 'is-my' : ''}`} aria-current={my ? 'true' : undefined}>
                <td className="c-rank">
                  <span className="rank-num">{r.rank}</span>
                </td>
                <td className="c-mark">
                  <ColorMark color={t.color} />
                </td>
                <td className="c-team">
                  <span className="team-name">
                    {t.name}
                    {my && <span className="my-chip">MY</span>}
                  </span>
                </td>
                <td className="c-gap">{r.totalS !== null ? formatTime(r.totalS) : '－'}</td>
                <td className="c-delta">
                  {r.delta ? (
                    <span className={`delta ${r.delta > 0 ? 'delta--up' : 'delta--down'}`}>
                      <span aria-hidden="true">{r.delta > 0 ? '▲' : '▼'}</span>
                      <span className="visually-hidden">{r.delta > 0 ? '順位アップ' : '順位ダウン'}</span>
                      {Math.abs(r.delta)}
                    </span>
                  ) : null}
                </td>
              </tr>
              {r.rank === borderRank && <BorderRow cols={5} label={borderLabel} />}
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}

// ------------------------------------------------------------------ 通過順位の速報（予選会）

/** 速報カードに出す行数 = 通過ライン + この数 */
const SPLIT_EXTRA_ROWS = 3;
/** 行が1つずつ出るまでの合計時間（ms）。3秒かけて上から順に */
const SPLIT_REVEAL_MS = 3000;

export function SplitCard({
  splits,
  info,
  myTeamId,
  borderRank,
  borderLabel,
}: {
  splits: SplitBoard[];
  info: (id: string) => TeamInfo;
  myTeamId: string | null;
  borderRank: number;
  borderLabel: string;
}) {
  const [picked, setPicked] = useState<number | null>(null);
  const [open, setOpen] = useState(true);
  if (splits.length === 0) return null;
  const idx = picked !== null && picked < splits.length ? picked : splits.length - 1;
  const cur = splits[idx];
  const isLatest = idx === splits.length - 1;
  const rows = cur.rows.slice(0, borderRank + SPLIT_EXTRA_ROWS);
  return (
    <section className="split-card" aria-label="通過順位の速報">
      <div className="split-card__head">
        <h3 className="split-card__title">
          <span className="chip chip--live">速報</span>
          {cur.label} 通過順位{isLatest ? '' : '（過去）'}
        </h3>
        <button type="button" className="split-card__toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'たたむ' : 'ひらく'}
        </button>
      </div>
      <div className="split-card__chips" role="group" aria-label="通過地点">
        {splits.map((s, i) => (
          <button key={s.atKm} type="button" className="split-chip" aria-pressed={i === idx} onClick={() => setPicked(i === splits.length - 1 ? null : i)}>
            {s.label}
          </button>
        ))}
      </div>
      {open && (
        <ol key={cur.atKm} className="split-card__rows">
          {rows.map((r, i) => {
            const t = info(r.teamId);
            const my = r.teamId === myTeamId;
            return (
              <Fragment key={r.teamId}>
                <li className={`split-row ${my ? 'is-my' : ''}`} style={{ animationDelay: `${(i / rows.length) * SPLIT_REVEAL_MS}ms` }}>
                  <span className="split-row__rank">{r.rank}</span>
                  <ColorMark color={t.color} />
                  <span className="split-row__name">
                    {t.name}
                    {my && <span className="my-chip">MY</span>}
                  </span>
                  <span className="split-row__total">{r.totalS !== null ? formatTime(r.totalS) : ''}</span>
                  {r.delta ? (
                    <span className={`delta ${r.delta > 0 ? 'delta--up' : 'delta--down'}`}>
                      <span aria-hidden="true">{r.delta > 0 ? '▲' : '▼'}</span>
                      {Math.abs(r.delta)}
                    </span>
                  ) : (
                    <span />
                  )}
                </li>
                {r.rank === borderRank && (
                  <li className="split-line" aria-hidden="true">
                    <div className="border-line">
                      <span className="border-line__label">{borderLabel}</span>
                    </div>
                  </li>
                )}
              </Fragment>
            );
          })}
        </ol>
      )}
    </section>
  );
}
