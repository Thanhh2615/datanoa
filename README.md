<p align="center">
  <img src="assets/icon.png" alt="Datanoa Logo" width="88" height="88" />
</p>

<h1 align="center">Datanoa Studio</h1>

<p align="center">
  <strong>A fast, multi-engine database client and SQL studio built for Orca.</strong>
</p>

<p align="center">
  <a href="https://orca.dev/plugins/thanhh2615.datanoa?catalog=community"><img src="https://img.shields.io/badge/Install%20in%20Orca-Directory-38bdf8?style=flat-square&labelColor=141414" alt="Install in Orca" /></a>
  <a href="https://orca.dev/plugins/thanhh2615/datanoa"><img src="https://img.shields.io/badge/Orca%20Directory-Listed-22c55e?style=flat-square&labelColor=141414" alt="Listed on Orca Directory" /></a>
  <a href="https://orca.dev"><img src="https://img.shields.io/badge/Orca-%3E%3D1.4.248-000000?style=flat-square&logoColor=white&labelColor=141414&color=38bdf8" alt="Orca >=1.4.248" /></a>
  <a href="#supported-databases"><img src="https://img.shields.io/badge/Databases-12%20Built--In%20%2B%207%20BYOD-4ade80?style=flat-square&labelColor=141414" alt="12 Built-In + 7 BYOD Database Engines" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-e6e6e6?style=flat-square&labelColor=141414" alt="MIT License" /></a>
  <a href="https://github.com/Thanhh2615/datanoa/issues/new/choose"><img src="https://img.shields.io/badge/Feedback-Issues-fbbf24?style=flat-square&labelColor=141414" alt="Report Bug / Request Feature" /></a>
</p>

<p align="center">

🌐 **English** · [Tiếng Việt](docs/README.vi.md) · [中文](docs/README.zh.md) · [日本語](docs/README.ja.md) · [한국어](docs/README.ko.md) · [Español](docs/README.es.md) · [Français](docs/README.fr.md) · [Deutsch](docs/README.de.md) · [Português](docs/README.pt.md)

</p>

<p align="center">
  <img src="images/cover.webp" alt="Datanoa Studio — Database Client and SQL Studio for Orca" width="100%" />
</p>

---

## Key Features

