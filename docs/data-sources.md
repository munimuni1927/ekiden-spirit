# データの出典一覧

> このファイルは各 JSON の sources と estimated から作ったもの。データを更新したら作り直す（docs/spec.md 7章のルール）。
> 推測した値は各 JSON の estimated に理由つきで書いてある。

## 東京箱根間往復大学駅伝競走予選会（箱根駅伝予選会）

ファイル：`src/data/races/hakone-qualifier.json`

- https://www.hakone-ekiden.jp/_assets/2026/161a1408ab06f0e039e127c9b8798c8cea71b505.pdf（確認日 2026-12-09）：第103回予選会 要項（主催・期日・8時30分スタート・コース・参加資格・エントリー10〜16名・出場10〜12名・上位10名合計・10校通過・1時間24分打ち切り）
- https://www.hakone-ekiden.jp/_assets/2026/103yosen_teamresult.pdf（確認日 2026-12-09）：第103回予選会 チーム成績（45校）
- https://www.hakone-ekiden.jp/_assets/2026/103yose_kozin.pdf（確認日 2026-12-09）：第103回予選会 個人結果
- https://www.hakone-ekiden.jp/_assets/2025/6b6d44f5d04bfd409fa5cbacfe78bf6a512f4c67.pdf（確認日 2026-12-09）：第102回予選会 チーム成績
- https://www.hakone-ekiden.jp/_assets/2025/4b9d8eba71ef43cd420d18d1546f7c8d8e8ba630.pdf（確認日 2026-12-09）：第102回予選会 個人結果
- https://www.hakone-ekiden.jp/_assets/2024/16309058d95ff60c61ec134607349610af9ace29.pdf（確認日 2026-12-09）：第101回予選会 号外（チーム順位・合計タイム・43チーム）
- https://www.kgrr.org/files/competition/110/40/kojin10191400.pdf（確認日 2026-12-09）：第101回予選会 個人成績（関東学連）
- https://www.kgrr.org/files/upload/202512/hakone_innovation.pdf（確認日 2026-12-09）：関東学連 2025年12月25日発表「箱根駅伝 記念大会改革と出走チーム数増加について」
- https://www.rikujyokyogi.co.jp/archives/194232（確認日 2026-12-09）：月刊陸上競技の改革報道（シード校数は今後協議）
- https://number.bunshun.jp/articles/-/863447（確認日 2026-12-09）：2024年予選会の暑さ（午前9時23.2℃）に関する報道

推測した項目：7件

## 東京箱根間往復大学駅伝競走（箱根駅伝）

ファイル：`src/data/races/hakone.json`

- https://www.hakone-ekiden.jp/_assets/2026/103hakone_yoko1109.pdf（確認日 2026-12-09）：第103回要項（2026.11.9時点）。主催、期日・スタート時刻、総距離217.1km、各区間距離と中継所、参加20校＋1チーム、関東学生連合はオープン参加、チームエントリー16名以内、区間エントリー正10名＋補欠6名、当日変更6名以内・1日4名まで、表彰、シード10位まで
- https://www.hakone-ekiden.jp/_assets/2026/103hakone_competition%20implementation%20guidelines.pdf（確認日 2026-12-09）：第103回競技実施要項（2026.11.10時点）。繰り上げ出発（往路 鶴見・戸塚10分、平塚・小田原15分、復路全中継所20分）、復路スタート（往路1位から10分以内は時差、他は10分後に一斉）
- https://www.hakone-ekiden.jp/_assets/2024/69e4afd8b48cae01aa41d6a429007c3a14b5d38d.pdf（確認日 2026-12-09）：第101回競技実施要項。繰り上げ・復路スタートの規定は第103回と同一
- https://www.hakone-ekiden.jp/_assets/2023/e1f7b9b95b5d8a0c9e3cb97894e114fe26dbabe1.pdf（確認日 2026-12-09）：第100回競技実施要項。繰り上げ・復路スタートの規定は第103回と同一
- https://www.hakone-ekiden.jp/course/（確認日 2026-12-09）：コース紹介。5区最高地点 約874m（16.2km付近）。各区間の高低差図（/_assets/images/img_height_01.jpg〜10.jpg）を画像解析して1kmごとの標高を読み取った（誤差は平地区間で±2m、5・6区で±5m程度）
- https://www.hakone-ekiden.jp/record/section-ranking.php（確認日 2026-12-09）：区間記録（区間別歴代最速）と樹立年
- https://www.hakone-ekiden.jp/record/tournament-awards.php（確認日 2026-12-09）：第100〜102回の区間賞タイム
- https://www.hakone-ekiden.jp/record/tournament-results.php（確認日 2026-12-09）：歴代総合タイムランキング（大会記録10時間37分34秒＝第102回）、第100〜102回の総合優勝タイム
- https://www.hakone-ekiden.jp/record/tournament-section.php（確認日 2026-12-09）：第100〜102回の区間成績一覧（tn=103,104,106 / section=1〜10）から区間中央値を計算
- https://www.rikujyokyogi.co.jp/archives/194232（確認日 2026-12-09）：2025年12月25日の関東学連発表の報道。第104回（2028年）から記念大会を4年ごとにし26チーム（単独25＋日本学生選抜）、予選会は全国に開放。通常大会は24チーム（単独23＋関東学生連合）
- https://president.jp/articles/-/73053（確認日 2026-12-09）：第100回記念大会は関東学生連合なしの23校
- https://number.bunshun.jp/articles/-/846528（確認日 2026-12-09）：当日変更が「往復合計4人」から「6人（1日4人まで）」に拡大（第97回・2021年から）
- https://www.data.jma.go.jp/stats/etrn/index.php（確認日 2026-12-09）：気象庁 過去の気象データ（時別値）。東京・横浜・海老名・小田原の1月2日・3日（2018〜2026年）の各区間の時間帯を集計して気候値を作成
- https://cyberjapandata2.gsi.go.jp/general/dem/scripts/getelevation.php（確認日 2026-12-09）：国土地理院 標高API。高低差図の読み取り値の確認（小田原・大手町付近のスポットチェック）に使用

