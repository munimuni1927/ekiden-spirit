/** 育成モードの始まり：難易度（強豪・中堅・新興）と大学を選び、選手をつくる（docs/ui-design.md 5-1） */
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Rng } from '../../core/rng';
import { generateIntlName, generateName, type UniversityTier } from '../../core/teams/generate';
import { INTL_NAMES, NAMES, RACES, UNIVERSITIES } from '../../data';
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
import type { ProfileGachaSave } from '../../core/save/save';
import { drawnAt, ProfileGacha } from '../components/success/ProfileGacha';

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
  const saved = useGame((s) => s.save.profileGacha);
  const setProfileGacha = useGame((s) => s.setProfileGacha);
  // 経歴ガチャの途中経過（セーブにあれば続きから。base は育成のシードにも使う）
  const [gacha, setGacha] = useState<ProfileGachaSave>(() => saved ?? { base: `p${Date.now().toString(36)}`, used: 0, bonus: 0, pick: 0 });
  // セーブは画面が出たあとに読み込まれることがあるので、まだ引いていなければ届いたものに合わせる
  useEffect(() => {
    if (saved && saved.base !== gacha.base && gacha.used === 0) setGacha(saved);
  }, [saved, gacha.base, gacha.used]);
  const base = gacha.base;
  const updateGacha = (g: ProfileGachaSave) => {
    setGacha(g);
    setProfileGacha(g);
  };
  const [n, setN] = useState(0);
  const [name, setName] = useState(() => generateName(Rng.fromSeed(`name:${base}`), NAMES, new Set()));
  const [entering, setEntering] = useState(false);
  const profile = gacha.used > 0 ? drawnAt(gacha, gacha.pick) : null;
  // 留学生の経歴を選んだら名前もそれに合わせる（自分で名前を書いたあとは変えない）
  const [named, setNamed] = useState(false);
  const overseas = profile?.background === 'overseas';
  useEffect(() => {
    if (named) return;
    const rng = Rng.fromSeed(`name:${base}`);
    setName(overseas ? generateIntlName(rng, INTL_NAMES) : generateName(rng, NAMES, new Set()));
  }, [overseas, named, base]);
  const faceSeed = `${base}:${n}`;
  const parts = useMemo(() => partsFromSeed(faceSeed), [faceSeed]);
  useReady(true);

  const start = () => {
    if (!profile) return;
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
          <input
            className="input input--name"
            value={name}
            maxLength={12}
            onChange={(e) => {
              setNamed(true);
              setName(e.target.value);
            }}
            aria-label="選手の名前"
          />
        </label>
        <Button onClick={() => setN(n + 1)}>顔をもう一度つくる</Button>
        <ProfileGacha gacha={gacha} onChange={updateGacha} />
        <p className="muted newgame__lead">{uni.name}の1年生として入学します。4年間で何を目指すかは、あなた次第です。</p>
      </div>
      <div className="bottom-bar">
        <Button variant="primary" disabled={entering || !profile} onClick={start}>
          {profile ? 'この選手で始める！' : 'まず経歴ガチャを引こう'}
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
