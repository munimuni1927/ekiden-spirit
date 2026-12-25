/** 育成モードの始まり：難易度（強豪・中堅・新興）と大学を選び、選手をつくる（docs/ui-design.md 5-1） */
import { useMemo, useState, type CSSProperties } from 'react';
import { Rng } from '../../core/rng';
import { generateName, type UniversityTier } from '../../core/teams/generate';
import { NAMES, RACES, UNIVERSITIES } from '../../data';
import { Button } from '../components/Button';
import { Face } from '../components/face/Face';
import { UniPill } from '../components/Parts';
import { SxHeader } from '../components/success/Rows';
import { partsFromSeed } from '../lib/face';
import { teamChipStyle } from '../lib/color';
import { animOff } from '../lib/motion';
import { useReady } from '../lib/ready';
import { currentParams, navigate } from '../lib/router';
import type { TeamInfo } from '../lib/teams';
import { useGame } from '../store/gameStore';
import { rollProfile } from '../../core/success/game';
import { BACKGROUND_LABELS, BACKGROUND_NOTES } from '../../core/types/success';
import { GROWTH_LABELS } from '../../core/types/runner';

const GROWTH_NOTES = { early: '1・2年で大きく伸びる', normal: '4年間まんべんなく伸びる', late: '3・4年で大きく伸びる' } as const;

interface Diff {
  id: UniversityTier;
  name: string;
  sub: string;
  text: string;
  level: number;
}
const DIFFS: Diff[] = [
  { id: 'powerhouse', name: '強豪', sub: 'シード校から', text: '毎年優勝を狙う。やさしい', level: 1 },
  { id: 'mid', name: '中堅', sub: '予選会から', text: '本戦の常連をめざす。ふつう', level: 2 },
  { id: 'new', name: '新興', sub: '創部まもない', text: '部員も少ない。むずかしい', level: 3 },
];

const asTeam = (u: (typeof UNIVERSITIES)[number]): TeamInfo => ({ id: u.id, name: u.name, short: u.short, color: u.color, isSelect: false });

function Bars({ n }: { n: number }) {
  return (
    <span className="diff__bars" role="img" aria-label={`難しさ ${n}`}>
      {[1, 2, 3].map((i) => (
        <i key={i} className={i <= n ? 'is-on' : ''} />
      ))}
    </span>
  );
}

export function SuccessNewScreen() {
  const params = currentParams();
  const urlUni = params.get('uni');
  const startUni = UNIVERSITIES.find((u) => u.id === urlUni);
  const [tier, setTier] = useState<UniversityTier>(startUni?.tier ?? 'mid');
  const [uniId, setUniId] = useState<string | null>(startUni?.id ?? null);
  const [step, setStep] = useState<'uni' | 'player'>(startUni && params.get('step') === 'player' ? 'player' : 'uni');
  const loaded = useGame((s) => s.loaded);
  useReady(loaded);

  const list = useMemo(() => UNIVERSITIES.filter((u) => u.tier === tier).sort((a, b) => (a.initialRank ?? 99) - (b.initialRank ?? 99)), [tier]);
  const uni = UNIVERSITIES.find((u) => u.id === uniId) ?? null;

  if (step === 'player' && uni) return <PlayerStep uniId={uni.id} onBack={() => setStep('uni')} />;

  const diff = DIFFS.find((d) => d.id === tier)!;
  return (
    <div className="sx-screen newgame">
      <SxHeader title="育成モード　入学する大学を選ぶ" onBack={() => navigate('modes')} />
      <div className="newgame__body">
        <div className="diffs" role="radiogroup" aria-label="難易度">
          {DIFFS.map((d) => (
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
              <span className="diff__sub">{d.sub}</span>
              <small>{d.text}</small>
              <Bars n={d.level} />
            </button>
          ))}
        </div>
        <h2 className="band-title newgame__h">
          {diff.name}の大学（{list.length}校）
        </h2>
        <p className="newgame__note">{diff.text}</p>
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
      </div>
      <div className="bottom-bar">
        <Button variant="primary" disabled={!uni} onClick={() => setStep('player')}>
          この大学に入学する！
        </Button>
      </div>
    </div>
  );
}