推測した項目：16件

## 出雲全日本大学選抜駅伝競走（出雲駅伝）

ファイル：`src/data/races/izumo.json`

- https://www.izumo-ekiden.jp/outline/index.html（確認日 2026-12-09）：第38回大会要項。主催・期日・9:10スタート・区間と中継地点・地区別枠・エントリー・当日変更
- https://www.izumo-ekiden.jp/37/outline/index.html（確認日 2026-12-09）：第37回大会要項。13:05スタート、地区別枠・エントリー・当日変更は第38回と同じ
- https://www.izumo-ekiden.jp/record/index.html（確認日 2026-12-09）：第38回大会結果ページ。気象（9:10 曇21℃78%、10時 晴22℃70%、11時 晴24.5℃64%、風0.7〜1.2m/s）
- https://www.izumo-ekiden.jp/assets/pdf/record2026.pdf（確認日 2026-12-09）：第38回総合成績。区間賞・区間新・従来の区間記録・区間順位（中央値の計算に使用）
- https://www.izumo-ekiden.jp/assets/pdf/5a.pdf（確認日 2026-12-09）：第38回第5中継所通過記録。先頭から17分30秒遅れのチームが繰上。3a.pdf・4a.pdf では12分38秒・14分38秒遅れで繰上なし
- https://www.izumo-ekiden.jp/data/index.html（確認日 2026-12-09）：過去の大会記録。区間記録（1区22:30・6区28:17は第21回）、コース距離の変遷（第26回から45.1km）
- https://www.city.izumo.shimane.jp/www/contents/1779759170408/files/shiryo3.pdf（確認日 2026-12-09）：出雲市記者会見資料（2026年5月29日）。第38回からスタートを13:05→9:10に変更。第35〜37回のスタート時気温24.5/28.5/26.0℃
- https://www.city.izumo.shimane.jp/www/contents/1761884051936/simple/shiryo02.pdf（確認日 2026-12-09）：第37回結果（優勝2:09:12、区間賞タイム）
- https://www.city.izumo.shimane.jp/www/contents/1729557475743/simple/siryou05.pdf（確認日 2026-12-09）：第36回結果（優勝2:09:24、区間賞タイム。4区は資料上『17分42分』の誤記で17分42秒と判断）

推測した項目：9件

## 秩父宮賜杯全日本大学駅伝対校選手権大会 関東学生陸上競技連盟推薦校選考会（全日本大学駅伝 関東地区選考会）

ファイル：`src/data/races/zennihon-kanto-selection.json`

