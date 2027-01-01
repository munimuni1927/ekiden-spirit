/**
 * 実績のページ（spec 6-13・6-19、ui-design 5-27・5-34）。モード選択とマイページから開く。
 * - 実績は区分ごとのタブ：通常（いつでも）・期間限定（イベントのあいだだけ）・スカウト
 * - 達成した実績の称号を「つける」と、マイページとシェアの画像に出る。達成するとスカウトpt がもらえる
 * - 図鑑：特殊能力・大学・大会。まだのものは「？？？」
 */
import { useMemo, useState } from 'react';
import {
  achEventStatus,
  categoryOf,
  normalizeAchievements,
  progressOf,
  type AchCategory,
  type AchEventDef,
  type AchGroup,
  type AchievementDef,
  type AchievementSave,
} from '../../core/achievements/achievements';
import { BALANCE } from '../../core/balance';
import { ACH_EVENTS, ACHIEVEMENTS, QUALIFIERS, RACES, SPECIALS, UNIVERSITIES, WORLD_RACES } from '../../data';
import { SOLO_EVENTS, YAMA_EVENT } from '../../core/race/solo';
import { Button } from '../components/Button';
import { SxHeader } from '../components/success/Rows';
import { Tabs } from '../components/Tabs';
import { nowMs } from '../lib/clock';
import { textOn } from '../lib/color';
import { useReady } from '../lib/ready';
import { currentParams, navigate, type RouteName } from '../lib/router';
import { myTitle, showToast, useGame } from '../store/gameStore';

type Tab = AchCategory | 'zukan';

const TAB_LABEL: Record<Tab, string> = { normal: '通常', limited: '期間限定', scout: 'スカウト', zukan: '図鑑' };
/** 通常の実績の並び（見出し） */
const NORMAL_GROUPS: readonly AchGroup[] = ['success', 'race', 'ob', 'online', 'collect'];
const GROUP_LABEL: Record<AchGroup, string> = { success: '育成', race: '大会', ob: 'OB駅伝', online: 'オンライン', collect: 'コレクション', event: 'イベント', scout: 'スカウト' };
const STATUS_LABEL = { open: '開催中', soon: 'もうすぐ', ended: '終了' } as const;
const SPECIAL_MARK = { gold: '★', blue: '◆', red: '▼' } as const;
const PT = BALANCE.scout.points;

/** 達成でもらえるスカウトpt */
const ptOf = (d: AchievementDef) => (d.hidden ? PT.achievementHidden : PT.achievement);

/** 図鑑の大会の並び（キー → 名前） */
const ZUKAN_RACES: { key: string; name: string }[] = [
  { key: 'izumo', name: RACES.izumo.names.short },
  { key: 'zennihon-kanto-selection', name: QUALIFIERS.zennihonKantoSelection.names.short },
  { key: 'zennihon', name: RACES.zennihon.names.short },
  { key: 'hakone-qualifier', name: QUALIFIERS.hakoneQualifier.names.short },
  { key: 'hakone', name: RACES.hakone.names.short },
  { key: 'newyear', name: RACES.newyear.names.short },
  { key: 'world-student', name: WORLD_RACES.student.names.short },
  { key: 'world-champs', name: WORLD_RACES.champs.names.short },
  { key: 'online-ekiden', name: 'オンライン駅伝' },
  ...SOLO_EVENTS.map((e) => ({ key: e.id as string, name: `個人 ${e.label}` })),
  { key: YAMA_EVENT.id, name: `新春 ${YAMA_EVENT.label}` },
];

/** 「12/26〜1/30」（to は終わりの時刻なので1日前を出す） */
function periodText(ev: AchEventDef): string {
  const md = (ms: number) => {
    const d = new Date(ms + 9 * 3600_000);
    return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
  };
  return `${md(Date.parse(ev.from))}〜${md(Date.parse(ev.to) - 1)}`;
}

