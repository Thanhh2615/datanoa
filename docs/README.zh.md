<p align="center">
  <img src="../assets/icon.png" alt="Datanoa 图标" width="88" height="88" />
</p>

<h1 align="center">Datanoa Studio — 专为 Orca 打造的数据库客户端与 SQL Studio</h1>

<p align="center">
  <strong>在 Orca 中直接连接、查询、可视化并编辑 12 款内置数据库引擎（SQLite、PostgreSQL、MySQL、MariaDB、CockroachDB、ClickHouse、Redis、LibSQL/Turso、Cloudflare D1、MSSQL、Oracle、MongoDB）+ 7 款 BYOD 驱动。</strong>
</p>

<p align="center">
  <a href="https://orca.dev/plugins/thanhh2615.datanoa?catalog=community"><img src="https://img.shields.io/badge/Install%20in%20Orca-Directory-38bdf8?style=flat-square&labelColor=141414" alt="在 Orca 中安装" /></a>
  <a href="https://orca.dev/plugins/thanhh2615/datanoa"><img src="https://img.shields.io/badge/Orca%20Directory-Listed-22c55e?style=flat-square&labelColor=141414" alt="已上架 Orca 目录" /></a>
  <a href="https://orca.dev"><img src="https://img.shields.io/badge/Orca-%3E%3D1.4.248-000000?style=flat-square&logoColor=white&labelColor=141414&color=38bdf8" alt="Orca >=1.4.248" /></a>
  <a href="#supported-databases"><img src="https://img.shields.io/badge/Databases-12%20Built--In%20%2B%207%20BYOD-4ade80?style=flat-square&labelColor=141414" alt="12 款内置 + 7 款 BYOD 数据库引擎" /></a>
  <a href="../LICENSE"><img src="https://img.shields.io/badge/License-MIT-e6e6e6?style=flat-square&labelColor=141414" alt="MIT 许可证" /></a>
  <a href="https://github.com/Thanhh2615/datanoa/issues/new/choose"><img src="https://img.shields.io/badge/Feedback-Report%20Bug%20%2F%20Request%20Feature-fbbf24?style=flat-square&labelColor=141414" alt="报告缺陷 / 提出功能建议" /></a>
</p>

<p align="center">

🌐 **语言：** [English](../README.md) · [Tiếng Việt](README.vi.md) · **中文** · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Português](README.pt.md)

</p>

<p align="center">
  <img src="../images/cover.webp" alt="Datanoa Studio — 专为 Orca 打造的数据库客户端与 SQL Studio" width="100%" />
</p>

---

## 核心亮点 (v1.4.0)

