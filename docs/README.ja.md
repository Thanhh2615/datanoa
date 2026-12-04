<p align="center">
  <img src="../assets/icon.png" alt="Datanoa ロゴ" width="88" height="88" />
</p>

<h1 align="center">Datanoa Studio — Orca 向けデータベースクライアント &amp; SQL Studio</h1>

<p align="center">
  <strong>12 種類の組み込みエンジン（SQLite、PostgreSQL、MySQL、MariaDB、CockroachDB、ClickHouse、Redis、LibSQL/Turso、Cloudflare D1、MSSQL、Oracle、MongoDB）と 7 種類の BYOD ドライバーに対応。Orca 内でそのまま接続・クエリ・可視化・編集できます。</strong>
</p>

<p align="center">
  <a href="https://orca.dev/plugins/thanhh2615.datanoa?catalog=community"><img src="https://img.shields.io/badge/Install%20in%20Orca-Directory-38bdf8?style=flat-square&labelColor=141414" alt="Orca にインストール" /></a>
  <a href="https://orca.dev/plugins/thanhh2615/datanoa"><img src="https://img.shields.io/badge/Orca%20Directory-Listed-22c55e?style=flat-square&labelColor=141414" alt="Orca Directory に掲載" /></a>
  <a href="https://orca.dev"><img src="https://img.shields.io/badge/Orca-%3E%3D1.4.248-000000?style=flat-square&logoColor=white&labelColor=141414&color=38bdf8" alt="Orca >=1.4.248" /></a>
  <a href="#supported-databases"><img src="https://img.shields.io/badge/Databases-12%20Built--In%20%2B%207%20BYOD-4ade80?style=flat-square&labelColor=141414" alt="12 組み込み + 7 BYOD データベースエンジン" /></a>
  <a href="../LICENSE"><img src="https://img.shields.io/badge/License-MIT-e6e6e6?style=flat-square&labelColor=141414" alt="MIT ライセンス" /></a>
  <a href="https://github.com/Thanhh2615/datanoa/issues/new/choose"><img src="https://img.shields.io/badge/Feedback-Report%20Bug%20%2F%20Request%20Feature-fbbf24?style=flat-square&labelColor=141414" alt="バグ報告 / 機能リクエスト" /></a>
</p>

<p align="center">

🌐 **言語:** [English](../README.md) · [Tiếng Việt](README.vi.md) · [中文](README.zh.md) · **日本語** · [한국어](README.ko.md) · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Português](README.pt.md)

</p>

<p align="center">
  <img src="../images/cover.webp" alt="Datanoa Studio — Orca 向けデータベースクライアント & SQL Studio" width="100%" />
</p>

---

## 主な特徴 (v1.4.0)

