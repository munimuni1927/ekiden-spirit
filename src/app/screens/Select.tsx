import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { editionForYear } from '../../core/race/rules';
import { raceMenu, type RaceChoice, type RaceMenuItem } from '../../core/race/session';
import { SELECT_TEAM_ID } from '../../core/race/season';
import { QUALIFIERS, RACES, WORLD_RACES } from '../../data';
import { WORLD } from '../../data/world';
import { Button } from '../components/Button';
import { ScreenHeader } from '../components/Parts';
import { teamChipStyle } from '../lib/color';
import { makeTeamInfo } from '../lib/teams';
import { useReady } from '../lib/ready';
import { currentParams, hashFor, navigate, raceParams } from '../lib/router';
import { usePreparedEntry } from '../lib/sessions';

/** 年度の選択肢（入学年度ではなく、大会を観る年度） */
const SEASONS = [2026, 2027, 2028, 2029];

/** ニューイヤー駅伝は OB駅伝モード、世界大会は育成モードで代表になったときだけ走るので、大会モードの一覧には出さない */
const MENU = raceMenu(WORLD).filter((m) => m.choice !== 'newyear' && m.choice !== 'world-student' && m.choice !== 'world-champs');
const EDITION_RULE: Record<RaceChoice, { baseEdition: number; baseYear: number }> = {
  izumo: RACES.izumo.editionRule,
  zennihon: RACES.zennihon.editionRule,
  hakone: RACES.hakone.editionRule,
  'hakone-qualifier': QUALIFIERS.hakoneQualifier.editionRule,
  'zennihon-kanto-selection': QUALIFIERS.zennihonKantoSelection.editionRule,
  newyear: RACES.newyear.editionRule,
  'world-student': WORLD_RACES.student.editionRule,
  'world-champs': WORLD_RACES.champs.editionRule,
  'online-solo': { baseEdition: 1, baseYear: 2026 },
};

function editionOf(item: RaceMenuItem, season: number): { edition: number; year: number } {
  const year = season + item.yearOffset;
  return { edition: editionForYear(EDITION_RULE[item.choice], year), year };
}

/** 「6区間 45.1km」のような文字列の数字だけを大きくする */
function bigNumbers(summary: string): ReactNode {
  // 「10000m」は「10 km」と書く
  summary = summary.replace(/(\d+)m(?![a-z])/g, (m, n: string) => (Number(n) >= 1000 ? `${Number(n) / 1000}km` : m));
  const parts = summary.split(/(\d+(?:\.\d+)?)(区間|km|m|組|人)/g);
  const out: ReactNode[] = [];
  for (let i = 0; i < parts.length; i += 3) {
    if (parts[i]) out.push(<span key={`t${i}`}>{parts[i]}</span>);
    if (parts[i + 1] !== undefined) {
      out.push(
        <span key={`n${i}`} className="stat">
          <b>{parts[i + 1]}</b>
          <small>{parts[i + 2]}</small>
        </span>,
      );
    }
  }
  return out;
}

function TeamPicker({
  choice,
  season,
  seed,
  team,
  onPick,
  onNextSeason,
  onReady,
}: {
  choice: RaceChoice;
  season: number;
  seed: string;
  team: string | null;
  onPick(id: string): void;
  onNextSeason(): void;
  onReady(ready: boolean): void;
}) {
  const { entry, ready } = usePreparedEntry(choice, season, seed);
  const [q, setQ] = useState('');
  const info = useMemo(() => (ready ? makeTeamInfo(entry.session) : null), [ready, entry]);
  const teams = ready ? entry.session.teams().filter((t) => t.teamId !== SELECT_TEAM_ID) : [];
  useReadyCallback(ready, onReady);

  if (!ready || !info) {
    return (
      <div className="skeletons" aria-busy="true" aria-label="読み込み中">
        <div className="skeleton" />
        <div className="skeleton" />
        <div className="skeleton" />
      </div>
    );
  }
  if (teams.length === 0) {
    return (
      <div className="empty">
        <p>この回のデータはまだありません</p>
        <Button onClick={onNextSeason}>別の回を選ぶ</Button>
      </div>
    );
  }
  const needle = q.trim();
  const shown = teams.filter((t) => {
    const i = info(t.teamId);
    return !needle || i.name.includes(needle) || i.short.includes(needle);
  });
  return (
    <>
      <label className="field">
        <span className="field__label visually-hidden">大学を検索</span>
        <input className="input" type="search" placeholder="検索" value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      <div className="pill-list" role="group" aria-label="応援する大学">
        {shown.map((t) => {
          const i = info(t.teamId);
          const on = team === t.teamId;
          return (
            <button key={t.teamId} type="button" className={`pill-pick ${on ? 'is-on' : ''}`} aria-pressed={on} onClick={() => onPick(t.teamId)}>
              <span className="uni-pill" style={teamChipStyle(i.color)}>
                {i.short}
              </span>
              {on && <span className="my-chip">MY</span>}
            </button>
          );
        })}
        {shown.length === 0 && <p className="muted">該当する大学がありません</p>}
      </div>
    </>
  );
}