- https://www.kgrr.org/files/competition/141/10/58alljapan_selectmeet_yoko.pdf（確認日 2026-12-09）：第58回大会 関東学連推薦校選考会 要項（2026年5月4日18時、レモンガススタジアム平塚、13人エントリー・8人出場・4組×2人・上位7校、上位20校の持ちタイム選考）
- https://www.kgrr.org/files/competition/141/40/result.pdf（確認日 2026-12-09）：2026年 総合成績
- https://www.kgrr.org/files/competition/121/10/57alljapan_selectmeet_yoko0508.pdf（確認日 2026-12-09）：第57回大会 選考会要項（2025年5月24日18時、レモンガススタジアム平塚）
- https://www.kgrr.org/files/competition/121/40/Top%207%20is%20won%20the%20Ticket%20to%20the%2057th%20All%20Japan.pdf（確認日 2026-12-09）：2025年 総合成績
- https://www.kgrr.org/files/competition/100/10/yoko.pdf（確認日 2026-12-09）：第56回大会 選考会要項（2024年6月23日17時30分、相模原ギオンスタジアム）
- https://www.kgrr.org/files/competition/100/40/total%20result.pdf（確認日 2026-12-09）：2024年 総合成績
- https://www.iuau.jp/ev2024/56meki/57syutujouwaku.pdf（確認日 2026-12-09）：日本学連『第57回全日本大学駅伝 各地区学連出場枠について』（シード8・基本枠8・成績枠9・1地区上限15）
- https://www.tokyo-sports.co.jp/articles/-/387083（確認日 2026-12-09）：2026年選考会の報道（1組は強風、2組トップ29分23秒60）

推測した項目：5件

## 秩父宮賜杯 全日本大学駅伝対校選手権大会（全日本大学駅伝）

ファイル：`src/data/races/zennihon.json`

- https://daigaku-ekiden.com/about/index.html（確認日 2026-12-09）：公式サイト。中継所の名称と所在地
- https://daigaku-ekiden.com/about/files/about.pdf（確認日 2026-12-09）：第58回要項（2026年10月29日現在）。主催・期日・スタート8:10・区間・地区代表数・チーム編成・エントリー
- https://daigaku-ekiden.com/about/files/about02.pdf（確認日 2026-12-09）：競技注意事項。当日変更は最大3人・補員との交替のみ、繰り上げは10分（第5〜7中継所は15分）、先頭通過予定時刻
- https://www.iuau.jp/ev2026/58meki/58meki_result.pdf（確認日 2026-12-09）：第58回成績表。総合・区間賞・区間記録・時刻ごとの気象・区間順位（中央値の計算に使用）
- https://www.iuau.jp/ev2025/57meki/57meki_result.pdf（確認日 2026-12-09）：第57回成績表
- https://www.iuau.jp/ev2024/56meki/56meki_result.pdf（確認日 2026-12-09）：第56回成績表
- https://www.iuau.jp/ev2026/58meki/59meki_syutsujowaku.pdf（確認日 2026-12-09）：第59回の各地区学連出場枠と配分方法（シード枠・基本枠・成績枠）

推測した項目：8件

## 全日本実業団対抗駅伝競走大会（ニューイヤー駅伝）

ファイル：`src/data/races/newyear.json`

- https://www.mhi.com/jp/company/sports/marathon/result/20260101.html（確認日 2026-12-11）：第70回の区間と距離（7区間100.0km）、上位3チームのタイム（優勝4時間44分00秒）、40チーム、三菱重工の選手の区間タイムと区間順位
- https://www.pref.gunma.jp/site/houdou/735841.html（確認日 2026-12-11）：群馬県庁発着・高崎市役所〜伊勢崎市役所〜三菱電機群馬工場〜太田市役所〜桐生市役所〜伊勢崎市西久保町、7区間100km
- https://www.moocota.com/new-year-ekiden-result/（確認日 2026-12-11）：区間記録（2〜7区は第70回の記録）、中継所名、第71回は9:15スタート
- https://sportiva.shueisha.co.jp/clm/othersports/rikujo/2025/04/14/post_19/?page=4（確認日 2026-12-11）：外国人選手を起用できるのは最も短い4区のみ
- https://www.jbc-ltd.com/column/?p=4782（確認日 2026-12-11）：第69回（2025年）の優勝タイム 4時間47分32秒

推測した項目：11件

## 架空の実業団チーム

ファイル：`src/data/corporate/teams.json`

- すべて架空。強さ（strength）は `npx vite-node scripts/calibrate.ts newyear 6` で第70回の区間タイムと優勝タイムに合わせた

## 世界学生大会（男子ハーフマラソン）

ファイル：`src/data/world/student.json`（大会名は一般名。国の強さと選手は架空）