- **19 種類のデータベースエンジン（12 組み込み + 7 BYOD）:** SQLite、PostgreSQL、MySQL、MariaDB、CockroachDB、ClickHouse、Redis、LibSQL/Turso、Cloudflare D1、SQL Server (MSSQL)、Oracle、MongoDB は外部バイナリ不要で利用可能。さらに 7 種類のローカル BYOD ドライバースロット（DuckDB、Snowflake、BigQuery、Cassandra、Elasticsearch、Neo4j、Custom Adapter）を備えています。
- **オプトイン方式のローカル MCP サーバー（13 ツール × 12 エンジン）:** デフォルトでは無効です。ループバック専用（`127.0.0.1`）の Streamable HTTP MCP サーバーとして動作し、OS レベルのピアユーザー検証、クライアントごとの SHA-256 ハッシュ化スコープ付き Bearer トークン、接続単位の `ブロック`（`Blocked`）/ `読み取り専用`（`Read-Only`）/ `読み書き`（`Read & Write`）ポリシー、フェイルクローズ設計の対話型書き込み承認モーダル（`autoApproveWrites` はデフォルトで無効 — クライアント権限やプロファイルの読み取り専用モードをバイパスすることはありません）、およびパッシブな Orca **`MCP`（`local-mcp`）** ステータスバー表示を備えています。
- **9 言語 UI ローカライズ（`Auto` + 9 ロケール）:** フルスクリーン Studio とドッキング型サイドパネルの双方を完全にローカライズ（`English`、`Tiếng Việt`、`中文`、`日本語`、`한국어`、`Español`、`Français`、`Deutsch`、`Português`、さらに Orca UI に追従する `Auto`）。コンパイル済みで CSP セーフなランタイムバンドルにより、**Studio ステータスバー**、**サイドパネルの `ツールと設定` メニュー**（設定アイコン）、または **コマンドパレット（`Ctrl+K`）** からリロードなしでリアルタイムに切り替えられます。
- **本番環境向け読み取り専用の多層防御 & ゼロ行プライバシー保護:** 起動オプションや URI に矛盾する読み取り専用の上書き設定が含まれる場合はフェイルクローズで拒否されます。`SELECT` 以外の文や副作用の可能性がある SQL 関数を実行しようとすると明示的な確認プロンプトを表示します（クライアント側の読み取り専用モードはあくまで多層防御であり、本番環境の安全確保には読み取り専用権限を持つデータベースアカウントの使用が不可欠です）。テーブル行データ、クエリ結果、EXPLAIN ペイロードは **`localStorage` に一切永続化されません**（旧バージョンのキャッシュ行は自動で削除され、メモリ内のセッションキャッシュは画面を閉じる・切断する・プロファイルを削除する際にクリアされます）。さらに、エラー・URI・SQL・Redis 認証情報の再帰的なマスキング処理を備えています。
- **ビジュアルデータベース設計 & クエリ分析:** インタラクティブな **ER 図**（外部キーグラフ、リアルタイム検索、中間テーブルの折りたたみ、レイアウト座標の保存、`.mmd`/`.gv`/`.svg`/`.png` エクスポート）と、オフラインファーストの SVG **ビジュアル EXPLAIN ツリー**（MSSQL の `SHOWPLAN` を含む複数エンジン対応、ボトルネックバッジ、`SVG をコピー`、`生のプラン`、**AI で分析**）を提供します。
- **SQL コンソール、手動トランザクション、保存済みクエリ & プラグインログ:** **フルスクリーン Studio**（`.datanoa`/`.sql`）と **ドッキング型サイドパネル** の両方で最大 20 個の永続化された CodeMirror 6 タブを利用可能。スキーマ認識補完、オプションの **Vim キーマップ**（`NORMAL`/`INSERT`/`VISUAL`）、ショートカットのカスタマイズ、バインドパラメーター（`?`、`{{name}}`、`${name}`、`:name`、`@name`、`$1`）、リアルタイム診断、フォーマッター（`Shift+Alt+F`）、Studio とサイドパネル双方で利用できる **保存済みクエリ** ライブラリと **手動トランザクション**（自動コミット切替・アンロード時ロールバック保護付き）、破壊的 SQL の確認プロンプト、およびマスキング済みのリアルタイムストリーミング **プラグインログ** ビューアーを搭載しています。
- **オプトイン方式のデュアルロール AI SQL アシスタント:** デフォルトでは無効（`aiEnabled: false`、`aiExplainEnabled: false`）。OpenAI 互換、Anthropic 互換、Ollama、Mistral Codestral FIM（`7` 種のプリセット）に対応し、役割別の共有または分離モデルと OS キーリング保管の API キーをサポート。**インラインゴースト自動補完**（`Tab`）、ワーカー側 AST 文法チェック付きの **Mini-NEP** マルチハンク・インライン文編集（`Alt+\`）、**`AI で修正`**、**AI による EXPLAIN 分析**（9 言語 + 自動）、認証情報のマスキング、およびフェイルクローズな `prod` 環境向け `aiPolicy` を備えています。
- **ストリーミング仮想化データグリッド、スキーマツール & セキュリティ:** 有界チャンクによるストリーミング仮想スクロール、**列マネージャー**（絞り込み、表示/非表示、ドラッグまたは `Alt+Arrow` での並べ替え、ビューポート幅の最大 2/3 までの列固定、**セル内を折り返す** + 最大行数、**条件付き強調表示**）、転置行ビュー、ステージング付きインライン編集 + `DML 確認`、リアルタイム集計、外部キージャンプ（`Ctrl+Click`/`↗`）、精度欠損のない `BIGINT` 対応 JSON/値インスペクター、`CSV`/`TSV`/`JSON`/`NDJSON` インポート（+ PostgreSQL ストリーミング `COPY`）、`CSV`/`TSV`/`JSON`/`NDJSON`/`SQL`/`Markdown` エクスポート、接続/フォルダーのドラッグ並べ替え、マイグレーション SQL プレビュー付き **Table Designer**、マルチホップ **SSH ジャンプトンネル**（組み込み `ssh2` による 0〜4 ホップ + `~/.ssh/known_hosts` 信頼確認モーダル）、フェイルクローズな **TLS/mTLS**（MSSQL の `strict` TDS 8.0 を含む）、および **ワークスペース自動検出**（`.env`、10 エンジン対応の Docker Compose、ローカル `.db`/`.sqlite`）をサポートします。

---

<a id="supported-databases"></a>
## 対応データベース

### 組み込みエンジン (12)

| エンジン | デフォルトポート | トランスポート & セキュリティ | 主な特徴 |
|---|---|---|---|
| **SQLite** | ローカル / `:memory:` | ローカルの `.db` / `.sqlite` / `.sqlite3` を自動検出 | トランザクション、テーブル再構築マイグレーション（`GENERATED`、`CHECK`、`STRICT`、`WITHOUT ROWID`） |
| **PostgreSQL** | `5432` | Auto-SSL、フェイルクローズ TLS/mTLS、SSH トンネル | マルチスキーマブラウザー、クエリキャンセル、`EXPLAIN`、セーブポイント TX、`COPY` ストリーミングインポート |
| **MySQL** | `3306` | Auto-SSL、フェイルクローズ TLS/mTLS、SSH トンネル | 接続プール、クエリキャンセル、`EXPLAIN`、トランザクション |
| **MariaDB** | `3306` | Auto-SSL、フェイルクローズ TLS/mTLS、SSH トンネル | カタログイントロスペクション、`EXPLAIN`、トランザクション、Table Designer |
| **CockroachDB** | `26257` | デフォルト TLS、カスタム TLS/mTLS、SSH トンネル | クラスター URI 対応、分散トランザクション、`EXPLAIN` |
| **ClickHouse** | `8123` / `8443` | HTTP(S)、Auto-HTTPS、TLS/mTLS、SSH トンネル | ストリーミングクエリ、検証済みミューテーション、チャンク挿入、`EXPLAIN` |
| **Redis** | `6379` | TCP / TLS（`rediss://`）、TLS/mTLS、SSH トンネル | `SCAN` キースペースブラウザー（`db0`〜`db15`）、型インスペクター、コマンドランナー |
| **LibSQL / Turso** | `443` | HTTPS / `libsql://`（キーリング保管トークン） | バッチパイプライン書き込み、SQLite 互換スキーマ & `EXPLAIN` |
| **Cloudflare D1** | `443` | HTTPS API（`d1://`、キーリング保管トークン） | バッチ REST コミット、精度欠損なしの `BIGINT` 解析、スキーマ & `EXPLAIN` |
| **SQL Server (MSSQL)** | `1433` | TLS/mTLS + TDS 8.0 `strict`、SSH トンネル | `mssql`/`tedious` 組み込み、`GO` バッチ、プール TX、`SET SHOWPLAN_XML` / `SHOWPLAN_ALL` |
| **Oracle Database** | `1521` | Thin TCP/TCPS、Easy Connect & TNS、SSH トンネル | `oracledb` 組み込み、PL/SQL & `/` スクリプト、`EXPLAIN PLAN` |
| **MongoDB** | `27017` | `mongodb://` & `mongodb+srv://`、TLS/mTLS、SSH | `mongodb` 組み込み、MQL コンソール、トランザクション、BSON グリッド、`explain()` |

