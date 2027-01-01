# 爆走！駅伝部 〜大学駅伝育成〜（バクエキ・Ekiden-game）

ゲームの正式な名前は「爆走！駅伝部 〜大学駅伝育成〜」、略して「バクエキ」。2026-12-21 に決定（前の名前「えきすぴ／EKIDEN SPIRIT」は、ほかの人が使っていたので変えた）。画面・ポリシー・ポータルの名前はこれにそろえる。ホーム画面・アプリのアイコンの下は短い「バクエキ」。
- 名前の言い方は、パワプロの「パワ・プロ・実況・サクセス」や「めざせ!駅伝〜」（同じジャンルのゲーム）に似せない
- アプリの ID（com.munimuniq.ekispi）・公開先のアドレス（ekispi.munimuniq.com）・サーバーの中の名前は、旧名のまま（セーブやオンラインの記録を消さないため）

パワプロのサクセスモードのような、大学三大駅伝の育成シミュレーションゲーム。
まずブラウザ版を作り、将来はスマホアプリ化と広告収益（リワード広告）を予定している。

## 必ず守ること
- 詳しい仕様は docs/spec.md にある。作業の前に必要な部分を読むこと
- 技術スタック：TypeScript + Vite + React + Zustand、テストは Vitest
- ゲームのロジック（src/core/）は React やブラウザのAPIに依存させない
- セーブは StorageService、広告は AdService、課金は PurchaseService を通して扱う（直接呼ばない）
- バランス調整用の数値は src/core/balance.ts にまとめる
- 大会データは src/data/races/ に置き、出典URLと確認日を書く
- KONAMIの商標・キャラ・素材、大会の公式ロゴや写真、実在の選手名は使わない
- フェーズが終わったら、npm run build と npm test を通してから git にコミットし、報告して私の確認を待つ
- 報告や説明は日本語で、専門用語は短く補足する