- https://japanrunningnews.blogspot.com/2025/07/japan-dominates-half-marathon-world.html（確認日 2026-12-11）：2025年大会の男子ハーフ：優勝 1:02:29（大会記録）、2位 1:02:35、3位 1:02:39、4位 1:02:44
- https://en.wikipedia.org/wiki/Athletics_at_the_2025_Summer_World_University_Games（確認日 2026-12-11）：男子ハーフの団体は日本 3:07:52、2位 3:13:56、3位 3:17:45
- https://www.iuau.jp/jigyo/2026/30mhalf.pdf（確認日 2026-12-11）：日本学生ハーフマラソン選手権の要項。ワールドユニバーシティゲームズの日本代表選考競技会を兼ねる

推測した項目：6件（出場国と強さ、毎年あること、コース、1か国3人、代表の基準、気候）

## 世界選手権（男子10000m）

ファイル：`src/data/world/champs.json`（大会名は一般名。国の強さと選手は架空）

- https://worldathletics.org/news/report/world-championships-tokyo-25-report-mens-10000m（確認日 2026-12-11）：2025年の決勝：優勝 28:55.77、2位 28:55.83、3位 28:56.02
- https://media.aws.iaaf.org/competitiondocuments/pdf/7190593/AT-10K-M-f----.RS6.pdf（確認日 2026-12-11）：2025年の決勝の公式記録。日本は20位 29:33.60、22位 29:41.84
- https://worldathletics.org/news/report/wch-budapest-23-report-men-10000m（確認日 2026-12-11）：2023年の決勝：優勝 27:51.42
- https://worldathletics.org/news/report/wch-oregon22-report-men-10000m（確認日 2026-12-11）：2022年の決勝：優勝 27:27.43

推測した項目：5件（出場国と強さ、国の並べ方、代表の基準、卒業後に1回だけあること、気候）

## 上尾シティハーフマラソン（上尾ハーフ）

ファイル：`src/data/meets/ageo-half.json`

- https://www.pref.saitama.lg.jp/spo-navi/event/ageo/38halfmarathon.html（確認日 2026-12-09）：第38回（2025年11月16日・日）。上尾運動公園陸上競技場近くの公道（川越上尾線）発着の上尾市内折り返しコース。対象は限定しない
- https://www.pref.saitama.lg.jp/spo-navi/event/ageo/39halfmarathonageo.html（確認日 2026-12-09）：第39回（2026年11月22日）。公道スタート・上尾運動公園陸上競技場フィニッシュ、世界陸連・日本陸連公認コース。アップダウンが少なく平坦
- https://hakonankit-fd.com/article/post-25535.html（確認日 2026-12-09）：2025年の結果：1位60分45秒、10位61分58秒、30位62分33秒、50位63分01秒。60分台2人、62分切り10人。曇りでやや肌寒い
- https://www.data.jma.go.jp/stats/etrn/view/nml_sfc_ym.php?prec_no=44&block_no=47662（確認日 2026-12-09）：気象庁 東京の平年値（11月：平均12.5℃、湿度64%）。気候の推定に使用

推測した項目：6件

## 日本学生ハーフマラソン選手権大会（学生ハーフ）

ファイル：`src/data/meets/gakusei-half.json`

- https://iuau.jp/jigyo/2025/29mhalf.pdf（確認日 2026-12-09）：第29回要項：2026年2月1日（日）、香川県立丸亀競技場付属ハーフマラソンコース。標準記録 ハーフ1時間10分以内・10000m 30分00秒00以内。上限250名＋スコアリングテーブル枠50名。スタート順はWAスコア順
- https://www.iuau.jp/jigyo/2026/30mhalf.pdf（確認日 2026-12-09）：第30回要項（暫定）：2027年2月7日（日）予定、同じ丸亀のコース
- https://hakonankit-fd.com/article/post-25939.html（確認日 2026-12-09）：2026年2月1日の結果。風が強く中盤は向かい風
- https://www.mhi.com/marathon/jp/result/2026020102.html（確認日 2026-12-09）：2026年丸亀ハーフ：1位59分07秒（大会新、学生）、学生の日本人で7位60分40秒
- https://www.waseda.jp/inst/athletic/?p=48578（確認日 2026-12-09）：第28回（2025年2月2日、丸亀）学生1位1時間0分06秒

推測した項目：6件

## 八王子ロングディスタンス（八王子LD）

ファイル：`src/data/meets/hachioji-ld.json`