### ローカル BYOD エンジン（7 ドライバースロット）

ローカルにインストールした Node.js アダプターで Datanoa を拡張できます（自動ネットワークダウンロードは一切行いません）:

| スロット | デフォルトポート | スターターパッケージ |
|---|---|---|
| **DuckDB** (`duckdb`) | ローカルファイル | `@duckdb/node-api` |
| **Snowflake** (`snowflake`) | `443` | `snowflake-sdk` |
| **Google BigQuery** (`bigquery`) | `443` | `@google-cloud/bigquery` |
| **Apache Cassandra** (`cassandra`) | `9042` | `cassandra-driver` |
| **Elasticsearch** (`elasticsearch`) | `9200` | `@elastic/elasticsearch` |
| **Neo4j** (`neo4j`) | `7687` | `neo4j-driver` |
| **Custom Adapter** (`custom`) | `5432` | カスタム `IDatabaseDriver` モジュール |

> **セットアップ & 信頼設定:** **新しいデータベース接続** または **ドライバーマネージャー** を開く -> **フォルダー作成 & コマンドコピー**（`npm install --ignore-scripts`）-> SHA-256 を確認 -> **信頼して検証**。SHA-256 はエントリーファイルのバイト列を検証します。信頼済みになると、そのフォルダー内の相対インポートと `node_modules` が Node 経由で読み込まれます。

