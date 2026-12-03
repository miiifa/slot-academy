> 入口は全体像→基礎6テーマ→教科書19章→辞典→確認の1本道。19章・辞典・復習は `advanced.html` に保持し、デザインと目次は入口と統一しています。旧SAO2編（第20〜28章）は `archive/sao2-textbook-chapters.js` に、操作デモとSAO2機種資料一式は `archive/simulator/` ほかに保管し、サイトからは切り離しました（2026-12-03、機種特化コンテンツは Space 側へ寄せる方針）。再設計（Issue #2、PR #4）は main へマージ・公開済みです。`node tests/journey-browser.cjs` で初心者導線を確認します。

# Slot Academy

スロットを基礎から学ぶ非公式の静的Web教材。Androidスマートフォン優先、PC対応。外部API・認証・バックエンド・決済はありません。教材は機種を特定しない共通の仕組みを扱い、操作デモや機種別の実機情報はサイトに含みません。

## 起動・検証

Node.js 24とPython 3を使用します。アプリの配信自体にはnpmパッケージは不要です。

```sh
npm ci
npm test
npm run serve
# 別シェルで（初回のみブラウザーを導入）
npx playwright install chromium
npm run test:browser
# 既存Chromiumを使う場合
CHROMIUM_PATH=/usr/bin/chromium npm run test:browser
```

`index.html` が現在の入口。①全体像 → ②基礎教科書6単元 → ③教科書19章 → ④用語辞典 → ⑤理解度確認 の順に進みます。19章（基礎10章・応用9章）と19問の復習は `advanced.html` にあります。印刷メニューはWeb教材全章を印刷/PDF保存するもので、未移管の原本PDFとは別です。

## 実装と教材の境界

- `app/textbook.js`: 教科書19章（基礎10章・応用9章）の本文データ。機種固有の数値・手順は含みません。
- `app/glossary.js`: 用語辞典。機種固有用語は含みません。
- `app/main.js`: `advanced.html` の章表示・目次・辞典検索・理解度確認・印刷。
- 操作デモ（シミュレーター）とSAO2機種資料、分析ツールは 2026-12-03 にサイトから切り離し、`archive/` へ保管しました（後述）。

## アーカイブ（サイト未配信）

`archive/` は `scripts/build.mjs` の配信対象外で、サイトのどのコードからも読み込まれません。将来 Space 側の機種パック等へ移す際の素材として、当時の内容のまま保持します。

- `archive/sao2-textbook-chapters.js`: 旧SAO2編（第20〜28章）。
- `archive/simulator/`: 操作デモ一式（`engine.js`、`machine-rules.js`、`machines.js`、`sao2.js`）。SAO2題材の状態遷移モデルと架空リールラボ、実機情報・出典データを含みます。保管コードの回帰確認として `tests/engine.test.js` はアーカイブ側を参照し続けます。
- `archive/analysis/`: 分析ツール一式（`analysis.html`、`analysis.js`、`analysis-data.js`、`analysis.css`、サンプルプロファイル）。保管コードの回帰確認として `tests/site.test.js` の分析テストはアーカイブ側を参照し続けます。
- `archive/old-demo.html`: 旧デモ（SAO2学習デモ）。
- `archive/sao2-textbook.md`、`archive/sao2-textbook-legacy.html`、`archive/sao2-visual-guide.html`: 旧原稿・旧資料。
- `archive/SOURCES.md`、`archive/ASSET_STATUS.md`: SAO2出典の確認記録と未移管資産の記録。

## 実機情報の照合状況（アーカイブ時点の記録）

2026-10-26、メーカー製品サイトと一撃の解析本文に接続し、SAO2の設定別性能、天井、打ち方、CZ・AT・上位区間、引き戻し50GとSC勝利数保持、GGOモード・設定示唆の主要項目を照合しました。記録は [archive/SOURCES.md](archive/SOURCES.md) に保管しています。現在の教科書本文は機種固有情報を含まないため、この照合結果はサイトの表示内容には使っていません。

## 配信とCI

`node scripts/build.mjs` で公開対象だけを `_site/` にコピーします。`.git`、テスト、npm依存、`archive/` を配信しません。PRの `check.yml` は単体・教材整合性と、`/slot-academy/` 配下でのブラウザーテストを実行します。PagesのSourceはGitHub Actionsを選択します。

`pages.yml` はmainへのpushまたは手動操作で検証後に配信します。PRブランチへのpushだけでは公開しません。マージ・公開はユーザー承認後に行います。Actions成功と本番URLの操作確認は別で、未実施を成功とは記録しません。戻す際はPRコミットをrevertして通常のレビュー・配信を行います。

## 引き継ぎ資料

旧デモ・旧原稿・旧資料はすべて `archive/` へ移しました（上記）。`draft/` の元UIは不足ファイルのある草案でした。現在の入口を使ってください。

## 今回の検証記録（2026-10-26）

- Node.js 24.19.0、Python 3.12.14、既存Chromiumで実行。
- `npm ci` 成功。単体・状態遷移・教材整合性23件成功、失敗/スキップなし。
- Chromiumの360/390/768/1366pxで教科書、1G操作、CZ→AT→ラストアタック→終了後復帰、機種切替、辞典、復習を操作。390pxでは引き戻し49G/50G非当選まで実操作。横はみ出し・JSエラー・404なし。
- `_site` を `/slot-academy/` 配下から配信して同じ操作シナリオが成功。追加したスマホ固定表示・辞典項目・草案からの案内・印刷後の章復帰も確認。
- Android実機・GitHub Pages本番は未確認。前回コミット `2c076a5` のGitHub Actionsはpush／pull_requestの両方で成功をAPIで確認。今回のコミットは別途確認します。PRに既存レビュー・行コメントはありませんでした。
- 残る優先事項は実機との細かな制御差の明示を保ちつつ、ユーザーのレビュー後にPagesの設定・承認付き配信と本番の操作を確認することです。
