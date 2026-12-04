<p align="center">
  <img src="../assets/icon.png" alt="Datanoa 图标" width="88" height="88" />
</p>

<h1 align="center">Datanoa Studio</h1>

<p align="center">
  <strong>专为 Orca 打造的极速多引擎数据库客户端与 SQL Studio。</strong>
</p>

<p align="center">
  <a href="https://orca.dev/plugins/thanhh2615.datanoa?catalog=community"><img src="https://img.shields.io/badge/Install%20in%20Orca-Directory-38bdf8?style=flat-square&labelColor=141414" alt="在 Orca 中安装" /></a>
  <a href="https://orca.dev/plugins/thanhh2615/datanoa"><img src="https://img.shields.io/badge/Orca%20Directory-Listed-22c55e?style=flat-square&labelColor=141414" alt="已上架 Orca Directory" /></a>
  <a href="https://orca.dev"><img src="https://img.shields.io/badge/Orca-%3E%3D1.4.248-000000?style=flat-square&logoColor=white&labelColor=141414&color=38bdf8" alt="Orca >=1.4.248" /></a>
  <a href="#supported-databases"><img src="https://img.shields.io/badge/Databases-12%20Built--In%20%2B%207%20BYOD-4ade80?style=flat-square&labelColor=141414" alt="12 款内置引擎 + 7 款 BYOD 数据库引擎" /></a>
  <a href="../LICENSE"><img src="https://img.shields.io/badge/License-MIT-e6e6e6?style=flat-square&labelColor=141414" alt="MIT 许可证" /></a>
  <a href="https://github.com/Thanhh2615/datanoa/issues/new/choose"><img src="https://img.shields.io/badge/Feedback-Issues-fbbf24?style=flat-square&labelColor=141414" alt="反馈 Bug / 提交需求" /></a>
</p>

<p align="center">

🌐 [English](../README.md) · [Tiếng Việt](README.vi.md) · **中文** · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Português](README.pt.md)

</p>

<p align="center">
  <img src="../images/cover.webp" alt="Datanoa Studio — 面向 Orca 的数据库客户端与 SQL Studio" width="100%" />
</p>

---

## 核心特性

