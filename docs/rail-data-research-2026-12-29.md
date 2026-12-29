# リアルタイム時刻表の鉄道データ調査

2026年12月29日調査。対象はアプリの21路線区分。湘南新宿ラインはアプリ上の3区分で集計した。調査の基準は、個人開発の公開Webアプリで継続利用でき、鉄道データの利用料が発生しないこと。サーバーや地図の費用は含めていない。

## 取得範囲

駅時刻表は駅ごとの出発予定、列車時刻表は同じ列車が各駅に着く時刻や発車する時刻を表す。運行情報は路線全体のお知らせで、列車ごとの遅延や位置とは区別する。

| 対象 | 時刻表 | 位置・遅延・運行情報 | 確認範囲 |
|---|---|---|---|
| 都営地下鉄4路線（大江戸・浅草・三田・新宿） | [東京都交通局のGTFS](https://ckan.odpt.org/dataset/train-toei) | [列車位置](https://ckan.odpt.org/dataset/r_train_location-toei)と遅延秒数、[運行情報](https://ckan.odpt.org/dataset/r_train_status-toei)を取得。[GTFS-RT](https://ckan.odpt.org/ja/dataset/r_train_gtfs_rt-odpt_train-toei)も3種類を掲載 | 認証なしで時刻表とJSONの応答を実測。CC BY 4.0の出典・加工表示に対応する必要がある |
| 東京メトロ9路線（銀座・丸ノ内・日比谷・東西・千代田・有楽町・半蔵門・南北・副都心） | [列車時刻表](https://ckan.odpt.org/dataset/r_train_timetable-tokyometro)、[駅時刻表とGTFS](https://ckan.odpt.org/organization/tokyometro) | [運行情報](https://ckan.odpt.org/dataset/r_train_status-tokyometro)と[GTFS-RTのAlert](https://ckan.odpt.org/dataset/r_train_gtfs_rt-odpt_train-tokyometro)。列車別位置・遅延の一般提供は確認できず | ODPT基本ライセンス。登録後の取得結果と各線・支線の収録状況は未検証 |
| JR東日本5区分（山手・埼京・湘南新宿の北方面、横須賀線直通、東海道線直通） | [関東の一部に列車・駅時刻表、GTFS](https://ckan.odpt.org/organization/jreast) | 列車位置やGTFS-RTも一部にあり。時刻表と位置の対象地域は異なる | チャレンジ2026限定。各区間の網羅性は未確認。JR東日本独自の競合サービスに関する制限もある |
| [西武池袋線](https://ckan.odpt.org/organization/seibu) | 駅時刻表 | 運行情報。列車別位置は掲載を確認できず | チャレンジ2026限定。駅の発時刻から各便の着時刻を確定できるとは限らない |
| [小田急小田原・江ノ島線](https://ckan.odpt.org/organization/odakyu) | 駅時刻表 | 列車別位置・運行情報は同カタログで確認できず | チャレンジ2026限定 |
| 江ノ電（藤沢〜鎌倉） | [公式の各駅時刻表](https://www.enoden.co.jp/train/time-table/) | [列車位置の閲覧サービス](https://prtimes.jp/main/html/rd/p/000000031.000076987.html)あり | 鉄道の時刻表・位置を継続的に再利用できる無料APIや配布ファイルは確認できず |

## 実測と現行アプリの差

### 都営地下鉄の時刻表と運転日

- [公式配布ZIP](https://api-public.odpt.org/api/v4/files/Toei/data/Toei-Train-GTFS.zip)とローカルの変換元ZIPはバイト単位で一致した。収録版は20261208。時刻表が更新された場合は再取得と再変換が必要。
- 公式の運転日例外表では、2026年12月30日・31日と2027年1月1日は平日用の運行を外し、土休日用を追加する。都営地下鉄4路線では平日と土休日の2種類が使われている。現行の変換処理は例外表を読み込まず、アプリ起動時は土日だけを休日にしている。
- 大江戸線で落合南長崎から新宿まで乗れる列車を抽出すると、朝8時台は平日19本、土休日11本。8時02分時点の次の3本は平日が8時03分、06分、09分、土休日が8時06分、10分、16分。これは予定時刻の比較で、当日の遅延は含まない。
- [東京都交通局](https://www.kotsu.metro.tokyo.jp/pickup_information/news/subway/2026/sub_i_2026113012915_h.html)と[東京メトロ](https://www.tokyometro.jp/info/225701.html?height=650)は12月30日から1月3日まで土休日ダイヤと発表している。現行アプリでは画面上部の「平日」を押すと「土休日」に切り替わる。再読み込み時は再確認が必要。

### 都営地下鉄のリアルタイムデータ

12月29日20時51分台の[列車情報API](https://api-public.odpt.org/api/v4/odpt:Train?odpt:operator=odpt.Operator:Toei)の応答91件から対象4路線を抽出。大江戸線35本、浅草線17本、三田線17本、新宿線13本の計82本に駅情報と遅延秒数が入っていた。遅延ゼロも含む。[運行情報API](https://api-public.odpt.org/api/v4/odpt:TrainInformation?odpt:operator=odpt.Operator:Toei)にも4路線分の応答があった。どちらも認証なしでHTTP 200を確認した。件数は時刻で変動する。

現行アプリには次の制約がある。

1. ODPTトークンが未設定だと、都営を含む列車位置・運行情報の取得処理を実行しない。
2. 同一路線で時刻表の便IDと列車番号を完全一致で比べると、今回の82本は一致が0本。大江戸線の例では便IDが `411901A0`、列車番号が `1901A`。部分一致だけでは別便の誤認を防げない。
3. 配信された駅IDとアプリ内の駅IDも形式が異なる。駅名や方向、停車順序との照合が必要。公式の駅間情報から地図上の点を補間しても、その点はGPSによる測位結果ではない。

### 東京メトロと公開条件

認証なしの公開APIでは、銀座線の列車時刻表、東京メトロの列車位置・運行情報の各照会は0件だった。これは登録者向けの時刻表が空という意味ではない。[開発者登録](https://www.odpt.org/overview/)には個人も対応しており、[12月23日のお知らせ](https://www.odpt.org/2026/12/23/news1223/)によると公開アプリ用のトークン発行時にアプリ名・URLの登録が求められる。[利用規約](https://developer.odpt.org/terms/center_use_rules.html)でAPI利用の従量料金は確認されなかった。[基本ライセンス](https://developer.odpt.org/terms/data_basic_license.html)には更新義務と、第三者が再利用可能な形でのデータ再配布に対する制限がある。都営と同じように全ダイヤを公開リポジトリに置けるとは扱わない。

### 期間限定データと公式アプリ

[チャレンジ2026](https://challenge2026.odpt.org/ja/outline.html)は応募締切が2027年1月11日。[限定ライセンス](https://developer.odpt.org/challenge_license)は応募目的を前提とし、利用許諾は2027年3月12日終了。終了時は直ちに対象データの利用停止・削除が必要。応募は行っていない。

[JR東日本アプリ](https://media.jreast.co.jp/articles/6097)、[西武線アプリ](https://www.seiburailway.jp/newsroom/news/file/20250311_headmark_1.pdf#page=5)、[小田急アプリ](https://www.odakyu.jp/odakyuapp/)、[東京メトロmy!アプリ](https://www.tokyometro.jp/mobiledevice/smartphone/my/howto01.html)では利用者が走行位置を確認できる。公式画面での閲覧と、その配信データを別アプリで再利用する許諾は別途確認する必要がある。[駅すぱあと API](https://api-info.ekispert.com/plan/)の90日無料評価版は継続無料の対象から除外した。
