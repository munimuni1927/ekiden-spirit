# ストアに出す文（App Store・Google Play）

2026-12-23 作成。ゲームの名前を「爆走！駅伝部 〜大学駅伝育成〜」（略してバクエキ）に変えたので（2026-12-21）、ストアの画面に貼る文をここにまとめる。文を変えたら、ここも直す。

- 大会名は架空の名前（箱嶺駅伝・出彩駅伝・全国大学駅伝・ニューイヤーカップ）だけを使う。実在の大会名・大学名・選手名、パワプロの言葉は書かない（CLAUDE.md）
- 「〜」はゲームの画面と同じ波ダッシュ（〜）

## App Store Connect（iPhone）

- 2026-12-23 に 1.0 が公開ずみ（旧名「えきすぴ -大学駅伝の頂点へ-」、Apple ID 6848452418、https://apps.apple.com/jp/app/id6848452418 ）。名前を変えるには新しいバージョン 1.0.1 を審査に出す。1.0.1 が公開されるまで、ストアは旧名のまま
- ポータル（munimuniq.com）のゲームの欄の「App Store」ボタンは、名前の入らない上のアドレスにしてあるので、名前が変わってもそのままでよい。1.0.1 が公開されたら、ポータルの紹介文とお知らせにある「次の更新まで旧名で表示」の一文を消す

### App 情報
| 欄 | 字数の上限 | 入れる文 |
|---|---|---|
| 名前 | 30 | 爆走！駅伝部 〜大学駅伝育成〜 |
| サブタイトル | 30 | タスキをつないで、三大駅伝の頂点へ |
| カテゴリ | ― | ゲーム（サブカテゴリ：スポーツ、シミュレーション） |

### バージョン 1.0.1
**このバージョンの新機能**（4000字まで）

```
ゲームの名前を「爆走！駅伝部 〜大学駅伝育成〜」（略してバクエキ）に変えました。旧名は「えきすぴ」です。セーブデータはそのまま引き継がれます。
```

**プロモーション用テキスト**（170字まで。審査なしでいつでも変えられる）

```
選手を育てて、三大駅伝の頂点へ！ 自分で走る駅伝、3Dの観戦、監督モード、OB駅伝、オンラインのランキングまで。大学駅伝の4年間をまるごと楽しめます。
```

**キーワード**（100字まで。カンマ区切り、空白なし。名前に入っている言葉（爆走・駅伝部・大学駅伝・育成）は、入れなくても検索に出るので入れない）

```
バクエキ,陸上,長距離,マラソン,ランニング,監督,部活,たすき,襷,シミュレーション,スポーツ,ランキング,3D
```

**概要**（4000字まで）

```
架空の大学の駅伝部で、選手を4年間育てて「三大駅伝」をめざす、大学駅伝の育成シミュレーションゲームです。

■ 育成モード
入学から卒業までの4年間。練習・記録会・夏合宿・部内選考を乗りこえて、出彩駅伝・全国大学駅伝・箱嶺駅伝を走ろう。
スピード・スタミナ・上り適性などの能力を伸ばし、特殊能力も身につける。仲間とのきずなで、タスキをつなぐ力も強くなる。

■ 自分で走る
大会では自分の選手を操作。どこで勝負をかけるかは、あなたしだい。

■ 3Dで観戦
1秒ごとに動くレースを3Dで。白バイ・中継車・ヘリのカメラ、雨や雪。坂と天気と調子で、展開が毎回変わる。

■ 監督モード
部員をまとめて、練習の組み分け・スカウト・夏合宿・声かけ。評判と予算をやりくりして、強いチームをつくろう。

■ OB駅伝・世界大会
卒業した選手はカードになって、実業団の駅伝「ニューイヤーカップ」をまた走れる。日本代表に選ばれれば、世界の舞台へ。

■ オンライン
OBのチームを登録して、週替わりの駅伝でほかのプレイヤーと勝負。1500mからマラソンまで、7種目の個人ランキングも。

■ ご注意
・登場する大学・選手・大会は、すべて架空のものです。実在の大会・団体とは関係ありません。
・基本無料で遊べます（広告があります）。
・オンラインの機能は、インターネットにつながっているときに使えます。
```

**変えない欄**：プライバシーポリシーの URL（https://ekispi.munimuniq.com/privacy.html）、スクリーンショット（7枚とも名前は写っていない。`scripts/store-screenshots.ts` と `store-compose.py`）

