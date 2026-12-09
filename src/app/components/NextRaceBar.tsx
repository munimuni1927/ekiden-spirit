import { RACES } from '../../data';

/** 画面の下の帯：次の大会の予告（いまは箱根駅伝の開催月を固定で出す。シーズン進行ができたら差し替える） */
export function NextRaceBar() {
  const r = RACES.hakone;
  return (
    <div className="next-bar" role="note">
      <span className="next-bar__label">次の大会</span>
      <span className="next-bar__name">{r.names.short}</span>
      <span className="next-bar__month">{r.dateRule.month}月</span>
    </div>
  );
}
