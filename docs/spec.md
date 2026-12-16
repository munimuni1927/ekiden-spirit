# 駅伝育成ゲーム 設計書（spec.md）

> 状態：**v0.2（設計承認済み・フェーズ1完了）** ／ 作成日：2026-12-09
> 元になった依頼：`作成指示書①.txt`。このファイルが以後の「仕様の正」となる。変更したらここを更新する。

---

## 0. 前提として決めたこと（判断の記録）

| 項目 | 決めたこと | 理由 |
|---|---|---|
| ゲーム内の開始年度 | **既定は 2027年度入学**（1年目の箱根＝第104回・2028年1月）。設定で変更可 | 第104回から出場枠が変わるため、年度別ルールの切り替えを1周目から体験できる |
| シミュレーションの単位 | **1秒刻み（時間同期）**。コースは100m単位のデータを補間して参照 | 下の 4-1 に詳細 |
| 乱数 | `xoshiro128**`（32bit整数だけで実装でき、環境差が出ない）＋ 文字列シードを `cyrb128` でハッシュ | 同じシード→同じ結果を Node / ブラウザ / スマホで保証 |
| セーブ | `StorageService` は **非同期（Promise）** のインターフェース | アプリ版（Capacitor Preferences / Filesystem）は非同期のため、最初から合わせる |
| 描画 | レース画面は **Canvas 2D を直接使う**（PixiJS は使わない） | 描くものは「高低差グラフ＋点」程度で軽い。依存とバンドルサイズを減らす。重くなったら差し替え可能な作りにする |
| 大学名 | すべて架空。`src/data/universities/*.json` を差し替えれば実名にも変えられる | 指示書どおり |
| 実在大会名 | テキストのみ、`src/data/races/*.json` の `names` に集約 | ロゴ・写真は使わない |

---

## 1. Web で確認した大会ルールの要点（フェーズ1で全項目を再確認してJSON化）

- **箱根駅伝の出場枠が変わる**（関東学連発表・報道）
  - 第103回（2027年1月）まで：シード10 ＋ 予選会通過10 ＋ 関東学生連合 ＝ 21チーム
  - **第104回（2028年1月・記念大会）**：シード10 ＋ **予選会通過15** ＋ 選抜チーム ＝ 26チーム。予選会は全国の大学が参加可能の予定
  - **第105回以降（通常大会）**：シード10 ＋ **予選会通過13** ＋ 関東学生連合 ＝ 24チーム
  - 記念大会は「5年ごと」から「4年ごと」に変更
- **全日本大学駅伝**：熱田神宮西門前〜伊勢神宮内宮宇治橋前、8区間106.8km（1区9.5 / 2区11.1 / 3区11.9 / 4区11.8 / 5区12.4 / 6区12.8 / 7区17.6 / 8区19.7km）
- **出雲駅伝**：6区間45.1km（指示書の値。フェーズ1で要項と照合）

出典（フェーズ1で公式の要項URLに置き換えてJSONに記載する）：
- 報知新聞（excite配信）2026-10-05 / 2026-09-30 の箱根予選会関連記事
- 日本学生陸上競技連合 規約 https://www.iuau.jp/iinkai/kyoka/ekidenkiyaku.pdf

→ ルールを「大会ごと × 回（年度）ごとのルールセット」として持ち、`effectiveFrom / effectiveTo` で切り替える設計にする（3章 `RaceRuleSet`）。

---

### 1-2. フェーズ1の調査で分かったこと（指示書の目安との違い）
- 箱根予選会のエントリーは10〜16人（出走10〜12人、上位10人の合計）。参加資格は10000m 34分00秒以内 または ハーフ 73分00秒以内
- 箱根の繰り上げ：往路は鶴見・戸塚10分、平塚・小田原15分。復路は全中継所20分。当日変更は全体6人・1日4人まで、区間エントリーは正選手10人＋補欠6人
- 記念大会は4年ごと（第104・108・112回）。第104回の選抜チームに順位がつくかは未発表のため、オープン参加と仮定
- 全日本の関東地区選考会は個人の標準記録がなく、8人の10000m持ちタイム合計の上位20校が出場。5月上旬に平塚で夜開催（年により会場・時期が変わる）
- 全日本：区間エントリー8人＋補欠5人、当日変更3人まで、繰り上げは第1〜4中継所10分・第5〜7中継所15分
- 出雲：第38回（2026年）からスタートが9:10に変更。繰り上げ基準は要項に無く、結果から15分と推定
- 日本学生ハーフは2月に丸亀で開催（立川ではなくなった）。関東インカレのハーフは本大会と別日程

## 2. ディレクトリ構成

```
Ekiden-game/
├─ CLAUDE.md                  # 作業ルール（引き継ぎ用。フェーズ1で構成・ルールを追記）
├─ README.md                  # 遊び方・ライセンス表記
├─ docs/
│  ├─ spec.md                 # この設計書
│  └─ data-sources.md         # 大会データの出典一覧（URL・確認日）
├─ public/
│  ├─ assets/                 # 仮グラフィック（あとで差し替え）
│  ├─ manifest.webmanifest    # PWA（フェーズ5で本対応）
│  └─ privacy.html            # プライバシーポリシー（フェーズ5）
├─ src/
│  ├─ core/                   # ★ゲームロジック。React・DOM・localStorage 等に依存しない
│  │  ├─ types/               # 型定義（runner.ts, race.ts, meet.ts, success.ts ...）
│  │  ├─ balance.ts           # ★バランス調整用の数値はすべてここ
│  │  ├─ rng/                 # シード付き乱数
│  │  ├─ runner/              # 能力・ランク・特殊能力の効果・調子・疲労
│  │  ├─ course/              # コースの距離→標高・勾配の補間
│  │  ├─ sim/                 # レースシミュレーション（エンジン本体）
│  │  │  ├─ engine.ts         #   1秒刻みのループ
│  │  │  ├─ pace.ts           #   速度の計算（掛け算の各補正）
│  │  │  ├─ pack.ts           #   集団の判定と効果
│  │  │  ├─ duel.ts           #   抜く／抜かれる（根性判定）
│  │  │  ├─ brake.ts          #   ブレーキ（失速）
│  │  │  └─ commentary.ts     #   実況イベントの生成（文章化は data のテンプレート）
│  │  ├─ race/                # 大会の運営：ルールセット解決、出場校決定、区間エントリー、
│  │  │                       #   当日変更、繰り上げ、順位・シード、予選会・選考会の集計
│  │  ├─ meet/                # 記録会：天気生成、相性（◎○△×）、組分け、結果
│  │  ├─ success/             # サクセス：ターン進行、練習、イベント、部内選考、能力アップ
│  │  ├─ manager/             # 監督モード（フェーズ4）
│  │  ├─ ads/                 # 広告報酬のルール（上限・回数管理。表示はしない）
│  │  ├─ save/                # セーブデータの型・バージョン移行
│  │  └─ services/            # StorageService / AdService の「インターフェースだけ」
│  ├─ data/                   # ★固有名詞・数値データ（JSON）。コードを触らずに差し替え可能
│  │  ├─ races/               #   hakone.json, hakone-qualifier.json, zennihon.json,
│  │  │                       #   zennihon-kanto-selection.json, izumo.json
│  │  ├─ meets/               #   記録会（日体大記録会、八王子LD、関東インカレ ...）
│  │  ├─ universities/        #   架空の大学
│  │  ├─ abilities/           #   特殊能力の定義
│  │  ├─ events/              #   サクセスのイベント（選択肢つき）
│  │  ├─ characters/          #   仲間キャラ
│  │  └─ commentary/          #   実況テンプレート
│  ├─ platform/               # ★環境ごとの実装（差し替え部分）
│  │  ├─ web/                 #   LocalStorageService, MockAdService, AdSenseH5AdService（adsense.ts）
│  │  └─ capacitor/           #   アプリ版（フェーズ5）
│  ├─ app/                    # React（UI）
│  │  ├─ store/               #   Zustand（core を呼ぶだけ。ロジックは書かない）
│  │  ├─ screens/             #   画面（タイトル、サクセス、観戦 ...）
│  │  ├─ components/
│  │  └─ canvas/              #   レース観戦のCanvas描画
│  └─ main.tsx
├─ tests/                     # Vitest（core のテスト中心。データ検証テストも置く）
└─ scripts/                   # データ検証・バランス確認用のスクリプト（Nodeで実行）
```

**依存の向き**：`app → core`, `platform → core/services`, `core → data（JSONの読み込みのみ）`。
`core` から `app` / `platform` を import したらテストで落とす（依存チェックのテストを1本置く）。

