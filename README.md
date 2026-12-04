<p align="center">
  <img src="assets/icon.png" alt="Datanoa Logo" width="88" height="88" />
</p>

<h1 align="center">Datanoa Studio — Database Client &amp; SQL Studio for Orca</h1>

<p align="center">
  <strong>Connect, query, visualize, and edit across 12 built-in engines (SQLite, PostgreSQL, MySQL, MariaDB, CockroachDB, ClickHouse, Redis, LibSQL/Turso, Cloudflare D1, MSSQL, Oracle, MongoDB) + 7 BYOD drivers — right inside Orca.</strong>
</p>

<p align="center">
  <a href="https://orca.dev/plugins/thanhh2615.datanoa?catalog=community"><img src="https://img.shields.io/badge/Install%20in%20Orca-Directory-38bdf8?style=flat-square&labelColor=141414" alt="Install in Orca" /></a>
  <a href="https://orca.dev/plugins/thanhh2615/datanoa"><img src="https://img.shields.io/badge/Orca%20Directory-Listed-22c55e?style=flat-square&labelColor=141414" alt="Listed on Orca Directory" /></a>
  <a href="https://orca.dev"><img src="https://img.shields.io/badge/Orca-%3E%3D1.4.248-000000?style=flat-square&logoColor=white&labelColor=141414&color=38bdf8" alt="Orca >=1.4.248" /></a>
  <a href="#supported-databases"><img src="https://img.shields.io/badge/Databases-12%20Built--In%20%2B%207%20BYOD-4ade80?style=flat-square&labelColor=141414" alt="12 Built-In + 7 BYOD Database Engines" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-e6e6e6?style=flat-square&labelColor=141414" alt="MIT License" /></a>
  <a href="https://github.com/Thanhh2615/datanoa/issues/new/choose"><img src="https://img.shields.io/badge/Feedback-Report%20Bug%20%2F%20Request%20Feature-fbbf24?style=flat-square&labelColor=141414" alt="Report Bug / Request Feature" /></a>
</p>

<p align="center">

🌐 **Languages:** **English** · [Tiếng Việt](docs/README.vi.md) · [中文](docs/README.zh.md) · [日本語](docs/README.ja.md) · [한국어](docs/README.ko.md) · [Español](docs/README.es.md) · [Français](docs/README.fr.md) · [Deutsch](docs/README.de.md) · [Português](docs/README.pt.md)

</p>

<p align="center">
  <img src="images/cover.webp" alt="Datanoa Studio — Database Client and SQL Studio for Orca" width="100%" />
</p>

---

## Highlights (v1.4.0)

