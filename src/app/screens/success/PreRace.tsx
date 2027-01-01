/** 大会前の確認（docs/ui-design.md 5-8）：上は中継パネル、下は紙の地 */
import { useMemo, useState } from 'react';
import { rankOf } from '../../../core/runner/ability';
import { predictLegTime } from '../../../core/race/order';
import type { RaceSession } from '../../../core/race/session';
import { compatOf } from '../../../core/success/meet';
import { formatTurnDate } from '../../../core/success/calendar';
import type { SuccessGame, TeamRaceInfo } from '../../../core/success/game';
import type { Weather } from '../../../core/types/race';
import { Button } from '../../components/Button';
import { ElevationChart } from '../../components/ElevationChart';
import { WeatherIcon } from '../../components/Icons';
import { IntlMark, RankBadge } from '../../components/Parts';
import { CondMeter, StaminaGauge } from '../../components/success/Gauges';
import { FaceBox } from '../../components/success/Widgets';
import { partsFromSeed } from '../../lib/face';
import { LEG_KIND_LABEL, legKind, MAIN_ABILITIES } from '../../lib/course';
import { useReady } from '../../lib/ready';
import { UNIVERSITY_MAP } from '../../../data';

const MARKS = [
  { min: 2, mark: '◎', cls: 'great' },
  { min: 1, mark: '○', cls: 'good' },
  { min: -1, mark: '△', cls: 'soso' },
  { min: -99, mark: '×', cls: 'bad' },
];