### 名前を変える手順
1. Mac で `git pull` → `npm install` → `npm run build` → `npx cap sync ios` → Xcode で Product → Archive → Distribute App。バージョン 1.0.1・ビルド番号 5（アイコンの下が「バクエキ」になるのは、このビルドから）
2. App Store Connect →「アプリ」→ このアプリ → 左の「iOS アプリ」の横の「＋」で、新しいバージョン 1.0.1 を作る
3. 「App 情報」で、名前とサブタイトルを上の文に変えて保存する（新しいバージョンが「提出準備中」のあいだだけ変えられる）
4. 「1.0.1」のページで、このバージョンの新機能・プロモーション用テキスト・キーワード・概要を上の文に貼り、ビルド 5 を選ぶ
5. 審査に出す。承認されて公開されると、ストアの名前が変わる

### バージョン 1.5（2026-12-27 に審査へ）

**このバージョンの新機能**（4000字まで）
```
【新春イベント開催中！】
・H根駅伝の順位予想：1位〜3位、または総合順位ぜんぶを予想。当たるとスカウト万能券（ぜんぶ当たれば20枚！）
・山上りタイムアタック：期間限定のオンライン種目
・お年玉：元日から毎日、経歴ガチャの券

【スカウト（選手ガチャ）登場】
・いつでも引けるスカウトと、山の神・世界レベル・留学生の期間限定スカウト
・スカウトptはログインボーナスや実績でたまります。はじめての10連は無料

【シェア画像】
・レースの結果や選手カードを、画像にしてシェアできます

【そのほか】
・経歴ガチャ、実績・称号・図鑑のページ、関東以外の大学、3000m障害の3D観戦、バランスの調整
```

**スクリーンショット（1.5 で2枚足す）**：「新春イベント開催中！」（イベントの画面）と「スカウトで選手をゲット」（山の神スカウト）。今までの7枚の前に置く（App Store Connect でドラッグして並べかえ）。作り方：`npx vite-node scripts/store-screenshots.ts event-home`・`… scout` → `npx vite-node scripts/store-compose-web.ts`（Windows でも作れる。6.9インチは screenshots/store/、6.1・6.3インチは screenshots/store-6.3/）。**新春イベントの1枚は、イベントが終わったら（1/31 ごろ）次のバージョンで外す**（スクリーンショットは新しいバージョンを出すときしか変えられない）

**審査メモ（App Review への連絡）**：オンラインのサーバーは、このバージョンが承認されたときに新しくする（1.0 の人が遊べなくならないように）。審査のあいだ、オンラインのレースの一部が動かないことがあるので、そのことを書いておく
```
The online features (online ekiden / online solo events) connect to our server, which will be updated to support version 1.5 at the moment this version is released (so that current 1.0 users are not affected during review). During review, some online races may show "サーバーの更新中です" (server updating). All offline modes (training, manager, OB ekiden, scout, achievements) work fully without the server.
```

### 1.5 を出す手順
1. Mac で `git checkout release/1.5` → `git pull` → `npm install` → `npm run build` → `npx cap sync ios` → Xcode で Product → Archive → Distribute App。バージョン 1.5・ビルド番号 7
2. App Store Connect で新しいバージョン 1.5 を作る。1.0.1 をまだ出していなければ、名前の変更（上の「名前を変える手順」の3）もこのバージョンでする
3. このバージョンの新機能・審査メモを上の文に貼り、ビルド 7 を選ぶ
4. **「バージョンのリリース」は「このバージョンを手動でリリースする」を選ぶ**（承認されてすぐに出ないように）
5. 審査に出す
6. 承認されたら：release/1.5 を main にまとめてプッシュ（Web とオンラインのサーバーが 1.5 になる。main には空のコミット a9722ac があるので、早送りではなくマージ）→ Vercel のデプロイが終わったのを確かめる → App Store Connect で「このバージョンをリリース」。この順なら、新しいアプリの人がすぐオンラインで遊べる
7. 新春イベントの順位予想の締め切りは 1/2 8:00。それまでに 6 まで終わらないと、予想は遊べない

### バージョン 1.6：出すもの（2026-12-29 準備）

1.6 で足したもの：Firebase（下の節）、みんなの予想、留学生、X への共有、ショップ（アプリ内課金）。**全部いっしょに出す**。Web とオンラインのサーバーも、審査が通ってから同じ日に出す。

**このバージョンの新機能**（4000字まで）
```
【留学生が登場】
・大学と実業団のチームに、とても速い留学生が加わりました。箱嶺・出彩・全国の駅伝で走れるのは1チーム1人まで
・経歴ガチャに、超レア「海外からの留学生」を追加。自分が留学生になって三大駅伝へ
・いつでも引ける「留学生スカウト」

【みんなの予想】
・H根駅伝の順位予想で、ほかの人がどの大学を選んだかを割合で見られます

【Xで共有】
・走り終わった画面から、タイムと順位（オンラインはオンライン順位）をXにすぐ投稿できます。1人の走りの画像も作れます

【ショップ】
・広告なしパック、応援パック、スカウトpt

【そのほか】
・小さい画面で、選手カードの一部が切れていたのを直しました
```