- **19 款数据库引擎与自动发现：** 开箱即用的 12 款内置引擎外加 7 个本地 BYOD 驱动槽位，支持连接文件夹与拖拽排序，一键 **Auto-Detect** 自动识别并导入 `.env`、Docker Compose 和本地 SQLite 文件。
- **全屏 Studio 与停靠侧边栏：** 最多支持 20 个持久化 SQL 标签页、模式感知自动补全、实时 SQL 诊断、SQL 格式化（`Shift+Alt+F`）、绑定参数（`?`、`:name`、`@name`、`{{name}}`、`$1`）、**Saved Queries** 查询库、**手动事务**（Commit / Rollback / Auto-Commit 开关）、可选 **Vim 模式**以及自定义快捷键。
- **强大数据网格与表检查器：** 面向大表的流畅虚拟滚动、带 SQL 预览的**暂存内联编辑**、**JSON 与值检查器**、**转置行视图**、**实时列聚合**（sum、avg、min、max、count）、列固定、单元格换行、**条件高亮**、**外键跳转（`Ctrl+Click`）**，以及数据导入/导出（`CSV`、`TSV`、`JSON`、`NDJSON`、`SQL`、`Markdown`）。
- **可视化表设计器、ER 图与可视化 EXPLAIN：** 编辑列、索引与外键并实时预览迁移 SQL；探索交互式 **ER 图**（支持搜索、保存布局，导出为 `SVG`、`PNG`、`Mermaid`、`DOT`）；查看带有瓶颈标记和缺失索引提示的 **Visual EXPLAIN 树**。
- **按需启用的 AI SQL 助手：** 默认关闭。支持接入 OpenAI、Anthropic、Ollama 或 Mistral（可为补全与分析分别配置模型），提供**内联幽灵补全（`Tab`）**、**内联语句编辑（`Alt+\`）**、**`Fix with AI`** 以及 **AI 执行计划分析**。
- **按需启用的本地 MCP 服务器（13 个工具 × 12 款引擎）：** 默认关闭。让本地 AI 编程代理在逐连接访问策略（**Blocked**、**Read-Only**、**Read & Write**）与交互式写入审批保护下浏览表结构并执行查询。
- **贴合日常工作流：** **浅色与深色主题**、实时 **Plugin Logs** 日志查看器、**9 种界面语言**（英语、越南语、中文、日语、韩语、西班牙语、法语、德语、葡萄牙语 + 自动）、多跳 SSH 隧道、TLS/mTLS 以及操作系统钥匙串凭据存储。

---

<a id="supported-databases"></a>
## 支持的数据库

**内置引擎（12）：** SQLite · PostgreSQL · MySQL · MariaDB · CockroachDB · ClickHouse · Redis · LibSQL / Turso · Cloudflare D1 · SQL Server (MSSQL) · Oracle Database · MongoDB

**本地 BYOD 驱动（7）：** DuckDB · Snowflake · Google BigQuery · Apache Cassandra · Elasticsearch · Neo4j · Custom Adapter

> 如需使用 BYOD 引擎，请打开 **New Connection** 或 **Driver Manager** 在本地安装对应的 Node.js 包并信任驱动目录。

---

## 安装与快速上手

- **Orca Directory：** **[在 Orca 中安装 Datanoa Studio →](https://orca.dev/plugins/thanhh2615.datanoa?catalog=community)** 或在 **Settings → Plugins → Community Plugins** 中搜索 **`Datanoa Studio`**。
- **Orca CLI：**
  ```
  orca plugin install https://github.com/Thanhh2615/datanoa#v1.4.0
  ```

1. 打开 **Datanoa Studio**（点击 `+` → **Datanoa Studio**，或打开任意 `.sql` / `.datanoa` 文件），或在右侧边栏切换 **Datanoa** 侧边面板。
2. 点击 **`+ Connect`**，粘贴任意数据库 URI，或点击 **Auto-Detect** 自动从 `.env`、Docker Compose 或本地 `.db` / `.sqlite` 文件导入连接。

---

## 界面预览

### 分屏视图 — SQL 控制台、内联 AI 幽灵补全、事务与 JSON 检查器
<p align="center">
  <img src="../images/studio-split-view.webp" alt="Datanoa Studio 分屏视图：包含 SQL 控制台、内联 AI 补全、手动事务、数据网格与 JSON 值检查器" width="100%" />
</p>

### 交互式 ER 图 — PK/FK/UK 标识、Crow's Foot 关系线与多格式导出
<p align="center">
  <img src="../images/er-diagram.webp" alt="Datanoa 交互式 ER 图：支持 Crow's Foot 关系线与 SVG/PNG/Mermaid/DOT 导出" width="100%" />
</p>

### 可视化 EXPLAIN 树与 AI 执行计划分析
<p align="center">
  <img src="../images/visual-explain.webp" alt="Datanoa 可视化 EXPLAIN 树：带瓶颈标记、缺失索引提示与 AI 执行计划分析" width="100%" />
</p>

### 连接管理器 — 19 款引擎、文件夹与自动发现
<p align="center">
  <img src="../images/studio-connection-modal.webp" alt="Datanoa 连接管理器：支持 12 款内置引擎、7 款 BYOD 驱动、文件夹管理与工作区自动发现" width="100%" />
</p>

### 可视化表设计器与迁移 SQL 预览
<p align="center">
  <img src="../images/schema-designer.webp" alt="Datanoa 表设计器：支持暂存列/索引/外键编辑与实时迁移 SQL 预览" width="100%" />
</p>

### 浅色主题 — 快速切表、固定列与条件高亮
<p align="center">
  <img src="../images/studio-light-theme.webp" alt="Datanoa Studio 浅色主题：快速切表、固定列与条件高亮" width="100%" />
</p>

### 停靠侧边栏 — 结构浏览器、暂存编辑网格与可视化 EXPLAIN
<p align="center">
  <img src="../images/side-panel-explorer.webp" alt="Datanoa 停靠侧边栏：包含结构浏览器、暂存网格编辑、实时聚合与可视化 EXPLAIN" width="100%" />
</p>

---

## 本地 MCP 服务器（可选）

启用内置本地 MCP 服务器，让本地 AI 编程代理跨全部 12 款内置引擎检查表结构并运行查询（`list_connections`、`list_databases`、`list_schemas`、`list_objects`、`describe_object`、`get_table_ddl`、`browse_table`、`count_rows`、`explain_query`、`read_sql`、`write_sql`、`read_nosql`、`write_nosql`）。

1. 从侧边栏设置菜单或 Studio 状态栏的 **`MCP`** 按钮打开 **Local MCP Settings**，启用服务器并保存。
2. 按连接设置访问权限（**Blocked**、**Read-Only** 或 **Read & Write**）并生成客户端令牌。
3. 将 Datanoa 添加到你的 MCP 客户端配置中：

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

默认情况下，每一次写入操作都需要你在 Datanoa 内交互确认批准。

---

## 键盘快捷键

| 快捷键 | 功能 |
|---|---|
| `Ctrl+Enter` / `Cmd+Enter` | 执行光标处或选中区域的 SQL（`Ctrl+Shift+Enter` 执行全部） |
| `Tab` | 接受 AI 幽灵补全或缩进 |
| `Alt+\` | 触发 AI 内联语句编辑 |
| `Ctrl+Right` / `Ctrl+Alt+Right` | 接受 AI 补全的下一个词 / 下一行 |
| `Shift+Alt+F` | 格式化 SQL |
| `Ctrl+S` / `Cmd+S` | 应用暂存的数据编辑或结构迁移 |
| `Ctrl+K` / `Ctrl+P` | 命令面板 / 快速切换数据表 |
| `Ctrl+Click`（或 `↗`） | 跳转至引用的外键记录行 |

---

## 安全与隐私

- **操作系统钥匙串存储凭据：** 数据库密码、令牌、SSH 密钥与 AI API 密钥均保存在 Orca 的操作系统钥匙串中，绝不以明文形式写入项目文件。
- **安全连接：** 支持 TLS/mTLS 以及带主机密钥校验的多跳 SSH 跳板机隧道。
- **只读模式：** 在界面层防止误写，并在执行非 `SELECT` 或带副作用的语句前弹出确认提示。连接生产数据库时，请始终使用只读数据库账号。
- **按需启用 AI 且零遥测：** AI 功能与本地 MCP 服务器默认关闭，AI 请求绝不发送表行数据，Datanoa 亦不发送任何遥测数据。

---

## 参与贡献与许可证

- 可在应用内（**Feedback**）或通过 [GitHub Issues](https://github.com/Thanhh2615/datanoa/issues/new/choose) 报告问题或提出功能建议。
- 开发指南：[CONTRIBUTING.md](../CONTRIBUTING.md) · 第三方声明：[THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md)。
- 基于 [MIT 许可证](../LICENSE) 发布。Copyright © 2026 Thanhh2615.
