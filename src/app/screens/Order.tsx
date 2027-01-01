import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { intlRuleText } from '../../core/race/international';
import { formatTime } from '../../core/runner/performance';
import { ABILITY_KEYS } from '../../core/types/runner';
import type { Runner } from '../../core/types/runner';
import type { LegCourse } from '../../core/types/race';
import { Button, IconButton } from '../components/Button';
import { ElevationChart } from '../components/ElevationChart';
import { IconInfo } from '../components/Icons';
import { Modal } from '../components/Modal';
import { AbilityList, IntlMark, RankBadge, RunnerFacts, ScreenHeader, SpecialChips, UniPill, sortSpecials } from '../components/Parts';
import { SPECIALS_MAP, UNIVERSITY_MAP } from '../../data';
import { CondMeter } from '../components/success/Gauges';
import { FaceBox } from '../components/success/Widgets';
import { partsFromSeed } from '../lib/face';
import { playerParts } from '../lib/successUi';
import { LEG_KIND_LABEL, MAIN_ABILITIES, legKind } from '../lib/course';
import { deltaText, kmText } from '../lib/format';
import { useFlip } from '../lib/flip';
import { useReady } from '../lib/ready';
import { currentParams, navigate, raceParams } from '../lib/router';
import { applyTeam, usePreparedEntry } from '../lib/sessions';
import { makeTeamInfo } from '../lib/teams';
import { showToast, useGame } from '../store/gameStore';

/** 入れ替え対象：区間の位置（数）か、補欠の選手 ID（文字列） */
type Target = number | string;