## 進み具合
- フェーズ1（土台・型・乱数・サービス・大会データ・レースシミュレーション＋テスト）：完了
- フェーズ2（観戦画面・結果画面・UIデザイン）：完了。デザイン仕様は docs/ui-design.md、トークンは src/app/styles/tokens.css
- フェーズ3（育成モード＋パワプロ風の見た目へのつくり直し）：完了。デザインは docs/ui-design.md v2「襷ポップ」
- フェーズ4-1（バランス調整・日本記録と学生記録・スマホでスクロールなしの画面）：完了。記録は src/data/records.json
- フェーズ4-2（大会で自分の選手を操作・絆リレー）：完了。仕様は docs/spec.md の 6-2、数値は balance.ts の control
- フェーズ4-3（3D観戦）：完了。デザインは docs/ui-design.md 5-12、描画は src/app/three/
- フェーズ4-4a（監督モードの土台：部員・グループ練習・記録会・大会）：完了。仕様は docs/spec.md の 6-3、本体は src/core/manager/、画面は src/app/screens/Manager*.tsx
- フェーズ4-4b（評判・予算・年の目標・夏合宿・スカウト・年度のふり返り）：完了。数値は balance.ts の manager
- フェーズ4-4c（声かけ・相談イベント・信頼で決まるレース中の指示の回数）：完了。相談の文は src/data/manager/talks.json
- フェーズ4-5（OB駅伝：選手カードでニューイヤー駅伝）：完了。仕様は docs/spec.md の 6-4、大会は src/data/races/newyear.json、実業団は src/data/corporate/、画面は src/app/screens/ObEkiden.tsx
- フェーズ4-6（世界大会：育成モードで日本代表に選ばれ、世界学生大会・卒業後の世界選手権を走る）：完了。仕様は docs/spec.md の 6-5、大会は src/data/world/、本体は src/core/race/world.ts と success/game.ts
- フェーズ4-7（携帯の縦・横とパソコンの画面、観戦で順位が見える、監督モードでグループごとに別の大会・記録会、自己ベストと特徴の表示）：完了。画面は docs/ui-design.md 5-18・5-19、監督は spec 6-3 の 4-7
- フェーズ4-8（セーブの引き継ぎ：設定で引き継ぎコードを作って、もう一方の端末で読み込む）：完了。仕様は docs/spec.md の 6-6
- フェーズ4-9（3D観戦をもっと駅伝らしく：白バイ・中継車・監督の車と声、テレビのカメラ（前から・ヘリ）、抜いた字幕と並走、雨・雪・白い息・日ざしの影）：完了。画面は docs/ui-design.md 5-20、本体は src/app/three/extras.ts
- フェーズ4-10（音：自作の合成音の効果音とBGM、設定でオンオフ・音量）：完了。画面は docs/ui-design.md 5-21、本体は src/app/audio/
- フェーズ4-11（はじめての人向けの説明：育成・監督のはじめと、はじめて自分で走るときに短い案内）：完了。画面は docs/ui-design.md 5-22、文は src/app/lib/guides.ts
- フェーズ5-1（公開と収益化：AdSense のリワード広告のしくみ、プライバシーポリシー・利用規約、PWA）：完了。仕様と公開の手順は docs/spec.md の 6-7。公開先は https://ekispi.munimuniq.com 。広告の番号は .env、本物の広告への切りかえは .env.production の VITE_ADSENSE_LIVE=1（AdSense の審査待ち）
- フェーズ5-2（Capacitor でスマホアプリ：iPhone・Android。AdMob のリワード広告、端末の保存場所）：形は完成、実機の確認待ち。仕様と作り方は docs/spec.md の 6-8、本体は src/platform/capacitor/、アプリは android/・ios/
- フェーズ5-3（オンライン駅伝：OBカードのチームを登録して、ほかの人のチームと週替わりのニューイヤー駅伝を走る・ランキング）：完了、公開済み（Vercel の関数（東京）＋ Upstash Redis（東京））。仕様は docs/spec.md の 6-9、画面は docs/ui-design.md 5-23、本体は src/core/online/、サーバーは server/online/
- フェーズ5-4（オンラインの個人種目：1500m〜マラソンの7種目、選手カード1枚から（チームの登録なし）自分で操作、種目ごとのランキング）：完了、公開済み。仕様は docs/spec.md の 6-10、画面は docs/ui-design.md 5-24、本体は src/core/race/solo.ts と src/core/online/solo.ts
- フェーズ5-5（自分のチーム名（OB駅伝・オンライン）、マイページ、ランキングを主役に見やすく）：完了、公開済み。仕様は docs/spec.md の 6-11、画面は docs/ui-design.md 5-25、マイページは src/app/screens/MyPage.tsx
- フェーズ6-1（バージョン1.5：結果・選手カードのシェア画像、実績・称号・図鑑、箱嶺の記念大会をなくす）：完了（ブランチ release/1.5、まだ公開していない）。仕様は docs/spec.md の 6-13、画面は docs/ui-design.md 5-27、実績は src/core/achievements/ と src/data/achievements.json、画像は src/app/share/
- フェーズ6-2（1.5：3000m障害の3D観戦に障害と水濠を置き、選手が跳ぶ・水しぶき）：完了（release/1.5）。画面は docs/ui-design.md 5-28、本体は src/app/three/Race3D.tsx と path.ts
- フェーズ6-3（1.5：強さの差の調整。特殊能力の重ねがけを弱める・短い種目の「残り1000m」・3000m障害の遅れ。オンラインの計算の版のチェック）：完了（release/1.5）。仕様は docs/spec.md の 6-14・6-15、数値は balance.ts の performance、版は src/core/online/version.ts
- 1.5 の見やすさの手直し（日本語の改行・実績のトーストを上に・メンバー発表のボタン・大学を選ぶ画面）：完了（release/1.5）。画面は docs/ui-design.md 5-29
- 1.5 の関東以外の大学（地区インカレ→日本インカレ、全国大学駅伝の地区選考会）とシェア画像の手直し・育成の終わりのシェア：完了（release/1.5）。仕様は docs/spec.md の 6-16、画面は docs/ui-design.md 5-30
- 1.5 の経歴ガチャ（育成のはじめの高校時代の経歴をレア度つきのガチャに。無料2回、3回目から広告）：完了（release/1.5）。仕様は docs/spec.md の 6-17、画面は docs/ui-design.md 5-31
- 1.5 の新春イベント（山上りタイムアタック＝オンラインの期間限定の種目・実際の大会をもじった「H根駅伝」の順位予想（答えはサーバーから、当たるとスカウト万能券）・お年玉で経歴ガチャの券）：完了（release/1.5）。仕様は docs/spec.md の 6-18、画面は docs/ui-design.md 5-32、期間は balance.ts の events.newyear、本体は src/core/events/newyear.ts と src/app/screens/NewYear.tsx
- 1.5 のスカウト（選手ガチャ：常設＋期間限定（山の神・世界レベル・留学生）。スカウトpt（ログインボーナス・実績・遊んだとき）と広告で引く。はじめての10連は無料）：完了（release/1.5）。仕様は docs/spec.md の 6-19、画面は docs/ui-design.md 5-33、本体は src/core/gacha/ と src/app/screens/Scout.tsx、ガチャの種類は src/data/scout/banners.json
- 1.5 の実績のページ（通常・期間限定・スカウトの区分、モード選択から開く、スカウトの実績）：完了（release/1.5）。仕様は docs/spec.md の 6-20、画面は docs/ui-design.md 5-34、期間限定のイベントは src/data/achievements.json の events
- 1.5 の更新内容のお知らせ（アプリを開いたら出す。「今後表示しない」を選ぶまで毎回）：完了（release/1.5）。仕様は docs/spec.md の 6-21、画面は docs/ui-design.md 5-35、中身は src/data/news.json
- Web版からアプリ版への案内（Safari の公式バナー・タイトル右上の札・設定のカード。アプリの中と Android では出さない）：完了。仕様は docs/spec.md の 6-22、画面は docs/ui-design.md 5-36、本体は src/app/lib/appLink.ts
- 1.5 からは iPhone と Web を同時に出す：作業は release/1.5 ブランチにコミットし、main には iPhone の審査が通るまでまとめない（main へのプッシュで Web とオンラインのサーバーがすぐ更新されるため）
- 1.6 のアプリ版のアクセス解析（Firebase の Google アナリティクス。AdMob とリンクして収益と遊ぶ人の数をいっしょに見る）：準備中（ブランチ release/1.6）。Firebase のプロジェクトは bakueki-app、設定ファイルは置いた。Mac でのビルドと AdMob とのリンク待ち。仕様は docs/spec.md の 6-23、出す手順は docs/store-listing.md の「バージョン 1.6」、本体は src/platform/capacitor/analytics.ts
- 1.6 のみんなの予想（H根駅伝の順位予想の集計を大学ごとの割合で）：完了（release/1.6）。仕様は docs/spec.md の 6-24、画面は docs/ui-design.md 5-37
- 1.6 の留学生（駅伝の出走は1チーム1人・ニューイヤーカップは4区か6区、ライバル大学と実業団にも、経歴ガチャで自分が留学生、印「留」）：完了（release/1.6）。仕様は docs/spec.md の 6-25、画面は docs/ui-design.md 5-38、決まりは src/core/race/international.ts、数値は balance.ts の international
- 1.6 のショップ（iPhone 版のアプリ内課金、RevenueCat：広告なしパック・応援パック・スカウトpt）：コードは完了（release/1.6）、App Store Connect と RevenueCat の登録・キー（.env の VITE_REVENUECAT_IOS）・実機の確認待ち。キーが空ならショップは出ない。仕様は docs/spec.md の 6-26、画面は docs/ui-design.md 5-39、本体は src/core/shop/ と src/platform/capacitor/purchase.ts、出す手順は docs/store-listing.md の「バージョン 1.6」
- 1.6 の X への共有（個人で走り終わったあとの「Xで共有」と、1人の走りの画像）：完了（release/1.6）。仕様は docs/spec.md の 6-27、画面は docs/ui-design.md 5-40、本体は src/app/share/ShareRow.tsx
- 1.6.1（ビルド9。1.6 の iPhone 版に課金の部品が入っていなかったのを作り直す）：準備中（release/1.6）。Archive のあと、アップロードの前にかならず `npm run check:ios`。手順は docs/store-listing.md の「バージョン 1.6.1」
- 1.6 も iPhone と Web を同時に出す：作業は release/1.6 にコミットし、main には iPhone の審査が通るまでまとめない
- あとで入れる要望は docs/spec.md の 6-1