- **19 款数据库引擎（12 内置 + 7 BYOD）：** SQLite、PostgreSQL、MySQL、MariaDB、CockroachDB、ClickHouse、Redis、LibSQL/Turso、Cloudflare D1、SQL Server (MSSQL)、Oracle 和 MongoDB 均无需外部二进制依赖 — 另提供 7 个本地 BYOD 驱动插槽（DuckDB、Snowflake、BigQuery、Cassandra、Elasticsearch、Neo4j、Custom Adapter）。
- **可选本地 MCP 服务器（13 个工具 × 12 款引擎）：** 默认关闭。仅限本地回环（`127.0.0.1`）的 Streamable HTTP MCP 服务器，支持操作系统级对端用户验证、按客户端划分权限作用域并经 SHA-256 哈希存储的 Bearer 令牌、按连接配置的 `已阻止`（`Blocked`）/ `只读`（`Read-Only`）/ `读写`（`Read & Write`）策略、默认故障关闭的交互式写入审批弹窗（`autoApproveWrites` 默认关闭 — 绝不绕过客户端授权或连接配置的只读模式），以及被动式 Orca **`MCP`（`local-mcp`）** 状态栏指示器。
- **9 种语言界面本地化（`Auto` + 9 种语言）：** 全屏 Studio 与停靠侧边栏全面支持多语言（`English`、`Tiếng Việt`、`中文`、`日本語`、`한국어`、`Español`、`Français`、`Deutsch`、`Português`，以及跟随 Orca 界面的 `Auto`），由经过编译且符合 CSP 安全要求的运行时语言包驱动，可通过 **Studio 状态栏**、**侧边栏 `工具与设置` 菜单**（设置图标）或 **命令面板（`Ctrl+K`）** 实时切换，无需重新加载。
- **生产环境只读纵深防御与零行数据隐私保护：** 启动参数与 URI 中相互冲突的只读覆盖项将按故障关闭原则直接拒绝；非 `SELECT` 语句或可能产生副作用的 SQL 函数会弹出显式确认提示（客户端只读模式属于纵深防御 — 生产环境安全始终需要使用仅具备只读权限的数据库账号）。数据表行记录、查询结果与 EXPLAIN 载荷 **绝不持久化到 `localStorage`**（旧版缓存行会在加载时自动清除；内存中的会话缓存在关闭视图、断开连接或删除配置时清空），并自动对错误、URI、SQL 与 Redis 凭据进行递归脱敏。
- **可视化数据库架构与查询分析：** 交互式 **ER 图**（外键关系图、实时搜索、关联表折叠、布局位置保存、支持导出 `.mmd`/`.gv`/`.svg`/`.png`）以及离线优先的 SVG **可视化 EXPLAIN 树**（支持多引擎包括 MSSQL `SHOWPLAN`、瓶颈徽章、`复制 SVG`、`原始计划` 及 **使用 AI 分析**）。
- **SQL 控制台、手动事务、已保存的查询与插件日志：** 在 **全屏 Studio**（`.datanoa`/`.sql`）和 **停靠侧边栏** 中支持最多 20 个持久化 CodeMirror 6 标签页、模式感知自动补全、可选 **Vim 键位映射**（`NORMAL`/`INSERT`/`VISUAL`）、自定义快捷键、绑定参数（`?`、`{{name}}`、`${name}`、`:name`、`@name`、`$1`）、实时诊断、格式化器（`Shift+Alt+F`）、Studio 与侧边栏通用的 **已保存的查询** 库与 **手动事务**（带自动提交开关和卸载回滚保护）、破坏性 SQL 提示，以及实时流式脱敏的 **插件日志** 查看器。
- **可选双角色 AI SQL 助手：** 默认关闭（`aiEnabled: false`、`aiExplainEnabled: false`）。支持 OpenAI 兼容、Anthropic 兼容、Ollama 与 Mistral Codestral FIM（`7` 个预设），可共用或按角色拆分模型及操作系统密钥环中的 API 密钥；提供 **行内幽灵自动补全**（`Tab`）、结合 worker AST 语法校验的 **Mini-NEP** 多区块行内语句编辑（`Alt+\`）、**`使用 AI 修复`**、**使用 AI 分析 EXPLAIN**（9 种语言 + 自动）、凭据脱敏以及默认故障关闭的 `prod` 环境 `aiPolicy`。
- **流式虚拟化数据网格、表结构工具与安全能力：** 基于有界分块流式分页的虚拟滚动、**列管理器**（筛选、显示/隐藏、拖拽或 `Alt+Arrow` 重排、最多固定至视口 2/3 宽度、**单元格自动换行** + 最大行数、**条件高亮**）、转置行视图、暂存行内编辑 + `DML 预览`、实时聚合统计、外键跳转（`Ctrl+Click`/`↗`）、无损 `BIGINT` JSON/值检查器、`CSV`/`TSV`/`JSON`/`NDJSON` 导入（+ 流式 PostgreSQL `COPY`）、`CSV`/`TSV`/`JSON`/`NDJSON`/`SQL`/`Markdown` 导出、连接与文件夹拖拽重排、带迁移 SQL 预览的 **Table Designer**、多跳 **SSH 跳板隧道**（通过内置 `ssh2` 支持 0–4 跳 + `~/.ssh/known_hosts` 信任弹窗）、故障关闭的 **TLS/mTLS**（含 MSSQL `strict` TDS 8.0）以及 **工作区自动检测**（`.env`、覆盖 10 款引擎的 Docker Compose、本地 `.db`/`.sqlite`）。

---

<a id="supported-databases"></a>
## 支持的数据库

### 内置引擎 (12)

| 引擎 | 默认端口 | 传输与安全 | 特性亮点 |
|---|---|---|---|
| **SQLite** | 本地 / `:memory:` | 自动发现本地 `.db` / `.sqlite` / `.sqlite3` | 事务支持、表重建迁移（`GENERATED`、`CHECK`、`STRICT`、`WITHOUT ROWID`） |
| **PostgreSQL** | `5432` | 自动 SSL、故障关闭 TLS/mTLS、SSH 隧道 | 多 Schema 浏览器、取消查询、`EXPLAIN`、保存点事务、`COPY` 流式导入 |
| **MySQL** | `3306` | 自动 SSL、故障关闭 TLS/mTLS、SSH 隧道 | 连接池、取消查询、`EXPLAIN`、事务支持 |
| **MariaDB** | `3306` | 自动 SSL、故障关闭 TLS/mTLS、SSH 隧道 | 目录内省、`EXPLAIN`、事务支持、Table Designer |
| **CockroachDB** | `26257` | 默认启用 TLS、自定义 TLS/mTLS、SSH 隧道 | 集群 URI 支持、分布式事务、`EXPLAIN` |
| **ClickHouse** | `8123` / `8443` | HTTP(S)、自动 HTTPS、TLS/mTLS、SSH 隧道 | 流式查询、变更校验、分块插入、`EXPLAIN` |
| **Redis** | `6379` | TCP / TLS（`rediss://`）、TLS/mTLS、SSH 隧道 | `SCAN` 键空间浏览器（`db0`–`db15`）、类型检查器、命令运行器 |
| **LibSQL / Turso** | `443` | HTTPS / `libsql://`（密钥环令牌） | 批量流水线写入、兼容 SQLite 的表结构与 `EXPLAIN` |
| **Cloudflare D1** | `443` | HTTPS API（`d1://`，密钥环令牌） | 批量 REST 提交、无损 `BIGINT` 解析、表结构与 `EXPLAIN` |
| **SQL Server (MSSQL)** | `1433` | TLS/mTLS + TDS 8.0 `strict`、SSH 隧道 | 内置 `mssql`/`tedious`、`GO` 批处理、池化事务、`SET SHOWPLAN_XML` / `SHOWPLAN_ALL` |
| **Oracle Database** | `1521` | Thin TCP/TCPS、Easy Connect 与 TNS、SSH 隧道 | 内置 `oracledb`、PL/SQL 与 `/` 脚本、`EXPLAIN PLAN` |
| **MongoDB** | `27017` | `mongodb://` 与 `mongodb+srv://`、TLS/mTLS、SSH | 内置 `mongodb`、MQL 控制台、事务、BSON 数据网格、`explain()` |