export function OrderScreen() {
  const p = raceParams(currentParams());
  const { entry, ready } = usePreparedEntry(p.choice, p.season, p.seed);
  const session = entry.session;
  const [ver, setVer] = useState(0);
  const [sel, setSel] = useState<Target | null>(null);
  const [delta, setDelta] = useState<number | null>(null);
  const [detail, setDetail] = useState<Runner | null>(null);
  const [moreOf, setMoreOf] = useState<Runner | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const isEkiden = !!session.ekidenData;
  const sGame = useGame((st) => st.game);

  useEffect(() => {
    if (ready) {
      applyTeam(entry, p.team);
      setVer((v) => v + 1);
    }
  }, [ready, entry, p.team]);

  // 大会が駅伝でなければオーダーは無いので、観戦へ
  useEffect(() => {
    if (!isEkiden) navigate('watch', { race: p.choice, season: p.season, team: p.team }, true);
  }, [isEkiden, p.choice, p.season, p.team]);

  useFlip(listRef, [ver]);
  useEffect(() => {
    if (delta === null) return;
    const id = window.setTimeout(() => setDelta(null), 1500);
    return () => window.clearTimeout(id);
  }, [delta]);

  const info = useMemo(() => (ready ? makeTeamInfo(session) : null), [ready, session]);
  useReady(ready && ver > 0 && session.myTeamId !== null);

  if (!ready || ver === 0 || !info || !session.myTeamId) {
    return (
      <div className="screen">
        <ScreenHeader title="オーダー確認" back="select" />
        <main className="screen__body" aria-busy="true">
          <div className="skeletons" aria-label="読み込み中">
            <div className="skeleton skeleton--tall" />
            <div className="skeleton skeleton--tall" />
            <div className="skeleton skeleton--tall" />
          </div>
        </main>
      </div>
    );
  }

  const race = session.ekidenData!;
  const courses = session.courses();
  const order = session.myOrder();
  const reserves = session.myReserves();
  const predicted = session.predictedTimes();
  const total = predicted.reduce((a, b) => a + b, 0);
  const team = info(session.myTeamId);
  const ruleText = intlRuleText(session.intlRule());
  void ver;

  const daySum = (day: (typeof race.days)[number]) =>
    day.sectionNos.reduce((s, no) => s + (predicted[race.sections.findIndex((x) => x.no === no)] ?? 0), 0);

  const tap = (target: Target) => {
    if (!session.canEditOrder) return;
    if (sel === null) {
      setSel(target);
      showToast('入れ替える相手を選んでください');
      return;
    }
    if (sel === target) {
      setSel(null);
      return;
    }
    if (typeof sel === 'string' && typeof target === 'string') {
      showToast('補欠どうしは入れ替えられません');
      return;
    }
    // 留学生の決まり（走れる人数・区間）に合わない入れ替えは、理由を出して止める
    const problem = session.swapProblem(sel, target);
    if (problem) {
      showToast(problem);
      setSel(null);
      return;
    }
    const before = total;
    if (session.swap(sel, target)) {
      const after = session.predictedTimes().reduce((a, b) => a + b, 0);
      setDelta(Math.round(after - before));
      setVer((v) => v + 1);
    }
    setSel(null);
  };

  const auto = () => {
    const before = total;
    session.autoOrderMine();
    const after = session.predictedTimes().reduce((a, b) => a + b, 0);
    setDelta(Math.round(after - before));
    setSel(null);
    setVer((v) => v + 1);
    showToast('おすすめの並びにしました');
  };

  const card = (r: Runner, target: Target, course: LegCourse | null) => {
    const kind = course ? legKind(course.elevation) : 'flat';
    const on = sel === target;
    const chipTap = (name: string, desc: string) => showToast(`${name}：${desc}`);
    return (
      <div key={r.id} data-flip={r.id} className={`leg-card ${on ? 'is-selected' : ''} ${r.isPlayer ? 'is-mine' : ''}`}>
        <button
          type="button"
          className="leg-card__hit"
          aria-pressed={on}
          aria-label={`${r.name} を入れ替え対象にする`}
          onClick={() => tap(target)}
        />
        <div className="leg-card__top">
          <FaceBox
            parts={r.isPlayer && sGame ? playerParts(sGame) : partsFromSeed(r.id)}
            uniform={UNIVERSITY_MAP.get(r.universityId)?.color ?? info(r.universityId).color}
            size="sm"
            tone={r.isPlayer ? 'me' : 'other'}
          />
          <span className="leg-card__name">{r.name}</span>
          <IntlMark on={r.international} />
          <span className="leg-card__grade">{r.grade}年</span>
          <CondMeter cond={session.conditionOf(r.id)} small />
        </div>
        <div className="leg-card__abilities">
          {MAIN_ABILITIES[kind].map((a) => (
            <span key={a.key} className="leg-card__ability">
              <RankBadge value={r.ability[a.key]} />
              {a.short}
            </span>
          ))}
        </div>
        <RunnerFacts className="leg-card__pb" runner={{ ability: r.ability, pb: r.pb, specials: [] }} focusKm={course ? course.distanceM / 1000 : undefined} />
        <div className="leg-card__specials">
          <SpecialChips ids={r.specials} max={2} onTap={chipTap} onMore={() => setMoreOf(r)} />
        </div>
        <IconButton label={`${r.name} の能力を見る`} className="leg-card__info" onClick={() => setDetail(r)}>
          <IconInfo />
        </IconButton>
      </div>
    );
  };

  const items: ReactNode[] = [];
  order.forEach((id, i) => {
    const c = courses[i];
    const r = session.runner(id);
    if (!c || !r) return;
    const day = race.days.length > 1 ? race.days.find((d) => d.sectionNos[0] === race.sections[i].no) : undefined;
    if (day) {
      items.push(
        <h2 key={`day-${day.id}`} className="order-sep">
          {day.label}
          <span className="order-sep__time">予想 {formatTime(daySum(day))}</span>
        </h2>,
      );
    }
    items.push(
      <div key={`head-${i}`} className="leg-head">
        <span className="leg-head__no">{c.label}</span>
        <span className="leg-head__km">{kmText(c.distanceM / 1000)}</span>
        <span className="chip chip--kind">{LEG_KIND_LABEL[legKind(c.elevation)]}</span>
        <ElevationChart elevation={c.elevation} />
      </div>,
    );
    items.push(card(r, i, c));
  });
  if (reserves.length > 0) {
    items.push(
      <h2 key="reserve" className="order-sep">
        補欠
      </h2>,
    );
    for (const r of reserves) items.push(card(r, r.id, null));
  }

  return (
    <div className="screen screen--with-bar">
      <ScreenHeader
        title="オーダー確認"
        back="select"
        right={<span className="chip chip--race">{race.names.short}</span>}
        sub={
          <div className="order-sum">
            <div className="order-sum__team">
              <UniPill team={team} my />
              <Button className="btn--small" onClick={auto} disabled={!session.canEditOrder}>
                おまかせ
              </Button>
            </div>
            <div className="order-sum__time">
              <span className="order-sum__label">予想</span>
              <span className="order-sum__value" aria-live="polite">
                {formatTime(total)}
              </span>
              {delta !== null && delta !== 0 && (
                <span className={`order-sum__delta ${delta < 0 ? 'is-up' : 'is-down'}`}>{deltaText(delta)}</span>
              )}
            </div>
          </div>
        }
      />
      <main className="screen__body">
        {ruleText && session.myEntry().some((r) => r.international) && (
          <p className="intl-note">
            <IntlMark on />
            {ruleText}
          </p>
        )}
        <div ref={listRef} className="order-list">
          {items}
        </div>
      </main>
      <footer className="bottom-bar">
        <Button variant="primary" onClick={() => navigate('watch', { race: p.choice, season: p.season, team: session.myTeamId })}>
          この並びでレース開始
        </Button>
      </footer>

      <Modal open={detail !== null} onClose={() => setDetail(null)} title={detail ? `${detail.name}（${detail.grade}年）` : ''}>
        {detail && (
          <>
            <AbilityList ability={detail.ability} keys={ABILITY_KEYS} />
            <dl className="pb-list">
              {detail.pb.m5000 && (
                <>
                  <dt>5000m</dt>
                  <dd>{formatTime(detail.pb.m5000)}</dd>
                </>
              )}
              {detail.pb.m10000 && (
                <>
                  <dt>10000m</dt>
                  <dd>{formatTime(detail.pb.m10000)}</dd>
                </>
              )}
              {detail.pb.half && (
                <>
                  <dt>ハーフ</dt>
                  <dd>{formatTime(detail.pb.half)}</dd>
                </>
              )}
            </dl>
            <SpecialList ids={detail.specials} />
          </>
        )}
      </Modal>
      <Modal open={moreOf !== null} onClose={() => setMoreOf(null)} title={moreOf ? `${moreOf.name} の特殊能力` : ''}>
        {moreOf && <SpecialList ids={moreOf.specials} />}
      </Modal>
    </div>
  );
}

function SpecialList({ ids }: { ids: string[] }) {
  if (ids.length === 0) return <p className="muted">特殊能力はありません</p>;
  return (
    <ul className="sp-list">
      {sortSpecials(ids).map((id) => {
        const d = SPECIALS_MAP.get(id);
        if (!d) return null;
        return (
          <li key={id}>
            <SpecialChips ids={[id]} max={1} />
            <span className="sp-list__desc">{d.description}</span>
          </li>
        );
      })}
    </ul>
  );
}