function PlayerStep({ uniId, onBack }: { uniId: string; onBack(): void }) {
  const uni = UNIVERSITIES.find((u) => u.id === uniId)!;
  const newGame = useGame((s) => s.newGame);
  const [base] = useState(() => `p${Date.now().toString(36)}`);
  const [n, setN] = useState(0);
  const [name, setName] = useState(() => generateName(Rng.fromSeed(`name:${base}`), NAMES, new Set()));
  const [entering, setEntering] = useState(false);
  const [roll, setRoll] = useState(0);
  const profile = useMemo(() => rollProfile(`${base}:${roll}`), [base, roll]);
  const faceSeed = `${base}:${n}`;
  const parts = useMemo(() => partsFromSeed(faceSeed), [faceSeed]);
  useReady(true);

  const start = () => {
    setEntering(true);
    newGame({ universityId: uniId, seed: base, playerName: name.trim() || 'ランナー', faceSeed, background: profile.background, growth: profile.growth });
    window.setTimeout(() => navigate('success', { uni: null, turn: null, view: null, seed: null }), animOff() ? 0 : 1600);
  };

  return (
    <div className="sx-screen newgame newgame--player">
      <SxHeader title="選手をつくる" onBack={onBack} />
      <section className="stage stage--create" aria-label="舞台">
        <i className="stage__cloud stage__cloud--1" />
        <i className="stage__cloud stage__cloud--2" />
        <div className="stage__grass" />
        <div className="stage__track">
          <i className="stage__lane stage__lane--1" />
          <i className="stage__lane stage__lane--2" />
        </div>
        <div className="stage__bust">
          <Face parts={parts} uniformColor={uni.color} cond={0} />
        </div>
        <div className="stage__name" style={teamChipStyle(uni.color) as CSSProperties}>
          <span>
            <b>{name || 'ランナー'}</b>
            <small>1年 {uni.short}大</small>
          </span>
        </div>
      </section>
      <div className="newgame__form">
        <label className="field">
          <span className="field__label">名前</span>
          <input className="input input--name" value={name} maxLength={12} onChange={(e) => setName(e.target.value)} aria-label="選手の名前" />
        </label>
        <Button onClick={() => setN(n + 1)}>顔をもう一度つくる</Button>
        <section className={`profile profile--${profile.background}`} aria-label="経歴と伸び方">
          <div className="profile__row">
            <span className="profile__key">経歴</span>
            <b className="profile__val">{BACKGROUND_LABELS[profile.background]}</b>
          </div>
          <p className="profile__note">{BACKGROUND_NOTES[profile.background]}</p>
          <div className="profile__row">
            <span className="profile__key">伸び方</span>
            <b className={`profile__growth profile__growth--${profile.growth}`}>{GROWTH_LABELS[profile.growth]}</b>
            <small className="profile__hint">{GROWTH_NOTES[profile.growth]}</small>
          </div>
          <Button className="btn--small" onClick={() => setRoll(roll + 1)}>
            経歴を引き直す
          </Button>
        </section>
        <p className="muted newgame__lead">{uni.name}の1年生として入学します。4年間で何を目指すかは、あなた次第です。</p>
      </div>
      <div className="bottom-bar">
        <Button variant="primary" disabled={entering} onClick={start}>
          この選手で始める！
        </Button>
      </div>
      {entering && (
        <div className="enroll" role="status" style={{ '--uni': uni.color } as CSSProperties}>
          <div className="enroll__sky" />
          <div className="enroll__band" style={teamChipStyle(uni.color)}>
            <span>{uni.name} 入学式</span>
          </div>
        </div>
      )}
    </div>
  );
}