## ディレクトリ構成
- `src/core/` ゲームロジック（純粋な TypeScript）
  - `rng/` シード付き乱数（xoshiro128**）。`Math.random` は使わない
  - `balance.ts` バランス用の数値すべて
  - `types/` 型（`data.ts` は JSON の形、`runner.ts` 選手、`race.ts` レース）
  - `runner/` 能力・ランク・走力モデル（`flatTime`）・特殊能力の効果判定
  - `course/` 標高→100mごとの勾配テーブル、天気
  - `sim/engine.ts` 1秒刻みのレースエンジン（単位を1秒にした理由は冒頭のコメント）
  - `sim/ekidenDay.ts` 駅伝の1日（中継・繰り上げ・時差スタート）、`sim/massStart.ts` 一斉スタート
  - `race/viewer.ts` 観戦用ビューア（進める・順位表・差・指示）、`race/session.ts` 大会モード1回分の流れ
  - `race/` 大会運営：`rules.ts`（ルールセット・出場校）、`ekidenRace.ts`（2日制）、`qualifier.ts`（予選会・選考会）、`order.ts`（オーダー）、`season.ts`（予選会→本戦をつなぐ）、`stats.ts`、`solo.ts`（オンラインの個人種目）
  - `teams/generate.ts` 架空の大学の選手を自動生成
  - `success/` 育成モード：`game.ts`（本体 SuccessGame）、`calendar.ts`（1ターン＝半月）、`meet.ts`（記録会）、`selection.ts`（部内選考）、`autoplay.ts`（自動で進める。テスト・スクショ用）
  - `commentary/` 実況（イベント→テンプレートの文章）
  - `online/` オンライン駅伝：週の計算（`cup.ts`）、チームの確かめ・レースの組み立てとサーバーでの再現（`team.ts`）、個人種目の出走券と再現（`solo.ts`）、使えない言葉（`ngwords.ts`）
  - `services/` StorageService / AdService / PurchaseService のインターフェース、`ads/ledger.ts` 広告の回数・報酬、`save/` セーブ