### 本地 BYOD 引擎（7 个驱动插槽）

通过本地安装的 Node.js 适配器扩展 Datanoa — 绝不执行自动网络下载：

| 插槽 | 默认端口 | 起步包 |
|---|---|---|
| **DuckDB** (`duckdb`) | 本地文件 | `@duckdb/node-api` |
| **Snowflake** (`snowflake`) | `443` | `snowflake-sdk` |
| **Google BigQuery** (`bigquery`) | `443` | `@google-cloud/bigquery` |
| **Apache Cassandra** (`cassandra`) | `9042` | `cassandra-driver` |
| **Elasticsearch** (`elasticsearch`) | `9200` | `@elastic/elasticsearch` |
| **Neo4j** (`neo4j`) | `7687` | `neo4j-driver` |
| **Custom Adapter** (`custom`) | `5432` | 自定义 `IDatabaseDriver` 模块 |

> **配置与信任：** 打开 **新建连接** 或 **驱动管理器** -> **创建文件夹并复制命令**（`npm install --ignore-scripts`）-> 核验 SHA-256 -> **信任并验证**。SHA-256 会校验入口文件的字节内容；获得信任后，文件夹内的相对导入及 `node_modules` 将通过 Node 加载。

---

## 安装与快速开始

- **Orca 目录：** **[在 Orca 中打开并安装 Datanoa Studio →](https://orca.dev/plugins/thanhh2615.datanoa?catalog=community)**（[目录页面](https://orca.dev/plugins/thanhh2615/datanoa)），或在 **Settings → Plugins → Community Plugins** 中搜索 **`Datanoa Studio`**。
- **Orca CLI：**
  ```bash
  orca plugin install https://github.com/Thanhh2615/datanoa#v1.4.0
  ```
- **本地开发：** `git clone https://github.com/Thanhh2615/datanoa.git && cd datanoa && npm install && npm run verify && orca plugin dev load .`

1. 打开 **全屏 Studio**（`+` -> **Datanoa Studio**，或打开任意 `.sql` / `.datanoa` 文件）或 **侧边栏**（右侧边栏 **Datanoa** 图标）。
2. 点击 **`+ 连接`**，粘贴 URI（`postgres://`、`mysql://`、`mssql://`、`oracle://`、`mongodb://`、`redis://`、`libsql://`、`d1://`、`clickhouse://`、`sqlite://`、`duckdb://`、`snowflake://`、`bigquery://`、`cassandra://`、`elasticsearch://`、`neo4j://` 或 `jdbc:*`），或运行 **`自动检测 (.env、Docker、.db)`**。

---

## 界面截图

### 分屏视图 — SQL 控制台、行内 AI 幽灵补全、事务与 JSON 检查器
<p align="center">
  <img src="../images/studio-split-view.webp" alt="Datanoa Studio 分屏视图，展示 5 个视图标签页、行内 AI 幽灵补全、手动事务工具栏、数据网格与 JSON 值检查器" width="100%" />
</p>

### 交互式 ER 图 — PK/FK/UK 徽章、鸦脚（Crow's Foot）连线与结构导出
<p align="center">
  <img src="../images/er-diagram.webp" alt="Datanoa 交互式 ER 图，展示 PostgreSQL 模式关系图、Crow's Foot 标记以及 Mermaid/DOT/SVG/PNG 导出" width="100%" />
</p>

### 可视化 EXPLAIN 树与 AI 执行计划分析
<p align="center">
  <img src="../images/visual-explain.webp" alt="Datanoa 可视化 EXPLAIN 树，高亮显示 Seq Scan 瓶颈，并附带缺失索引 DDL 建议与 AI 执行计划分析" width="100%" />
</p>

### 连接管理器 — 12 款内置引擎 + 7 款 BYOD 引擎与自动检测
<p align="center">
  <img src="../images/studio-connection-modal.webp" alt="Datanoa 连接管理器，包含 12 款内置引擎、7 款本地 BYOD 驱动、经过验证的 TLS/SSH 设置、文件夹与工作区自动检测" width="100%" />
</p>

### 可视化表设计器与迁移 SQL 预览
<p align="center">
  <img src="../images/schema-designer.webp" alt="Datanoa 表结构检查器与表设计器，展示暂存列编辑、数据类型、外键、索引及实时 SQL 迁移预览" width="100%" />
</p>

### 浅色主题 — 快速切表栏、固定列与条件高亮
<p align="center">
  <img src="../images/studio-light-theme.webp" alt="浅色主题下的 Datanoa Studio，展示紧凑型快速切表栏、固定列与三态条件高亮" width="100%" />
</p>

### 停靠侧边栏 — 多引擎浏览器、暂存数据网格与可视化 EXPLAIN
<p align="center">
  <img src="../images/side-panel-explorer.webp" alt="Datanoa 侧边栏，包含多引擎表结构浏览器、带实时聚合统计的暂存数据网格编辑与 SQL 可视化 EXPLAIN 树" width="100%" />
</p>

---

## 键盘快捷键

| 快捷键 / 手势 | 操作 | 作用域 |
|---|---|---|
| `Ctrl+Enter` / `Cmd+Enter` | 执行光标所在或选中的 SQL 语句（`Ctrl+Shift+Enter` 执行全部） | SQL 控制台与侧边栏 |
| `Tab` | 接受 AI 幽灵补全 / 语句差异、在 SQL 后触发 AI 或缩进 | SQL 控制台与侧边栏 |
| `Alt+\` | 触发 AI 语句编辑（Mini-NEP 拼写/语法修复与补全） | SQL 控制台与侧边栏 |
| `Ctrl+Right` / `Ctrl+Alt+Right` | 接受 AI 幽灵补全的下一个词 / 下一行 | SQL 控制台与侧边栏 |
| `Ctrl+F` / `Ctrl+H` | 在 SQL 编辑器中查找 / 查找并替换（`Shift+Alt+F` 格式化 SQL） | Studio 与侧边栏 |
| `Ctrl+S` / `Cmd+S` | 提交暂存的数据编辑或表结构迁移 | 数据网格与 Table Designer |
| `Ctrl+K`（Studio 中为 `Ctrl+P`）/ `Ctrl+/` | 命令面板（`Ctrl+P`：Studio 快速切换器）/ 快捷键列表 | Studio 与侧边栏 |
| `Enter` / `F2` / `Delete` | 行内编辑单元格 / 将选中的可空单元格设为 `NULL` | 数据网格与侧边栏 |
| `Ctrl+Click`（或 `↗`） | 跳转到外键引用的行（按 `Escape` 关闭或取消） | 数据网格与侧边栏 |

---

## 安全、隐私与权限能力

Datanoa 作为 Orca 的 `trusted-worker` 插件运行，严格遵循最小权限存储原则，且零遥测上报：

| 权限能力 | 用途 |
|---|---|
| `storage:own` | 连接配置、已保存的查询、查询历史、网格显示状态、ER 图布局坐标、BYOD 信任记录与会话状态。 |
| `secrets:own` | 在 Orca 操作系统密钥环中安全存储密码、令牌、TLS 口令、多跳 SSH 密钥及按主机绑定的 AI API 密钥。 |
| `workspace:read` | 应用户请求扫描 `.env`、`docker-compose*.yml`/`compose*.yml` 以及本地 SQLite `.db` 文件。 |
| `workspace:write` | 写入 `.datanoa/` 会话、用户请求导出的数据（数据表、DDL、ER 图 `.mmd`/`.gv`/`.svg`/`.png`）及 BYOD 驱动脚手架。 |
| `settings:own` | 读取 `uiLanguage`（`auto` + 9 种语言）、`maxRows`（`1–50000`）、`queryTimeoutSeconds`（`1–110`）、AI 设置（默认 `aiEnabled: false`、`aiExplainEnabled: false`）及键位映射。 |

### 数据流与安全防护

- **AI 隐私与策略：** 两种 AI 角色均 **默认关闭**（`aiEnabled: false`、`aiExplainEnabled: false`）。行内补全与 `EXPLAIN`/`使用 AI 修复` 仅发送有界的 SQL/执行计划上下文及精简后的相关表结构标识符 — 绝不发送原始数据表行内容。API 密钥在操作系统密钥环中与主机名绑定（拦截 `3xx` 重定向、云元数据 IP 及非回环 `http://`），密钥扫描器在检测到活跃凭据时按故障关闭处理，`aiPolicy` 会将 `prod`/`production` 连接默认设为 `发送前询问`（`允许` / `发送前询问` / `从不`），且本地回环端点绝不会自动将后台编辑路由至远程云端端点。
- **传输、只读模式与执行保护：** 多跳 SSH 跳板隧道通过纯 JS 实现的 `ssh2` 在进程内运行，执行 `~/.ssh/known_hosts` 校验并拦截 `@revoked` 条目（不派生 `ssh` 子进程，也不执行 `~/.ssh/config`）。TLS 严格故障关闭（`verify-full` / MSSQL `strict` TDS 8.0），采用无凭据探测，且对硬证书错误不提供绕过按钮。**只读模式** 属于客户端纵深防御：在查询与驱动层强制执行白名单，在保存/测试/连接时对相互冲突的启动参数或 URI 写入选项采取故障关闭拒绝，并对非 `SELECT` 语句或可能产生副作用的 SQL 函数弹出显式确认提示 — **生产环境安全始终需要使用仅具备只读权限的数据库账号**。破坏性查询均会提示确认；实时表数据行、SQL 查询结果与 EXPLAIN 载荷 **绝不持久化到 `localStorage`**（旧版缓存行在加载时自动清理，内存会话缓存在关闭视图、断开连接或删除配置时清空）；诊断信息、历史记录和日志均会自动对错误、URI、SQL 与 Redis 凭据执行递归脱敏。
- **插件日志与诊断：** 通过 **侧边栏 → `工具与设置` 菜单（设置图标）→ 插件日志** 或 **全屏 Studio** 状态栏 / 命令面板（`Ctrl+K`）查看实时流式脱敏的 worker 与驱动日志，支持级别筛选、未读错误/警告徽章、清空与复制操作。
- **本地文件与自动检测：** 仅在用户主动触发 **自动检测** 时，Docker Compose 发现功能才会读取工作区中的 Compose/dotenv 文件，并在已安装 Docker CLI 时可选调用只读的 `docker ps` / `docker inspect`（不经由 shell）。不含敏感信息的界面状态备份（`~/.datanoa/workspace-backup.json`，权限 `0o600`，零密码/零令牌）以及用户创建的 BYOD 驱动脚手架（`~/.datanoa/drivers/`）均采用防符号链接劫持的原子写入。

---

## 本地 MCP 服务器（可选）

Datanoa 内置可选的本地 **Model Context Protocol (MCP)** 服务器（**默认关闭**），使本地 AI 编程代理能够在策略管控下检查数据库结构并执行有界查询。Worker 会打开独立的数据库会话，而不复用编辑器事务；在需要时会使用 Orca 操作系统密钥环中已配置的凭据，MCP 客户端不会收到这些凭据。

### 启用方式与安全模型

1. 从 **Datanoa 侧边栏 → `工具与设置` 菜单（设置图标）→ 本地 MCP 设置** 打开 **本地 MCP 服务器** 设置，或在 **全屏 Studio** 中点击右下角状态栏的 **`MCP`** 按钮 / 通过命令面板（`Ctrl+K`）打开。启用并开始监听后，Orca 状态栏会自动显示被动式 **`MCP`（`local-mcp`）** 指示器。
2. 勾选 **启用本地 MCP 服务器**，选择一个本地回环端口（默认 `38337`，范围 `1024–65535`），然后点击 **保存**。服务地址为 `http://127.0.0.1:<port>/mcp`，接受符合 MCP Streamable HTTP `2025-11-25` 和 `2025-06-18` 规范的 JSON `POST` 请求；经过认证的 `GET` 请求将返回 `405`。
3. 为每个连接配置访问策略：**已阻止**、**只读**（默认）或 **读写**。MCP 会排除包含 `workspaceScope`、`sshEnabled` 或自定义 `options` 的连接配置以及所有 BYOD 驱动。保存时启用了 `readOnly: true` 的配置可以授予只读访问，但始终拒绝一切写入操作。
4. 创建一个 MCP 客户端并显式授予其所需的连接权限。Datanoa 仅显示一次 32 字节的 `base64url` Bearer 令牌，内部只保存其 SHA-256 摘要。
5. 本地回环监听器仅接受 `Host: 127.0.0.1:<port>` 或 `Host: localhost:<port>`，并拒绝携带 `Origin` 请求头的请求。同时会校验发起连接的操作系统用户（Windows 上为 SID，Linux 和 macOS 上为 UID），并要求提供有效的客户端 Bearer 令牌。

读取操作会在已显式授权且未被阻止的连接配置上直接执行。SQL 读取必须通过语句检查门禁，并采用下表所列的引擎级只读隔离或引擎专用读取控制。MongoDB 和 Redis 的读取采用结构化、受作用域限制的操作。

默认情况下，每一条 `write_sql` 语句和每一次 `write_nosql` 操作都需要在 **当前可见的 Datanoa 侧边栏或全屏 Studio** 中进行实时交互审批（超时时间 45 秒）。对于 `DROP`、`TRUNCATE` 以及不带过滤条件的 `DELETE` 或 `UPDATE` 等操作，审批预览会自动加上 `[DESTRUCTIVE]` 前缀；按 Escape、拒绝或超时都将驳回请求并触发 60 秒冷却期。你也可以在 **本地 MCP 服务器** 设置中按需启用 **自动批准写入操作（跳过确认）**（默认关闭）；启用后，已获授权的 MCP 客户端无需交互提示即可执行 `write_sql` 和 `write_nosql`（包括破坏性语句）。无论处于哪种模式，客户端授权、连接配置的 `!readOnly` 保护以及 `readWrite` 连接策略都会被严格强制执行。

### 客户端配置（Orca 受保护请求头）

切勿将 Bearer 令牌存入 `orca-plugin.json` 或提交到代码仓库的文件中。**本地 MCP 设置** 中的内置 JSON 片段会输出 `"type": "http"`，且仅在新建令牌提示框打开期间临时填入一次性令牌（关闭提示后自动恢复为 `<YOUR_MCP_TOKEN>`）。对于持久化客户端配置，请将占位符替换为 `${env:DATANOA_MCP_TOKEN}` 或使用 **Orca protected headers**：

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

### 12 款引擎能力矩阵

MCP 共注册了 **13 个工具**。

- 发现与目录 — `list_connections`、`list_databases`、`list_schemas`、`list_objects`、`describe_object`、`get_table_ddl`
- SQL — `browse_table`、`count_rows`、`explain_query`、`read_sql`、`write_sql`
- NoSQL — `read_nosql`、`write_nosql`

SQL 工具每次仅放行单条原生语句且上限为 100 KiB（HTTP 请求上限 256 KiB、工具响应上限 2 MiB、单个单元格/二进制载荷截断为 64 KiB）。`read_sql` 接受 1 到 50 之间的 `maxRows`（默认 20），`browse_table` 接受 1 到 1000 之间的 `limit`（默认 100）。目录与执行计划的可用性因引擎与对象类型而异。每个连接均使用其所配置的数据库账号、角色与 Schema 权限。

| 引擎 | MCP 访问级别 | 引擎行为 |
|---|---|---|
| **SQLite** | 读取与受控写入 | 使用独立 Node worker，读取时采用只读文件句柄并启用 authorizer。支持本地文件、外键、视图、触发器、JSON 与 BLOB。 |
| **PostgreSQL** | 读取与受控写入 | 读取使用只读事务中的有界游标，写入使用扩展协议。支持应用角色与 Schema、外键、JSONB、BYTEA、视图及行级安全性（RLS）。 |
| **CockroachDB** | 读取与受控写入 | 采用 PostgreSQL 线协议，配合有界游标与只读事务。使用所选数据库、角色与 Schema。 |
| **MySQL** | 读取与受控写入 | 读取使用专用的只读事务。遵循已配置的账号与所选数据库，支持外键、视图与 JSON。 |
| **MariaDB** | 读取与受控写入 | 专用只读事务与有界结果流式传输。遵循已配置的账号与所选数据库，支持外键与视图。 |
| **SQL Server (MSSQL)** | 读取与受控写入 | 读取采用绑定数据库的事务、行数限制与自动回滚。支持带 Schema 限定名的表、视图以及包含 RLS 在内的数据库权限。 |
| **Oracle Database** | 读取与受控写入 | Thin 会话在读取时使用 `SET TRANSACTION READ ONLY`。遵循已配置的用户、容器、Schema 权限与视图。 |
| **ClickHouse** | 读取与受控写入 | 读取强制设置 `readonly=1` 与 `max_result_rows`（若账号禁止修改这些设置，则按故障关闭报错退出，绝不会剥离只读设置）。支持 MergeTree 表与 DDL。 |
| **Cloudflare D1** | 读取与受控写入 | 每次向经过固定校验的 HTTPS `/query` 端点发送单条语句的 POST 请求；本地 MCP 需要填写 Cloudflare D1 数据库 UUID（而非数据库名称）。支持外键、触发器、生成列与视图。写入需要具备 **D1 Write** 权限的 API 令牌。 |
| **LibSQL / Hosted Turso Cloud** | 读取与受控写入 | 读取使用 Hrana 事务并在结束后回滚和关闭流。支持本地回环 HTTP/HTTPS 以及经 HTTPS 校验且验证副本源的托管 `libsql://` 或 `https://*.turso.io` 端点。在 Turso 上执行写入需要具备写权限的令牌。 |
| **MongoDB** | 读取与受控写入 | 支持 `mongodb+srv://` 与受作用域限制的结构化操作，包括 `find`、`countDocuments` 及有界安全 `aggregate`。写入支持 `insertOne`、`updateOne` 和 `deleteOne`，其中更新与删除按 ID 精准定位。 |
| **Redis** | 读取与受控写入 | 使用所选数据库编号及 ACL 权限。支持标准键读取、有界 `SCAN` 以及 `SET`、`HSET`、`DEL`、`EXPIRE` 等结构化变更命令。 |

如需连接托管的 Turso 数据库，请先运行 `turso auth login`，使用 `turso db show <name>` 获取数据库 URL，再运行 `turso db tokens create <name>` 并将生成的令牌保存到 Datanoa 的连接设置中。

---

## 反馈与许可证

- 使用应用内的 **`反馈`** 功能（**Studio 状态栏** 或 **侧边栏 → `工具与设置` 菜单（设置图标）→ 反馈与问题**），或在 **[github.com/Thanhh2615/datanoa/issues](https://github.com/Thanhh2615/datanoa/issues/new/choose)** 提交 Issue。
- 请参阅 [CONTRIBUTING.md](../CONTRIBUTING.md) 与 [THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md)。
- 基于 [MIT 许可证](../LICENSE) 发布。Copyright © 2026 Thanhh2615.