function useReadyCallback(ready: boolean, cb: (r: boolean) => void): void {
  useEffect(() => {
    cb(ready);
  }, [ready, cb]);
}

export function SelectScreen() {
  const p = raceParams(currentParams());
  const [choice, setChoice] = useState<RaceChoice>(p.choice);
  const [season, setSeason] = useState(p.season);
  const [team, setTeam] = useState<string | null>(p.team);
  const [ready, setReady] = useState(false);
  useReady(ready);

  const item = MENU.find((m) => m.choice === choice)!;
  const isEkiden = item.choice === 'hakone' || item.choice === 'zennihon' || item.choice === 'izumo';

  /** URL にも残す（オーダー画面から戻ったとき同じ状態に戻る） */
  const sync = (c: RaceChoice, s: number, t: string | null) => {
    window.history.replaceState(null, '', hashFor('select', { race: c, season: s, team: t }));
  };

  const pickRace = (c: RaceChoice) => {
    setChoice(c);
    setTeam(null);
    setReady(false);
    sync(c, season, null);
  };
  const pickSeason = (s: number) => {
    setSeason(s);
    setTeam(null);
    setReady(false);
    sync(choice, s, null);
  };
  const pickTeam = (id: string) => {
    setTeam(id);
    sync(choice, season, id);
  };

  const go = () => {
    if (!team) return;
    const params = { race: choice, season, team };
    navigate(isEkiden ? 'order' : 'watch', params);
  };

  // 別の回を選ぶ（データのない回があった場合）
  const nextSeason = () => pickSeason(SEASONS[(SEASONS.indexOf(season) + 1) % SEASONS.length]);

  return (
    <div className="screen screen--with-bar">
      <ScreenHeader title="大会を選ぶ" back="modes" />
      <main className="screen__body">
        <div className="race-list" role="group" aria-label="大会">
          {MENU.map((m) => {
            const on = m.choice === choice;
            return (
              <button key={m.choice} type="button" className={`race-card ${on ? 'is-on' : ''}`} aria-pressed={on} onClick={() => pickRace(m.choice)}>
                <span className="race-card__tri" aria-hidden="true" />
                <span className="race-card__head">
                  <span className="race-card__name">{m.short}</span>
                  {m.days > 1 && <span className="chip">{m.days}日</span>}
                  {m.choice === 'hakone-qualifier' && <span className="chip">一斉スタート</span>}
                  {m.choice === 'zennihon-kanto-selection' && <span className="chip">組ごと</span>}
                </span>
                <span className="race-card__stats">
                  <span className="stat">
                    <b>{m.month}</b>
                    <small>月</small>
                  </span>
                  <span className="race-card__summary">{bigNumbers(m.summary)}</span>
                </span>
              </button>
            );
          })}
        </div>

        <section className="card select-opts">
          <label className="field field--row">
            <span className="field__label">開催回</span>
            <select className="select" value={season} onChange={(e) => pickSeason(Number(e.target.value))}>
              {SEASONS.map((s) => {
                const e = editionOf(item, s);
                return (
                  <option key={s} value={s}>
                    第{e.edition}回（{e.year}年）
                  </option>
                );
              })}
            </select>
          </label>
          <h2 className="select-opts__title">応援する大学</h2>
          <TeamPicker
            key={`${choice}|${season}`}
            choice={choice}
            season={season}
            seed={p.seed}
            team={team}
            onPick={(id) => {
              pickTeam(id);
            }}
            onNextSeason={nextSeason}
            onReady={setReady}
          />
        </section>
      </main>
      <footer className="bottom-bar">
        <Button variant="primary" disabled={!team || !ready} onClick={go}>
          {isEkiden ? 'オーダー確認へ' : '観戦へ'}
        </Button>
      </footer>
    </div>
  );
}