- **19 Database Engines (12 Built-In + 7 BYOD):** Zero external binaries for SQLite, PostgreSQL, MySQL, MariaDB, CockroachDB, ClickHouse, Redis, LibSQL/Turso, Cloudflare D1, SQL Server (MSSQL), Oracle, and MongoDB — plus 7 local BYOD driver slots (DuckDB, Snowflake, BigQuery, Cassandra, Elasticsearch, Neo4j, Custom Adapter).
- **Opt-In Local MCP Server (13 Tools × 12 Engines):** Off by default. Loopback-only (`127.0.0.1`) Streamable HTTP MCP server with OS peer verification, per-client SHA-256-hashed scoped bearer tokens, per-connection `Blocked` / `Read-Only` / `Read & Write` policies, fail-closed interactive write approval modals (`autoApproveWrites` off by default — never bypasses client grants or profile read-only mode), and a passive Orca **`MCP` (`local-mcp`)** status bar indicator.
- **9-Language UI Localization (`Auto` + 9 Locales):** Full localization across Fullscreen Studio and Docked Side Panel (`English`, `Tiếng Việt`, `中文`, `日本語`, `한국어`, `Español`, `Français`, `Deutsch`, `Português`, plus `Auto` following Orca UI) powered by compiled CSP-safe runtime bundles, switchable live without reload from the **Studio status bar**, **Side Panel `Tools & Settings` menu** (settings icon), or **Command Palette (`Ctrl+K`)**.
- **Production Read-Only Defense-in-Depth & Zero-Row Privacy:** Conflicting startup and URI read-only overrides are rejected fail-closed; non-`SELECT` or potentially side-effecting SQL functions prompt for explicit confirmation (client-side read-only mode is defense-in-depth — production safety always requires a database account with read-only permissions). Table rows, query results, and EXPLAIN payloads are **never persisted to `localStorage`** (legacy cached rows are purged automatically; in-memory session caches clear on close, disconnect, or profile deletion), with recursive error, URI, SQL, and Redis credential scrubbing.
- **Visual Database Architecture & Query Analysis:** Interactive **ER Diagrams** (FK graph, live search, junction collapsing, saved positions, `.mmd`/`.gv`/`.svg`/`.png` export) and offline-first SVG **Visual EXPLAIN Trees** (multi-engine including MSSQL `SHOWPLAN`, bottleneck badges, `Copy SVG`, `Raw Plan`, + **Analyze with AI**).
- **SQL Console, Manual Transactions, Saved Queries & Plugin Logs:** Up to 20 persisted CodeMirror 6 tabs in **Fullscreen Studio** (`.datanoa`/`.sql`) and **Docked Side Panel**, schema-aware autocomplete, optional **Vim keymap** (`NORMAL`/`INSERT`/`VISUAL`), customizable shortcuts, bind parameters (`?`, `{{name}}`, `${name}`, `:name`, `@name`, `$1`), real-time diagnostics, formatter (`Shift+Alt+F`), **Saved Queries** library and **manual transactions** (with Auto-Commit toggle and unload rollback guard) in both Studio and Side Panel, destructive-SQL prompts, and a live-streaming scrubbed **Plugin Logs** viewer.
- **Opt-In Dual-Role AI SQL Assistant:** Off by default (`aiEnabled: false`, `aiExplainEnabled: false`). Supports OpenAI-compatible, Anthropic-compatible, Ollama & Mistral Codestral FIM (`7` presets) with shared or split role models/OS-keyring keys, **Inline Ghost Autocomplete** (`Tab`), **Mini-NEP** multi-hunk inline statement edits (`Alt+\`) with worker AST grammar checks, **`Fix with AI`**, **Analyze EXPLAIN with AI** (9 languages + auto), credential redaction, and fail-closed `prod` `aiPolicy`.
- **Streaming Virtualized Data Grid, Schema Tools & Security:** Virtual scrolling with bounded chunked page streaming, **Columns Manager** (filter, show/hide, drag/`Alt+Arrow` reorder, pin up to 2/3 viewport width, **Wrap cells** + max lines, **Conditional Highlighting**), transposed row view, staged inline edits + `DML Preview`, live aggregates, FK jump (`Ctrl+Click`/`↗`), lossless `BIGINT` JSON/Value Inspector, `CSV`/`TSV`/`JSON`/`NDJSON` import (+ streaming PostgreSQL `COPY`), `CSV`/`TSV`/`JSON`/`NDJSON`/`SQL`/`Markdown` export, connection/folder drag-reorder, **Table Designer** with migration SQL preview, multi-hop **SSH jump tunnels** (0–4 hops via bundled `ssh2` + `~/.ssh/known_hosts` trust modal), fail-closed **TLS/mTLS** (including MSSQL `strict` TDS 8.0), and **Workspace Auto-Discovery** (`.env`, Docker Compose across 10 engines, local `.db`/`.sqlite`).

---

## Supported Databases

### Built-In Engines (12)

| Engine | Default Port | Transport & Security | Highlights |
|---|---|---|---|
| **SQLite** | Local / `:memory:` | Local `.db` / `.sqlite` / `.sqlite3` discovery | Transactions, table rebuild migrations (`GENERATED`, `CHECK`, `STRICT`, `WITHOUT ROWID`) |
| **PostgreSQL** | `5432` | Auto-SSL, fail-closed TLS/mTLS, SSH tunnel | Multi-schema browser, query cancel, `EXPLAIN`, savepoint TX, `COPY` streaming import |
| **MySQL** | `3306` | Auto-SSL, fail-closed TLS/mTLS, SSH tunnel | Pooled connections, query cancel, `EXPLAIN`, transactions |
| **MariaDB** | `3306` | Auto-SSL, fail-closed TLS/mTLS, SSH tunnel | Catalog introspection, `EXPLAIN`, transactions, Table Designer |
| **CockroachDB** | `26257` | TLS by default, custom TLS/mTLS, SSH tunnel | Cluster URI support, distributed transactions, `EXPLAIN` |
| **ClickHouse** | `8123` / `8443` | HTTP(S), Auto-HTTPS, TLS/mTLS, SSH tunnel | Streaming queries, verified mutations, chunked inserts, `EXPLAIN` |
| **Redis** | `6379` | TCP / TLS (`rediss://`), TLS/mTLS, SSH tunnel | `SCAN` keyspace browser (`db0`–`db15`), type inspector, command runner |
| **LibSQL / Turso** | `443` | HTTPS / `libsql://` (keyring token) | Batched pipeline writes, SQLite-compatible schema & `EXPLAIN` |
| **Cloudflare D1** | `443` | HTTPS API (`d1://`, keyring token) | Batched REST commits, lossless `BIGINT` parsing, schema & `EXPLAIN` |
| **SQL Server (MSSQL)** | `1433` | TLS/mTLS + TDS 8.0 `strict`, SSH tunnel | Bundled `mssql`/`tedious`, `GO` batches, pooled TX, `SET SHOWPLAN_XML` / `SHOWPLAN_ALL` |
| **Oracle Database** | `1521` | Thin TCP/TCPS, Easy Connect & TNS, SSH tunnel | Bundled `oracledb`, PL/SQL & `/` scripts, `EXPLAIN PLAN` |
| **MongoDB** | `27017` | `mongodb://` & `mongodb+srv://`, TLS/mTLS, SSH | Bundled `mongodb`, MQL console, transactions, BSON grid, `explain()` |

### Local BYOD Engines (7 Driver Slots)

Extend Datanoa with locally installed Node.js adapters — zero automatic network downloads:

| Slot | Default Port | Starter Package |
|---|---|---|
| **DuckDB** (`duckdb`) | Local file | `@duckdb/node-api` |
| **Snowflake** (`snowflake`) | `443` | `snowflake-sdk` |
| **Google BigQuery** (`bigquery`) | `443` | `@google-cloud/bigquery` |
| **Apache Cassandra** (`cassandra`) | `9042` | `cassandra-driver` |
| **Elasticsearch** (`elasticsearch`) | `9200` | `@elastic/elasticsearch` |
| **Neo4j** (`neo4j`) | `7687` | `neo4j-driver` |
| **Custom Adapter** (`custom`) | `5432` | Custom `IDatabaseDriver` module |

> **Setup & Trust:** Open **New Connection** or **Driver Manager** -> **Create Folder & Copy Cmd** (`npm install --ignore-scripts`) -> inspect SHA-256 -> **Trust & Verify**. SHA-256 verifies the entry file bytes; relative imports and `node_modules` inside the folder load via Node once trusted.

---

## Install & Quick Start

- **Orca Directory:** **[Open & Install Datanoa Studio in Orca →](https://orca.dev/plugins/thanhh2615.datanoa?catalog=community)** ([directory page](https://orca.dev/plugins/thanhh2615/datanoa)), or search **`Datanoa Studio`** in **Settings → Plugins → Community Plugins**.
- **Orca CLI:**
  ```bash
  orca plugin install https://github.com/Thanhh2615/datanoa#v1.4.0
  ```
- **Local Dev:** `git clone https://github.com/Thanhh2615/datanoa.git && cd datanoa && npm install && npm run verify && orca plugin dev load .`

1. Open **Fullscreen Studio** (`+` -> **Datanoa Studio**, or any `.sql` / `.datanoa` file) or **Side Panel** (Right Sidebar **Datanoa** icon).
2. Click **`+ Connect`**, paste a URI (`postgres://`, `mysql://`, `mssql://`, `oracle://`, `mongodb://`, `redis://`, `libsql://`, `d1://`, `clickhouse://`, `sqlite://`, `duckdb://`, `snowflake://`, `bigquery://`, `cassandra://`, `elasticsearch://`, `neo4j://`, or `jdbc:*`), or run **`Auto-Detect (.env, Docker, .db)`**.

---

## Screenshots

### Split View — SQL Console, Inline AI Ghost Completion, Transactions & JSON Inspector
<p align="center">
  <img src="images/studio-split-view.webp" alt="Datanoa Studio Split View with 5 view tabs, inline AI ghost completion, manual TX toolbar, data grid, and JSON Value Inspector" width="100%" />
</p>

### Interactive ER Diagram — PK/FK/UK Badges, Crow's Foot Edges & Schema Export
<p align="center">
  <img src="images/er-diagram.webp" alt="Datanoa interactive ER Diagram showing PostgreSQL schema graph, Crow's Foot markers, and Mermaid/DOT/SVG/PNG export" width="100%" />
</p>

### Visual EXPLAIN Tree & AI Execution Plan Analysis
<p align="center">
  <img src="images/visual-explain.webp" alt="Datanoa Visual EXPLAIN Tree highlighting Seq Scan bottleneck alongside Missing Index DDL hints and AI Execution Plan Analysis" width="100%" />
</p>

### Connection Manager — 12 Built-In + 7 BYOD Engines & Auto-Discovery
<p align="center">
  <img src="images/studio-connection-modal.webp" alt="Datanoa Connection Manager with 12 built-in engines, 7 local BYOD drivers, verified TLS/SSH settings, folders, and workspace auto-discovery" width="100%" />
</p>

### Visual Table Designer & Migration SQL Preview
<p align="center">
  <img src="images/schema-designer.webp" alt="Datanoa Schema Inspector table designer showing staged column edits, data types, foreign keys, indexes, and live SQL migration preview" width="100%" />
</p>

### Light Theme — Quick Table Switcher, Pinned Columns & Conditional Highlighting
<p align="center">
  <img src="images/studio-light-theme.webp" alt="Datanoa Studio in light theme with compact table switcher bar, pinned columns, and 3-state conditional highlighting" width="100%" />
</p>

### Docked Side Panel — Multi-Engine Explorer, Staged Grid & Visual EXPLAIN
<p align="center">
  <img src="images/side-panel-explorer.webp" alt="Datanoa Side Panel with multi-engine schema explorer, staged Data Grid edits with live aggregates, and SQL Visual EXPLAIN tree" width="100%" />
</p>

---

## Keyboard Shortcuts

| Shortcut / Gesture | Action | Scope |
|---|---|---|
| `Ctrl+Enter` / `Cmd+Enter` | Run SQL statement at caret or selection (`Ctrl+Shift+Enter` runs all) | SQL Console & Side Panel |
| `Tab` | Accept AI ghost completion / statement diff, trigger AI after SQL, or indent | SQL Console & Side Panel |
| `Alt+\` | Trigger AI Statement Edit (Mini-NEP typo/grammar fix & completion) | SQL Console & Side Panel |
| `Ctrl+Right` / `Ctrl+Alt+Right` | Accept next word / next line of AI ghost completion | SQL Console & Side Panel |
| `Ctrl+F` / `Ctrl+H` | Find / Find & Replace in SQL editor (`Shift+Alt+F` formats SQL) | Studio & Side Panel |
| `Ctrl+S` / `Cmd+S` | Submit staged data edits or schema migration | Data Grid & Table Designer |
| `Ctrl+K` (`Ctrl+P` in Studio) / `Ctrl+/` | Command Palette (`Ctrl+P`: Studio quick switcher) / Keyboard Shortcuts | Studio & Side Panel |
| `Enter` / `F2` / `Delete` | Edit cell inline / set selected nullable cells to `NULL` | Data Grid & Side Panel |
| `Ctrl+Click` (or `↗`) | Jump to referenced Foreign Key row (`Escape` closes or dismisses) | Data Grid & Side Panel |

---

## Security, Privacy & Capabilities

Datanoa runs as an Orca `trusted-worker` plugin with strict least-privilege storage and zero telemetry:

| Capability | Purpose |
|---|---|
| `storage:own` | Connection profiles, saved queries, query history, grid display state, ER layout positions, BYOD trust records, session state. |
| `secrets:own` | Passwords, tokens, TLS passphrases, per-hop SSH secrets, and host-pinned AI API keys in Orca's OS keyring. |
| `workspace:read` | Scans `.env`, `docker-compose*.yml`/`compose*.yml`, and local SQLite `.db` files on user request. |
| `workspace:write` | Writes `.datanoa/` sessions, user-requested exports (data, DDL, ER `.mmd`/`.gv`/`.svg`/`.png`), and BYOD driver scaffolds. |
| `settings:own` | Reads `uiLanguage` (`auto` + 9 locales), `maxRows` (`1–50000`), `queryTimeoutSeconds` (`1–110`), AI settings (`aiEnabled: false`, `aiExplainEnabled: false` by default), and keymaps. |

### Data Flow & Safeguards

- **AI Privacy & Policy:** Both AI roles are **off by default** (`aiEnabled: false`, `aiExplainEnabled: false`). Inline completion and `EXPLAIN`/`Fix with AI` send only bounded SQL/plan context and pruned relevant schema identifiers — never raw table rows. API keys are host-pinned in the OS keyring (`3xx` redirects, cloud metadata IPs, and non-loopback `http://` blocked), secret scanners fail closed on active credentials, `aiPolicy` defaults `prod`/`production` connections to `ask` (`Allow` / `Ask` / `Never`), and local loopback endpoints never auto-route background edits to remote cloud endpoints.
- **Transport, Read-Only & Execution Guards:** Multi-hop SSH jump tunnels run in-process via pure-JS `ssh2` with `~/.ssh/known_hosts` verification and `@revoked` blocking (no `ssh` child processes or `~/.ssh/config` execution). TLS fails closed (`verify-full` / MSSQL `strict` TDS 8.0) with credential-less probing and zero bypass actions on hard cert errors. **Read-Only mode** is client-side defense-in-depth: it enforces query/driver allowlists, rejects conflicting startup/URI write options fail-closed on save/test/connect, and flags non-`SELECT` or potentially side-effecting SQL functions with an explicit confirmation prompt — **production safety always requires a database account with read-only permissions**. Destructive queries prompt for confirmation; live table rows, SQL query results, and EXPLAIN payloads are **never persisted to `localStorage`** (legacy cached rows are purged automatically on load, and in-memory session caches clear on view close, disconnect, or profile deletion); and diagnostics, history, and logs apply recursive error, URI, SQL, and Redis credential scrubbing automatically.
- **Plugin Logs & Diagnostics:** Inspect live-streaming scrubbed worker and driver logs via **Side Panel → `Tools & Settings` menu (settings icon) → Plugin Logs** or **Fullscreen Studio** status bar / Command Palette (`Ctrl+K`), with level filters, unread error/warning badges, clear, and copy actions.
- **Local Files & Discovery:** On explicit user-triggered **Auto-Detect**, Docker Compose discovery reads workspace Compose/dotenv files and optionally invokes read-only `docker ps` / `docker inspect` (no shell) when Docker CLI is installed. Non-secret UI state backups (`~/.datanoa/workspace-backup.json`, `0o600`, zero passwords/tokens) and user-created BYOD driver scaffolds (`~/.datanoa/drivers/`) use symlink-safe atomic writes.

---

## Local MCP Server (Opt-In)

Datanoa includes an opt-in local **Model Context Protocol (MCP)** server (**disabled by default**) so local AI coding agents can inspect schemas and execute bounded, policy-controlled queries. The worker opens separate database sessions rather than using editor transactions. It uses the configured credentials from Orca's OS keyring when needed; MCP clients do not receive those credentials.

### Enabling & Security Model

1. Open **Local MCP Server** settings from **Datanoa Side Panel → `Tools & Settings` menu (settings icon) → Local MCP Settings**, or in **Fullscreen Studio** via the bottom-right **`MCP`** status bar button / Command Palette (`Ctrl+K`). Once enabled and listening, the passive Orca **`MCP` (`local-mcp`)** status bar indicator appears automatically.
2. Check **Enable Local MCP Server**, choose a loopback port (default `38337`, range `1024–65535`), and click **Save**. The endpoint is `http://127.0.0.1:<port>/mcp` and accepts JSON `POST` for MCP Streamable HTTP `2025-11-25` and `2025-06-18`. An authenticated `GET` returns `405`.
3. Set each connection's policy to **Blocked**, **Read-Only** (the default), or **Read & Write**. MCP excludes profiles with `workspaceScope`, `sshEnabled`, or custom `options`, as well as BYOD drivers. A profile saved with `readOnly: true` can be granted read access and always rejects writes.
4. Create an MCP client and explicitly grant it the connections it needs. Datanoa displays the 32-byte `base64url` bearer token once and stores only its SHA-256 digest.
5. The loopback listener accepts `Host: 127.0.0.1:<port>` or `Host: localhost:<port>` and rejects requests carrying an `Origin` header. It verifies the connecting OS user (SID on Windows, UID on Linux and macOS) and requires a valid client bearer token.

Reads run directly on explicitly granted, non-blocked profiles. SQL reads pass the statement gate and use engine-level read-only isolation or engine-specific read controls as listed below. MongoDB and Redis reads use structured, scoped operations.

By default, every `write_sql` statement and `write_nosql` operation requires a fresh interactive approval in **either a visible Datanoa Side Panel or Fullscreen Studio** (45-second timeout). The approval preview prefixes `[DESTRUCTIVE]` for operations such as `DROP`, `TRUNCATE`, and unfiltered `DELETE` or `UPDATE`; Escape, denial, or timeout rejects the request and starts a 60-second cooldown. You may optionally enable **Auto-approve write operations (skip confirmation)** (off by default) in **Local MCP Server** settings; when enabled, authorized MCP clients can execute `write_sql` and `write_nosql`—including destructive statements—without interactive prompts. In both modes, client grants, `!readOnly` profile protection, and the `readWrite` connection policy remain strictly enforced.

### Client Configuration (Orca Protected Headers)

Never store bearer tokens in `orca-plugin.json` or committed project files. The in-app JSON snippet in **Local MCP Settings** emits `"type": "http"` and temporarily interpolates a newly created one-time token only while the token notice is open (reverting to `<YOUR_MCP_TOKEN>` on dismiss/close). For persistent client configs, replace the placeholder with `${env:DATANOA_MCP_TOKEN}` or **Orca protected headers**:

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

### 12-Engine Capability Matrix

MCP registers **13 tools**.

- Discovery and catalog — `list_connections`, `list_databases`, `list_schemas`, `list_objects`, `describe_object`, `get_table_ddl`
- SQL — `browse_table`, `count_rows`, `explain_query`, `read_sql`, `write_sql`
- NoSQL — `read_nosql`, `write_nosql`

SQL tools gate a single native statement up to 100 KiB (with HTTP requests capped at 256 KiB, tool responses at 2 MiB, and cell/binary payloads truncated at 64 KiB). `read_sql` accepts `maxRows` from 1 to 50 (default 20), and `browse_table` accepts `limit` from 1 to 1000 (default 100). Catalog and plan availability varies by engine and object type. Each connection uses its configured database account, role, and schema permissions.

| Engine | MCP access | Engine behavior |
|---|---|---|
| **SQLite** | Read & Guarded Write | Isolated Node worker with a read-only file handle for reads and an authorizer. Supports local files, foreign keys, views, triggers, JSON, and BLOBs. |
| **PostgreSQL** | Read & Guarded Write | Bounded cursors in read-only transactions and extended protocol for writes. Supports application roles and schemas, foreign keys, JSONB, BYTEA, views, and row-level security (RLS). |
| **CockroachDB** | Read & Guarded Write | PostgreSQL wire protocol with bounded cursors and read-only transactions. Uses the selected database, roles, and schemas. |
| **MySQL** | Read & Guarded Write | Dedicated read-only transactions for reads. Uses the configured account and selected database, including foreign keys, views, and JSON. |
| **MariaDB** | Read & Guarded Write | Dedicated read-only transactions and bounded result streaming. Uses the configured account and selected database, including foreign keys and views. |
| **SQL Server (MSSQL)** | Read & Guarded Write | Database-pinned transactions, row limits, and rollback for reads. Supports schema-qualified tables, views, and database permissions including RLS. |
| **Oracle Database** | Read & Guarded Write | Thin sessions use `SET TRANSACTION READ ONLY` for reads. Uses the configured user, container, schema permissions, and views. |
| **ClickHouse** | Read & Guarded Write | Forces `readonly=1` and `max_result_rows` for reads (accounts that forbid changing those settings fail closed with an error rather than stripping read-only settings). Supports MergeTree tables and DDL. |
| **Cloudflare D1** | Read & Guarded Write | One statement per POST to a pinned, verified HTTPS `/query` endpoint; Local MCP requires a Cloudflare D1 database UUID (not a database name). Supports foreign keys, triggers, generated columns, and views. Writes require a **D1 Write** API token. |
| **LibSQL / Hosted Turso Cloud** | Read & Guarded Write | Hrana transactions for reads with rollback and stream close. Supports loopback HTTP/HTTPS and hosted `libsql://` or `https://*.turso.io` endpoints over verified HTTPS with replica-origin validation. Writes require a write-capable token on Turso. |
| **MongoDB** | Read & Guarded Write | Supports `mongodb+srv://` and scoped structured operations, including `find`, `countDocuments`, and a bounded safe `aggregate`. Writes include `insertOne`, `updateOne`, and `deleteOne` with ID targeting for updates and deletes. |
| **Redis** | Read & Guarded Write | Uses the selected database index and ACL permissions. Supports standard key reads, bounded `SCAN`, and structured mutations such as `SET`, `HSET`, `DEL`, and `EXPIRE`. |

For a hosted Turso connection, run `turso auth login`, use `turso db show <name>` to find the database URL, then run `turso db tokens create <name>` and save the resulting token in Datanoa's connection settings.

---

## Feedback & License

- Use the in-app **`Feedback`** action (**Studio status bar** or **Side Panel → `Tools & Settings` menu (settings icon) → Feedback & Issues**) or file an issue at **[github.com/Thanhh2615/datanoa/issues](https://github.com/Thanhh2615/datanoa/issues/new/choose)**.
- See [CONTRIBUTING.md](CONTRIBUTING.md) and [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
- Released under the [MIT License](LICENSE). Copyright © 2026 Thanhh2615.