**概要の「ご注意」を直す**：「・基本無料で遊べます（広告があります）。」→「・基本無料で遊べます（広告と、アプリ内課金があります）。」

#### ショップの準備（1回だけ。時間がかかるので早めに）
1. **App Store Connect →「ビジネス」**：「有料アプリ契約」に同意し、銀行口座と税金の情報を入れる。状態が「有効」になるまで商品は売れない（確認に数日かかることがある）
2. **App Store Connect → バクエキ →「アプリ内課金」**：次の5つを作る。それぞれ、値段・日本語の表示名と説明・審査用のスクリーンショット（ショップの画面）を入れる

| 種類 | 製品 ID（このとおりに） | 表示名 | 説明 | 値段の案 |
|---|---|---|---|---|
| 非消耗型 | com.munimuniq.ekispi.noads | 広告なしパック | 広告を出さずに遊べます | ¥480 |
| 非消耗型 | com.munimuniq.ekispi.supporter | 応援パック | 限定の称号とカードの金のふち | ¥320 |
| 消耗型 | com.munimuniq.ekispi.pt500 | スカウトpt 500 | スカウトに使えるポイント | ¥180 |
| 消耗型 | com.munimuniq.ekispi.pt1600 | スカウトpt 1,600 | スカウトに使えるポイント | ¥480 |
| 消耗型 | com.munimuniq.ekispi.pt5500 | スカウトpt 5,500 | スカウトに使えるポイント | ¥1,500 |

3. **App Store Connect →「ユーザとアクセス」→「統合」→「アプリ内課金」**：キーを作って .p8 ファイル（SubscriptionKey_….p8）をダウンロードする（1回しかダウンロードできない。**Git に入れない**）。RevenueCat の説明では、このキーが無いと買いものが記録されない
4. **RevenueCat**（https://app.revenuecat.com/ ）：アカウントを作り、プロジェクト「bakueki」→ App Store のアプリを足す（バンドル ID `com.munimuniq.ekispi`、3 の .p8・Key ID・Issuer ID）
5. RevenueCat の「Product catalog」：上の5つの製品 ID を足す。entitlement を2つ作る：`noads`（広告なしパックを付ける）と `supporter`（応援パックを付ける）。スカウトpt には entitlement を付けない。Offerings・Paywall は使わない
6. RevenueCat の「API keys」で、iOS アプリの公開キー（`appl_` で始まる）を写し、`.env` の `VITE_REVENUECAT_IOS=` に入れてコミット。**`test_` で始まるキーは入れない**。空のままビルドすると、ショップは出ない
7. Xcode → App → Signing & Capabilities →「+ Capability」→「In-App Purchase」を足す
8. 実機で確かめる：App Store Connect の「ユーザとアクセス」→「Sandbox」でテスト用のアカウントを作り、iPhone の「設定」→「デベロッパ」→「Sandbox Apple アカウント」に入れて、5つを買う・アプリを消して入れ直して「復元」・途中でやめる、を試す（お金はかからない）

**はじめてのアプリ内課金は、アプリの新しいバージョンといっしょに審査に出す**：1.6 のページの「アプリ内課金とサブスクリプション」で、5つを選んでから提出する

**App のプライバシーに足すもの**（RevenueCat の公式の説明 https://www.revenuecat.com/docs/platform-resources/apple-platform-resources/apple-app-privacy で、出す前に確かめる）
- 購入 → 購入履歴：目的「アプリの機能」「アナリティクス」、ユーザーに紐づけない、トラッキングに使わない

**審査メモ（App Review への連絡）**
```
In-app purchases: open the shop from Settings (設定) > ショップを開く, or from the Scout screen (スカウト) > スカウトpt を買う. "Restore purchases" is the button 買ったパックを復元 on the same screen.
Scout points are used for the in-game character draw. The odds are shown before drawing: Scout screen > 提供割合.
The online features connect to our server, which will be updated to support version 1.6 at the moment this version is released. During review, some online races may show "サーバーの更新中です" (server updating). All offline modes work fully without the server.
```

**出す手順**：1.5 と同じ（Mac で `git checkout release/1.6` → `git pull` → `npm install` → `npm run build` → `npx cap sync ios` → Archive）。バージョン 1.6・ビルド番号 8。リリースは「手動」を選び、承認されたら release/1.6 を main にまとめる → Vercel のデプロイを確かめる → リリース。main にまとめると、1.5 のアプリの人は更新するまでオンラインのレースができない（SIM_VERSION 3）

### バージョン 1.6.1：課金の部品を入れ直す（2027-01-01 準備）

