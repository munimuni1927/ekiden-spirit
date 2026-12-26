/**
 * 実績・称号・図鑑（spec 6-13、ui-design 5-27）。マイページから開く。
 * - 実績：グループごとに並べる。達成した実績の称号を「つける」と、マイページとシェアの画像に出る
 * - 図鑑：特殊能力・大学・大会。まだのものは「？？？」
 */
import { useMemo, useState } from 'react';
import { ACH_GROUPS, normalizeAchievements, progressOf, titleText, type AchGroup, type AchievementDef } from '../../core/achievements/achievements';
import { ACHIEVEMENTS, QUALIFIERS, RACES, SPECIALS, UNIVERSITIES, WORLD_RACES } from '../../data';
import { SOLO_EVENTS, YAMA_EVENT } from '../../core/race/solo';
import { Button } from '../components/Button';
import { SxHeader } from '../components/success/Rows';
import { Tabs } from '../components/Tabs';
import { textOn } from '../lib/color';
import { useReady } from '../lib/ready';
import { navigate } from '../lib/router';
import { showToast, useGame } from '../store/gameStore';

type Tab = 'ach' | 'zukan';

const GROUP_LABEL: Record<AchGroup, string> = { success: '育成', race: '大会', ob: 'OB駅伝', online: 'オンライン', collect: 'コレクション', event: 'イベント' };
const SPECIAL_MARK = { gold: '★', blue: '◆', red: '▼' } as const;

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

export function AchievementsScreen() {
  const loaded = useGame((s) => s.loaded);
  const raw = useGame((s) => s.save.achievements);
  useGame((s) => s.rev);
  const [tab, setTab] = useState<Tab>('ach');
  useReady(loaded);
  const ach = useMemo(() => normalizeAchievements(raw), [raw]);
  const done = ACHIEVEMENTS.filter((d) => ach.unlocked[d.id]).length;
  const title = titleText(ach, ACHIEVEMENTS);

  return (
    <div className="sx-root mg-root">
      <div className="sx-screen my-screen ach-screen">
        <SxHeader title="実績・称号・図鑑" onBack={() => navigate('mypage')} sub={<span className="mg-date">{`実績 ${done} / ${ACHIEVEMENTS.length}`}</span>} />
        <div className="ach-title">
          <small>いまの称号</small>
          <b className={title ? '' : 'is-none'}>{title ?? 'なし'}</b>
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
        <Tabs<Tab>
          label="実績と図鑑"
          options={[
            { id: 'ach', label: '実績' },
            { id: 'zukan', label: '図鑑' },
          ]}
          value={tab}
          onChange={setTab}
        />
        {tab === 'ach' ? <AchList /> : <Zukan />}
      </div>
    </div>
  );
}

function AchList() {
  const raw = useGame((s) => s.save.achievements);
  const ach = useMemo(() => normalizeAchievements(raw), [raw]);
  return (
    <>
      {ACH_GROUPS.map((g) => {
        const defs = ACHIEVEMENTS.filter((d) => d.group === g);
        const n = defs.filter((d) => ach.unlocked[d.id]).length;
        return (
          <section key={g} className="my-card">
            <h2 className="my-card__title">
              {GROUP_LABEL[g]}
              <small>
                {n} / {defs.length}
              </small>
            </h2>
            <ul className="ach-list">
              {defs.map((d) => (
                <AchRow key={d.id} def={d} unlockedAt={ach.unlocked[d.id]} worn={ach.title === d.id} progress={progressOf(ach, d)} />
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}

function AchRow({ def, unlockedAt, worn, progress }: { def: AchievementDef; unlockedAt?: string; worn: boolean; progress: number }) {
  const got = !!unlockedAt;
  const secret = !got && def.hidden;
  return (
    <li className={`ach-row ${got ? 'is-got' : ''}`}>
      <span className="ach-row__medal" aria-hidden="true">
        {got ? '★' : '☆'}
      </span>
      <span className="ach-row__body">
        <b className="ach-row__name">{secret ? '？？？' : def.name}</b>
        <small className="ach-row__desc">{secret ? '条件はひみつ' : def.desc}</small>
        {!got && progress > 0 && (
          <span className="ach-row__bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
            <i style={{ width: `${Math.round(progress * 100)}%` }} />
          </span>
        )}
        {!secret && <small className="ach-row__title">称号「{def.title}」</small>}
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