---

## 3. 主な型定義（案）

### 3-1. 選手

```ts
/** 1〜100。ランク表示は rankOf() で S/A/B/C/D/E/F/G に変換 */
type Stat = number;

interface Ability {
  speed: Stat;        // スピード
  stamina: Stat;      // スタミナ
  guts: Stat;         // 根性
  uphill: Stat;       // 上り適性
  downhill: Stat;     // 下り適性
  stability: Stat;    // 安定感
  judgment: Stat;     // 判断力
  heatTolerance: Stat;// 暑さ耐性
  coldTolerance: Stat;// 寒さ耐性
}

type Rank = 'S' | 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G';

type Condition = 2 | 1 | 0 | -1 | -2; // 絶好調 / 好調 / 普通 / 不調 / 絶不調

type SpecialColor = 'gold' | 'blue' | 'red';

/** 特殊能力の定義（data/abilities/*.json） */
interface SpecialAbilityDef {
  id: string;               // 'mountain_child'
  name: string;             // '山の申し子'
  color: SpecialColor;
  description: string;
  upgradeOf?: string;       // 金特なら元になる青特
  effects: SpecialEffect[]; // 効果は「条件＋補正」のデータで表す（コード分岐を増やさない）
  cost?: Partial<ExpPoints>;// サクセスで取るときの経験点
}

interface SpecialEffect {
  when: EffectCondition;    // 例 { gradient: { min: 0.03 } } / { surface: 'track' } / { packSize: { min: 3 } }
  speedMul?: number;        // 速度補正（例 1.02）
  fatigueMul?: number;      // 疲労の溜まり方
  brakeMul?: number;        // ブレーキ確率
  gutsAdd?: number;         // 競り合い判定
}

interface PersonalBests {
  m5000?: number;     // 秒
  m10000?: number;
  half?: number;
}

interface Runner {
  id: string;
  name: string;             // 架空の名前（自動生成）
  universityId: string;
  grade: 1 | 2 | 3 | 4;
  ability: Ability;
  specials: string[];       // SpecialAbilityDef.id
  condition: Condition;
  fatigue: number;          // 0〜100（疲労の蓄積）
  injury?: { weeksLeft: number; severity: 'light' | 'heavy' };
  pb: PersonalBests;
  isPlayer?: boolean;       // サクセスの主人公
  obCardId?: string;        // 保存済みOBカードから来た選手
}
```

### 3-2. コース・大会・ルール

```ts
interface ElevationPoint { km: number; altitude: number } // 1km ごと（区間の始点0km〜）

interface Section {
  no: number;               // 区間番号
  distanceKm: number;
  startPoint: string;       // 中継所・スタート地点の名前（data で管理）
  endPoint: string;
  elevation: ElevationPoint[];
  elevationEstimated: boolean; // 公式値が無く推定した場合 true
  climate: ClimateNormal;   // 例年の気温・風の傾向
  surface: 'road' | 'track';
}

interface Course {
  id: string;               // 'hakone-ouro'
  sections: Section[];
}

interface ClimateNormal {
  tempC: { mean: number; sd: number };
  humidity: { mean: number; sd: number };
  wind: { meanMs: number; sd: number; prevailingDeg?: number };
  isNight?: boolean;
}

interface Weather {
  tempC: number;
  humidity: number;
  windMs: number;
  windDeg: number;
  sky: 'sunny' | 'cloudy' | 'rain' | 'snow';
}

/** 大会の定義（年度に依存しない部分） */
interface RaceDef {
  id: 'hakone' | 'hakone-qualifier' | 'zennihon' | 'zennihon-kanto-selection' | 'izumo';
  names: { official: string; short: string };
  format: 'ekiden' | 'qualifier-half' | 'track-selection';
  monthDay: string;         // 目安の開催日（'01-02' など）。年ごとの日付は ruleSets 側
  days: RaceDayDef[];       // 箱根なら往路・復路の2日
  ruleSets: RaceRuleSet[];
  sources: DataSource[];
}

interface RaceDayDef { id: string; label: string; courseId: string; sectionNos: number[] }

/** 回（年度）ごとに変わるルール */
interface RaceRuleSet {
  id: string;               // 'hakone-104'
  effectiveFrom: number;    // 適用開始の回 or 年度（例：大会回 104）
  effectiveTo?: number;
  isMemorial?: boolean;     // 記念大会
  field: {
    seeds: number;          // シード校数
    qualifiers: number;     // 予選会通過校数
    selectTeam?: { name: string; counted: boolean }; // 連合・選抜チーム（順位に数えるか）
    regionalSlots?: { region: string; count: number }[]; // 出雲・全日本の地区枠
    invited?: number;
  };
  entry: {
    teamEntryMax: number;   // チームエントリー（例 16）
    sectionEntry: { regulars: number; reserves: number }; // 区間エントリー（正選手＋補欠）
    changeDay: { maxChanges: number; perDayMax?: number }; // 当日変更
  };
  relay: {
    kuriage: { relayPointIndex: number; minutesBehindLeader: number }[]; // 繰り上げスタート
    secondDayStart?: { gapCarry: true; simultaneousIfBehindMin: number }; // 復路の時差・一斉
  };
  awards: { dayWins: boolean; overall: boolean; sectionAward: boolean };
  nextSeedCount: number;    // 次回シード権を得る順位
}

/** 予選会・選考会 */
interface QualifierRule {
  maxStartersPerTeam: number; // 箱根予選会：12
  countedTop: number;         // 上位10人の合計
  heats?: { count: number; runnersPerTeamPerHeat: number }; // 全日本選考会：4組×2人
  passingTeams: number;       // ルールセットから参照
  entryStandard?: { event: keyof PersonalBests; maxSec: number }; // 参加標準記録
}

interface DataSource { url: string; checkedAt: string; note?: string } // 'YYYY-MM-DD'
```

### 3-3. 記録会

```ts
interface Meet {
  id: string;               // 'nittai-ld-june'
  names: { official: string; short: string };
  month: number; week?: number; // 開催時期（ゲームのカレンダーに配置）
  events: ('m5000' | 'm10000' | 'half')[];
  venue: { name: string; surface: 'track' | 'road' };
  climate: ClimateNormal;
  levels: MeetHeatLevel[];  // 組（レベル別）
  entryCondition?: { event: keyof PersonalBests; maxSec: number };
  entryLimit?: number;
  sources: DataSource[];
  estimated?: string[];     // 推測で決めた項目名のリスト
}

interface MeetHeatLevel {
  label: string;            // '最終組'
  targetPacePerKm: number;  // 秒/km
  fieldSize: number;        // 人数（集団走◎の判定に使う）
  minPb?: number;
}

type Affinity = '◎' | '○' | '△' | '×';
interface MeetForecast { weather: Weather; affinity: Affinity; reasons: string[] }
```

### 3-4. レースの状態（シミュレーション）

```ts
interface RaceConfig {
  raceId: RaceDef['id'];
  edition: number;          // 第何回
  dayId: string;
  seed: string;
  teams: TeamEntry[];       // 出場チームと区間オーダー
  weather: Weather[];       // 区間ごと
}

interface TeamEntry {
  universityId: string;
  order: { sectionNo: number; runnerId: string }[];
  reserves: string[];
  directives: Record<number, number>; // 区間ごとの監督指示の残り回数
}

interface RunnerRaceState {
  runnerId: string;
  teamId: string;
  sectionNo: number;
  distanceM: number;        // 区間内の位置
  speedMs: number;
  energy: number;           // 残りの余力（疲労で減る）0〜1
  braking?: { untilS: number; mul: number };
  packId?: number;
  finishedAtS?: number;
}

interface RaceState {
  config: RaceConfig;
  t: number;                // 経過秒（その日のスタートから）
  rngState: RngState;
  active: RunnerRaceState[];
  teamTimes: Record<string, number>; // 累計
  log: RaceEvent[];         // 実況・速報の元
  finished: boolean;
}

type RaceEvent =
  | { t: number; type: 'pass'; by: string; passed: string }
  | { t: number; type: 'brake'; runnerId: string }
  | { t: number; type: 'relay'; teamId: string; sectionNo: number; rank: number }
  | { t: number; type: 'kuriage'; teamId: string; relayPoint: string }
  | { t: number; type: 'split'; atKm: number; standings: string[] }   // 予選会の通過速報
  | { t: number; type: 'directive'; teamId: string; kind: Directive };

type Directive = 'push' | 'hold' | 'chase';   // 行け / 抑えろ / 前を追え

interface RaceResult {
  standings: { teamId: string; totalS: number; rank: number }[];
  sectionResults: { sectionNo: number; runnerId: string; timeS: number; rank: number; record?: 'section-record' }[];
  dayWins?: Record<string, string>;      // 往路優勝・復路優勝
  nextSeeds: string[];
}
```

