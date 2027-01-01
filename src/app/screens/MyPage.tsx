/**
 * マイページ（ui-design 5-25）：自分のチーム名を決める（OB駅伝・オンライン駅伝で使う）、
 * オンラインの自己ベストと今週の順位、OB駅伝の戦績、選手カードのエースをまとめて見る。
 */
import { useEffect, useState } from 'react';
import { BALANCE } from '../../core/balance';
import { prepareNgList } from '../../core/online/ngwords';
import { checkTeamName } from '../../core/online/team';
import { SOLO_EVENTS, soloEvent, type SoloEventId } from '../../core/race/solo';
import { overallOf } from '../../core/runner/ability';
import { formatTime } from '../../core/runner/performance';
import type { OnlineBestKind } from '../../core/save/save';
import type { StatusData } from '../../core/services/online';
import { ACHIEVEMENTS, NG_WORDS, UNIVERSITY_MAP } from '../../data';
import { normalizeAchievements } from '../../core/achievements/achievements';
import { Button } from '../components/Button';
import { IntlMark, RankBadge } from '../components/Parts';
import { SxHeader } from '../components/success/Rows';
import { useReady } from '../lib/ready';
import { navigate } from '../lib/router';
import { myTitle, showToast, useGame } from '../store/gameStore';
import { identityOf, onlineApi, onlineErrorText, updateOnline } from '../store/onlineStore';

const NG = prepareNgList(NG_WORDS);
const MAX = BALANCE.online.teamNameMax;

/** 記録の表の行：駅伝と個人の7種目 */
const KINDS: { id: OnlineBestKind; label: string }[] = [{ id: 'ekiden', label: '駅伝' }, ...SOLO_EVENTS.map((e) => ({ id: e.id as OnlineBestKind, label: e.label }))];

function timeOf(kind: OnlineBestKind, timeS: number): string {
  return formatTime(timeS, kind !== 'ekiden' && soloEvent(kind as SoloEventId).surface === 'track');
}

