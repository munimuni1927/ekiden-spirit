/**
 * OB駅伝モード（docs/spec.md 6-4）：育成モードで卒業させた選手カード（OB）だけでチームを組み、
 * ニューイヤー駅伝（実業団の駅伝）を架空の実業団39チームと走る。
 * オーダー・観戦・結果は大会モードの画面をそのまま使う。
 */
import { IntlMark } from "../components/Parts";
import { useMemo, useState } from "react";
import { RaceSession } from "../../core/race/session";
import { BALANCE } from "../../core/balance";
import { overallOf, rankOf } from "../../core/runner/ability";
import { generateRoster } from "../../core/teams/generate";
import { shortTeamName } from "../../core/online/team";
import { formatTime } from "../../core/runner/performance";
import type { Runner } from "../../core/types/runner";
import { OB_TEAM, RACES, UNIVERSITY_MAP } from "../../data";
import { WORLD } from "../../data/world";
import type { University } from "../../core/teams/generate";
import { Button } from "../components/Button";
import { SxHeader } from "../components/success/Rows";
import { useReady } from "../lib/ready";
import { navigate } from "../lib/router";
import { registerEntry, sessionKey } from "../lib/sessions";
import { showToast, useGame } from "../store/gameStore";
import { canAddIntl, oneIntl } from "../lib/intl";

/** チームを組むのに要るカードの枚数（ニューイヤー駅伝は7区間） */
export const OB_MIN = RACES.newyear.sections.length;
/** 登録できる人数（区間の7人＋補欠） */
const OB_MAX = 12;
/** 走る年度（1月の大会なので、この翌年の元日に走る） */
const OB_SEASON = 2026;

function abil(v: number): string {
  return `${rankOf(v)}${v}`;
}