- https://japanrunningnews.blogspot.com/2025/11/mebuki-suzuki-270592-nr-at-hachioji.html（確認日 2026-12-09）：2025年11月22日開催。7組。最終組1位27分01秒70、10位27分23秒21、20位27分57秒71。条件はとても良かった
- https://hakonankit-fd.com/article/post-25562.html（確認日 2026-12-09）：2025年の各組の1着：1組28分35秒29、2組28分30秒56、3組28分08秒20、4組28分09秒27、5組27分36秒64、6組27分33秒84、7組27分01秒70
- https://www.asahi-kasei.com/jp/sports-event/track-field/schedule/2025/1122（確認日 2026-12-09）：2025年11月22日（土）上柚木公園陸上競技場
- https://www.asahi-kasei.com/jp/sports-event/track-field/schedule/2023/1125（確認日 2026-12-09）：2023年11月25日（土）上柚木公園陸上競技場。最終7組は18時20分スタート
- https://www.mhi.com/marathon/jp/result/20221126.html（確認日 2026-12-09）：2022年は町田GIONスタジアムで開催
- https://www.data.jma.go.jp/stats/etrn/view/nml_sfc_ym.php?prec_no=44&block_no=47662（確認日 2026-12-09）：気象庁 東京の平年値（11月：平均12.5℃、湿度64%）。八王子は内陸で夜はさらに冷えるとして推定

推測した項目：5件

## 関東学生陸上競技対校選手権大会 男子ハーフマラソン（関東インカレ（ハーフ））

ファイル：`src/data/meets/kanto-inkare-half.json`

- https://hakonankit-fd.com/article/post-26247.html（確認日 2026-12-09）：2026年4月5日、静岡県焼津市で焼津ハーフと同日開催。1部：1位61分23秒・2位63分50秒・8位64分32秒。2部：1位62分55秒・2位63分17秒・8位64分41秒。晴れて汗ばむ陽気
- https://hakonankit-fd.com/article/post-26489.html（確認日 2026-12-09）：関東インカレ2026のハーフは4月5日に焼津ハーフと同日に実施済み、本大会は5月21〜24日
- https://hakonankit-fd.com/article/post-24750.html（確認日 2026-12-09）：2025年（本大会内）1部ハーフ：1位61分14秒・2位64分16秒・8位65分13秒

推測した項目：8件

## 関東学生陸上競技対校選手権大会（関東インカレ）

ファイル：`src/data/meets/kanto-inkare.json`

- https://hakonankit-fd.com/article/post-24750.html（確認日 2026-12-09）：2025年（5月）男子1部の上位8人：5000m 1位13分31秒83・8位13分49秒72、10000m 1位28分06秒37・8位29分08秒78、ハーフ 1位61分14秒・8位65分13秒（大学別まとめからの再構成）
- https://hakonankit-fd.com/article/post-26489.html（確認日 2026-12-09）：第105回（2026年5月21〜24日）の日程。10000m 1部決勝5/21 17:50、5000m 1部決勝5/24 10:45。5000m・10000mは予選なし。各校のエントリーは1種目3人まで
- https://www.pref.tochigi.lg.jp/c09/hyokei/kanntouinkare.html（確認日 2026-12-09）：2026年5月にカンセキスタジアムとちぎで開催
- https://www.data.jma.go.jp/stats/etrn/view/nml_sfc_ym.php?prec_no=44&block_no=47662（確認日 2026-12-09）：気象庁 東京の平年値（5月：平均18.8℃、湿度68%）。気候の推定に使用

推測した項目：7件

## 関西学生対校選手権大会（関西学生対校）

ファイル：`src/data/meets/kansai-inkare.json`

- https://sports.yahoo.co.jp/video/player/25981452（確認日 2026-12-25）：第103回大会（2026年）は5月14日（木）から
- https://www.ritsumei.ac.jp/sports-culture/sports/topics/detail/?id=420（確認日 2026-12-25）：第96回関西学生対校選手権（大学の記事。大会の名前と形の確認）
- https://www.iuau.jp/jigyo/2026/95ic.pdf（確認日 2026-12-25）：全国の対校戦（日本学生対校選手権・2026年9月5〜7日）の要項。参加資格のC資格：2026年度の地区インカレの優勝者は持ち記録に関わらず出場できる（各校3人まで）

推測した項目：7件

## 中国四国学生対校選手権大会（中国四国学生対校）

ファイル：`src/data/meets/chushikoku-inkare.json`

- https://jaaf-tottori.com/cms/wp-content/uploads/2025/04/79th_chugokushikokuIC_yoko0403.pdf（確認日 2026-12-25）：第79回大会（2025年）の要項：5月9〜11日、布勢総合運動公園陸上競技場、主催は中国四国学生陸上競技連盟
- https://www.iuau.jp/jigyo/2026/95ic.pdf（確認日 2026-12-25）：全国の対校戦（日本学生対校選手権・2026年9月5〜7日）の要項。参加資格のC資格：2026年度の地区インカレの優勝者は持ち記録に関わらず出場できる（各校3人まで）

推測した項目：7件