export function PreRace({ game, session, info, onRun, onBack }: { game: SuccessGame; session: RaceSession; info: TeamRaceInfo; onRun(): void; onBack(): void }) {
  useReady(true);
  const [orderOpen, setOrderOpen] = useState(false);
  const race = session.ekidenData;
  const me = game.state.player;
  const order = session.myOrder();
  const secIdx = order.indexOf(me.id);
  const course = secIdx >= 0 ? session.courses()[secIdx] : null;
  const sec = race && secIdx >= 0 ? race.sections[secIdx] : null;
  const kind = course ? legKind(course.elevation) : 'flat';
  const day = race && sec ? race.days.find((d) => d.sectionNos.includes(sec.no)) : null;

  // 予報：区間の平年値から（当日は少し変わる）
  const weather: Weather | null = sec
    ? {
        tempC: sec.climate.tempC.mean,
        humidity: sec.climate.humidity.mean,
        windMs: sec.climate.windMs.mean,
        windFromDeg: sec.climate.prevailingWindFromDeg ?? 0,
        sky: (sec.climate.rainChance ?? 0) > 0.4 ? 'rain' : 'sunny',
      }
    : null;

  const compat = useMemo(() => {
    if (!weather || !course) return null;
    const base = compatOf(me, game.state.stamina, weather, course.surface === 'track' ? 'track' : 'road', 20, game.specials);
    const reasons = [...base.reasons];
    let score = base.score;
    const a = me.ability;
    if (kind === 'up') {
      if (a.uphill >= 70) {
        reasons.unshift({ good: true, text: `上り適性 ${rankOf(a.uphill)}` });
        score += 1;
      } else if (a.uphill <= 45) {
        reasons.unshift({ good: false, text: `上り適性 ${rankOf(a.uphill)}` });
        score -= 1;
      }
    } else if (kind === 'down') {
      if (a.downhill >= 70) {
        reasons.unshift({ good: true, text: `下り適性 ${rankOf(a.downhill)}` });
        score += 1;
      } else if (a.downhill <= 45) {
        reasons.unshift({ good: false, text: `下り適性 ${rankOf(a.downhill)}` });
        score -= 1;
      }
    }
    return { score: Math.max(-3, Math.min(3, score)), reasons };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me, game, kind]);
  const mark = MARKS.find((m) => (compat?.score ?? 0) >= m.min)!;

  // 同じ区間の他校のエース（各校の最速の予想タイム）
  const rivals = useMemo(() => {
    if (!course) return [];
    const out: { id: string; name: string; teamId: string; grade: number; t: number; ability: Record<string, number>; international?: boolean }[] = [];
    for (const [teamId, list] of session.rosters) {
      if (teamId === game.state.universityId) continue;
      let best: (typeof out)[number] | null = null;
      for (const r of list.slice(0, 20)) {
        if (r.injury && r.injury.weeksLeft > 0) continue;
        const t = predictLegTime(r.ability, course);
        if (!best || t < best.t) best = { id: r.id, name: r.name, teamId, grade: r.grade, t, ability: r.ability as unknown as Record<string, number>, international: r.international };
      }
      if (best) out.push(best);
    }
    return out.sort((a, b) => a.t - b.t).slice(0, 3);
  }, [course, session, game.state.universityId]);

  const hakoneLike = !!race;
  return (
    <div className="prerace">
      <section className="prerace__panel">
        <header className="prerace__title">
          <b>{session.title || info.name}</b>
          <span>
            {day ? `${day.label} ` : ''}
            {formatTurnDate(game.date)}
          </span>
        </header>
        {course ? (
          <>
            <div className="prerace__sect">
              <span>あなたの区間</span>
              <span className="stamp stamp--sect stamp--static">{course.label}</span>
              <b>{Math.round(course.distanceM / 100) / 10}km</b>
              <em>{LEG_KIND_LABEL[kind]}</em>
            </div>
            <div className="prerace__elev">
              <ElevationChart elevation={course.elevation} width={320} height={96} />
            </div>
          </>
        ) : (
          <div className="prerace__sect">
            <span>あなたは</span>
            <b>{info.participation === 'select' ? '連合チームで出場' : '出場します'}</b>
          </div>
        )}
      </section>

      <section className="prerace__body">
        {weather && (
          <p className="prerace__row">
            <em className="tag-forecast">予報</em>
            <WeatherIcon sky={weather.sky} size={20} /> {Math.round(weather.tempC)}℃ 湿度{Math.round(weather.humidity)}% 風{Math.round(weather.windMs)}m
          </p>
        )}
        <div className="prerace__row prerace__state">
          <StaminaGauge value={game.state.stamina} />
          <CondMeter cond={me.condition} />
        </div>
        {compat && (
          <div className="prerace__row prerace__compat">
            <span className={`mark mark--${mark.cls}`}>{mark.mark}</span>
            <span className="prerace__reasons">
              <small>相性</small>
              {compat.reasons.slice(0, 3).map((r, i) => (
                <span key={i} className={`reason ${r.good ? 'reason--good' : 'reason--bad'}`}>
                  {r.good ? '＋' : '−'} {r.text}
                </span>
              ))}
              {compat.reasons.length === 0 && <span className="muted">特に有利・不利な点はありません</span>}
            </span>
          </div>
        )}
        {hakoneLike && rivals.length > 0 && (
          <div className="prerace__rivals">
            <h3>ライバル</h3>
            <ul>
              {rivals.map((r) => {
                const u = UNIVERSITY_MAP.get(r.teamId);
                const main = MAIN_ABILITIES[kind][0];
                return (
                  <li key={r.id}>
                    <FaceBox parts={partsFromSeed(r.id)} uniform={u?.color ?? '#555b68'} size="md" tone="other" />
                    <span className="prerace__rname">
                      <b>
                        {r.name}
                        <IntlMark on={r.international} />
                      </b>
                      <small>
                        {u?.short ?? r.teamId}大 {r.grade}年
                      </small>
                    </span>
                    <span className="prerace__rab">
                      <RankBadge value={r.ability[main.key]} />
                      <small>{main.short}</small>
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        <button type="button" className="prerace__order" aria-expanded={orderOpen} onClick={() => setOrderOpen(!orderOpen)}>
          チームのオーダー {orderOpen ? '▾' : '▸'}
        </button>
        {orderOpen && (
          <ol className="prerace__orderlist">
            {order.map((id, i) => (
              <li key={id} className={id === me.id ? 'is-me' : ''}>
                <b>{session.courses()[i]?.label}</b>
                <span>
                  {session.runnerName(id)}
                  <IntlMark on={session.runner(id)?.international} />
                </span>
                <small>{session.runner(id)?.grade}年</small>
              </li>
            ))}
          </ol>
        )}
      </section>

      <div className="bottom-bar prerace__foot">
        <Button variant="ghost" onClick={onBack}>
          もどる
        </Button>
        <Button variant="primary" onClick={onRun}>
          出走する！
        </Button>
      </div>
    </div>
  );
}