- **19 Database Engines + Auto-Discovery:** 12 built-in engines ready out of the box plus 7 local BYOD driver slots, connection folders with drag-and-drop sorting, and one-click **Auto-Detect** for `.env`, Docker Compose, and local SQLite files.
- **Fullscreen Studio & Docked Side Panel:** Up to 20 persistent SQL tabs, schema-aware autocomplete, live SQL diagnostics, SQL formatter (`Shift+Alt+F`), bind parameters (`?`, `:name`, `@name`, `{{name}}`, `$1`), **Saved Queries** library, **manual transactions** (Commit / Rollback / Auto-Commit toggle), optional **Vim mode**, and customizable shortcuts.
- **Rich Data Grid & Table Inspector:** Smooth virtual scrolling for large tables, **staged inline edits** with SQL preview, **JSON & Value Inspector**, **transposed row view**, **live column aggregates** (sum, avg, min, max, count), pinned columns, cell wrapping, **conditional highlighting**, **Foreign Key jump (`Ctrl+Click`)**, and import/export (`CSV`, `TSV`, `JSON`, `NDJSON`, `SQL`, `Markdown`).
- **Visual Table Designer, ER Diagrams & Visual EXPLAIN:** Edit columns, indexes, and foreign keys with live migration SQL preview; explore interactive **ER Diagrams** (search, saved layouts, export to `SVG`, `PNG`, `Mermaid`, `DOT`); and inspect **Visual EXPLAIN Trees** with bottleneck badges and missing-index hints.
- **Opt-In AI SQL Assistant:** Off by default. Connect OpenAI, Anthropic, Ollama, or Mistral (including separate models for completion and analysis) for **Inline Ghost Autocomplete (`Tab`)**, **inline statement edits (`Alt+\`)**, **`Fix with AI`**, and **AI Execution Plan Analysis**.
- **Opt-In Local MCP Server (13 Tools × 12 Engines):** Off by default. Let local AI coding agents browse schemas and run queries under per-connection policies (**Blocked**, **Read-Only**, **Read & Write**) and interactive write approvals.
- **Built for Everyday Workflows:** **Light & Dark themes**, live **Plugin Logs** viewer, **9 UI languages** (English, Vietnamese, Chinese, Japanese, Korean, Spanish, French, German, Portuguese + Auto), multi-hop SSH jump tunnels, TLS/mTLS, and OS keyring credential storage.

---

## Supported Databases

**Built-In (12):** SQLite · PostgreSQL · MySQL · MariaDB · CockroachDB · ClickHouse · Redis · LibSQL / Turso · Cloudflare D1 · SQL Server (MSSQL) · Oracle Database · MongoDB

**Local BYOD Drivers (7):** DuckDB · Snowflake · Google BigQuery · Apache Cassandra · Elasticsearch · Neo4j · Custom Adapter

> To use a BYOD engine, open **New Connection** or **Driver Manager** to install its Node.js package locally and trust the driver folder.

---

## Install & Quick Start

- **Orca Directory:** **[Install Datanoa Studio in Orca →](https://orca.dev/plugins/thanhh2615.datanoa?catalog=community)** or search **`Datanoa Studio`** in **Settings → Plugins → Community Plugins**.
- **Orca CLI:**
  ```bash
  orca plugin install https://github.com/Thanhh2615/datanoa#v1.4.0
  ```

1. Open **Datanoa Studio** (`+` → **Datanoa Studio**, or open any `.sql` / `.datanoa` file) or toggle the **Datanoa** Side Panel in the right sidebar.
2. Click **`+ Connect`**, paste any database URI, or click **Auto-Detect** to import connections from `.env`, Docker Compose, or local `.db` / `.sqlite` files.

---

## Screenshots

### Split View — SQL Console, Inline AI Ghost Completion, Transactions & JSON Inspector
<p align="center">
  <img src="images/studio-split-view.webp" alt="Datanoa Studio Split View with SQL console, inline AI completion, manual transactions, data grid, and JSON Value Inspector" width="100%" />
</p>

### Interactive ER Diagram — PK/FK/UK Badges, Crow's Foot Edges & Export
<p align="center">
  <img src="images/er-diagram.webp" alt="Datanoa Interactive ER Diagram with Crow's Foot relationships and SVG/PNG/Mermaid/DOT export" width="100%" />
</p>

### Visual EXPLAIN Tree & AI Execution Plan Analysis
<p align="center">
  <img src="images/visual-explain.webp" alt="Datanoa Visual EXPLAIN Tree with bottleneck badges, missing index hints, and AI Plan Analysis" width="100%" />
</p>

### Connection Manager — 19 Engines, Folders & Auto-Discovery
<p align="center">
  <img src="images/studio-connection-modal.webp" alt="Datanoa Connection Manager with 12 built-in engines, 7 BYOD drivers, folders, and workspace auto-discovery" width="100%" />
</p>

### Visual Table Designer & Migration SQL Preview
<p align="center">
  <img src="images/schema-designer.webp" alt="Datanoa Table Designer with staged column/index/FK edits and live migration SQL preview" width="100%" />
</p>

### Light Theme — Quick Table Switcher, Pinned Columns & Conditional Highlighting
<p align="center">
  <img src="images/studio-light-theme.webp" alt="Datanoa Studio Light Theme with quick table switcher, pinned columns, and conditional highlighting" width="100%" />
</p>

### Docked Side Panel — Schema Explorer, Staged Grid & Visual EXPLAIN
<p align="center">
  <img src="images/side-panel-explorer.webp" alt="Datanoa Docked Side Panel with schema explorer, staged grid edits, live aggregates, and Visual EXPLAIN" width="100%" />
</p>

---

## Local MCP Server (Optional)

Enable the built-in local MCP server to let local AI coding agents inspect schemas and run queries across all 12 built-in engines (`list_connections`, `list_databases`, `list_schemas`, `list_objects`, `describe_object`, `get_table_ddl`, `browse_table`, `count_rows`, `explain_query`, `read_sql`, `write_sql`, `read_nosql`, `write_nosql`).

1. Open **Local MCP Settings** from the Side Panel settings menu or the Studio **`MCP`** status bar button, enable the server, and save.
2. Set per-connection access (**Blocked**, **Read-Only**, or **Read & Write**) and generate a client token.
3. Add Datanoa to your MCP client configuration:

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

By default, every write operation requires your interactive approval inside Datanoa.

---

## Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl+Enter` / `Cmd+Enter` | Run SQL at caret or selection (`Ctrl+Shift+Enter` runs all) |
| `Tab` | Accept AI ghost completion or indent |
| `Alt+\` | Trigger AI inline statement edit |
| `Ctrl+Right` / `Ctrl+Alt+Right` | Accept next word / next line of AI completion |
| `Shift+Alt+F` | Format SQL |
| `Ctrl+S` / `Cmd+S` | Apply staged data edits or schema migration |
| `Ctrl+K` / `Ctrl+P` | Command Palette / Quick table switcher |
| `Ctrl+Click` (or `↗`) | Jump to referenced Foreign Key row |

---

## Security & Privacy

- **Credentials in OS Keyring:** Database passwords, tokens, SSH secrets, and AI API keys stay in Orca's OS keyring — never in plain project files.
- **Secure Connections:** Supports TLS/mTLS and multi-hop SSH jump tunnels with host-key verification.
- **Read-Only Mode:** Guards against accidental writes in the UI and prompts before non-`SELECT` or side-effecting statements. For production databases, always connect with a read-only database account.
- **Opt-In AI & Zero Telemetry:** AI features and the local MCP server are off by default, AI requests never send table rows, and Datanoa sends zero telemetry.

---

## Contributing & License

- Report bugs or request features in-app (**Feedback**) or on [GitHub Issues](https://github.com/Thanhh2615/datanoa/issues/new/choose).
- Development guide: [CONTRIBUTING.md](CONTRIBUTING.md) · Third-party notices: [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
- Released under the [MIT License](LICENSE). Copyright © 2026 Thanhh2615.