## 九州学生対校選手権大会（九州学生対校）

ファイル：`src/data/meets/kyushu-inkare.json`

- https://www.iuau.jp/jigyo/2026/95ic.pdf（確認日 2026-12-25）：全国の対校戦（日本学生対校選手権・2026年9月5〜7日）の要項。参加資格のC資格：2026年度の地区インカレの優勝者は持ち記録に関わらず出場できる（各校3人まで）

推測した項目：7件

## 東海学生対校選手権大会（東海学生対校）

ファイル：`src/data/meets/tokai-inkare.json`

- https://www.iuau.jp/jigyo/2026/95ic.pdf（確認日 2026-12-25）：全国の対校戦（日本学生対校選手権・2026年9月5〜7日）の要項。参加資格のC資格：2026年度の地区インカレの優勝者は持ち記録に関わらず出場できる（各校3人まで）

推測した項目：7件

## 北信越学生対校選手権大会（北信越学生対校）

ファイル：`src/data/meets/hokushinetsu-inkare.json`

- https://www.iuau.jp/jigyo/2026/95ic.pdf（確認日 2026-12-25）：全国の対校戦（日本学生対校選手権・2026年9月5〜7日）の要項。参加資格のC資格：2026年度の地区インカレの優勝者は持ち記録に関わらず出場できる（各校3人まで）

推測した項目：7件

## 東北学生対校選手権大会（東北学生対校）

ファイル：`src/data/meets/tohoku-inkare.json`

- https://www.iuau.jp/jigyo/2026/95ic.pdf（確認日 2026-12-25）：全国の対校戦（日本学生対校選手権・2026年9月5〜7日）の要項。参加資格のC資格：2026年度の地区インカレの優勝者は持ち記録に関わらず出場できる（各校3人まで）

推測した項目：7件

## 北海道学生対校選手権大会（北海道学生対校）

ファイル：`src/data/meets/hokkaido-inkare.json`

- https://www.iuau.jp/jigyo/2026/95ic.pdf（確認日 2026-12-25）：全国の対校戦（日本学生対校選手権・2026年9月5〜7日）の要項。参加資格のC資格：2026年度の地区インカレの優勝者は持ち記録に関わらず出場できる（各校3人まで）

推測した項目：7件

## MARCH対抗戦（MARCH対抗戦）

ファイル：`src/data/meets/march-taikousen.json`

- https://hakonankit-fd.com/article/post-25562.html（確認日 2026-12-09）：2025年11月22日開催。4組。各組の1着：1組29分21秒10、2組28分52秒35、3組28分20秒82、4組27分37秒62
- https://japanrunningnews.blogspot.com/2025/11/mebuki-suzuki-270592-nr-at-hachioji.html（確認日 2026-12-09）：2025年の最終4組は完走15人、1位27分37秒62、10位28分08秒26
- https://bestcalendar.jp/press/167064（確認日 2026-12-09）：MARCH対抗戦2026：2026年11月22日（日）町田GIONスタジアム、男子10000m全4組、各大学上位10人の合計タイムで順位。ABEMA中継は17時から
- https://japanrunningnews.blogspot.com/2023/11/aoyama-gakuin-dominates-march-taikosen.html（確認日 2026-12-09）：2023年は水曜の夜に町田で開催
- https://www.data.jma.go.jp/stats/etrn/view/nml_sfc_ym.php?prec_no=44&block_no=47662（確認日 2026-12-09）：気象庁 東京の平年値（11月）。気候の推定に使用

推測した項目：6件

## 日本学生陸上競技対校選手権大会（日本インカレ）

ファイル：`src/data/meets/nihon-inkare.json`

- https://www.iuau.jp/jigyo/2026/95ic.pdf（確認日 2026-12-09）：天皇賜盃第95回大会要項（2026年3月9日現在）。2026年9月5〜7日、日産スタジアム。男女10000mは個人選手権と併催で分離開催。A資格は各校3名まで、B資格は1名でAと合計3名まで
- https://iuau.jp/sp1/jigyo/2026/95ic10000m.pdf（確認日 2026-12-09）：10000m開催要項。2026年4月24日（金）、レモンガススタジアム平塚
- https://www.waseda.jp/inst/athletic/news/2026/09/12/60688/（確認日 2026-12-09）：2026年の本大会後半（9月6〜7日）は激しい雨。男子5000m決勝は集団走で4位が13分台
- https://www.waseda.jp/inst/athletic/?p=48771（確認日 2026-12-09）：2025年大会は6月5〜8日、岡山・JFE晴れの国スタジアムで開催
- https://www.data.jma.go.jp/stats/etrn/view/nml_sfc_ym.php?prec_no=46&block_no=47670（確認日 2026-12-09）：気象庁 横浜の平年値（4月：14.5℃、9月：23.7℃・湿度76%）。気候の推定に使用