- `src/data/` JSON（大会・記録会・大学・実業団（`corporate/`）・世界大会（`world/`）・特殊能力・名前・実況、監督モードの相談（`manager/`）、`success/` に育成モードの仲間・合宿地・イベント・練習のコンボ）。読み込み口は `src/data/index.ts`（core からは import しない）
- `src/platform/web/` ブラウザ版の実装（LocalStorageService・MockAdService・本番広告の `adsense.ts`）。サービスワーカーのもとは `pwa/sw.template.js`、ポリシー・規約は `public/`。アプリ版（Capacitor）は `platform/capacitor/` に同じ形（Preferences・AdMob）、アプリの入れ物は `android/`・`ios/`
- `server/` オンライン駅伝の API（`online/api.ts` 中身、`store.ts` Upstash Redis／メモリ、`node.ts` HTTP、`dev.ts` npm run dev 用）。Vercel の関数は `scripts/vercel-output.ts` がビルドのときに `.vercel/output` に作る（環境変数 VERCEL があるときだけ）
- `src/app/` React の画面と Zustand ストア。`three/` は3D観戦（`path.ts` 道の形、`Race3D.tsx` 描画、`extras.ts` 車・天気・影。選んだときだけ読み込む）。`audio/` は音（`sound.ts` 鳴らす、`music.ts` BGM の譜面）
- `tests/` Vitest。`architecture.test.ts` が core の依存ルールを自動チェックする
- `scripts/` 確認用（`npx vite-node scripts/fuzz-success.ts 500 1` で育成の画面をボタン連打で遊ばせてエラー・真っ白を探す、`npx vite-node scripts/success-autoplay.ts kikyo s1` で育成を自動で4年間、`npx vite-node scripts/screenshots.ts` で全画面をスクショ、`npm run sim:hakone`、`npx vite-node scripts/calibrate.ts hakone 6`）

## コーディングルール
- core の関数・クラスは、データ（大学・大会）を引数で受け取る。core から `src/data`・`app`・`platform` を import しない
- 乱数は必ず `Rng`（シード付き）を使い、同じシードで同じ結果になるようにする
- 時間は秒、距離は km（コース内部は m）。表示は `formatTime`
- 新しい数値を足すときは balance.ts に、意味をコメントで書く
- オンラインのレースの結果が変わる変更（走力・特殊能力・エンジン・大会や相手の組み立て）をしたら、`src/core/online/version.ts` の SIM_VERSION を1つ上げる（spec 6-15）
- 大会のルールは回ごとの `ruleSets`（editionFrom / editionTo。以後ずっとなら省略か null）で持つ
- 固有名詞（大会名・中継所名・大学名）は JSON に置き、コードに書かない

## データの出典の書き方
- 各 JSON に `sources: [{ url, checkedAt: "YYYY-MM-DD", note }]`
- 推測した値は `estimated: ["項目のパス: 理由"]` に必ず書く
- 標高を推定したら `elevationEstimated: true`
- 一覧は docs/data-sources.md（JSON から作り直せる）

## バランスの確認方法
- `npx vite-node scripts/calibrate.ts hakone 6` で区間賞・中央値・優勝タイムを実際の大会と比べる（izumo・zennihon・newyear も）。世界大会は `npx vite-node scripts/calibrate-world.ts 12`
- テスト（tests/hakone.test.ts）で、箱根の全区間が実際の ±5% 以内かを確認している
