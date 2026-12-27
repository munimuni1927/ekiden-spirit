/** 監督モードの始まり：率いる大学と、何年遊ぶかを選ぶ（docs/spec.md 6-3） */
import { useMemo, useState } from 'react';
import type { UniversityTier } from '../../core/teams/generate';
import { RACES, UNIVERSITIES } from '../../data';
import { Button } from '../components/Button';
import { UniPill } from '../components/Parts';
import { SxHeader } from '../components/success/Rows';
import { useReady } from '../lib/ready';
import { navigate } from '../lib/router';
import type { TeamInfo } from '../lib/teams';
import { useGame } from '../store/gameStore';

const TIERS: { id: UniversityTier; name: string; sub: string; level: string }[] = [
  { id: 'powerhouse', name: '強豪', sub: 'シード校から', level: 'やさしい' },
  { id: 'mid', name: '中堅', sub: '予選会から', level: 'ふつう' },
  { id: 'new', name: '新興', sub: '部員も弱い', level: 'むずかしい' },
];

const YEARS: { value: number | null; label: string; sub: string }[] = [
  { value: 10, label: '10年', sub: '10年で総まとめ' },
  { value: null, label: '終わりなし', sub: 'やめるまで続く' },
];

const asTeam = (u: (typeof UNIVERSITIES)[number]): TeamInfo => ({ id: u.id, name: u.name, short: u.short, color: u.color, isSelect: false });

export function ManagerNewScreen() {
  const [tier, setTier] = useState<UniversityTier>('mid');
  const [uniId, setUniId] = useState<string | null>(null);
  const [years, setYears] = useState<number | null>(10);
  const newManager = useGame((s) => s.newManager);
  const loaded = useGame((s) => s.loaded);
  useReady(loaded);
  const list = useMemo(() => UNIVERSITIES.filter((u) => u.tier === tier).sort((a, b) => (a.initialRank ?? 99) - (b.initialRank ?? 99)), [tier]);

  const start = () => {
    if (!uniId) return;
    newManager({ universityId: uniId, seed: `m${Date.now().toString(36)}`, years });
    navigate('manager');
  };

  return (
    <div className="sx-screen newgame">
      <SxHeader title="監督モード　率いる大学を選ぶ" onBack={() => navigate('modes')} />
      <div className="newgame__body">
        <div className="diffs" role="radiogroup" aria-label="難易度">
          {TIERS.map((d) => (
            <button
              key={d.id}
              type="button"
              role="radio"
              aria-checked={tier === d.id}
              className={`diff ${tier === d.id ? 'is-selected' : ''}`}
              onClick={() => {
                setTier(d.id);
                setUniId(null);
              }}
            >
              <b className="diff__name">{d.name}</b>
              <span className="diff__sub">
                {d.sub}
                <br />
                {d.level}
              </span>
            </button>
          ))}
        </div>
        <ul className="unilist">
          {list.map((u) => (
            <li key={u.id}>
              <button type="button" className={`unicard ${uniId === u.id ? 'is-selected' : ''}`} aria-pressed={uniId === u.id} onClick={() => setUniId(u.id)}>
                <i className="unicard__stripe" style={{ background: u.color }} />
                <span className="unicard__main">
                  <span className="unicard__top">
                    <UniPill team={asTeam(u)} />
                    <b>{u.name}</b>
                    <small>{u.region !== '関東' ? `${RACES.zennihon.names.short}をめざす` : u.initialRank ? `前回 ${RACES.hakone.names.short} ${u.initialRank}位` : '前回 予選会'}</small>
                  </span>
                  <span className="unicard__chips">
                    <span className="chip">戦力 {u.strength}</span>
                    <span className="chip">{u.region}</span>
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        <h2 className="band-title newgame__h">何年つづけるか</h2>
        <div className="diffs" role="radiogroup" aria-label="年数">
          {YEARS.map((y) => (
            <button key={y.label} type="button" role="radio" aria-checked={years === y.value} className={`diff ${years === y.value ? 'is-selected' : ''}`} onClick={() => setYears(y.value)}>
              <b className="diff__name">{y.label}</b>
              <small>{y.sub}</small>
            </button>
          ))}
        </div>
      </div>
      <div className="bottom-bar">
        <Button variant="primary" disabled={!uniId} onClick={start}>
          この大学の監督になる！
        </Button>
      </div>
    </div>
  );
}