推測した項目：5件

## 日本体育大学長距離競技会（日体大記録会）

ファイル：`src/data/meets/nittai.json`

- https://www.mhi.com/marathon/jp/result/20250601.html（確認日 2026-12-09）：第321回（2025年6月1日）。NCG5000m 1組32人・1位13分37秒69、19組33人・1位13分48秒37、16組36人・1位13分57秒65、15組33人・1位14分09秒44。雨上がりで湿度が高い
- https://hakonankit-fd.com/article/post-25586.html（確認日 2026-12-09）：第325回（2025年11月29・30日）。10000m 11〜14組の1着28分05秒〜28分32秒、NCG10000m 2組1着27分44秒02
- https://hakonankit-fd.com/article/post-14286.html（確認日 2026-12-09）：第275回（2019年12月1日）。5000mは44組、7時30分開始〜最終組20時54分。後半の組は14分0〜20秒台、最終組は13分40秒台
- https://www.hitachi.co.jp/sports/laurus/schedule/track/index.html（確認日 2026-12-09）：2025年の開催日（4/26第320回、6/14第322回、10/5第323回は慶應日吉、11/29第325回）
- https://www.mhi.com/marathon/jp/result/20260425.html（確認日 2026-12-09）：第328回（2026年4月25日）
- https://www.asahi-kasei.com/jp/sports-event/track-field/schedule/2026/1121（確認日 2026-12-09）：第334回（2026年11月21日）、会場は横浜健志台キャンパス陸上競技場
- https://www.data.jma.go.jp/stats/etrn/view/nml_sfc_ym.php?prec_no=46&block_no=47670（確認日 2026-12-09）：気象庁 横浜の平年値（1991-2020）。気候の推定に使用

推測した項目：8件

## 世田谷246ハーフマラソン（世田谷246）

ファイル：`src/data/meets/setagaya-half.json`

- https://www.city.setagaya.lg.jp/01430/15375.html（確認日 2026-12-09）：第21回（2026年11月8日・日）8時30分〜10時40分（予定）、駒沢オリンピック公園陸上競技場発着。制限時間130分、定員2000人。主催は世田谷246ハーフマラソン実行委員会。WRk対象・日本陸連公認（検索結果の抜粋で確認）
- https://www.city.setagaya.lg.jp/kuhou/oshirase20251101/p12.html（確認日 2026-12-09）：第20回（2025年11月9日）の案内と交通規制（玉川通り：駒沢〜二子玉川）
- https://www.city.setagaya.lg.jp/documents/15375/19th_setagaya246_tr.pdf（確認日 2026-12-09）：コース経路（吉沢橋→砧本村→多摩川土手沿い→狛江市境折返し→多摩川河川敷サイクリングロード→二子玉川緑地運動場→兵庫橋→多摩堤通り→目黒通り→駒八通り→駒沢）
- https://hakonankit-fd.com/article/post-23866.html（確認日 2026-12-09）：2024年（第19回）1位62分55秒。2023年（第18回）1位62分35秒
- https://www.data.jma.go.jp/stats/etrn/view/nml_sfc_ym.php?prec_no=44&block_no=47662（確認日 2026-12-09）：気象庁 東京の平年値（11月：平均12.5℃、湿度64%）。気候の推定に使用

推測した項目：6件


## ホクレン・ディスタンスチャレンジ（ホクレンDC）

ファイル：`src/data/meets/hokuren.json`

- https://www.mhi.com/marathon/jp/result/20250611.html（確認日 2026-12-10）：2025年6月11日 深川大会。10000m A組（25人）1位27分26秒89、3位27分53秒69、7位28分08秒99。湿度90%超
- https://www.asahi-kasei.com/jp/sports-event/track-field/schedule/2025/0719（確認日 2026-12-10）：2025年7月19日 第5戦網走大会（網走市営陸上競技場）。10000m A組11位28分57秒75、B組4位28分50秒83・14位29分15秒94
- https://www.asahi-kasei.com/jp/sports-event/track-field/schedule/2025/0611（確認日 2026-12-10）：2025年 第1戦深川大会

推測した項目：5件

## 金栗記念選抜陸上中長距離大会（金栗記念）

ファイル：`src/data/meets/kanaguri.json`