export function MyPageScreen() {
  const loaded = useGame((s) => s.loaded);
  const save = useGame((s) => s.save);
  useGame((s) => s.rev);
  const packs = useGame((s) => s.packs);
  const [name, setName] = useState(save.teamName ?? '');
  // この画面で再読み込みしたときは、セーブを読み終えてから名前を入れる
  useEffect(() => {
    if (loaded) setName(useGame.getState().save.teamName ?? '');
  }, [loaded]);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<StatusData | null>(null);
  const [offline, setOffline] = useState(false);
  useReady(loaded);

  const online = save.online;
  useEffect(() => {
    if (!online) return;
    let alive = true;
    void onlineApi.status(identityOf(online), true).then((r) => {
      if (!alive) return;
      if (r.ok) setStatus(r.data);
      else setOffline(true);
    });
    return () => {
      alive = false;
    };
    // 開いたときに1回だけ（名前を変えても読み直さない）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const current = save.teamName ?? '';
  const changed = name.trim() !== current;

  const submit = async () => {
    const n = name.trim();
    if (n === '') {
      if (status?.myTeam) {
        showToast('オンライン駅伝にチームを登録しているので、名前は消せません');
        return;
      }
      useGame.getState().setTeamName(undefined);
      showToast('チーム名を消しました（OB駅伝は「OB選抜」で走ります）');
      return;
    }
    const bad = checkTeamName(n, NG);
    if (bad) {
      showToast(bad);
      return;
    }
    // オンラインで走ったことがあれば、サーバーの名前（登録したチーム・今週のランキング）も変える
    const id = identityOf(online);
    if (id) {
      setSaving(true);
      const r = await onlineApi.rename(id, n);
      setSaving(false);
      if (!r.ok && r.error !== 'unknown_player') {
        showToast(onlineErrorText(r.error, r.message));
        return;
      }
      if (online?.teamName) updateOnline({ teamName: n });
    }
    useGame.getState().setTeamName(n);
    showToast('チーム名を変えました');
  };

  const cards = [...save.obCards].sort((a, b) => overallOf(b.runner.ability) - overallOf(a.runner.ability));
  const ob = save.obEkiden;
  const bests = online?.bests ?? {};
  const ach = normalizeAchievements(save.achievements);
  const achDone = ACHIEVEMENTS.filter((d) => ach.unlocked[d.id]).length;
  const title = myTitle(save, packs);
  const week = (kind: OnlineBestKind) => (kind === 'ekiden' ? status?.myBest : status?.soloWeek?.[kind as SoloEventId]) ?? null;

  return (
    <div className="sx-root mg-root">
      <div className="sx-screen my-screen">
        <SxHeader title="マイページ" onBack={() => navigate('modes')} sub={<span className="mg-date">{current ? `チーム「${current}」` : 'チーム名はまだありません'}</span>} />

        <section className="my-card">
          <h2 className="my-card__title">チーム名</h2>
          <div className="my-name">
            <input
              className="input"
              value={name}
              maxLength={MAX}
              placeholder="例：さくら走友会"
              aria-label="チーム名"
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && changed && !saving) void submit();
              }}
            />
            <Button variant="primary" disabled={!changed || saving} onClick={() => void submit()}>
              {saving ? '保存中…' : '保存'}
            </Button>
          </div>
          <small className="my-note">OB駅伝のチーム名と、オンライン駅伝（駅伝・個人種目）の名前に使います（{MAX}字まで。オンラインではほかの人に見えます）</small>
        </section>

        <div className="mg-status my-stats">
          <span>
            <small>選手カード</small>
            <b>{save.obCards.length}枚</b>
          </span>
          <span>
            <small>OB駅伝 最高</small>
            <b>{ob?.bestRank ? `${ob.bestRank}位` : '-'}</b>
          </span>
          <span>
            <small>今週の駅伝</small>
            <b>{status?.myBest ? `${status.myBest.rank}位` : '-'}</b>
          </span>
        </div>

        <section className="my-card">
          <h2 className="my-card__title">
            実績・称号
            <small>
              実績 {achDone} / {ACHIEVEMENTS.length}
            </small>
          </h2>
          <p className="my-line">
            称号 <b>{title ?? 'なし'}</b>
          </p>
          <small className="my-note">実績を達成すると称号がもらえます。つけた称号はシェアの画像にも出ます</small>
          <Button onClick={() => navigate('achievements', { from: 'mypage' })}>実績・称号・図鑑を見る</Button>
        </section>

        <section className="my-card">
          <h2 className="my-card__title">
            オンラインの記録
            <small>{status ? `今週 ${status.cup.label}` : offline ? 'つながりません' : online ? '読み込んでいます…' : ''}</small>
          </h2>
          <table className="my-table">
            <thead>
              <tr>
                <th scope="col">種目</th>
                <th scope="col">自己ベスト</th>
                <th scope="col">今週</th>
              </tr>
            </thead>
            <tbody>
              {KINDS.map((k) => {
                const b = bests[k.id];
                const w = week(k.id);
                return (
                  <tr key={k.id} onClick={() => navigate('online', { tab: 'ranking', kind: k.id })}>
                    <th scope="row">{k.label}</th>
                    <td>
                      {b ? (
                        <>
                          <b>{timeOf(k.id, b.timeS)}</b>
                          {b.runner && <small>{b.runner}</small>}
                        </>
                      ) : (
                        '-'
                      )}
                    </td>
                    <td>{w ? `${w.rank}位 / ${w.entrants}` : '-'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <small className="my-note">行を押すと、その種目のランキングを開きます</small>
        </section>

        <section className="my-card">
          <h2 className="my-card__title">OB駅伝</h2>
          {ob && ob.plays > 0 ? (
            <p className="my-line">
              挑戦 <b>{ob.plays}回</b>　最高 <b>{ob.bestRank}位</b>　ベスト <b>{ob.bestTimeS !== null ? formatTime(ob.bestTimeS) : '-'}</b>
            </p>
          ) : (
            <p className="my-line">まだ走っていません</p>
          )}
          <Button onClick={() => navigate('ob')}>OB駅伝へ</Button>
        </section>

        <section className="my-card">
          <h2 className="my-card__title">エース（総合の高い順）</h2>
          {cards.length === 0 ? (
            <p className="my-line">選手カードはまだありません。育成モードで選手を卒業させると、カードができます</p>
          ) : (
            <ul className="my-aces">
              {cards.slice(0, 3).map((c) => {
                const r = c.runner;
                return (
                  <li key={c.id}>
                    <RankBadge value={overallOf(r.ability)} />
                    <b>
                      {r.name}
                      <IntlMark on={r.international} />
                    </b>
                    <small className="ob-uni">{UNIVERSITY_MAP.get(r.universityId)?.short ?? ''}OB</small>
                  </li>
                );
              })}
            </ul>
          )}
          <Button onClick={() => navigate('cards')}>選手カードを見る</Button>
        </section>
      </div>
    </div>
  );
}