export function AchievementsScreen() {
  const loaded = useGame((s) => s.loaded);
  const raw = useGame((s) => s.save.achievements);
  const scoutPaid = useGame((s) => s.save.scout?.achPaid);
  useGame((s) => s.rev);
  const packs = useGame((s) => s.packs);
  const [tab, setTab] = useState<Tab>(() => (currentParams().get('tab') as Tab | null) ?? 'normal');
  useReady(loaded);
  const ach = useMemo(() => normalizeAchievements(raw), [raw]);
  const got = ACHIEVEMENTS.filter((d) => ach.unlocked[d.id]);
  // 実際に払ったぶん（achPaid）だけ数える
  const paidIds = new Set(scoutPaid ?? []);
  const ptTotal = got.filter((d) => paidIds.has(d.id)).reduce((a, d) => a + ptOf(d), 0);
  const title = myTitle(useGame.getState().save, packs);
  const from = currentParams().get('from') === 'mypage' ? 'mypage' : 'modes';
  const countOf = (c: AchCategory) => {
    const defs = ACHIEVEMENTS.filter((d) => categoryOf(d) === c);
    return `${defs.filter((d) => ach.unlocked[d.id]).length}/${defs.length}`;
  };
  const pct = Math.round((got.length / Math.max(1, ACHIEVEMENTS.length)) * 100);

  return (
    <div className="sx-root mg-root">
      <div className="sx-screen my-screen ach-screen">
        <SxHeader title="実績" onBack={() => navigate(from)} sub={<span className="mg-date">{`${got.length} / ${ACHIEVEMENTS.length}`}</span>} />
        <section className="ach-summary">
          <div className="ach-summary__nums">
            <span>
              <small>達成</small>
              <b>
                {got.length}
                <i>/ {ACHIEVEMENTS.length}</i>
              </b>
            </span>
            <span>
              <small>もらったスカウトpt</small>
              <b>{ptTotal.toLocaleString()}</b>
            </span>
          </div>
          <span className="ach-row__bar ach-summary__bar" role="progressbar" aria-label="実績の達成" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
            <i style={{ width: `${pct}%` }} />
          </span>
          <div className="ach-title">
            <small>いまの称号</small>
            <b className={title ? '' : 'is-none'}>{title ?? 'なし（達成した実績からつけられます）'}</b>
            {title && (
              <Button
                variant="ghost"
                onClick={() => {
                  useGame.getState().setTitle(undefined);
                  showToast('称号を外しました');
                }}
              >
                外す
              </Button>
            )}
          </div>
        </section>
        <Tabs<Tab>
          label="実績の区分と図鑑"
          options={(['normal', 'limited', 'scout', 'zukan'] as Tab[]).map((id) => ({ id, label: TAB_LABEL[id] }))}
          value={tab}
          onChange={(t) => {
            setTab(t);
            navigate('achievements', { from: from === 'mypage' ? 'mypage' : null, tab: t === 'normal' ? null : t }, true);
          }}
        />
        {tab === 'normal' && (
          <>
            <p className="ach-lead">
              いつでも目指せる実績です（{countOf('normal')}）。達成すると スカウトpt +{PT.achievement}（かくし実績は +{PT.achievementHidden}）
            </p>
            {NORMAL_GROUPS.map((g) => (
              <AchSection key={g} title={GROUP_LABEL[g]} defs={ACHIEVEMENTS.filter((d) => categoryOf(d) === 'normal' && d.group === g)} ach={ach} />
            ))}
          </>
        )}
        {tab === 'limited' && <LimitedList ach={ach} />}
        {tab === 'scout' && (
          <>
            <p className="ach-lead">スカウトとログインボーナスでとれる実績です（{countOf('scout')}）</p>
            <AchSection title="スカウト" defs={ACHIEVEMENTS.filter((d) => categoryOf(d) === 'scout')} ach={ach}>
              <Button onClick={() => navigate('scout')}>スカウトへ</Button>
            </AchSection>
          </>
        )}
        {tab === 'zukan' && <Zukan />}
      </div>
    </div>
  );
}