1.6（ビルド8）は、課金の部品（RevenueCat）の本体がアプリに入らないまま公開された（登録だけあった）。ショップの5商品が「準備中」、「買ったパックを復元」は「復元できませんでした」になる。ゲームの中身は 1.6 と同じで、ショップが開けないときに理由の記号を小さく出すようにした。

**このバージョンの最新情報**
```
・ショップの商品が「準備中」のままで、買えなかったのを直しました
```

**審査メモ**
```
This update fixes a build problem in version 1.6: the in-app purchase library was missing from the app binary, so the shop could not load its products. The five in-app purchases are already approved. Open the shop from Settings (設定) > ショップを開く. "Restore purchases" is the button 買ったパックを復元 on the same screen.
```

**Mac での手順**（バージョン 1.6.1・ビルド番号 9。商品は承認ずみなので、提出のときに付け直さなくてよい）
1. Xcode を完全に終わらせる（⌘Q）
2. ターミナルで、プロジェクトのフォルダから：`git checkout release/1.6` → `git pull` → `npm install` → `npm run build` → `npx cap sync ios` → `npx cap open ios`
3. Xcode の File → Packages → Reset Package Caches。終わったら File → Packages → Resolve Package Versions
4. 左の一覧の「Package Dependencies」に、**purchases-hybrid-common** と **firebase-ios-sdk** があるのを見る
5. Product → Clean Build Folder → Archive
6. ターミナルで `npm run check:ios`。「○ 部品はぜんぶ入っています」と出たら、Distribute App でアップロード
7. TestFlight で入れて、ショップに値段が出るのを見てから審査に出す
8. `git add ios && git commit -m "Xcode の部品の一覧を更新" && git push`（Package.resolved を GitHub にも残す）

**部品が足りないとき**（`npm run check:ios` が ×）：アップロードしない。Xcode を終わらせて、`~/Library/Developer/Xcode/DerivedData` の中の `App-` で始まるフォルダ（作りかけのファイル。消しても作り直される）をゴミ箱に入れ、手順 2 からやり直す

### バージョン 1.6：Firebase（Google アナリティクス）を入れる（2026-12-29 準備）

**はじめに1回だけ（Firebase と AdMob の画面の操作）**
1. https://console.firebase.google.com/ で「プロジェクトを作成」。名前は「bakueki」など。Google アナリティクスは「有効にする」、アカウントは新しく作る（地域は日本）
2. プロジェクトに iOS のアプリを足す：バンドル ID は `com.munimuniq.ekispi`、App Store ID は `6848452418`。`GoogleService-Info.plist` をダウンロード（SDK の追加・初期化のコードの手順は飛ばしてよい。もう入っている）
3. Android のアプリも足す：パッケージ名 `com.munimuniq.ekispi`。`google-services.json` をダウンロード
4. 2つのファイルを `ios/App/App/GoogleService-Info.plist` と `android/app/google-services.json` に置いてコミット（2026-12-29 に置いた。プロジェクトは bakueki-app）
5. AdMob の「アプリ」→ バクエキ（iOS）→「アプリの設定」→「Firebase にリンク」で、1 のプロジェクトの iOS アプリを選ぶ。Android も出したら同じようにする
6. Google アナリティクスの「データの保持」は2か月のまま（プライバシーポリシーにそう書いた）

**App のプライバシー（App Store Connect）に足すもの**：Firebase の公式の表 https://firebase.google.com/docs/ios/app-store-data-collection で、出す前に確かめる
- 識別子 → デバイス ID：目的に「アナリティクス」を足す（AdMob の分で、もう「サードパーティ広告」がある）
- 使用状況データ → 製品の操作：目的「アナリティクス」、ユーザーに紐づけない、トラッキングに使わない
- 位置情報 → おおよその位置情報：目的「アナリティクス」（IP アドレスから国・地域を出すため）

**出す手順**：1.5 と同じ（Mac で `npm install` → `npm run build` → `npx cap sync ios` → Archive）。`GoogleService-Info.plist` が無いと Xcode のビルドが止まるので、先に上の 4 をする。審査に出す前に、プライバシーポリシー（Web）が新しい文になっているかを確かめる（ポリシーだけ先に main に出してもよい）

## Google Play（Android、あとで使う）
| 欄 | 字数の上限 | 入れる文 |
|---|---|---|
| アプリ名 | 30 | 爆走！駅伝部 〜大学駅伝育成〜 |
| 簡単な説明 | 80 | 選手を育てて三大駅伝の頂点へ。自分で走る駅伝、3Dの観戦、監督モード、オンラインのランキングも。 |
| 詳しい説明 | 4000 | App Store の「概要」と同じ |
