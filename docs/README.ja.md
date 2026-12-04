<p align="center">
  <img src="../assets/icon.png" alt="Datanoa ロゴ" width="88" height="88" />
</p>

<h1 align="center">Datanoa Studio</h1>

<p align="center">
  <strong>Orca 向けに作られた、高速なマルチエンジン対応データベースクライアント & SQL Studio。</strong>
</p>

<p align="center">
  <a href="https://orca.dev/plugins/thanhh2615.datanoa?catalog=community"><img src="https://img.shields.io/badge/Install%20in%20Orca-Directory-38bdf8?style=flat-square&labelColor=141414" alt="Orca にインストール" /></a>
  <a href="https://orca.dev/plugins/thanhh2615/datanoa"><img src="https://img.shields.io/badge/Orca%20Directory-Listed-22c55e?style=flat-square&labelColor=141414" alt="Orca Directory 掲載済み" /></a>
  <a href="https://orca.dev"><img src="https://img.shields.io/badge/Orca-%3E%3D1.4.248-000000?style=flat-square&logoColor=white&labelColor=141414&color=38bdf8" alt="Orca >=1.4.248" /></a>
  <a href="#supported-databases"><img src="https://img.shields.io/badge/Databases-12%20Built--In%20%2B%207%20BYOD-4ade80?style=flat-square&labelColor=141414" alt="組み込み 12 種 + BYOD 7 種のデータベースエンジン" /></a>
  <a href="../LICENSE"><img src="https://img.shields.io/badge/License-MIT-e6e6e6?style=flat-square&labelColor=141414" alt="MIT ライセンス" /></a>
  <a href="https://github.com/Thanhh2615/datanoa/issues/new/choose"><img src="https://img.shields.io/badge/Feedback-Issues-fbbf24?style=flat-square&labelColor=141414" alt="バグ報告 / 機能リクエスト" /></a>
</p>

<p align="center">

🌐 [English](../README.md) · [Tiếng Việt](README.vi.md) · [中文](README.zh.md) · **日本語** · [한국어](README.ko.md) · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Português](README.pt.md)

</p>

<p align="center">
  <img src="../images/cover.webp" alt="Datanoa Studio — Orca 向けデータベースクライアント & SQL Studio" width="100%" />
</p>

---

## 主な機能