function AchSection({ title, defs, ach, closed, children }: { title: string; defs: AchievementDef[]; ach: AchievementSave; closed?: boolean; children?: React.ReactNode }) {
  const n = defs.filter((d) => ach.unlocked[d.id]).length;
  return (
    <section className="my-card">
      <h2 className="my-card__title">
        {title}
        <small>
          {n} / {defs.length}
        </small>
      </h2>
      <ul className="ach-list">
        {defs.map((d) => (
          <AchRow key={d.id} def={d} unlockedAt={ach.unlocked[d.id]} worn={ach.title === d.id} progress={progressOf(ach, d)} closed={closed} />
        ))}
      </ul>
      {children}
    </section>
  );
}

/** 期間限定：イベントごと（新しい順）。開催中は「イベントへ」、終わったものは とれなかった実績をうすく */
function LimitedList({ ach }: { ach: AchievementSave }) {
  const now = nowMs();
  const events = [...ACH_EVENTS].sort((a, b) => Date.parse(b.from) - Date.parse(a.from));
  const openN = events.filter((e) => achEventStatus(e, now) === 'open').length;
  if (events.length === 0) return <p className="ach-lead">今は期間限定の実績はありません</p>;
  return (
    <>
      <p className="ach-lead">{openN > 0 ? 'イベントのあいだだけとれる実績です。期間が終わると、とれなくなります' : '今は開催中のイベントはありません。次のイベントをお楽しみに'}</p>
      {events.map((ev) => {
        const st = achEventStatus(ev, now);
        const defs = ACHIEVEMENTS.filter((d) => d.event === ev.id);
        const n = defs.filter((d) => ach.unlocked[d.id]).length;
        return (
          <section key={ev.id} className={`my-card ach-event is-${st}`} style={{ ['--ach-ev' as string]: ev.color ?? 'var(--c-brand)' }}>
            <div className="ach-event__head">
              <span className={`ach-event__badge is-${st}`}>{STATUS_LABEL[st]}</span>
              <h2 className="ach-event__name">{ev.name}</h2>
              <small className="ach-event__n">
                {n} / {defs.length}
              </small>
            </div>
            <p className="ach-event__meta">
              {periodText(ev)}
              {ev.note ? `　${ev.note}` : ''}
            </p>
            <ul className="ach-list">
              {defs.map((d) => (
                <AchRow key={d.id} def={d} unlockedAt={ach.unlocked[d.id]} worn={ach.title === d.id} progress={progressOf(ach, d)} closed={st === 'ended'} />
              ))}
            </ul>
            {st === 'open' && ev.route && <Button onClick={() => navigate(ev.route as RouteName)}>イベントへ</Button>}
          </section>
        );
      })}
    </>
  );
}

function AchRow({ def, unlockedAt, worn, progress, closed }: { def: AchievementDef; unlockedAt?: string; worn: boolean; progress: number; closed?: boolean }) {
  const got = !!unlockedAt;
  const secret = !got && def.hidden;
  const missed = !got && closed;
  return (
    <li className={`ach-row ${got ? 'is-got' : ''} ${missed ? 'is-missed' : ''}`}>
      <span className="ach-row__medal" aria-hidden="true">
        {got ? '★' : '☆'}
      </span>
      <span className="ach-row__body">
        <b className="ach-row__name">{secret ? '？？？' : def.name}</b>
        <small className="ach-row__desc">{secret ? '条件はひみつ' : def.desc}</small>
        {!got && !missed && progress > 0 && (
          <span className="ach-row__bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
            <i style={{ width: `${Math.round(progress * 100)}%` }} />
          </span>
        )}
        <small className="ach-row__title">
          {!secret && <span>{`称号「${def.title}」`}</span>}
          <span className="ach-row__pt">{missed ? '期間が終わりました' : got ? `スカウトpt +${ptOf(def)} 受け取りずみ` : `スカウトpt +${ptOf(def)}`}</span>
        </small>
      </span>
      {got && (
        <span className="ach-row__act">
          {worn ? (
            <span className="ach-row__worn">つけている</span>
          ) : (
            <Button
              onClick={() => {
                useGame.getState().setTitle(def.id);
                showToast(`称号「${def.title}」をつけました`);
              }}
            >
              つける
            </Button>
          )}
        </span>
      )}
    </li>
  );
}

