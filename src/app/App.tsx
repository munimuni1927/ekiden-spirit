import { useEffect, useState } from 'react';
import { formatTime } from '../core/runner/performance';
import { SELECT_TEAM_ID } from '../core/race/season';
import { UNIVERSITY_MAP, RACES } from '../data';
import { useGame } from './store/gameStore';

const teamName = (id: string) => (id === SELECT_TEAM_ID ? '連合・選抜' : UNIVERSITY_MAP.get(id)?.name ?? id);
const teamColor = (id: string) => UNIVERSITY_MAP.get(id)?.color ?? '#64748b';

/** フェーズ1：開発用の画面（UI なしで動くシミュレーションを、ブラウザでも確認できるようにしたもの） */
export function App() {
  const { load, loaded, running, hakone, seed, setSeed, runHakone, save, setStartYear } = useGame();
  const [tab, setTab] = useState<'overall' | 'sections' | 'qualifier'>('overall');

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="app">
      <header className="title">
        <h1>駅伝育成ゲーム</h1>
        <p className="sub">開発版（フェーズ1：レースシミュレーションの確認）</p>
      </header>

      <section className="card">
        <label className="row">
          <span>入学年度</span>
          <select value={save.settings.startYear} onChange={(e) => void setStartYear(Number(e.target.value))} disabled={!loaded}>
            {[2026, 2027, 2028, 2029].map((y) => (
              <option key={y} value={y}>
                {y}年度（箱根 {y + 1}年1月）
              </option>
            ))}
          </select>
        </label>
        <label className="row">
          <span>シード</span>
          <input value={seed} onChange={(e) => setSeed(e.target.value)} />
        </label>
        <button className="primary" onClick={runHakone} disabled={running}>
          {running ? '計算中…' : `${RACES.hakone.names.short}をシミュレーション`}
        </button>
      </section>

      {hakone && (
        <section className="card">
          <h2>
            第{hakone.edition}回 {RACES.hakone.names.short}
          </h2>
          <div className="tabs">
            <button className={tab === 'overall' ? 'on' : ''} onClick={() => setTab('overall')}>
              総合
            </button>
            <button className={tab === 'sections' ? 'on' : ''} onClick={() => setTab('sections')}>
              区間賞
            </button>
            <button className={tab === 'qualifier' ? 'on' : ''} onClick={() => setTab('qualifier')}>
              予選会
            </button>
          </div>

          {tab === 'overall' && (
            <table>
              <thead>
                <tr>
                  <th>順</th>
                  <th>大学</th>
                  <th>総合</th>
                  <th>往路</th>
                  <th>復路</th>
                </tr>
              </thead>
              <tbody>
                {hakone.result.overall.map((t) => (
                  <tr key={t.teamId} className={hakone.result.nextSeeds.includes(t.teamId) ? 'seed' : ''}>
                    <td>{t.rank ?? 'OP'}</td>
                    <td>
                      <span className="dot" style={{ background: teamColor(t.teamId) }} />
                      {teamName(t.teamId)}
                    </td>
                    <td>{formatTime(t.timeS)}</td>
                    {hakone.result.days.map((d) => (
                      <td key={d.dayId}>{formatTime(d.teams.find((x) => x.teamId === t.teamId)!.timeS)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'sections' && (
            <table>
              <thead>
                <tr>
                  <th>区間</th>
                  <th>区間賞</th>
                  <th>タイム</th>
                </tr>
              </thead>
              <tbody>
                {RACES.hakone.sections.map((sec) => {
                  const w = hakone.result.days.flatMap((d) => d.sections).find((x) => x.sectionNo === sec.no && x.rank === 1)!;
                  return (
                    <tr key={sec.no}>
                      <td>
                        {sec.no}区 <small>{sec.distanceKm}km</small>
                      </td>
                      <td>
                        {w.name}
                        <br />
                        <small>{teamName(w.teamId)}</small>
                      </td>
                      <td>
                        {formatTime(w.timeS)}
                        {w.isSectionRecord && <span className="badge">区間新</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {tab === 'qualifier' && (
            <table>
              <thead>
                <tr>
                  <th>順</th>
                  <th>大学</th>
                  <th>上位10人の合計</th>
                </tr>
              </thead>
              <tbody>
                {hakone.qualifier.teams.map((t) => (
                  <tr key={t.teamId} className={t.passed ? 'seed' : ''}>
                    <td>{t.rank ?? '-'}</td>
                    <td>{teamName(t.teamId)}</td>
                    <td>
                      {t.totalS ? formatTime(t.totalS) : '-'} {t.passed && <span className="badge">通過</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}

      <footer className="foot">
        大学名・選手名はすべて架空です。大会名はテキストのみで表示しています。
      </footer>
    </div>
  );
}