export function ObEkidenScreen() {
  const save = useGame((s) => s.save);
  useGame((s) => s.rev);
  // マイページで決めたチーム名（なければ「OB選抜」）
  const obTeam: University = save.teamName ? { ...OB_TEAM, name: save.teamName, short: shortTeamName(save.teamName) } : OB_TEAM;
  const cards = useMemo(
    () =>
      [...save.obCards].sort(
        (a, b) => overallOf(b.runner.ability) - overallOf(a.runner.ability),
      ),
    [save.obCards],
  );
  // 留学生は1チーム1人まで（spec 6-19）
  const [ids, setIds] = useState<string[]>(() =>
    oneIntl(cards.map((c) => c.id), cards).slice(0, OB_MAX),
  );
  const [loading, setLoading] = useState(false);
  useReady(!loading);
  const rec = save.obEkiden;
  const race = RACES.newyear;
  const km =
    Math.round(race.sections.reduce((s, x) => s + x.distanceKm, 0) * 10) / 10;

  const toggle = (id: string) =>
    setIds((cur) => {
      if (cur.includes(id)) return cur.filter((x) => x !== id);
      if (cur.length >= OB_MAX) return cur;
      if (!canAddIntl(cur, id, cards)) {
        showToast("留学生は1チーム1人までです");
        return cur;
      }
      return [...cur, id];
    });

  /** trial = お試し：カードのかわりに見本のOBチーム（架空の選手）で走る。戦績には残さない */
  const start = (trial = false) => {
    setLoading(true);
    window.setTimeout(() => {
      try {
        const seed = `ob-${trial ? "trial-" : ""}${Date.now().toString(36)}`;
        const runners: Runner[] = trial
          ? generateRoster(
              { ...OB_TEAM, strength: BALANCE.obTrial.strength },
              seed,
              WORLD.names,
              WORLD.specials,
              BALANCE.obTrial.size,
            )
          : cards
              .filter((c) => ids.includes(c.id))
              .map((c) => {
                const r: Runner = {
                  ...c.runner,
                  id: c.id,
                  universityId: OB_TEAM.id,
                  ability: { ...c.runner.ability },
                  specials: [...c.runner.specials],
                  pb: { ...c.runner.pb },
                  condition: 0,
                  fatigue: 0,
                  isPlayer: false,
                };
                delete r.injury;
                return r;
              });
        const session = new RaceSession({
          // 名前をつけたOBチームを、そのレースのデータに入れて表示に使う（走る選手は overrides の部員）
          world: { ...WORLD, corporates: [...(WORLD.corporates ?? []), obTeam] },
          choice: "newyear",
          season: OB_SEASON,
          seed,
          overrides: {
            rosters: new Map([[OB_TEAM.id, runners]]),
            hakoneStandings: [],
            zennihonStandings: [],
            myTeamId: OB_TEAM.id,
          },
        });
        session.prepare();
        registerEntry("newyear", OB_SEASON, seed, session);
        useGame
          .getState()
          .setObRaceKey(sessionKey("newyear", OB_SEASON, seed), trial);
        navigate("order", {
          race: "newyear",
          season: OB_SEASON,
          seed,
          team: OB_TEAM.id,
        });
      } finally {
        setLoading(false);
      }
    }, 50);
  };

  return (
    <div className="sx-root mg-root">
      <div className="sx-screen ob-screen">
        <SxHeader
          title="OB駅伝"
          onBack={() => navigate("modes")}
          sub={
            <span className="mg-date">{`${race.names.short} ${race.sections.length}区間 ${km}km`}</span>
          }
        />
        {cards.length < OB_MIN ? (
          <>
            <div className="announce__notin ob-locked">
              <b>まだ挑戦できません</b>
              <p>
                選手カードが{OB_MIN}
                枚たまると、OBだけのチームで{RACES.newyear.names.short}に挑めます（今{" "}
                {cards.length}
                枚）。育成モードで選手を卒業させるとカードが増えます。
              </p>
              <Button variant="primary" onClick={() => navigate("success")}>
                育成モードへ
              </Button>
            </div>
            <div className="ob-trial">
              <b>お試しで走ってみる</b>
              <p>
                カードのかわりに、見本のOBチーム（架空の選手
                {BALANCE.obTrial.size}
                人）で{RACES.newyear.names.short}を1回走れます。結果は戦績に残りません。
              </p>
              <Button disabled={loading} onClick={() => start(true)}>
                見本のチームで走る
              </Button>
            </div>
          </>
        ) : (
          <>
            <p className="mg-note">
              卒業したOBで「{obTeam.name}」
              を組み、架空の実業団39チームと元日の駅伝を走ります。{OB_MIN}〜
              {OB_MAX}人を選んでください（区間はこのあと決めます）
            </p>
            {rec && rec.plays > 0 && (
              <div className="mg-status ob-rec">
                <span>
                  <small>挑戦</small>
                  <b>{rec.plays}回</b>
                </span>
                <span>
                  <small>最高順位</small>
                  <b>{rec.bestRank}位</b>
                </span>
                <span>
                  <small>ベスト</small>
                  <b>
                    {rec.bestTimeS !== null ? formatTime(rec.bestTimeS) : "-"}
                  </b>
                </span>
              </div>
            )}
            <p className="mg-note ob-count">
              {ids.length} / {OB_MAX}人
            </p>
            <ul className="mg-list">
              {cards.map((c) => {
                const r = c.runner;
                const on = ids.includes(c.id);
                const uni = UNIVERSITY_MAP.get(r.universityId);
                return (
                  <li key={c.id}>
                    <button
                      type="button"
                      className={`mg-row mg-row--pick ${on ? "is-on" : ""}`}
                      aria-pressed={on}
                      onClick={() => toggle(c.id)}
                    >
                      <span className="mg-check" aria-hidden="true">
                        {on ? "✓" : ""}
                      </span>
                      <span className="mg-row__who">
                        <b>
                          <span className="mg-row__name">{r.name}</span>
                          <IntlMark on={r.international} />
                          <small className="ob-uni">{uni?.short ?? ""}OB</small>
                        </b>
                        <small>
                          総合{abil(overallOf(r.ability))} 速
                          {abil(r.ability.speed)} 持{abil(r.ability.stamina)} 上
                          {abil(r.ability.uphill)}
                        </small>
                        <small>
                          {r.pb.m10000 ? `1万 ${formatTime(r.pb.m10000)}` : ""}
                          {r.pb.half ? ` ハーフ ${formatTime(r.pb.half)}` : ""}
                        </small>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="bottom-bar ob-bar">
              <Button
                variant="primary"
                disabled={ids.length < OB_MIN || loading}
                onClick={() => start()}
              >
                {ids.length < OB_MIN
                  ? `あと${OB_MIN - ids.length}人えらぶ`
                  : `このメンバーで出場（${ids.length}人）`}
              </Button>
            </div>
          </>
        )}
      </div>
      {loading && (
        <div className="sx-loading" role="status" aria-live="polite">
          <span className="sx-loading__dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <b>実業団チームを集めています…</b>
        </div>
      )}
    </div>
  );
}