- https://www.mhi.com/marathon/jp/result/20250412.html（確認日 2026-12-10）：第33回（2025年4月12日、えがお健康スタジアム）。男子グランプリ5000m タイムレース総合80人。1位13分15秒07、8位13分19秒92
- https://www.asahi-kasei.com/jp/sports-event/track-field/schedule/2025/0412（確認日 2026-12-10）：2025年大会。3組で16位13分46秒05、20位13分57秒26
- https://www.mhi.com/marathon/jp/result/20260411.html（確認日 2026-12-10）：第34回（2026年4月11日）

推測した項目：4件

## 日本記録・日本学生記録（男子）

ファイル：`src/data/records.json`（タイムだけを持ち、保持者の名前は載せない）

- https://www.jaaf.or.jp/record/japan/?segment=1&all=1（確認日 2026-12-10）：日本陸連 日本記録一覧（2026年12月1日現在、申請中を含む）。5000m 13分08秒40（2015-07-17）、10000m 27分05秒92（2025-11-22）、ハーフマラソン 59分27秒（2025-02-02）
- https://www.iuau.jp/recordroom/ur.html（確認日 2026-12-10）：日本学生陸上競技連合 日本学生記録（男子 令和8年9月7日現在）。5000m 13分00秒17（2023-05-04）、10000m 27分06秒88（2023-04-22）。留学生の記録を含む

推測した項目：1件（学生記録のハーフは表に見つからなかったので入れていない）

## 新春イベントの順位予想（H根駅伝の出場校）

ファイル：`src/data/events/hakone-2027.json`

- https://news.yahoo.co.jp/articles/a715ef60832be2985a9b301e093c97bb4d98a962（確認日 2026-12-27）：第103回の出場20校（シード10校・予選会通過10校）
- https://www.scketto.com/news/20261229（確認日 2026-12-27）：第103回は関東学生連合を入れて21チーム
- https://www.hakone-ekiden.jp/record/tournament-detail.php?tn=106（確認日 2026-12-27）：公式：第102回（2026年）の総合順位1〜10位
- https://www.hakone-ekiden.jp/_assets/2026/103yosen_teamresult.pdf（確認日 2026-12-27）：公式：第103回予選会 チーム成績
- https://www.hanacame.com/entry/tasuki（確認日 2026-12-27）：第103回（2027）出場校の襷の色と呼び方の一覧

推測：color・color2（襷の色の呼び方から選んだ近い色。公式の色の番号ではない）

## 留学生の決まり（2026-12-29 に足した出典。spec 6-25）

ファイル：`src/data/races/hakone-qualifier.json`

- https://www.excite.co.jp/news/article/SportsHochi_20261005_OHT1T51197/（確認日 2026-12-29）：第103回予選会：留学生は登録2人以内・出場1人以内、関東学生連合の選考の対象外（検索結果の要約で確認）
- 推測：ruleSets[*].international: 登録2人・出場1人まで。報道の検索結果の要約だけで確認し、記事の本文と要項では確かめていない。第100〜102回も同じと仮定

ファイル：`src/data/races/hakone.json`

- https://hakoeki.com/all-japan-university-marathon-foreign-students（確認日 2026-12-29）：留学生の出走は1チーム1人（登録は2人まで）という解説（公式要項ではない）
- 推測：ruleSets[*].entry.international: 登録2人・出走1人まで。公式の要項では確かめておらず、解説サイトの記述による

ファイル：`src/data/races/izumo.json`

- https://www.hanacame.com/entry/izumogaikoku（確認日 2026-12-29）：出雲は留学生の人数の制限がないという解説（公式要項ではない）
- 推測：ruleSets[*].entry.international: 実際の出雲には人数の制限がないとされるが、ゲームでは三大駅伝をそろえて登録2人・出走1人までにした（2026-12-29 決定）

ファイル：`src/data/races/zennihon.json`

- https://hakoeki.com/all-japan-university-marathon-foreign-students（確認日 2026-12-29）：留学生の登録2人・出走1人という解説（公式要項ではない）
- 推測：ruleSets[*].entry.international: 登録2人・出走1人まで。公式の要項では確かめておらず、解説サイトの記述による（関東地区選考会の要項は同じ人数）

ファイル：`src/data/races/newyear.json`

- https://japanrunningnews.blogspot.com/2026/03/more-changes-coming-to-new-year-ekiden.html（確認日 2026-12-29）：外国籍の選手は第68〜70回は4区だけ、第71回（2027年）から4区か6区のどちらか1人。第71回から6区・7区の距離も変わる
- 推測：ruleSets[*].entry.international.entryMax: 登録できる人数は資料が見つからず、ゲームでは1人にした