function Zukan() {
  const raw = useGame((s) => s.save.achievements);
  const ach = useMemo(() => normalizeAchievements(raw), [raw]);
  const [open, setOpen] = useState<string | null>(null);
  const specials = [...SPECIALS].sort((a, b) => ({ gold: 0, blue: 1, red: 2 })[a.color] - { gold: 0, blue: 1, red: 2 }[b.color]);
  const knownSp = new Set(ach.zukan.specials);
  const knownUni = new Set(ach.zukan.universities);
  const openDef = open ? specials.find((s) => s.id === open) : null;
  const regions = [...new Set(UNIVERSITIES.map((u) => u.region))];
  const racesSeen = ZUKAN_RACES.filter((r) => (ach.zukan.races[r.key]?.played ?? 0) > 0).length;

  return (
    <>
      <section className="my-card">
        <h2 className="my-card__title">
          特殊能力
          <small>
            {specials.filter((s) => knownSp.has(s.id)).length} / {specials.length}
          </small>
        </h2>
        <div className="zk-sp">
          {specials.map((s) =>
            knownSp.has(s.id) ? (
              <button key={s.id} type="button" className={`sp-chip sp-chip--${s.color} ${open === s.id ? 'is-open' : ''}`} onClick={() => setOpen(open === s.id ? null : s.id)}>
                <span aria-hidden="true">{SPECIAL_MARK[s.color]}</span>
                {s.name}
              </button>
            ) : (
              <span key={s.id} className="sp-chip zk-unknown">
                ？？？
              </span>
            ),
          )}
        </div>
        {openDef ? <p className="zk-desc">{`${openDef.name}：${openDef.description}`}</p> : <small className="my-note">選手カードに付いた特殊能力が載ります。押すと説明</small>}
      </section>

      <section className="my-card">
        <h2 className="my-card__title">
          大学
          <small>
            {knownUni.size} / {UNIVERSITIES.length}
          </small>
        </h2>
        {regions.map((rg) => (
          <div key={rg} className="zk-region">
            <small className="zk-region__name">{rg}</small>
            <div className="zk-unis">
              {UNIVERSITIES.filter((u) => u.region === rg).map((u) =>
                knownUni.has(u.id) ? (
                  <span key={u.id} className="zk-uni" style={{ background: u.color, color: textOn(u.color) }}>
                    {u.short}
                  </span>
                ) : (
                  <span key={u.id} className="zk-uni zk-unknown">
                    ？
                  </span>
                ),
              )}
            </div>
          </div>
        ))}
        <small className="my-note">育成で入学した大学・監督で率いた大学が載ります</small>
      </section>

      <section className="my-card">
        <h2 className="my-card__title">
          大会
          <small>
            {racesSeen} / {ZUKAN_RACES.length}
          </small>
        </h2>
        <table className="my-table zk-races">
          <thead>
            <tr>
              <th scope="col">大会</th>
              <th scope="col">出場</th>
              <th scope="col">優勝</th>
            </tr>
          </thead>
          <tbody>
            {ZUKAN_RACES.map((r) => {
              const z = ach.zukan.races[r.key];
              return (
                <tr key={r.key} className={z?.played ? '' : 'is-unknown'}>
                  <th scope="row">{z?.played ? r.name : '？？？'}</th>
                  <td>{z?.played ? `${z.played}回` : '-'}</td>
                  <td>{z?.won ? <b>{z.won}回</b> : '-'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <small className="my-note">大会のあとに数えます（オンラインは公式記録が出たとき。優勝はその週の1位）</small>
      </section>
    </>
  );
}