- **19 種類のデータベースエンジン & 自動検出:** すぐ使える 12 種類の組み込みエンジンに加え、7 つのローカル BYOD ドライバースロット、ドラッグ＆ドロップで並べ替えられる接続フォルダー、`.env`・Docker Compose・ローカル SQLite ファイルをワンクリックで取り込める **Auto-Detect** を搭載。
- **フルスクリーン Studio & ドッキングサイドパネル:** 最大 20 個の永続 SQL タブ、スキーマ認識オートコンプリート、リアルタイム SQL 診断、SQL フォーマッター（`Shift+Alt+F`）、バインドパラメーター（`?`, `:name`, `@name`, `{{name}}`, `$1`）、**Saved Queries** ライブラリ、**手動トランザクション**（Commit / Rollback / Auto-Commit 切替）、オプションの **Vim モード**、カスタマイズ可能なショートカット。
- **高機能データグリッド & テーブルインスペクター:** 大規模テーブル向けの滑らかな仮想スクロール、SQL プレビュー付きの**ステージングインライン編集**、**JSON & バリューインスペクター**、**転置行ビュー**、**リアルタイム列集計**（sum, avg, min, max, count）、列の固定、セル折り返し、**条件付きハイライト**、**外部キージャンプ（`Ctrl+Click`）**、各種インポート／エクスポート（`CSV`, `TSV`, `JSON`, `NDJSON`, `SQL`, `Markdown`）。
- **ビジュアルテーブルデザイナー、ER 図 & Visual EXPLAIN:** カラム・インデックス・外部キーを編集しながらマイグレーション SQL をリアルタイムにプレビュー。検索やレイアウト保存、`SVG` / `PNG` / `Mermaid` / `DOT` 出力に対応したインタラクティブな **ER 図**、ボトルネックバッジと不足インデックスのヒントを表示する **Visual EXPLAIN ツリー**を搭載。
- **オプトイン AI SQL アシスタント:** デフォルトで無効。OpenAI、Anthropic、Ollama、Mistral に接続でき（補完用と分析用で別モデルを指定可能）、**インラインゴースト補完（`Tab`）**、**インライン SQL 編集（`Alt+\`）**、**`Fix with AI`**、**AI 実行計画分析**を利用できます。
- **オプトイン ローカル MCP サーバー（13 ツール × 12 エンジン）:** デフォルトで無効。接続ごとのアクセスポリシー（**Blocked**、**Read-Only**、**Read & Write**）と対話型の書き込み承認のもとで、ローカルの AI コーディングエージェントからスキーマ参照やクエリ実行が行えます。
- **日々の開発ワークフローに最適化:** **ライト & ダークテーマ**、リアルタイム **Plugin Logs** ビューアー、**9 言語の UI**（英語、ベトナム語、中国語、日本語、韓国語、スペイン語、フランス語、ドイツ語、ポルトガル語 + 自動）、マルチホップ SSH ジャンプトンネル、TLS/mTLS、OS キーリングによる認証情報管理。

---

<a id="supported-databases"></a>
## 対応データベース

**組み込み（12）:** SQLite · PostgreSQL · MySQL · MariaDB · CockroachDB · ClickHouse · Redis · LibSQL / Turso · Cloudflare D1 · SQL Server (MSSQL) · Oracle Database · MongoDB

**ローカル BYOD ドライバー（7）:** DuckDB · Snowflake · Google BigQuery · Apache Cassandra · Elasticsearch · Neo4j · Custom Adapter

> BYOD エンジンを使用するには、**New Connection** または **Driver Manager** を開き、対応する Node.js パッケージをローカルにインストールしてドライバーフォルダーを信頼してください。

---

## インストール & クイックスタート

- **Orca Directory:** **[Orca で Datanoa Studio をインストール →](https://orca.dev/plugins/thanhh2615.datanoa?catalog=community)** または **Settings → Plugins → Community Plugins** で **`Datanoa Studio`** を検索。
- **Orca CLI:**
  ```
  orca plugin install https://github.com/Thanhh2615/datanoa#v1.4.0
  ```

1. **Datanoa Studio** を開く（`+` → **Datanoa Studio**、または任意の `.sql` / `.datanoa` ファイルを開く）か、右サイドバーで **Datanoa** サイドパネルを切り替えます。
2. **`+ Connect`** をクリックして任意のデータベース URI を貼り付けるか、**Auto-Detect** をクリックして `.env`、Docker Compose、ローカルの `.db` / `.sqlite` ファイルから接続をインポートします。

---

## スクリーンショット

### 分割ビュー — SQL コンソール、インライン AI ゴースト補完、トランザクション & JSON インスペクター
<p align="center">
  <img src="../images/studio-split-view.webp" alt="SQL コンソール、インライン AI 補完、手動トランザクション、データグリッド、JSON バリューインスペクターを備えた Datanoa Studio 分割ビュー" width="100%" />
</p>

### インタラクティブ ER 図 — PK/FK/UK バッジ、Crow's Foot リレーション & エクスポート
<p align="center">
  <img src="../images/er-diagram.webp" alt="Crow's Foot リレーションと SVG/PNG/Mermaid/DOT エクスポートに対応した Datanoa インタラクティブ ER 図" width="100%" />
</p>

### Visual EXPLAIN ツリー & AI 実行計画分析
<p align="center">
  <img src="../images/visual-explain.webp" alt="ボトルネックバッジ、不足インデックスのヒント、AI 実行計画分析を備えた Datanoa Visual EXPLAIN ツリー" width="100%" />
</p>

### 接続マネージャー — 19 エンジン、フォルダー & 自動検出
<p align="center">
  <img src="../images/studio-connection-modal.webp" alt="12 種類の組み込みエンジン、7 種類の BYOD ドライバー、フォルダー管理、ワークスペース自動検出を備えた Datanoa 接続マネージャー" width="100%" />
</p>

### ビジュアルテーブルデザイナー & マイグレーション SQL プレビュー
<p align="center">
  <img src="../images/schema-designer.webp" alt="カラム・インデックス・外部キーのステージング編集とリアルタイムマイグレーション SQL プレビューを備えた Datanoa テーブルデザイナー" width="100%" />
</p>

### ライトテーマ — クイックテーブル切替、列固定 & 条件付きハイライト
<p align="center">
  <img src="../images/studio-light-theme.webp" alt="クイックテーブル切替、列固定、条件付きハイライトを備えた Datanoa Studio ライトテーマ" width="100%" />
</p>

### ドッキングサイドパネル — スキーマエクスプローラー、ステージンググリッド & Visual EXPLAIN
<p align="center">
  <img src="../images/side-panel-explorer.webp" alt="スキーマエクスプローラー、ステージンググリッド編集、リアルタイム集計、Visual EXPLAIN を備えた Datanoa ドッキングサイドパネル" width="100%" />
</p>

---

## ローカル MCP サーバー（オプション）

組み込みのローカル MCP サーバーを有効にすると、ローカルの AI コーディングエージェントが全 12 種類の組み込みエンジンでスキーマ確認やクエリ実行を行えます（`list_connections`, `list_databases`, `list_schemas`, `list_objects`, `describe_object`, `get_table_ddl`, `browse_table`, `count_rows`, `explain_query`, `read_sql`, `write_sql`, `read_nosql`, `write_nosql`）。

1. サイドパネルの設定メニューまたは Studio ステータスバーの **`MCP`** ボタンから **Local MCP Settings** を開き、サーバーを有効にして保存します。
2. 接続ごとにアクセス権（**Blocked**、**Read-Only**、または **Read & Write**）を設定し、クライアントトークンを生成します。
3. MCP クライアントの設定に Datanoa を追加します：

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

デフォルトでは、すべての書き込み操作に Datanoa 内での対話的な承認が必要です。

---

## キーボードショートカット

| ショートカット | 操作 |
|---|---|
| `Ctrl+Enter` / `Cmd+Enter` | カーソル位置または選択範囲の SQL を実行（`Ctrl+Shift+Enter` で全体を実行） |
| `Tab` | AI ゴースト補完を確定、またはインデント |
| `Alt+\` | AI インライン SQL 編集を起動 |
| `Ctrl+Right` / `Ctrl+Alt+Right` | AI 補完を次の単語 / 次の行まで確定 |
| `Shift+Alt+F` | SQL をフォーマット |
| `Ctrl+S` / `Cmd+S` | ステージング中のデータ編集またはスキーママイグレーションを適用 |
| `Ctrl+K` / `Ctrl+P` | コマンドパレット / クイックテーブル切替 |
| `Ctrl+Click`（または `↗`） | 参照先の外部キー行へジャンプ |

---

## セキュリティ & プライバシー

- **OS キーリングで認証情報を保護:** データベースパスワード、トークン、SSH 秘密鍵、AI API キーは Orca の OS キーリングに保存され、平文のプロジェクトファイルには一切保存されません。
- **安全な接続:** TLS/mTLS およびホストキー検証付きのマルチホップ SSH ジャンプトンネルに対応しています。
- **読み取り専用モード:** UI 上での誤った書き込みを防ぎ、`SELECT` 以外や副作用のあるステートメントの実行前に確認を求めます。本番データベースには必ず読み取り専用のデータベースアカウントで接続してください。
- **オプトイン AI & テレメトリなし:** AI 機能およびローカル MCP サーバーはデフォルトで無効です。AI リクエストにテーブルの行データが含まれることはなく、Datanoa はテレメトリを一切送信しません。

---

## コントリビューション & ライセンス

- バグ報告や機能要望はアプリ内（**Feedback**）または [GitHub Issues](https://github.com/Thanhh2615/datanoa/issues/new/choose) からお送りください。
- 開発ガイド: [CONTRIBUTING.md](../CONTRIBUTING.md) · サードパーティ表記: [THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md)。
- [MIT ライセンス](../LICENSE) のもとで公開されています。Copyright © 2026 Thanhh2615.