### 3-5. サクセス（育成モード）

> フェーズ3で実装した形（実際の型は src/core/types/success.ts、本体は src/core/success/game.ts）：
> - **1ターン＝半月**（4年で96ターン）。週ごと（208ターン）だと 40〜60 分に収まらないため。4月前半がターン0
> - 経験点は スピード点・持久点・技術点・精神点 の4種類。能力ごとに使う割合と費用は balance.ts の success
> - 練習は7種類＋練習レベル（同じ練習を続けると伸びが良くなる）。仲間が来ている練習は友情ボーナス
> - 大会は大学の出場が決まっていて、部内選考（予想タイム＋持ちタイム＋監督の評価）で選ばれたら出場。箱根は大学が出られなくても連合チームに選ばれることがある
> - 部内選考には選考レース（調子で上下する）の結果も入り、予想タイムでは外れていた選手が入る「下剋上」が起きる。監督がときどき定員のすぐ外の1〜2年生（自分は監督の評価が高いほど選ばれやすい）を「大抜擢」する（数値は balance.ts の selectionTrial*・selectionBakuteki*）
> - 駅伝で区間を走る選手（登録メンバーのうち10人など）も、選考レースの出来（orderTrialWeight 倍で効かせる）で補欠と入れかわり、監督がときどき補欠の1〜2年生・自分を区間に大抜擢する（orderBakutekiChance）。登録メンバーに入って区間を走らないときは「補欠」として発表する
> - 前年の箱根・全日本の順位を覚えておき、シード校・予選会の出場校を毎年決め直す
> - 記録会は「その組の目安タイム」に合わせて架空の選手を作って走る。天気予報と相性（能力・特殊能力）を事前に見られる
> - イベント・仲間・合宿地は src/data/success/*.json（コードを触らずに追加できる）

```ts
interface ExpPoints { speed: number; endurance: number; technique: number; mental: number }

type TrainingId = 'jog' | 'pace' | 'interval' | 'hill' | 'long' | 'strength' | 'rest';

interface SuccessState {
  version: number;
  seed: string;
  rngState: RngState;
  startYear: number;        // 入学年度
  week: number;             // 0〜207（4年×52週）
  universityId: string;
  universityTier: 'powerhouse' | 'mid' | 'new'; // 難易度
  player: Runner;
  stamina: number;          // 体力ゲージ 0〜100
  exp: ExpPoints;
  teammates: Runner[];      // 部の他メンバー（AI）
  companions: { charId: string; bond: number }[]; // 仲間キャラ6〜8人
  flags: Record<string, number | boolean>;        // イベント進行
  schedule: ScheduledItem[];                      // 年間カレンダー（大会・記録会）
  history: { week: number; kind: string; detail: string }[];
  adRewards: AdRewardLedger;
  pendingEvent?: { eventId: string };
}

interface GameEventDef {   // data/events/*.json
  id: string;
  trigger: { weekRange?: [number, number]; charId?: string; bondMin?: number; flag?: string; chance?: number };
  pages: { speaker?: string; text: string }[];
  choices?: { label: string; effects: EventEffect[] }[];
}

interface ObCard {          // 選手カード（保存）
  id: string;
  createdAt: string;
  runner: Runner;
  overallScore: number;     // 総合評価
  achievements: string[];   // 区間賞など
}
```

### 3-6. サービス（差し替え部分）

```ts
interface StorageService {
  get<T>(key: string): Promise<T | null>;
  set<T>(key: string, value: T): Promise<void>;
  remove(key: string): Promise<void>;
  keys(): Promise<string[]>;
}

type AdPlacement = 'exp_boost' | 'stamina_recover' | 'meet_bonus' | 'ending_bonus';

interface AdService {
  isAvailable(placement: AdPlacement): Promise<boolean>;
  /** プレイヤーのボタン操作からのみ呼ぶ。最後まで再生されたら completed:true */
  showRewarded(placement: AdPlacement): Promise<{ completed: boolean }>;
}