---

## インストール & クイックスタート

- **Orca Directory:** **[Orca で Datanoa Studio を開いてインストール →](https://orca.dev/plugins/thanhh2615.datanoa?catalog=community)**（[ディレクトリページ](https://orca.dev/plugins/thanhh2615/datanoa)）、または **Settings → Plugins → Community Plugins** で **`Datanoa Studio`** を検索します。
- **Orca CLI:**
  ```bash
  orca plugin install https://github.com/Thanhh2615/datanoa#v1.4.0
  ```
- **ローカル開発:** `git clone https://github.com/Thanhh2615/datanoa.git && cd datanoa && npm install && npm run verify && orca plugin dev load .`

1. **フルスクリーン Studio**（`+` -> **Datanoa Studio**、または任意の `.sql` / `.datanoa` ファイルを開く）あるいは **サイドパネル**（右サイドバーの **Datanoa** アイコン）を開きます。
2. **`+ 接続`** をクリックして URI（`postgres://`、`mysql://`、`mssql://`、`oracle://`、`mongodb://`、`redis://`、`libsql://`、`d1://`、`clickhouse://`、`sqlite://`、`duckdb://`、`snowflake://`、`bigquery://`、`cassandra://`、`elasticsearch://`、`neo4j://`、または `jdbc:*`）を貼り付けるか、**`自動検出 (.env, Docker, .db)`** を実行します。

---

## スクリーンショット

### 分割ビュー — SQL コンソール、インライン AI ゴースト補完、トランザクション & JSON インスペクター
<p align="center">
  <img src="../images/studio-split-view.webp" alt="5 つのビュータブ、インライン AI ゴースト補完、手動 TX ツールバー、データグリッド、JSON 値インスペクターを表示した Datanoa Studio の分割ビュー" width="100%" />
</p>

### インタラクティブ ER 図 — PK/FK/UK バッジ、Crow's Foot 記法 & スキーマエクスポート
<p align="center">
  <img src="../images/er-diagram.webp" alt="PostgreSQL のスキーマグラフ、Crow's Foot マーカー、Mermaid/DOT/SVG/PNG エクスポートを表示した Datanoa インタラクティブ ER 図" width="100%" />
</p>

### ビジュアル EXPLAIN ツリー & AI 実行プラン分析
<p align="center">
  <img src="../images/visual-explain.webp" alt="Seq Scan のボトルネックを強調表示し、不足インデックスの DDL ヒントと AI 実行プラン分析を並べて表示する Datanoa ビジュアル EXPLAIN ツリー" width="100%" />
</p>

### 接続マネージャー — 12 組み込み + 7 BYOD エンジン & 自動検出
<p align="center">
  <img src="../images/studio-connection-modal.webp" alt="12 組み込みエンジン、7 ローカル BYOD ドライバー、検証済み TLS/SSH 設定、フォルダー、ワークスペース自動検出を備えた Datanoa 接続マネージャー" width="100%" />
</p>

### ビジュアルテーブルデザイナー & マイグレーション SQL プレビュー
<p align="center">
  <img src="../images/schema-designer.webp" alt="ステージング済みの列編集、データ型、外部キー、インデックス、リアルタイムの SQL マイグレーションプレビューを表示する Datanoa Schema Inspector テーブルデザイナー" width="100%" />
</p>

### ライトテーマ — クイックテーブル切替、列固定 & 条件付き強調表示
<p align="center">
  <img src="../images/studio-light-theme.webp" alt="コンパクトなテーブル切替バー、固定列、3 状態の条件付き強調表示を備えたライトテーマの Datanoa Studio" width="100%" />
</p>

### ドッキング型サイドパネル — マルチエンジンエクスプローラー、ステージンググリッド & ビジュアル EXPLAIN
<p align="center">
  <img src="../images/side-panel-explorer.webp" alt="マルチエンジンのスキーマエクスプローラー、リアルタイム集計付きのステージングデータグリッド編集、SQL ビジュアル EXPLAIN ツリーを備えた Datanoa サイドパネル" width="100%" />
</p>

---

## キーボードショートカット

| ショートカット / ジェスチャー | アクション | 対象範囲 |
|---|---|---|
| `Ctrl+Enter` / `Cmd+Enter` | キャレット位置または選択範囲の SQL 文を実行（`Ctrl+Shift+Enter` で全文実行） | SQL コンソール & サイドパネル |
| `Tab` | AI ゴースト補完・文の差分を確定、SQL 末尾で AI 補完を起動、またはインデント | SQL コンソール & サイドパネル |
| `Alt+\` | AI 文編集を起動（Mini-NEP による誤字・文法修正および補完） | SQL コンソール & サイドパネル |
| `Ctrl+Right` / `Ctrl+Alt+Right` | AI ゴースト補完を次の単語 / 次の行まで確定 | SQL コンソール & サイドパネル |
| `Ctrl+F` / `Ctrl+H` | SQL エディター内の検索 / 検索と置換（`Shift+Alt+F` で SQL を整形） | Studio & サイドパネル |
| `Ctrl+S` / `Cmd+S` | ステージング済みのデータ編集またはスキーママイグレーションを適用 | データグリッド & Table Designer |
| `Ctrl+K`（Studio では `Ctrl+P`）/ `Ctrl+/` | コマンドパレット（`Ctrl+P`: Studio クイックスイッチャー）/ キーボードショートカット一覧 | Studio & サイドパネル |
| `Enter` / `F2` / `Delete` | セルをインライン編集 / 選択中の NULL 許容セルを `NULL` に設定 | データグリッド & サイドパネル |
| `Ctrl+Click`（または `↗`） | 外部キー参照先の行へジャンプ（`Escape` で閉じる・キャンセル） | データグリッド & サイドパネル |

---

## セキュリティ、プライバシー & 権限

Datanoa は最小権限ストレージとゼロテレメトリーを徹底した Orca の `trusted-worker` プラグインとして動作します。

| 権限 | 用途 |
|---|---|
| `storage:own` | 接続プロファイル、保存済みクエリ、クエリ履歴、グリッド表示状態、ER 図の配置座標、BYOD 信頼レコード、セッション状態。 |
| `secrets:own` | パスワード、トークン、TLS パスフレーズ、各ホップの SSH 認証情報、およびホスト固定の AI API キーを Orca の OS キーリングに保管。 |
| `workspace:read` | ユーザーの操作に応じて `.env`、`docker-compose*.yml`/`compose*.yml`、ローカルの SQLite `.db` ファイルをスキャン。 |
| `workspace:write` | `.datanoa/` セッション、ユーザーが要求したエクスポート（データ、DDL、ER 図 `.mmd`/`.gv`/`.svg`/`.png`）、BYOD ドライバーのひな形を書き出し。 |
| `settings:own` | `uiLanguage`（`auto` + 9 ロケール）、`maxRows`（`1–50000`）、`queryTimeoutSeconds`（`1–110`）、AI 設定（デフォルトで `aiEnabled: false`、`aiExplainEnabled: false`）、キーマップを読み取り。 |

### データフロー & 安全対策

- **AI のプライバシーとポリシー:** 両方の AI ロールは **デフォルトで無効**（`aiEnabled: false`、`aiExplainEnabled: false`）です。インライン補完および `EXPLAIN` / `AI で修正` が送信するのは、サイズ制限された SQL・実行プランのコンテキストと、絞り込まれた関連スキーマ識別子のみであり、テーブルの生データ行は一切送信しません。API キーは OS キーリング内でホスト名に固定され（`3xx` リダイレクト、クラウドメタデータ IP、ループバック以外の `http://` を遮断）、シークレットスキャナーは有効な認証情報に対してフェイルクローズで動作します。`aiPolicy` は `prod`/`production` 接続のデフォルトを `送信前に確認`（`許可` / `送信前に確認` / `許可しない`）とし、ローカルループバックのエンドポイントがバックグラウンド編集をリモートのクラウドエンドポイントへ自動ルーティングすることはありません。
- **トランスポート、読み取り専用モード & 実行ガード:** マルチホップ SSH ジャンプトンネルは純粋な JS 実装の `ssh2` によりプロセス内で動作し、`~/.ssh/known_hosts` の検証と `@revoked` の遮断を行います（`ssh` 子プロセスの起動や `~/.ssh/config` の実行は行いません）。TLS はフェイルクローズ（`verify-full` / MSSQL `strict` TDS 8.0）で動作し、認証情報を送らないプローブを行い、重大な証明書エラーに対してバイパス操作を一切提供しません。**読み取り専用モード** はクライアント側の多層防御です。クエリおよびドライバーレベルの許可リストを適用し、保存・テスト・接続時に矛盾する起動オプションや URI の書き込みオプションをフェイルクローズで拒否し、`SELECT` 以外の文や副作用の可能性がある SQL 関数に対して明示的な確認プロンプトを表示します — **本番環境の安全確保には、必ず読み取り専用権限を持つデータベースアカウントを使用してください**。破壊的なクエリは確認プロンプトを表示します。テーブルのライブ行データ、SQL クエリ結果、EXPLAIN ペイロードは **`localStorage` に決して保存されません**（旧キャッシュ行は読み込み時に自動消去され、メモリ上のセッションキャッシュはビューを閉じる・切断する・プロファイルを削除した時点でクリアされます）。また、診断情報・履歴・ログには、エラー、URI、SQL、Redis 認証情報の再帰的マスキングが自動的に適用されます。
- **プラグインログ & 診断:** **サイドパネル → `ツールと設定` メニュー（設定アイコン）→ プラグインログ** または **フルスクリーン Studio** のステータスバー / コマンドパレット（`Ctrl+K`）から、マスキング済みのワーカーおよびドライバーログをリアルタイムで確認できます。レベル絞り込み、未読のエラー・警告バッジ、クリア、コピー機能を備えています。
- **ローカルファイル & 自動検出:** ユーザーが明示的に **自動検出** を実行した場合にのみ、Docker Compose 検出機能はワークスペース内の Compose / dotenv ファイルを読み取り、Docker CLI がインストールされていれば任意で読み取り専用の `docker ps` / `docker inspect` を（シェルを介さずに）実行します。機密情報を含まない UI 状態のバックアップ（`~/.datanoa/workspace-backup.json`、`0o600`、パスワード・トークンなし）およびユーザーが作成する BYOD ドライバーひな形（`~/.datanoa/drivers/`）には、シンボリックリンク攻撃を防ぐアトミック書き込みを使用します。

---

## ローカル MCP サーバー（オプトイン）

Datanoa はオプトイン方式のローカル **Model Context Protocol (MCP)** サーバー（**デフォルトでは無効**）を内蔵しており、ローカルの AI コーディングエージェントがポリシー制御のもとでスキーマを確認し、範囲制限されたクエリを実行できます。ワーカーはエディターのトランザクションを流用せず独立したデータベースセッションを開きます。必要に応じて Orca の OS キーリングに保存された認証情報を使用しますが、MCP クライアント側へ認証情報が渡されることはありません。

### 有効化手順 & セキュリティモデル

1. **Datanoa サイドパネル → `ツールと設定` メニュー（設定アイコン）→ ローカルMCP設定**、または **フルスクリーン Studio** 右下ステータスバーの **`MCP`** ボタン / コマンドパレット（`Ctrl+K`）から **ローカルMCPサーバー** 設定を開きます。有効化され待受状態になると、パッシブな Orca **`MCP`（`local-mcp`）** ステータスバー表示が自動的に現れます。
2. **ローカルMCPサーバーを有効化** にチェックを入れ、ループバックポート（デフォルト `38337`、範囲 `1024–65535`）を選んで **保存** をクリックします。エンドポイントは `http://127.0.0.1:<port>/mcp` で、MCP Streamable HTTP `2025-11-25` および `2025-06-18` の JSON `POST` を受け付けます。認証済みの `GET` は `405` を返します。
3. 各接続のポリシーを **ブロック**、**読み取り専用**（デフォルト）、または **読み書き** に設定します。`workspaceScope`、`sshEnabled`、カスタム `options` を持つプロファイル、および BYOD ドライバーは MCP の対象外です。`readOnly: true` で保存されたプロファイルには読み取りアクセスを付与できますが、書き込みは常に拒否されます。
4. MCP クライアントを作成し、必要な接続を明示的に許可します。Datanoa は 32 バイトの `base64url` Bearer トークンを一度だけ表示し、内部には SHA-256 ダイジェストのみを保存します。
5. ループバックリスナーは `Host: 127.0.0.1:<port>` または `Host: localhost:<port>` のみを受け付け、`Origin` ヘッダーを含むリクエストを拒否します。さらに接続元の OS ユーザー（Windows では SID、Linux / macOS では UID）を検証し、有効なクライアント Bearer トークンを必須とします。

読み取り操作は、明示的に許可されブロックされていないプロファイル上で直接実行されます。SQL 読み取りはステートメントゲートを通過し、下表のとおりエンジンレベルの読み取り専用分離またはエンジン固有の読み取り制御を使用します。MongoDB および Redis の読み取りは、構造化されたスコープ限定の操作を使用します。

デフォルトでは、すべての `write_sql` 文および `write_nosql` 操作について、**表示中の Datanoa サイドパネルまたはフルスクリーン Studio** でのリアルタイムな対話承認が必要です（タイムアウト 45 秒）。`DROP`、`TRUNCATE`、および条件なしの `DELETE` / `UPDATE` などの操作には承認プレビューに `[DESTRUCTIVE]` の接頭辞が付きます。Escape キー、拒否、またはタイムアウトによりリクエストは却下され、60 秒間のクールダウンが開始されます。必要に応じて **ローカルMCPサーバー** 設定で **書き込み操作を自動承認する（確認をスキップ）**（デフォルト無効）を有効にすることもできます。有効にすると、許可済みの MCP クライアントは破壊的な文を含め `write_sql` と `write_nosql` を確認プロンプトなしで実行できます。どちらのモードであっても、クライアントへの接続許可、プロファイルの `!readOnly` 保護、および `readWrite` 接続ポリシーは常に厳格に強制されます。

### クライアント設定（Orca Protected Headers）

Bearer トークンを `orca-plugin.json` やリポジトリにコミットされるファイルへ決して保存しないでください。**ローカルMCP設定** 内の JSON スニペットは `"type": "http"` を出力し、新規トークン通知が開いている間だけワンタイムトークンを一時的に埋め込みます（通知を閉じると `<YOUR_MCP_TOKEN>` に戻ります）。永続的なクライアント設定では、プレースホルダーを `${env:DATANOA_MCP_TOKEN}` または **Orca protected headers** に置き換えてください。

```json
{
  "mcpServers": {
    "datanoa": {
      "type": "http",
      "url": "http://127.0.0.1:38337/mcp",
      "headers": {
        "Authorization": "Bearer ${env:DATANOA_MCP_TOKEN}"
      }
    }
  }
}
```

### 12 エンジン機能マトリクス

MCP は **13 個のツール** を登録します。

- 探索・カタログ — `list_connections`, `list_databases`, `list_schemas`, `list_objects`, `describe_object`, `get_table_ddl`
- SQL — `browse_table`, `count_rows`, `explain_query`, `read_sql`, `write_sql`
- NoSQL — `read_nosql`, `write_nosql`

SQL ツールは最大 100 KiB の単一ネイティブ文をゲート制御します（HTTP リクエスト上限 256 KiB、ツール応答上限 2 MiB、セル/バイナリペイロードは 64 KiB で切り捨て）。`read_sql` は 1〜50 の `maxRows`（デフォルト 20）、`browse_table` は 1〜1000 の `limit`（デフォルト 100）を受け付けます。カタログおよび実行プランの利用可否はエンジンとオブジェクト種別によって異なります。各接続は設定済みのデータベースアカウント、ロール、スキーマ権限を使用します。

| エンジン | MCP アクセス | エンジンの動作 |
|---|---|---|
| **SQLite** | 読み取り & 保護付き書き込み | 隔離された Node ワーカー上で、読み取り専用のファイルハンドルとオーソライザーを使用して読み取ります。ローカルファイル、外部キー、ビュー、トリガー、JSON、BLOB をサポートします。 |
| **PostgreSQL** | 読み取り & 保護付き書き込み | 読み取りには読み取り専用トランザクション内の有界カーソルを、書き込みには拡張プロトコルを使用します。アプリケーションロール・スキーマ、外部キー、JSONB、BYTEA、ビュー、行レベルセキュリティ（RLS）をサポートします。 |
| **CockroachDB** | 読み取り & 保護付き書き込み | 有界カーソルと読み取り専用トランザクションを備えた PostgreSQL ワイヤプロトコルを使用します。選択されたデータベース、ロール、スキーマに従います。 |
| **MySQL** | 読み取り & 保護付き書き込み | 読み取りに専用の読み取り専用トランザクションを使用します。設定済みアカウントと選択データベースに従い、外部キー、ビュー、JSON をサポートします。 |
| **MariaDB** | 読み取り & 保護付き書き込み | 専用の読み取り専用トランザクションと有界結果ストリーミングを使用します。設定済みアカウントと選択データベースに従い、外部キーとビューをサポートします。 |
| **SQL Server (MSSQL)** | 読み取り & 保護付き書き込み | 読み取りにはデータベース固定トランザクション、行数上限、ロールバックを使用します。スキーマ修飾テーブル、ビュー、RLS を含むデータベース権限をサポートします。 |
| **Oracle Database** | 読み取り & 保護付き書き込み | Thin セッションの読み取りに `SET TRANSACTION READ ONLY` を使用します。設定済みのユーザー、コンテナー、スキーマ権限、ビューに従います。 |
| **ClickHouse** | 読み取り & 保護付き書き込み | 読み取りに `readonly=1` と `max_result_rows` を強制します（これらの設定変更を禁止するアカウントでは、読み取り専用設定を外すのではなくフェイルクローズでエラーを返します）。MergeTree テーブルと DDL をサポートします。 |
| **Cloudflare D1** | 読み取り & 保護付き書き込み | 固定・検証済みの HTTPS `/query` エンドポイントへ POST ごとに 1 文を送信します。ローカル MCP では Cloudflare D1 のデータベース名ではなくデータベース UUID が必要です。外部キー、トリガー、生成列、ビューをサポートします。書き込みには **D1 Write** 権限の API トークンが必要です。 |
| **LibSQL / Hosted Turso Cloud** | 読み取り & 保護付き書き込み | 読み取りにはロールバックとストリーム終了を伴う Hrana トランザクションを使用します。ループバック HTTP/HTTPS、および検証済み HTTPS とレプリカオリジン検証を伴うホスト型 `libsql://` / `https://*.turso.io` エンドポイントをサポートします。Turso での書き込みには書き込み可能なトークンが必要です。 |
| **MongoDB** | 読み取り & 保護付き書き込み | `mongodb+srv://` および `find`、`countDocuments`、安全な有界 `aggregate` などのスコープ付き構造化操作をサポートします。書き込みには `insertOne`、`updateOne`、`deleteOne` を備え、更新・削除は ID 指定で行います。 |
| **Redis** | 読み取り & 保護付き書き込み | 選択したデータベース番号と ACL 権限を使用します。標準のキー読み取り、有界 `SCAN`、および `SET`、`HSET`、`DEL`、`EXPIRE` などの構造化更新をサポートします。 |

ホスト型の Turso 接続では、`turso auth login` を実行し、`turso db show <name>` でデータベース URL を確認したうえで、`turso db tokens create <name>` で作成したトークンを Datanoa の接続設定に保存してください。

---

## フィードバック & ライセンス

- アプリ内の **`フィードバック`** アクション（**Studio ステータスバー** または **サイドパネル → `ツールと設定` メニュー（設定アイコン）→ フィードバックと問題報告**）を使用するか、**[github.com/Thanhh2615/datanoa/issues](https://github.com/Thanhh2615/datanoa/issues/new/choose)** から Issue を作成してください。
- [CONTRIBUTING.md](../CONTRIBUTING.md) および [THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md) もご覧ください。
- [MIT ライセンス](../LICENSE)のもとで公開されています。Copyright © 2026 Thanhh2615.