interface AdRewardLedger {   // セーブデータに保存
  date: string;              // 'YYYY-MM-DD'（日付が変わったらカウントをリセット）
  counts: Partial<Record<AdPlacement, number>>;
  lastWatchedAt?: string;
}
```

- 「レース中・イベント中は広告を出さない」は **core 側のガード関数**（`canOfferAd(gameState)`）で判定し、UI はそれが true のときだけボタンを出す。
- 報酬は `showRewarded` の `completed: true` を受けた後に core の `grantAdReward()` で付与。上限・倍率は `balance.ts`。
- 例外：**インタースティシャル広告**（ごほうび無し）だけは、ボタンを押さなくても大会の結果画面を出るときに出る（6-12）。レース中・イベントの途中には出さないのは同じ。

---

## 4. シミュレーションの設計

### 4-1. 単位を「1秒刻み」にした理由
- 駅伝は **集団走・抜く／抜かれる** が重要で、これらは「同じ時刻に誰がどこにいるか」で決まる。100m刻み（距離同期）だと各選手が別々の時刻にいるので、並走の判定がずれる
- 観戦画面の 1x / 4x / 16x 再生と時刻が一致し、描画が素直
- 計算量：箱根の往路 約5.5時間 ≒ 2万秒 × 26チーム ≒ 52万回の更新。予選会（約500人×約1時間）でも約200万回。スマホでも1秒以内で終わる見込み
- コースは 100m 単位に前計算した勾配テーブルを持ち、毎秒の位置から引く。ゴール・中継の時刻は最後の1秒の中で線形補間して 0.1秒単位まで出す

### 4-2. 速度の式
```
速度 = 基本ペース × 疲労補正 × 坂補正 × 気温・風補正 × 調子補正 × 特殊能力補正 × 集団補正 × 指示補正 × (1 + 小さな乱数)
```
- 基本ペース：スピード・スタミナと区間距離から決まる「その距離を走り切れる巡航速度」
- 疲労：余力 `energy` がペースと距離に応じて減る。判断力が高いほど前半の突っ込みすぎを抑える
- 坂：勾配 × 上り適性／下り適性（5区・6区で差が大きく出る）
- ブレーキ：安定感が低いほど確率が上がり、気温・調子でも変動
- 係数はすべて `balance.ts`。実際の区間タイムに合うように調整し、**テストで「区間ごとのトップ層の平均タイムが実際の大会の目安から±5%以内」** を確認する（目安の値は data に出典付きで置く）

### 4-2b. レース展開（2026-12-10）
- 駅伝の1区と一斉スタート（予選会・選考会・記録会）は、前半を集団で様子見し、後半（進み具合85%から）に勝負する。前半はペースを落とし（1区 −3.5%、一斉スタート −1.5%）、ついて行こうとする確率を上げる
- 様子見のあいだは、ついて行けるかを「落としたペース」ではなく「自分の本来のペース」と比べる。集団のペースが力の範囲なら弱い選手もついていけて、そのぶん余力が減り、後半に離れる
- 様子見のあいだ、集団の先頭は後ろの選手より 0.3% 速いペースにとどめて（最大2%まで落として）、飛び出さない
- 様子見のあいだは、余った力をペースに戻さず（ペース配分の強さを1までにする）終盤の勝負にとっておく
- 全日本の選考会（10000m・4組）は組ごとの様子見の強さを大会データ（format.heats.pacingShift）に持つ。下の組ほどチームで固まって走るので遅い（実際の各組トップに合わせた）
- 数値は balance.ts の sim（firstLegPacingShift −3.5%・massStartPacingShift −0.8%・massStartFollowChance・packLeadWait・packLeadMaxSlow 4%）
- 大学ごとの選手の能力は、チームの平均が「強さから決まる平均」からずれたぶんの85%を戻す（balance.ts の teams.rosterNormalize）。たまたま全員が強い大学ができて、往路で2位に5分以上の大差がつくことを減らす
- 実際との比べ方（2026-12-10）：箱根の往路の差（2023〜2026年：2位 0:18〜2:38、4位 2:00〜7:06、10位 約7分、最下位 13〜15分）。シミュレーション20本で2位の差の中央値 0:54・上位1割 3:27、4位の差の中央値 3:15、10位の差の中央値 7:08。選考会の各組トップ・総合1位、予選会の総合1位・通過ライン・個人1位は1%前後

### 4-3. 実況
- core は `RaceEvent` を出すだけ。文章化は `data/commentary/*.json` のテンプレート（例：「{runner}、ここで前を捉えた！」）をシード乱数で選ぶ

---

## 5. 画面一覧と遷移

タイトル → モード選択 →（サクセス）大学選択 → サクセスのメイン（週・カレンダー・能力・体力・練習ボタン）⇄ イベント / 能力アップ / 記録会の選択（天気予報・相性）/ オーダー確認 → レース観戦 → レース結果 → … → 終了・選手カード保存

ほかに：選手カード一覧 / オーダー編成 / 設定（セーブ・データ削除・プライバシーポリシーへのリンク）

- スマホ縦画面を基準（幅 360〜430px）。PCでは中央に最大幅 480px のカラムで表示
- 操作はタップのみで完結（ホバー前提のUIは作らない）。ボタンは最低 44px 四方
- 広告ボタンは他のボタンから離して配置（誤タップ防止）

---

## 6. フェーズの分け方

| フェーズ | 内容 | 完了の条件 |
|---|---|---|
| **1** | 土台（Vite+React+TS+Zustand+Vitest）、型定義、シード乱数、Storage/Ad（モック）、**大会データをWebで調査してJSON化**（三大駅伝＋予選会2種、記録会5〜8件）、レースシミュレーション＋テスト、CLAUDE.md 更新 | UIなしで箱根を1本完走できる。同じシードで同じ結果。区間タイムが実際と大きくずれない |
| **2** | レース観戦画面（Canvas の高低差コース図、順位表、実況、速度切り替え）と結果画面。架空の大学で三大駅伝・予選会を遊べる | ブラウザで4大会＋予選会が遊べる |
| **3** | 最初に UI/UX をパワプロ寄りに作り直す（画面の流れ・操作感・ポップな見せ方を土台にする。キャラの造形・ロゴ・枠の形などパワプロそのものと分かる見た目はまねない）。観戦・結果画面も合わせる。サクセス（練習・体力・経験点・イベント・仲間・合宿・記録会・部内選考・能力アップ・選手カード保存） | 4年間を通しで遊べる（40〜60分）。リロード後もセーブが残る |
| **4-1** ✅ | 土台の手直し：バランス調整（強くなりすぎ。日本記録・学生記録を目安の上限にする）、日本記録・学生記録・大会記録の導入（記録更新の演出）、縦画面でスクロールしなくても遊べる画面 | 4年間で日本記録に届くのはごく一部。主な育成画面が縦画面1枚に収まる |
| **4-2** ✅ | 大事な大会で自分の選手を操作（仕掛ける・抑える・スパートなど。体力ゲージ・メンタルを見て判断）、絆の強い仲間とのタスキリレーで効果アップ | 箱根などで自分の区間を操作して走れる |
| **4-3** ✅ | 3D観戦（Three.js、選手モデルは図形から自作、2Dコース図と切り替え） | 観戦画面で「3D」を選ぶと、道を走る選手を後ろ・横から見られる（docs/ui-design.md 5-12） |
| **4-4** | 監督モード（チーム全体を育てて、オーダーを組み、三大駅伝を戦う） | |
| **5-1** ✅ | 広告の本番のしくみ（AdSense）、プライバシーポリシー・規約・ads.txt、PWA本対応 | 6-7 |
| **5-2** 🔧 | Capacitor でスマホアプリ（AdMob） | 6-8。形は完成、実機での確認はこれから |
| **5-3** ✅ | オンライン駅伝（みんなのOBチームと走る・週替わりの大会とランキング） | 6-9 |
| **5-4** ✅ | オンラインの個人種目（1500m〜マラソンの7種目を自分で操作して走る・種目ごとのランキング） | 6-10 |
| **5-5** ✅ | 自分のチーム名（OB駅伝・オンライン）、マイページ、見やすいランキング | 6-11 |

各フェーズの最後に `npm run build` と `npm test` を通し、git にコミットして報告する。

### 6-1. あとで取り入れる要望（2026-12-10 受付。良いタイミングで入れる）

| 要望 | 入れる時期の案 | メモ |
|---|---|---|
| セーブの引き継ぎ（PCと携帯でカード・続きを移す。引き継ぎコードを書き出し→貼り付け） | 4-8 ✅ | 6-6 にまとめた |
| 3D観戦をもっと駅伝らしく（タスキ渡し・沿道や景色・カメラの切り替え） | 4-9 ✅ | 車列・テレビのカメラ・抜いた字幕と並走・雨や雪と日ざし。画面は docs/ui-design.md 5-20 |
| 音（効果音・BGM。自作の合成音、設定でオンオフ） | 4-10 ✅ | 画面は docs/ui-design.md 5-21、本体は src/app/audio/ |
| はじめての人向けの説明（育成・監督の最初に短い案内） | 4-11 ✅ | 育成・監督のはじめと、はじめて自分で走るときに一度だけ。画面は docs/ui-design.md 5-22 |
| 携帯の縦・横、パソコンに合わせた画面（観戦で順位が見えない問題も） | 4-7 ✅ | ui-design.md 5-18 |
| 監督モード：A・B・Cで別の大会・記録会に出る | 4-7 ✅ | 6-3 の「4-7」 |
| 選手の自己ベストと特徴を、選ぶ画面で見られる | 4-7 ✅ | ui-design.md 5-19 |
| 世界大会（日本代表） | 4-6 ✅ | 6-5 にまとめた |
| 卒業した選手がOBとしてたまり、OBでニューイヤー駅伝（実業団）に挑む | 4-5 ✅ | 育成モードの選手カードを「OB」として保存 → 実業団チームを組む。ニューイヤー駅伝のコース・ルールはWebで調べてJSON化 |
| 大事な大会で自分の意志で走る | 4-2 ✅ | 6-2 にまとめた |
| 絆の強い仲間とのタスキリレー | 4-2 ✅ | 6-2 にまとめた |

### 6-2. 自分で走る・絆リレー（フェーズ4-2）

育成モードの大会（三大駅伝・予選会・選考会）で、自分の区間が来たら一時停止して「あなたの出番！」を出す。走っている間は監督の指示の帯の代わりに操作パネルを出し、再生は等速にする（走り終えたら元の速さに戻す）。数値は `balance.ts` の `control`。

| 操作 | 気力 | 効き目 |
|---|---|---|
| ペース 抑える／ふつう／攻める | 0 | 力の入れ具合を ±3%。抑えると気力が多く戻り（×1.8）、攻めると戻りが少ない（×0.3） |
| 仕掛ける | 30 | 400m の間、力の入れ具合 +7%。気力で走るので体力（余力）はふだんどおりしか減らない |
| ついていく | 20 | すぐ前（120m 以内）の選手に 2km の間必ずついて行こうとし、ついて行ける速度差が +3% |
| スパート | 25 | 残り 3km から出せる。ふつうのスパートより +3% 強いが、そのぶん体力が減る |

- 体力：0.2 を切ると失速しはじめる（エンジンの余力そのもの）
- 気力：はじめは 40 + 0.4×根性（最大100）。1km ごとに 6 戻る。抜くと +4、抜かれると −6。15 を切ると気持ちが切れて少し遅くなる（自分で操作したときだけ）
- 絆リレー：仲間（同期・先輩・後輩。マネージャーと監督は走らない）は、同じ学年の部員の1人と結びつき、その名前で走る。自分と仲間のあいだでタスキをつなぐと、受けた側がその区間だけ「絆の段階 × 0.6%」速くなり、気力も段階×10 多く始まる。繰り上げスタートでは起きない
- 目安：20km で気力を上手に使うと、何もしないより 20 秒ほど速い

### 6-3. 監督モード（フェーズ4-4）（2026-12-11 決定）

**ひとことで**：架空の大学の監督になり、部員30〜40人を何年もかけて育て、オーダーを組んで三大駅伝の優勝を目指す。育成モードが「1人の4年間」なら、監督モードは「チームの10年」。

**1年の流れ**（育成モードと同じ「1ターン＝半月・1年24ターン」を使う）
- 4月：新入生が入る／記録会シーズン → 6月：全日本の選考会 → 夏合宿 → 10月：出雲・箱根予選会 → 11月：全日本 → 1月：箱根 → 3月：卒業・年度のふり返り
- 1年は 10〜15分で遊べるくらい。大会のない月は「まとめて進める」も押せる

**監督がすること**
| 仕事 | 中身 | 使い回すもの |
|---|---|---|
| 練習の方針 | ターンごとに、チームを A（主力）・B（中堅）・C（育成）の3グループに分けて、グループごとに練習（スピード・持久・坂・ロング・休養など）を選ぶ。疲れと怪我の危険が全員分ある | 育成モードの練習・体力・怪我 |
| 個別に声をかける | 1ターンに1〜2人まで。調子を上げる・悩みを聞く（イベント）・特殊能力のコツ | 育成モードのイベント |
| 記録会に出す | 誰をどの組に出すか。持ちタイムが伸びると部内の評価と大学の評判が上がる | 記録会 |
| 合宿 | 夏に合宿地を選ぶ（予算を使う） | 合宿地データ |
| メンバー・オーダー | 登録メンバー（16人など）を選び、区間オーダーを組む。当日変更（補欠と入れかえ）もできる | オーダー画面・部内選考 |
| レース中の指示 | 走っている自チームの選手に「行け・抑えろ・追え」の指示（回数に限りあり） | 観戦画面の監督の指示（push/hold/chase） |
| スカウト | 秋〜冬に、架空の高校生の一覧から勧誘する。大学の評判（成績で上下）と熱意で、来てくれるかが決まる | 選手の自動生成 |

**勝ち負け・おわり**
- 目標は年ごとに出る（例：1年目「箱根予選会を通過」→ 強くなると「シード権」「優勝」）。達成で評判と予算が上がる
- 年数は「10年」か「終わりなし」を選ぶ（案）。年度のふり返りで、大学記録・区間賞・歴代の名選手を残す

**作る順番（案）**
1. **4-4a**：部員の一覧と1年の流れ、グループ練習、記録会、三大駅伝・予選会（オーダーは今の画面）。新入生は毎年自動で入る ✅（2026-12-11。本体は src/core/manager/game.ts、数値は balance.ts の manager。部員は24人で始まり毎年6人入る。練習の経験点を能力の伸びに直し、高い能力ほど伸びにくい。ふつうに練習すると AI の大学と同じくらい、きつく練習すると少し上を保てる）
2. **4-4b**：スカウト・大学の評判・予算・年ごとの目標、複数年と年度のふり返り ✅（2026-12-11）
   - 評判 0〜100：はじめは大学の強さ。大会ごとに少し上下し、年度末に箱根の順位から決まる値（100 − 3.5×順位、出られなければ30）へ3割近づく。目標の達成で+3、未達で−3
   - 予算（万円）：毎年4月に 300 + 6×評判 が入る。持ちこしは1年分の2倍まで。目標を達成すると +200
   - 年の目標：前年の箱根がシード外なら「予選会通過」、6〜10位なら「シード権」、2〜5位なら「3位以内」、優勝なら「総合優勝」
   - 夏合宿：7・8月に合宿地（育成モードと同じ4か所）を選ぶ（250万円）。8月の練習が合宿地の倍率で伸びる
   - スカウト：9月〜1月に高校生12人の候補。8人まで勧誘（1人40万円）。来てくれる見込みは★が高いほど低く、評判が高いほど高い。返事は2月、4月に入部。足りない人数は一般入部（大学の1年生の平均より少し弱い）
   - 年度のふり返り：4月（と最後の年の終わり）に、目標の達成・大会の結果・評判の変化・来年の予算・卒業生と新入生を出す
   - 確かめ（8年、きつめの練習）：強豪は箱根3〜11位くらい。新興の大学はスカウトしないと箱根18〜22位か予選落ち、スカウトすると5〜9位まで上がる
3. **4-4c**：個別の声かけイベント、レース中の指示の回数制限、など ✅（2026-12-11）
   - 信頼 0〜100：部員ごとに持つ。はじめ40、毎ターン0.5ずつ下がる（20より下には下がらない）
   - 声かけ：1ターンに2人まで（1人1回）。部員一覧で名前を押す。「励ます」（調子が上がる見込み 35%＋信頼×0.5%、信頼+3）、「話を聞く」（信頼+8・体力+5）、「コツを教える」（まだ持っていない青特を覚える見込み 5%＋信頼×0.5%、信頼+2）
   - 相談イベント：毎ターン35%で、条件に合う部員が相談に来る（調子が悪い・疲れている・怪我・1年生の春・4年生・育成グループ・だれでも）。文と選択肢は src/data/manager/talks.json。選択肢に見込みがあるものは信頼が高いほど成功しやすい。答えずに進めると信頼−5
   - レース中の指示：監督モードでは、走っている部員の信頼で回数が決まる（35未満は1回、70未満は2回、それ以上は区間の上限の3回）。観戦画面の残りの丸もその数になる

4. **4-7**：グループごとに別の大会・記録会 ✅（2026-12-11）
   - 記録会：同じターンに A・B・C をそれぞれ別の記録会・種目に出せる（1グループは1ターンに1回）。出たグループはそのターンは練習しない。選ぶとき、グループの中でその種目のいちばん速い持ちタイムを出す
   - 大会の登録メンバー：「おすすめ」のほか「A中心・B中心・C中心・B・C」で、そのグループから予想タイム順に選ぶ（足りない分はほかの部員から）。一覧にグループの札を出す
   - 大会の週：大会が済んだら、走らなかった部員（駅伝の補欠を含む）のグループを記録会に出せる。大会を走った部員は出られない
   - セーブ：`meetsDone`（グループ → 記録会）と `raceRan`（大会を走った部員）。古いセーブの `meetGroup` もそのまま読める

**決めたこと（2026-12-11）**
- 年数：始めるときに「10年」か「終わりなし」を選ぶ
- 練習：A（主力）・B（中堅）・C（育成）の3グループごとに選ぶ。グループの入れかえは部員一覧から
- スカウト：軽く。秋〜冬に出る高校生の候補から選んで勧誘し、大学の評判で来てくれるかが決まる
- 育成モードの選手（選手カード）は監督モードに入れない（2つのモードは別々）。4-4c の「選手カードを入部させる」はやめる

### 6-4. OB駅伝（フェーズ4-5）（2026-12-11）

**ひとことで**：育成モードで卒業させた選手カード（OB）だけでチームを組み、元日のニューイヤー駅伝（全日本実業団対抗駅伝）を、架空の実業団39チームと走る。

**決めたこと**
- チームは選手カードだけ（7枚たまるまで挑戦できない）。7〜12人を選んで登録し、区間はオーダー画面で決める
- 入り口はモード選択の「OB駅伝」。オーダー・観戦（3D）・結果は大会モードの画面をそのまま使う。大会モードの一覧には出さない
- OB の能力はカードのまま（伸びも衰えもしない）。チーム名はマイページで自分で決められる（決めていなければ「OB選抜」。6-11）
- 戦績（挑戦回数・最高順位・ベストタイム・直近10回）をセーブに残す（SaveData.obEkiden）

**大会データ**（src/data/races/newyear.json）
- 7区間100.0km：群馬県庁→高崎（12.3）→伊勢崎（21.9）→尾島・三菱電機群馬工場（15.3）→太田（7.6）→桐生（15.9）→西久保（11.4）→群馬県庁（15.6）。9:15スタート、40チーム
- 実際は外国人選手が4区だけ走れる。ゲームには外国人選手がいないので4区の区間賞は実際より遅い
- 冬の北西風（からっ風）を後半ほど強くし、赤城山のすそ野の起伏を足した（推定）
- 繰り上げ（10分）・登録人数は公式の資料が見つからず推定。区間の中央値も推定

**実業団チーム**（src/data/corporate/teams.json）
- 架空の39チーム。強さは大学と同じものさしで90〜71。部員16人を自動で作る
- 確かめ（6本の平均。シミュ÷実際）：区間賞は 0.98〜1.01、中央値は 0.96〜1.02、優勝タイムは 0.999
- 強い大学の4年生くらいのOB（総合A80前後）を12人そろえると、5位前後

**お試し（2026-12-11 追加）**：カードが7枚に足りないときは、OB駅伝の画面に「見本のチームで走る」を出す。架空の選手10人（強さは実業団の真ん中くらい＝80。balance.ts の obTrial）の見本チームで1回走れる。結果は戦績（挑戦回数・最高順位）に残さない

### 6-6. セーブの引き継ぎ（フェーズ4-8）（2026-12-12）

**ひとことで**：PCと携帯でセーブが別々なので、設定画面の「引き継ぎ（PC ⇄ 携帯）」で、セーブを1本の文字（引き継ぎコード）にして移す。サーバーは使わない。
- 送る側：「引き継ぎコードを作る」→「コピー」か「ファイルに保存」（.txt）。LINEのメモやメールで自分に送るなどして、もう一方の端末へ
- 受ける側：コードを貼り付けて（または「ファイルから」）「読み込む」→ 中身（カードの枚数・育成／監督の途中・OB駅伝の回数）を見て、読み込み方を選ぶ
  - **選手カードだけ足す**（はじめに選ばれている）：この端末のデータはそのまま。同じカードは足さない
  - **すべて置きかえる**：セーブをまるごと置きかえる（この端末の分は消える）。広告の回数（今日あと何回）だけはこの端末の分を残す
- コードの形：`EKD1.` ＋ JSON を deflate で圧縮して base64url にした文字（育成の途中＋カード8枚で約2万字。元の約3分の1）。deflate の検査の数で、途中が欠けたコードは読み込まない。貼るときの空白・改行は無視
- 本体：包みの形・確認・合わせ方は `src/core/save/transfer.ts`、文字への変換は `src/app/lib/transferCode.ts`、画面は `src/app/screens/settings/Transfer.tsx`

### 6-5. 世界大会（日本代表）（フェーズ4-6）（2026-12-11）

**ひとことで**：育成モードで成績を残すと日本代表に選ばれ、3年・4年の夏に「世界学生大会」のハーフを、卒業後に「世界選手権」の10000mを、自分で操作して走る。

**決めたこと**
- 在学中（3年・4年の夏、7月後半）は世界学生大会、卒業後は世界選手権の「おまけの1レース」
- 代表は記録と結果で自動で決まる。基準は「予定」のシートの「日本代表」の欄に出し、満たしたものに ✓ をつける
  - 世界学生大会（6月前半に決まる。どれか1つ）：学生ハーフ（この1年）の先頭の組で3位以内／ハーフ 1:01:30 以内／10000m 28:00.0 以内／三大駅伝（この1年）で区間賞
  - 世界選手権（4年間を終えたときに決まる。どれか1つ）：10000m 27:30.0 以内／5000m 13:10.0 以内／世界学生大会で優勝
- 走り方は予選会と同じ一斉スタート（3D観戦・自分の操作つき）。国をチームとして扱い、世界学生大会は3人の合計で団体の順位、世界選手権は国の中のいちばん上の選手で並べる
- 日本チームは自分＋架空の代表2人（世界学生大会はほかの大学、世界選手権は実業団）。外国の選手は架空の名前（実在選手名は使わない）
- 大会名は一般名（「世界学生大会」「世界選手権」）。実際は2年に1回だが、ゲームでは毎年ある扱い
- 代表に選ばれると経験点（全部に +20）、メダル（3位以内）で +40。実績に「日本代表」「金メダル」などが残る
- 卒業後のターン：見出しは「卒業後」「最後のレース」。練習・イベントはなく、大会のあとはそのまま4年間のふり返りへ（「卒業後」のカードが出る）
- 世界大会は大会モードの一覧には出さない

**大会データ**（src/data/world/student.json・champs.json。中身は予選会と同じ形に、国・名前・選考の基準を足した WorldRaceData）
- 世界学生大会：2025年の男子ハーフ（優勝 1:02:29、団体は日本が 3:07:52 で金）に合わせた。14か国、1か国2〜3人
- 世界選手権：2022・2023年の決勝（優勝 27:27・27:51）に合わせた。2025年（28:55）は暑さの中のスローペースなので参考
- 国の強さ（level）は `npx vite-node scripts/calibrate-world.ts 12` で確かめる。12本の平均：世界学生大会の優勝 1:02:07、世界選手権の優勝 27:45、架空の日本代表は世界選手権でだいたい10〜20位
- 自動で4年間遊ばせると（8本）、世界学生大会に選ばれたのは5本、世界選手権は2本

---

### 6-7. 公開と収益化（フェーズ5-1）（2026-12-12）

**ひとことで**：本物の広告（Google AdSense のリワード広告）をつなぐしくみ、プライバシーポリシー・利用規約、PWA（ホーム画面に置ける・電波がなくても開ける）。

- **運営者**：MUNIMUNIQ（https://munimuniq.com/ ）、問い合わせは contact@munimuniq.com。ページは `public/privacy.html`・`public/terms.html`（見た目は `public/legal.css`）。タイトル画面の下と設定の「その他」からリンク
- **広告**：`src/platform/web/adsense.ts`（AdSense の H5 ゲーム向け広告。adBreak の type: 'reward'）。
  - 番号は `.env` の `VITE_ADSENSE_CLIENT`（ca-pub-2843404266198359。公開してよい値）。公開版で `.env.production` の `VITE_ADSENSE_LIVE=1` なら本物の広告、0 のあいだは見本の広告（MockAdService）。**AdSense の審査が通ったら 1 にする**
  - 番号があると、ビルドのときに `ads.txt` と `<meta name="google-adsense-account">` も自動で入る（vite.config.ts）
  - 広告のコードが読めない（広告ブロックなど）ときは、広告のボタンを出さない（ストアの adsReady）。在庫が無いときは「いま広告を出せません」で、回数は減らない
  - 広告を見ている間は、ゲームの音を止める
  - URL に `adtest=1` を付けると、Google のテスト広告を出す（開発中も番号があれば確認できる）
  - 出す場所は今までどおり、プレイヤーが「▶広告」を押したときだけ（3章の決まり）
- **PWA**：`public/manifest.webmanifest`、アイコンは `npx vite-node scripts/make-icons.ts` で `public/assets/icon.svg` から作る。サービスワーカーは `pwa/sw.template.js` をもとに、ビルドのときに `dist/sw.js`（ファイルの一覧つき・約1.5MB）を作る。公開版だけ登録する
  - ページは「まずネット」、ほかのファイルは「しまった分を先に」。新しい版を出すと、次に開いたときに新しくなる
- **公開のときに人の手でやること**（コードではできない）
  1. ✅ ゲームを https://ekispi.munimuniq.com に置いた（2026-12-12。DNS は Cloudflare の CNAME、Proxy は灰色＝DNS only）
  2. ✅ AdSense に munimuniq.com を登録。ポータルに ads.txt と確認用の meta を置いた。→ 審査の結果を待つ。通ったら H5 ゲーム向け広告（Ad Placement API）も申し込む
  3. 審査が通ったら `.env.production` の `VITE_ADSENSE_LIVE` を 1 にしてデプロイ
  4. ✅ munimuniq.com/ads.txt（ポータルのリポジトリ C:\Users\yuito\Documents\munimuniq-portal の public/ads.txt）
  5. AdSense の「プライバシーとメッセージ」で、欧州向けの同意のメッセージ（GDPR）を有効にする
- **5-2**：Capacitor でスマホアプリ（AdMob）。6-8 を参照。

### 6-8. スマホアプリ（フェーズ5-2）（2026-12-12）

- **しくみ**：Capacitor 8（Node 22 で動く版。9 は Node 24 が要る）。ブラウザ版の dist をそのままアプリに入れる。アプリの ID は **com.munimuniq.ekispi**、名前は「えきすぴ」。設定は `capacitor.config.json`
- **アプリだけの違い**（`src/platform/capacitor/`）
  - セーブ：Capacitor の Preferences（端末のアプリ用の保存場所）。`PreferencesStorageService`
  - 広告：AdMob のリワード広告（@capacitor-community/admob）。`AdMobAdService`。起動時に初期化・同意の確認（欧州など）・iPhone の追跡の確認をして、広告を1本読み込んでおく。最後まで見て Rewarded が来たときだけごほうび
  - サービスワーカーは使わない。viewport-fit=cover を外して、時計の帯・ノッチにゲームが重ならないようにする
  - Android の「戻る」ボタン：前の画面へ。タイトル画面ならアプリを裏へ回す
  - 選び分けは `gameStore.ts` の `Capacitor.isNativePlatform()`
- **広告の番号**
  - アプリの番号（App ID）：Android は `android/app/src/main/res/values/strings.xml` の `admob_app_id`、iPhone は `ios/App/App/Info.plist` の `GADApplicationIdentifier`。**いまは Google のテスト用**
  - リワード広告ユニット：`.env` の `VITE_ADMOB_REWARDED_ANDROID` / `VITE_ADMOB_REWARDED_IOS`。本物の広告は `.env.production` の `VITE_ADMOB_LIVE=1`（それまではテスト広告。自分で本物の広告を押すと規約違反）
- **アイコン・起動画面**：`npx vite-node scripts/make-app-icons.ts`（public/assets/icon.svg から。iPhone のアイコンは透明なし）
- **作り方**
  - 中身を変えたら `npm run cap:sync`（ビルドしてアプリに写す）
  - Android：Android Studio を入れて `npm run cap:android`（Android Studio が開く）→ ▶ で実機かエミュレーターに入れる。ストア用は Build → Generate Signed App Bundle（鍵のファイルはなくさない・Git に入れない）
  - iPhone：Mac で `npm install` → `npm run build` → `npx cap sync ios` → `npx cap open ios`（Xcode）。Windows で作るときは `npm run build` → `npx cap sync ios` のあと、ソース一式（`ios/App/App/public` を入れて、node_modules は除く）を zip にして Mac へ（置き場所は `ios-share/`。Git には入れない）。Signing でチームを選んで実機へ。追加のライブラリは Swift Package Manager（CocoaPods は要らない）
- **ストアに出すまで**
  1. AdMob で「えきすぴ」を Android・iOS の2つのアプリとして登録し、リワード広告ユニットを作る → 番号を上の場所に入れる
  2. 実機で遊んで確かめる（画面のふち・戻るボタン・セーブ・テスト広告・音）
  3. Google Play Console（登録料 25ドル）・App Store Connect（年 99ドル）で、アプリの説明・スクショ・プライバシーポリシーの URL（https://ekispi.munimuniq.com/privacy.html）・データの扱い（広告 ID を広告に使う）を書いて提出
  4. ストアに公開されたら、ポータルの app-ads.txt（munimuniq.com/app-ads.txt）に AdMob の行があるか確かめ、ストアの「開発者のサイト」を munimuniq.com にする

### 6-9. オンライン駅伝（フェーズ5-3）（2026-12-12 決定）

**ひとことで**：OBの選手カードで組んだチームをサーバーに登録すると、ほかの人が登録したチームと同じニューイヤー駅伝を走れる（非同期＝同じ時間にいなくてよい）。大会は週替わりで、その週のいちばん良いタイムでランキングに載る。

**決めたこと**
- 遊び方は非同期。相手は「登録されたほかの人のチーム」（強さの近いものから最大15チーム。balance.ts の online）＋足りない分は架空の実業団。チームは OB駅伝と同じく選手カード7〜12枚
- 大会：月曜0時〜日曜24時（日本時間）の1週間で1回（ID は `2026-W50` のような ISO の週）。コースはニューイヤー駅伝。天気・調子はその週で決まったもの（週のシード）で、何回走っても同じ。相手は走るたびに選び直す
- ランキング：その週のいちばん良い総合タイム。上位50と自分の順位。先週の上位も見られる
- 登録するもの：チーム名（10字まで）、カードの選手の名前・能力・特殊能力・自己ベスト。端末ごとに自動で作るID（ランダムの文字）で区別する。アカウント・メールは要らない
- 登録は何度でも上書きできる・取り消せる（サーバーから消える。今週の記録も消える）

**不正を防ぐしくみ**
- タイムは端末から送らない。走り始めるときにサーバーが「出走券」（週・自分のチーム・相手のチームの中身）を作って署名し、走り終えたら「オーダー」と「監督の指示（何秒目に何を出したか）」だけを送る。サーバーは同じレースを最初から再現して（レースは同じシードなら同じ結果になる）、そのタイムを公式記録にする
- 出走券は1回だけ使える（24時間で切れる）。1日に走れる公式の回数は20回まで
- 選手の能力は 1〜100、特殊能力は実在するものだけ、などの形をサーバーでも確かめる
- 公式記録はいつもサーバーの値。ブラウザと Node で小数の計算がほんの少しちがうことがある（確かめたときの差は1兆分の1秒ほど）
- 手元では `npm run dev` のときだけ API が動く（メモリに保存・見本の相手6チームつき）。`npm run play`（vite preview）には API が無いので「準備中」になる
- プライバシーポリシーの2章・利用規約の2章と5章に、オンライン駅伝のことを書いた

**名前の扱い（ほかの人に見える）**
- チーム名に使えない言葉（`src/data/online/ngwords.json`）があると登録できない。選手名にあれば「OB選手1」のように置きかえて登録する
- ランキングの各チームに「通報」と「非表示」。通報が3人分たまったチームは相手に選ばれず、ランキングにも出ない。非表示はその端末だけ（ランキングで名前を隠し、相手にも選ばれない）

**しくみ**
- 本体（純粋なTS）：`src/core/online/`（週の計算・チームの確かめ・レースの組み立てと再現・使えない言葉）。観戦の指示は `EkidenDayViewer.directiveLog` に残る
- サーバー：`server/online/`（API。保存先は Upstash Redis、テストと `npm run dev` ではメモリ）。Vercel では `scripts/vercel-output.ts` がビルドのときに関数 `/api/online/*` を作る（Build Output API。静的なファイルもそこにまとめる）
- 端末側：`OnlineService`（`src/core/services/online.ts`）を `src/platform/web/httpOnline.ts` が実装。アプリ版は https://ekispi.munimuniq.com/api/online を呼ぶ
- 画面：モード選択の「オンライン駅伝」→ `src/app/screens/Online.tsx`。オーダー・観戦・結果は大会モードの画面。結果画面で公式記録を送る

**API**（すべて POST・JSON。`/api/online/<名前>`）
| 名前 | 中身 |
|---|---|
| `status` | 今週の大会・自分のチーム・自分の順位・登録チーム数 |
| `register` | チームを登録（上書き） |
| `unregister` | 登録を取り消す |
| `start` | 出走券（署名つき）をもらう |
| `submit` | オーダーと指示を送る → 公式タイム・今週の順位 |
| `ranking` | 週のランキング（上位50と自分） |
| `report` | 通報 |

**公開のときに人の手でやること**
1. Vercel のプロジェクト → Storage → Upstash の Redis を作って、このプロジェクトにつなぐ（無料プラン）。つなぐと環境変数（KV_REST_API_URL・KV_REST_API_TOKEN）が自動で入る
2. もう一度デプロイ（main にプッシュ）。つなぐまではオンラインの画面に「準備中」と出る

### 6-10. オンラインの個人種目（フェーズ5-4）（2026-12-12 決定）

**ひとことで**：選手カードの選手1人で、個人種目を走る（チームの登録も、カード7枚もいらない。2026-12-12 に変更）。自分で操作して（育成の「自分で走る」と同じ）、種目ごとに週のランキングに載る。

**決めたこと**
- 種目は7つ：1500m・3000m・3000m障害・5000m・10000m（トラック）、ハーフマラソン・マラソン（道路の周回コース）
- 走る選手は、選手カードから1人えらぶ（その種目の目安のタイムが速い順に並べ、いちばん上に「おすすめ」）。カードが1枚あれば走れる
- ランキングに出る名前：チームを登録していればそのチーム名、していなければマイページのチーム名（6-11）、それもなければ「◯◯大OB」（カードの出身大学。使えない言葉があれば「OB」）。選手名はチームの登録と同じく確かめて、だめなら「OB選手1」
- チームを登録していない人は、個人のタブの「個人種目の記録を消す」で今週の記録をサーバーから消せる（登録している人はチームの「登録を取り消す」）
- 相手：ほかの人のチーム（強さの近いものから最大9チーム）から、その種目にいちばん合う選手を1人ずつ＋架空の招待選手（週と種目で毎回同じ顔ぶれ）。人数は種目ごと（1500m 12人〜マラソン 30人。balance.ts の online.solo）
- 自分で操作する：ペース（抑える・ふつう・攻める）・仕掛ける・ついていく・スパート。気力・体力のしくみは育成と同じ（balance.ts の control）
- ランキング：種目ごと・週ごとのいちばん良いタイム（上位50と自分）。トラック種目は 0.1 秒まで出す
- 1日に走れる回数は駅伝とは別に30回

**走力モデルの追加**（balance.ts の performance。5000m〜ハーフの数字は今までと同じ）
- 5000m より短い距離：スピード型ほど速くなる指数（shortRiegel*）。5000m ちょうどで今までの式につながる
- 25km より長い距離（マラソン）：後半の落ち込み（marathonFade*）。スタミナが85より低いほど大きい
- 3000m障害：障害と水濠の分だけ遅い（steepleSlow*）。越えるうまさ＝（上り適性＋安定感）÷2 が高いほど遅れが小さい。日本記録の 3000m と 3000m障害の差（約5.3%）が目安
- 道路の個人種目は周回コースとして、風は向かい風・追い風の平均（コースの向き＝なし）
- 目安の日本記録・学生記録は `src/data/online/records.json`

**種目ごとに出番のカードが変わる（2026-12-13）**：走力モデル（flatTime）は5000mのタイムを速さだけで決め、持久力は距離が伸びたときの落ち方を少し変えるだけなので、速さの高いカード1枚が1500m〜ハーフの全部でいちばん速く、持っているカードの中で「一強」になっていた（速さ95・持久力78のカードが、78・95のカードにハーフでも勝つ）。個人種目だけ、その種目の力 = 速さ ×（1 − 重み）＋ 持久力 × 重み で計算する（balance.ts の online.solo.staminaWeight：1500m 0.1、3000m 0.25、3000m障害 0.3、5000m 0.4、10000m 0.55、ハーフ 0.7、マラソン 0.85）。速さと持久力が同じ選手のタイムは今までと同じ。駅伝・予選会・記録会の計算は変えない
- 例（ほかの能力は同じ）：1500m〜5000m は 95/78 のスピード型、10000m は 88/88 の万能型、ハーフとマラソンは 78/95 のスタミナ型がいちばん速い。カードの一覧の「おすすめ」もこの計算で並ぶ

**1人だけの独走を減らす（2026-12-13）**：はじめの作りでは、招待選手の強さのばらつきが大きく（総合93〜95の選手がまじる）、駅伝と同じ「その日の出来」のばらつきもあって、10000m より長い種目で1人が大差で勝つ「一強」になっていた（1位と2位の差の平均：10000m 17秒、ハーフ 28秒、マラソン 1〜2分。総合90のカードでも10000m 以上はほぼ勝てない）。次のように直した（数字は balance.ts の online.solo）
- 招待選手の上位集団（人数の35%）は、その種目の目安のタイムが「全部の能力が fieldTop（90）の選手」から 0.6% の幅に入るようにそろえる。残りは fieldBottom（72）まで等しく下げる。速さと持久力の差は8まで
- 個人種目だけ、その日の出来のばらつきを駅伝の 0.35 倍にし、前の選手について行く確率を 0.95 にする（集団で進み、終盤の勝負になる）
- 確かめ（6週。招待選手だけ）：1位と2位の差の平均は 1500m 約1秒・5000m 3〜4秒・10000m 5〜7秒・ハーフ 7〜15秒・マラソン 20〜30秒。優勝タイムは 1500m 3:40〜3:47、3000m 7:48〜7:58、3000m障害 8:06〜8:13、5000m 13:29〜13:48、10000m 27:49〜28:33、ハーフ 60:34〜61:11、マラソン 2:09:38〜2:10:22。総合90前後のカードは3回に1〜2回勝つ、86前後は上位〜中ほど

**不正を防ぐしくみ**（駅伝と同じ考え方）
- 走り始めるとき、端末は選手カード1枚の中身（名前・能力・特殊能力・自己ベスト）を送る。サーバーは登録のときと同じように形を確かめる。はじめての人はここでプレイヤーID ができる
- 出走券（`kind: 'solo'`・種目・自分の選手・相手の選手）にサーバーが署名する。端末は「自分の選手に出せた命令と、その秒」だけを送り、サーバーが同じレースを再現する。駅伝の券と個人の券は取りかえられない
- 命令が出せたかどうかで結果が変わらないように、エンジンは「出せた命令」のときだけ操作中の印を付ける

**しくみ**
- レースの組み立て：`src/core/race/solo.ts`（種目・コース・招待選手。RaceSession の `'online-solo'` で世界大会と同じ一斉スタートを使う）
- 出走券・再現：`src/core/online/solo.ts`
- API：`solostart`（種目と選手カード1枚・表示名 → 出走券）、`solosubmit`（命令の記録 → 公式タイム）、`ranking` に `event` を足すと個人種目のランキング
- 画面：オンライン駅伝の「個人」タブ。観戦・結果は大会モードの画面（ui-design 5-24）

### 6-11. チーム名・マイページ・ランキング（フェーズ5-5）（2026-12-12 決定）

**ひとことで**：自分のチーム名を1つ決めて、OB駅伝とオンライン駅伝で使う。マイページで名前と記録をまとめて見る。オンライン駅伝の画面はランキングを主役にする。

**チーム名**
- セーブの `teamName`（10字まで。オンラインのチーム名と同じ確かめ：使えない文字・使えない言葉はだめ。`checkTeamName`）
- 使うところ：OB駅伝のチーム名（決めていなければ「OB選抜」）、オンライン駅伝のチーム登録のはじめの名前、個人種目でチームを登録していないときのランキングの名前
- オンラインでチームを登録すると、その名前がマイページのチーム名にもなる
- マイページで変えると、オンラインで走ったことがある人はサーバーの名前も変える（API `rename`：登録したチームの名前と、今週の駅伝・個人のランキングの名前。先週より前は変えない）。オンラインにつながらないときは変えない（端末とサーバーの名前がずれないように）
- オンラインにチームを登録している人は、名前を空にできない

**マイページ**（モード選択の「マイページ」）
- チーム名の欄と「保存」
- 選手カードの枚数・OB駅伝の最高順位・今週の駅伝の順位
- オンラインの記録：駅伝と個人の7種目の「自己ベスト」（公式記録。週をまたいでこの端末に残す。セーブの `online.bests`）と「今週の順位」（API `status` に `detail: true` をつけると、個人種目の今週の記録も返す）。行を押すとその種目のランキングを開く
- OB駅伝の戦績、エース（総合の高い3人）

**ランキング**
- オンライン駅伝の画面を開くと、はじめはランキング（タブの順は ランキング／駅伝／個人／チーム）
- 種目は「駅伝＋7種目」のボタン（プルダウンをやめた）、週は「今週／先週」の切りかえ
- 自分の順位の帯（「あなた 3位 / 48人 3:45.0」）と、その種目を走るボタン（押すと駅伝か個人のタブへ。個人は種目をえらんだ状態で）
- 行：順位の丸（1〜3位は金・銀・銅）、名前（個人種目は選手名、その下に小さくチーム名）、タイムとトップとの差。自分の行は「あなた」の札。上位50に入っていなければ、いちばん下に「…」と自分の行

### 6-12. インタースティシャル広告（2026-12-17 決定）

**ひとことで**：ごほうびの無い全画面の広告を、大会の結果画面を出るときに、3分に1回まで出す。アプリ（AdMob）とブラウザ版（AdSense）の両方。

- **出す場所**：大会の結果画面（`Result.tsx`）のボタンで次の画面へ進むとき（つづける・監督室にもどる・モード選択へ・オンライン駅伝／OB駅伝にもどる・もう一度観る・大会選択へ）。育成・監督・OB駅伝・オンライン・大会モードのすべての大会、予選会・記録会・個人種目も同じ画面なので対象。広告が閉じられてから次の画面へ進む。待つあいだはボタンを押せない
- **出さないとき**（`src/core/ads/interstitial.ts`、数値は balance.ts の `ads.interstitial`）
  - アプリ・ページを開いてから3分（`afterLaunchS`）
  - 前のインタースティシャルから3分（`minIntervalS`）
  - リワード広告を見てから3分（`afterRewardedS`）
  - 時刻はセーブに残さず、開くたびに数えなおす
  - 広告の用意ができていないとき・在庫が無いときは待たずに次へ進む
- **アプリ**：`AdMobAdService.showInterstitial`。起動時に1本読み込み、出したら次を読み込む。広告ユニットは `.env` の `VITE_ADMOB_INTERSTITIAL_IOS` / `_ANDROID`（無ければ、または `VITE_ADMOB_LIVE` が 1 でなければ Google のテスト広告）
- **ブラウザ版**：AdSense の H5 ゲーム向け広告の `adBreak({ type: 'next' })`。Google 側でも回数をしぼるので、出ないことも多い。AdSense が本物（`VITE_ADSENSE_LIVE=1`）になるまでは出ない（見本の広告では何も出さない）
- 広告のあいだは音を止める（リワードと同じ）

## 7. データの書き方ルール

- すべての大会・記録会 JSON に `sources: [{ url, checkedAt, note }]` を書く
- 公式情報が見つからず推測した値は、その項目名を `estimated: [...]` に列挙し、`note` に推測の根拠を書く
- 1km ごとの標高は公式の資料に無いことが多い。その場合は地理院地図などの公開データから推測し `elevationEstimated: true` とする
- 固有名詞（大会名・中継所名・会場名）はコードに書かず、JSON の `names` などに置く

## 8. 権利面

- KONAMI の商標・キャラ・素材、大会の公式ロゴ・写真・中継映像や音楽、実在選手名は使わない
- 外部素材を使う場合はライセンスを README に書く（最初は図形・絵文字の仮グラフィックのみ）
