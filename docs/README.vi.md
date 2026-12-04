<p align="center">
  <img src="../assets/icon.png" alt="Logo Datanoa" width="88" height="88" />
</p>

<h1 align="center">Datanoa Studio — Trình khách Cơ sở dữ liệu &amp; SQL Studio cho Orca</h1>

<p align="center">
  <strong>Kết nối, truy vấn, trực quan hóa và chỉnh sửa trên 12 engine tích hợp sẵn (SQLite, PostgreSQL, MySQL, MariaDB, CockroachDB, ClickHouse, Redis, LibSQL/Turso, Cloudflare D1, MSSQL, Oracle, MongoDB) + 7 driver BYOD — ngay trong Orca.</strong>
</p>

<p align="center">
  <a href="https://orca.dev/plugins/thanhh2615.datanoa?catalog=community"><img src="https://img.shields.io/badge/Install%20in%20Orca-Directory-38bdf8?style=flat-square&labelColor=141414" alt="Cài đặt trên Orca" /></a>
  <a href="https://orca.dev/plugins/thanhh2615/datanoa"><img src="https://img.shields.io/badge/Orca%20Directory-Listed-22c55e?style=flat-square&labelColor=141414" alt="Có mặt trên Orca Directory" /></a>
  <a href="https://orca.dev"><img src="https://img.shields.io/badge/Orca-%3E%3D1.4.248-000000?style=flat-square&logoColor=white&labelColor=141414&color=38bdf8" alt="Orca >=1.4.248" /></a>
  <a href="#supported-databases"><img src="https://img.shields.io/badge/Databases-12%20Built--In%20%2B%207%20BYOD-4ade80?style=flat-square&labelColor=141414" alt="12 engine tích hợp sẵn + 7 engine BYOD" /></a>
  <a href="../LICENSE"><img src="https://img.shields.io/badge/License-MIT-e6e6e6?style=flat-square&labelColor=141414" alt="Giấy phép MIT" /></a>
  <a href="https://github.com/Thanhh2615/datanoa/issues/new/choose"><img src="https://img.shields.io/badge/Feedback-Report%20Bug%20%2F%20Request%20Feature-fbbf24?style=flat-square&labelColor=141414" alt="Báo lỗi / Đề xuất tính năng" /></a>
</p>

<p align="center">

🌐 **Ngôn ngữ:** [English](../README.md) · **Tiếng Việt** · [中文](README.zh.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Português](README.pt.md)

</p>

<p align="center">
  <img src="../images/cover.webp" alt="Datanoa Studio — Trình khách Cơ sở dữ liệu và SQL Studio cho Orca" width="100%" />
</p>

---

## Điểm nổi bật (v1.4.0)

- **19 Engine Cơ sở dữ liệu (12 tích hợp sẵn + 7 BYOD):** Không cần cài đặt nhị phân bên ngoài cho SQLite, PostgreSQL, MySQL, MariaDB, CockroachDB, ClickHouse, Redis, LibSQL/Turso, Cloudflare D1, SQL Server (MSSQL), Oracle và MongoDB — cộng thêm 7 khe cắm driver BYOD cục bộ (DuckDB, Snowflake, BigQuery, Cassandra, Elasticsearch, Neo4j, Custom Adapter).
- **Máy chủ MCP cục bộ tùy chọn (13 công cụ × 12 engine):** Tắt theo mặc định. Máy chủ MCP Streamable HTTP chỉ chạy trên loopback (`127.0.0.1`) với xác minh tiến trình người dùng ở cấp hệ điều hành, bearer token có phạm vi riêng băm SHA-256 theo từng client, chính sách phân quyền theo kết nối `Chặn` (`Blocked`) / `Chỉ đọc` (`Read-Only`) / `Đọc & Ghi` (`Read & Write`), hộp thoại phê duyệt ghi tương tác theo cơ chế fail-closed (`autoApproveWrites` tắt mặc định — không bao giờ vượt qua quyền cấp cho client hoặc chế độ chỉ đọc của hồ sơ), cùng chỉ báo thụ động **`MCP` (`local-mcp`)** trên thanh trạng thái của Orca.
- **Giao diện đa ngôn ngữ 9 ngôn ngữ (`Auto` + 9 ngôn ngữ):** Bản địa hóa đầy đủ trên cả Studio toàn màn hình và Bảng điều khiển bên (`English`, `Tiếng Việt`, `中文`, `日本語`, `한국어`, `Español`, `Français`, `Deutsch`, `Português`, cùng chế độ `Auto` theo giao diện Orca), vận hành bằng các gói runtime biên dịch an toàn với CSP, chuyển đổi trực tiếp không cần tải lại từ **thanh trạng thái Studio**, **menu `Công cụ & Cài đặt` ở Bảng bên** (biểu tượng cài đặt) hoặc **Bảng lệnh (`Ctrl+K`)**.
- **Phòng thủ nhiều lớp chế độ Chỉ đọc cho Production & Quyền riêng tư không lưu dòng dữ liệu:** Mọi tùy chọn ghi đè chỉ đọc xung đột ở lúc khởi động hoặc trong URI đều bị từ chối theo cơ chế fail-closed; các câu lệnh không phải `SELECT` hoặc hàm SQL có khả năng gây tác dụng phụ sẽ hiển thị hộp thoại yêu cầu xác nhận rõ ràng (chế độ chỉ đọc phía client là lớp phòng thủ bổ sung — an toàn production luôn yêu cầu tài khoản cơ sở dữ liệu chỉ có quyền đọc). Dữ liệu dòng của bảng, kết quả truy vấn và payload EXPLAIN **không bao giờ được lưu lâu dài vào `localStorage`** (dữ liệu dòng lưu đệm cũ sẽ tự động bị xóa sạch; bộ đệm phiên trong bộ nhớ được giải phóng khi đóng giao diện, ngắt kết nối hoặc xóa hồ sơ), kết hợp cơ chế tự động lọc bỏ đệ quy thông tin nhạy cảm trong lỗi, URI, SQL và lệnh Redis.
- **Kiến trúc cơ sở dữ liệu trực quan & Phân tích truy vấn:** **Sơ đồ ER** tương tác (đồ thị khóa ngoại FK, tìm kiếm trực tiếp, thu gọn bảng trung gian, lưu vị trí bố cục, xuất `.mmd`/`.gv`/`.svg`/`.png`) và **Cây EXPLAIN trực quan** dạng SVG hoạt động ngoại tuyến (đa engine bao gồm MSSQL `SHOWPLAN`, huy hiệu nút thắt cổ chai, `Sao chép SVG`, `Kế hoạch gốc`, cùng **Phân tích bằng AI**).
- **Bảng điều khiển SQL, Giao dịch thủ công, Câu lệnh đã lưu & Nhật ký plugin:** Tối đa 20 tab CodeMirror 6 được lưu giữ trong **Studio toàn màn hình** (`.datanoa`/`.sql`) và **Bảng bên**, gợi ý hoàn thiện nhận biết lược đồ, tùy chọn **bộ phím Vim** (`NORMAL`/`INSERT`/`VISUAL`), phím tắt tùy chỉnh, tham số ràng buộc (`?`, `{{name}}`, `${name}`, `:name`, `@name`, `$1`), chẩn đoán lỗi theo thời gian thực, định dạng mã SQL (`Shift+Alt+F`), thư viện **Câu lệnh đã lưu** và **giao dịch thủ công** (kèm nút bật/tắt Tự động Commit và cơ chế tự động rollback khi rời phiên) trên cả Studio và Bảng bên, cảnh báo SQL mang tính phá hủy và trình xem **Nhật ký plugin** trực tiếp đã được lọc bỏ thông tin nhạy cảm.
- **Trợ lý AI SQL hai vai trò tùy chọn:** Tắt theo mặc định (`aiEnabled: false`, `aiExplainEnabled: false`). Hỗ trợ OpenAI-compatible, Anthropic-compatible, Ollama và Mistral Codestral FIM (`7` cấu hình mẫu) với mô hình dùng chung hoặc tách riêng theo vai trò và khóa API lưu trong keyring của hệ điều hành, **Gợi ý hoàn thiện nội tuyến dạng bóng mờ** (`Tab`), **Mini-NEP** chỉnh sửa câu lệnh nhiều đoạn trực tiếp (`Alt+\`) kèm kiểm tra ngữ pháp AST trên worker, **`Sửa bằng AI`**, **Phân tích EXPLAIN bằng AI** (9 ngôn ngữ + tự động), ẩn thông tin đăng nhập và chính sách `aiPolicy` theo cơ chế fail-closed cho môi trường `prod`.
- **Lưới dữ liệu ảo hóa truyền luồng, Công cụ Lược đồ & Bảo mật:** Cuộn ảo kết hợp tải trang theo từng khối có giới hạn, **Quản lý cột** (lọc, ẩn/hiện, kéo hoặc `Alt+Arrow` để sắp xếp lại, ghim tối đa 2/3 chiều rộng khung nhìn, **Xuống dòng trong ô** + giới hạn số dòng tối đa, **Tô sáng theo điều kiện**), chế độ xem xoay dòng thành cột, chỉnh sửa nội tuyến theo hàng đợi + `Xem DML`, thống kê tổng hợp trực tiếp, nhảy theo khóa ngoại FK (`Ctrl+Click`/`↗`), Trình kiểm tra JSON/Giá trị giữ nguyên độ chính xác `BIGINT`, nhập `CSV`/`TSV`/`JSON`/`NDJSON` (+ luồng `COPY` cho PostgreSQL), xuất `CSV`/`TSV`/`JSON`/`NDJSON`/`SQL`/`Markdown`, kéo thả sắp xếp kết nối/thư mục, **Table Designer** kèm xem trước SQL migration, **đường hầm SSH nhiều chặng** (0–4 chặng qua `ssh2` tích hợp + hộp thoại xác nhận tin cậy `~/.ssh/known_hosts`), **TLS/mTLS** fail-closed (bao gồm MSSQL `strict` TDS 8.0) và **Tự phát hiện trong Workspace** (`.env`, Docker Compose trên 10 engine, tệp `.db`/`.sqlite` cục bộ).

---

<a id="supported-databases"></a>
## Cơ sở dữ liệu được hỗ trợ

### Engine tích hợp sẵn (12)

| Engine | Cổng mặc định | Truyền tải & Bảo mật | Điểm nổi bật |
|---|---|---|---|
| **SQLite** | Cục bộ / `:memory:` | Tự phát hiện tệp cục bộ `.db` / `.sqlite` / `.sqlite3` | Giao dịch, migration dựng lại bảng (`GENERATED`, `CHECK`, `STRICT`, `WITHOUT ROWID`) |
| **PostgreSQL** | `5432` | Auto-SSL, TLS/mTLS fail-closed, đường hầm SSH | Trình duyệt đa schema, hủy truy vấn, `EXPLAIN`, giao dịch savepoint, nhập luồng `COPY` |
| **MySQL** | `3306` | Auto-SSL, TLS/mTLS fail-closed, đường hầm SSH | Kết nối dạng pool, hủy truy vấn, `EXPLAIN`, giao dịch |
| **MariaDB** | `3306` | Auto-SSL, TLS/mTLS fail-closed, đường hầm SSH | Kiểm tra metadata catalog, `EXPLAIN`, giao dịch, Table Designer |
| **CockroachDB** | `26257` | Mặc định TLS, TLS/mTLS tùy chỉnh, đường hầm SSH | Hỗ trợ URI cụm (cluster), giao dịch phân tán, `EXPLAIN` |
| **ClickHouse** | `8123` / `8443` | HTTP(S), Auto-HTTPS, TLS/mTLS, đường hầm SSH | Truy vấn dạng luồng, xác minh mutation, chèn dữ liệu theo lô, `EXPLAIN` |
| **Redis** | `6379` | TCP / TLS (`rediss://`), TLS/mTLS, đường hầm SSH | Duyệt không gian khóa bằng `SCAN` (`db0`–`db15`), trình kiểm tra kiểu dữ liệu, chạy lệnh trực tiếp |
| **LibSQL / Turso** | `443` | HTTPS / `libsql://` (token lưu trong keyring) | Ghi pipeline theo lô, lược đồ tương thích SQLite & `EXPLAIN` |
| **Cloudflare D1** | `443` | HTTPS API (`d1://`, token lưu trong keyring) | Commit REST theo lô, phân tích `BIGINT` không mất độ chính xác, lược đồ & `EXPLAIN` |
| **SQL Server (MSSQL)** | `1433` | TLS/mTLS + TDS 8.0 `strict`, đường hầm SSH | Tích hợp sẵn `mssql`/`tedious`, lô lệnh `GO`, giao dịch pool, `SET SHOWPLAN_XML` / `SHOWPLAN_ALL` |
| **Oracle Database** | `1521` | Thin TCP/TCPS, Easy Connect & TNS, đường hầm SSH | Tích hợp sẵn `oracledb`, PL/SQL & tập lệnh `/`, `EXPLAIN PLAN` |
| **MongoDB** | `27017` | `mongodb://` & `mongodb+srv://`, TLS/mTLS, SSH | Tích hợp sẵn `mongodb`, bảng điều khiển MQL, giao dịch, lưới dữ liệu BSON, `explain()` |

### Engine BYOD cục bộ (7 khe cắm Driver)

Mở rộng Datanoa bằng các adapter Node.js cài đặt cục bộ — không tự động tải xuống qua mạng:

| Khe cắm | Cổng mặc định | Gói khởi đầu |
|---|---|---|
| **DuckDB** (`duckdb`) | Tệp cục bộ | `@duckdb/node-api` |
| **Snowflake** (`snowflake`) | `443` | `snowflake-sdk` |
| **Google BigQuery** (`bigquery`) | `443` | `@google-cloud/bigquery` |
| **Apache Cassandra** (`cassandra`) | `9042` | `cassandra-driver` |
| **Elasticsearch** (`elasticsearch`) | `9200` | `@elastic/elasticsearch` |
| **Neo4j** (`neo4j`) | `7687` | `neo4j-driver` |
| **Custom Adapter** (`custom`) | `5432` | Mô-đun `IDatabaseDriver` tùy chỉnh |

> **Thiết lập & Tin cậy:** Mở **Kết nối mới** hoặc **Trình quản lý driver** -> **Tạo thư mục & Chép lệnh** (`npm install --ignore-scripts`) -> kiểm tra mã băm SHA-256 -> **Tin cậy & Xác minh**. SHA-256 xác minh chính xác các byte của tệp đầu vào; sau khi được tin cậy, các import tương đối và `node_modules` bên trong thư mục sẽ được nạp thông qua Node.

---

## Cài đặt & Bắt đầu nhanh

- **Orca Directory:** **[Mở & Cài đặt Datanoa Studio trên Orca →](https://orca.dev/plugins/thanhh2615.datanoa?catalog=community)** ([trang danh mục](https://orca.dev/plugins/thanhh2615/datanoa)), hoặc tìm kiếm **`Datanoa Studio`** trong **Settings → Plugins → Community Plugins**.
- **Orca CLI:**
  ```bash
  orca plugin install https://github.com/Thanhh2615/datanoa#v1.4.0
  ```
- **Phát triển cục bộ:** `git clone https://github.com/Thanhh2615/datanoa.git && cd datanoa && npm install && npm run verify && orca plugin dev load .`

1. Mở **Studio toàn màn hình** (`+` -> **Datanoa Studio**, hoặc mở bất kỳ tệp `.sql` / `.datanoa` nào) hoặc **Bảng bên** (biểu tượng **Datanoa** ở thanh bên phải).
2. Nhấn **`+ Kết nối`**, dán URI (`postgres://`, `mysql://`, `mssql://`, `oracle://`, `mongodb://`, `redis://`, `libsql://`, `d1://`, `clickhouse://`, `sqlite://`, `duckdb://`, `snowflake://`, `bigquery://`, `cassandra://`, `elasticsearch://`, `neo4j://` hoặc `jdbc:*`), hoặc chạy **`Tự phát hiện (.env, Docker, .db)`**.

---

## Ảnh chụp màn hình

### Chế độ chia đôi — Bảng điều khiển SQL, Gợi ý AI nội tuyến, Giao dịch & Trình kiểm tra JSON
<p align="center">
  <img src="../images/studio-split-view.webp" alt="Chế độ chia đôi Datanoa Studio với 5 tab hiển thị, gợi ý AI nội tuyến dạng bóng mờ, thanh công cụ giao dịch thủ công, lưới dữ liệu và Trình kiểm tra giá trị JSON" width="100%" />
</p>

### Sơ đồ ER tương tác — Huy hiệu PK/FK/UK, Đường nối Crow's Foot & Xuất lược đồ
<p align="center">
  <img src="../images/er-diagram.webp" alt="Sơ đồ ER tương tác của Datanoa hiển thị đồ thị lược đồ PostgreSQL, ký hiệu Crow's Foot và chức năng xuất Mermaid/DOT/SVG/PNG" width="100%" />
</p>

### Cây EXPLAIN trực quan & Phân tích kế hoạch thực thi bằng AI
<p align="center">
  <img src="../images/visual-explain.webp" alt="Cây EXPLAIN trực quan của Datanoa làm nổi bật nút thắt Seq Scan kèm gợi ý DDL tạo chỉ mục còn thiếu và Phân tích kế hoạch thực thi bằng AI" width="100%" />
</p>

### Trình quản lý Kết nối — 12 Engine tích hợp sẵn + 7 Engine BYOD & Tự phát hiện
<p align="center">
  <img src="../images/studio-connection-modal.webp" alt="Trình quản lý Kết nối của Datanoa với 12 engine tích hợp sẵn, 7 driver BYOD cục bộ, thiết lập TLS/SSH đã xác minh, thư mục và tự phát hiện trong workspace" width="100%" />
</p>

### Thiết kế bảng trực quan & Xem trước SQL Migration
<p align="center">
  <img src="../images/schema-designer.webp" alt="Trình thiết kế bảng Schema Inspector của Datanoa hiển thị các chỉnh sửa cột đang chờ, kiểu dữ liệu, khóa ngoại, chỉ mục và bản xem trước SQL migration trực tiếp" width="100%" />
</p>

### Giao diện sáng — Bộ chuyển bảng nhanh, Ghim cột & Tô sáng theo điều kiện
<p align="center">
  <img src="../images/studio-light-theme.webp" alt="Datanoa Studio ở giao diện sáng với thanh chuyển bảng gọn nhẹ, các cột được ghim và tính năng tô sáng theo điều kiện 3 trạng thái" width="100%" />
</p>

### Bảng bên cố định — Trình duyệt đa Engine, Lưới chỉnh sửa tạm & EXPLAIN trực quan
<p align="center">
  <img src="../images/side-panel-explorer.webp" alt="Bảng bên Datanoa với trình duyệt lược đồ đa engine, lưới dữ liệu có chỉnh sửa đang chờ kèm tổng hợp trực tiếp và cây SQL Visual EXPLAIN" width="100%" />
</p>

---

## Phím tắt bàn phím

| Phím tắt / Thao tác | Hành động | Phạm vi |
|---|---|---|
| `Ctrl+Enter` / `Cmd+Enter` | Chạy câu lệnh SQL tại vị trí con trỏ hoặc vùng chọn (`Ctrl+Shift+Enter` chạy toàn bộ) | Bảng điều khiển SQL & Bảng bên |
| `Tab` | Chấp nhận gợi ý AI dạng bóng mờ / diff câu lệnh, kích hoạt AI sau SQL hoặc thụt lề | Bảng điều khiển SQL & Bảng bên |
| `Alt+\` | Kích hoạt Chỉnh sửa câu lệnh bằng AI (sửa lỗi chính tả/ngữ pháp & hoàn thiện Mini-NEP) | Bảng điều khiển SQL & Bảng bên |
| `Ctrl+Right` / `Ctrl+Alt+Right` | Chấp nhận từ tiếp theo / dòng tiếp theo của gợi ý AI dạng bóng mờ | Bảng điều khiển SQL & Bảng bên |
| `Ctrl+F` / `Ctrl+H` | Tìm kiếm / Tìm kiếm & Thay thế trong trình soạn thảo SQL (`Shift+Alt+F` định dạng SQL) | Studio & Bảng bên |
| `Ctrl+S` / `Cmd+S` | Áp dụng các thay đổi dữ liệu đang chờ hoặc migration lược đồ | Lưới dữ liệu & Table Designer |
| `Ctrl+K` (`Ctrl+P` trong Studio) / `Ctrl+/` | Bảng lệnh (`Ctrl+P`: chuyển nhanh trong Studio) / Danh sách phím tắt | Studio & Bảng bên |
| `Enter` / `F2` / `Delete` | Chỉnh sửa ô trực tiếp / đặt các ô cho phép null đang chọn thành `NULL` | Lưới dữ liệu & Bảng bên |
| `Ctrl+Click` (hoặc `↗`) | Nhảy tới dòng được tham chiếu bởi Khóa ngoại (`Escape` để đóng hoặc hủy) | Lưới dữ liệu & Bảng bên |

---

## Bảo mật, Quyền riêng tư & Quyền hạn

Datanoa vận hành dưới dạng plugin `trusted-worker` của Orca với cơ chế lưu trữ theo nguyên tắc đặc quyền tối thiểu nghiêm ngặt và không thu thập dữ liệu đo từ xa (telemetry):

| Quyền hạn | Mục đích |
|---|---|
| `storage:own` | Hồ sơ kết nối, câu lệnh đã lưu, lịch sử truy vấn, trạng thái hiển thị lưới dữ liệu, vị trí bố cục sơ đồ ER, bản ghi tin cậy BYOD và trạng thái phiên làm việc. |
| `secrets:own` | Mật khẩu, token, cụm mật khẩu TLS, thông tin bí mật từng chặng SSH và khóa API AI được ghim theo máy chủ trong OS keyring của Orca. |
| `workspace:read` | Quét `.env`, `docker-compose*.yml`/`compose*.yml` và các tệp SQLite `.db` cục bộ khi người dùng yêu cầu. |
| `workspace:write` | Ghi các phiên `.datanoa/`, tệp xuất theo yêu cầu người dùng (dữ liệu, DDL, sơ đồ ER `.mmd`/`.gv`/`.svg`/`.png`) và bộ khung driver BYOD. |
| `settings:own` | Đọc `uiLanguage` (`auto` + 9 ngôn ngữ), `maxRows` (`1–50000`), `queryTimeoutSeconds` (`1–110`), cài đặt AI (mặc định `aiEnabled: false`, `aiExplainEnabled: false`) và cấu hình phím tắt. |

### Luồng dữ liệu & Cơ chế bảo vệ

- **Quyền riêng tư & Chính sách AI:** Cả hai vai trò AI đều **tắt theo mặc định** (`aiEnabled: false`, `aiExplainEnabled: false`). Tính năng gợi ý nội tuyến và `EXPLAIN`/`Sửa bằng AI` chỉ gửi ngữ cảnh SQL/kế hoạch thực thi trong giới hạn cho phép cùng các định danh lược đồ liên quan đã được tinh gọn — không bao giờ gửi dữ liệu dòng thực tế của bảng. Khóa API được ghim theo máy chủ trong OS keyring (chặn chuyển hướng `3xx`, địa chỉ IP metadata đám mây và `http://` không phải loopback), trình quét bí mật hoạt động theo cơ chế fail-closed với thông tin đăng nhập đang hoạt động, `aiPolicy` mặc định đặt các kết nối `prod`/`production` ở mức `Hỏi trước khi gửi` (`Cho phép` / `Hỏi trước khi gửi` / `Không bao giờ`), và các endpoint loopback cục bộ không bao giờ tự định tuyến thao tác chỉnh sửa nền sang endpoint đám mây từ xa.
- **Truyền tải, Chế độ Chỉ đọc & Bảo vệ thực thi:** Đường hầm SSH nhiều chặng chạy ngay trong tiến trình qua thư viện thuần JS `ssh2` có xác minh `~/.ssh/known_hosts` và chặn khóa `@revoked` (không khởi chạy tiến trình con `ssh` hay thực thi `~/.ssh/config`). TLS hoạt động theo cơ chế fail-closed (`verify-full` / MSSQL `strict` TDS 8.0) với thăm dò không gửi thông tin đăng nhập và không cung cấp nút bỏ qua cho các lỗi chứng chỉ nghiêm trọng. **Chế độ Chỉ đọc** là lớp phòng thủ nhiều lớp ở phía client: áp dụng danh sách cho phép ở cấp truy vấn/driver, từ chối fail-closed các tùy chọn ghi xung đột lúc khởi động/trong URI khi lưu/kiểm tra/kết nối, và gắn cờ yêu cầu xác nhận rõ ràng đối với câu lệnh không phải `SELECT` hoặc hàm SQL có thể gây tác dụng phụ — **an toàn môi trường production luôn yêu cầu tài khoản cơ sở dữ liệu chỉ có quyền đọc**. Các truy vấn mang tính phá hủy đều hiển thị hộp thoại xác nhận; dữ liệu dòng thực tế của bảng, kết quả truy vấn SQL và payload EXPLAIN **không bao giờ được lưu vào `localStorage`** (dữ liệu dòng đệm cũ tự động bị xóa khi tải, còn bộ đệm phiên trong bộ nhớ được giải phóng khi đóng giao diện, ngắt kết nối hoặc xóa hồ sơ); ngoài ra chẩn đoán, lịch sử và nhật ký đều tự động áp dụng lọc đệ quy để xóa thông tin đăng nhập trong lỗi, URI, SQL và Redis.
- **Nhật ký plugin & Chẩn đoán:** Kiểm tra nhật ký worker và driver phát trực tiếp đã được lọc sạch thông tin nhạy cảm qua **Bảng bên → menu `Công cụ & Cài đặt` (biểu tượng cài đặt) → Nhật ký plugin** hoặc thanh trạng thái **Studio toàn màn hình** / Bảng lệnh (`Ctrl+K`), hỗ trợ lọc theo mức độ, huy hiệu đếm lỗi/cảnh báo chưa đọc, xóa và sao chép.
- **Tệp cục bộ & Tự phát hiện:** Khi người dùng chủ động kích hoạt **Tự phát hiện**, trình khám phá Docker Compose sẽ đọc tệp Compose/dotenv trong workspace và tùy chọn gọi lệnh chỉ đọc `docker ps` / `docker inspect` (không qua shell) nếu đã cài đặt Docker CLI. Bản sao lưu trạng thái giao diện không chứa bí mật (`~/.datanoa/workspace-backup.json`, quyền `0o600`, không chứa mật khẩu/token) và bộ khung driver BYOD do người dùng tạo (`~/.datanoa/drivers/`) đều sử dụng ghi nguyên tử an toàn trước symlink.

---

## Máy chủ MCP cục bộ (Tùy chọn)

Datanoa tích hợp sẵn máy chủ **Model Context Protocol (MCP)** cục bộ tùy chọn (**tắt theo mặc định**) để các AI coding agent chạy cục bộ có thể kiểm tra lược đồ và thực thi truy vấn có giới hạn dưới sự kiểm soát của chính sách quyền. Worker mở các phiên cơ sở dữ liệu riêng biệt thay vì dùng chung giao dịch của trình soạn thảo. Khi cần, worker sử dụng thông tin đăng nhập đã cấu hình từ OS keyring của Orca; các client MCP không bao giờ nhận được thông tin đăng nhập đó.

### Kích hoạt & Mô hình bảo mật

1. Mở phần cài đặt **Máy chủ MCP cục bộ** từ **Bảng bên Datanoa → menu `Công cụ & Cài đặt` (biểu tượng cài đặt) → Cài đặt MCP cục bộ**, hoặc trong **Studio toàn màn hình** thông qua nút **`MCP`** ở góc dưới bên phải thanh trạng thái / Bảng lệnh (`Ctrl+K`). Khi đã bật và đang lắng nghe, chỉ báo thụ động **`MCP` (`local-mcp`)** trên thanh trạng thái của Orca sẽ tự động xuất hiện.
2. Đánh dấu chọn **Bật máy chủ MCP cục bộ**, chọn một cổng loopback (mặc định `38337`, dải `1024–65535`) và nhấn **Lưu**. Endpoint là `http://127.0.0.1:<port>/mcp`, chấp nhận yêu cầu JSON `POST` theo giao thức MCP Streamable HTTP `2025-11-25` và `2025-06-18`. Yêu cầu `GET` đã xác thực sẽ trả về `405`.
3. Thiết lập chính sách cho từng kết nối thành **Chặn**, **Chỉ đọc** (mặc định) hoặc **Đọc & Ghi**. MCP loại trừ các hồ sơ có `workspaceScope`, `sshEnabled`, `options` tùy chỉnh cũng như các driver BYOD. Một hồ sơ đã lưu với `readOnly: true` vẫn có thể được cấp quyền đọc và luôn từ chối mọi thao tác ghi.
4. Tạo một MCP Client và cấp quyền tường minh cho các kết nối cần thiết. Datanoa chỉ hiển thị bearer token `base64url` 32 byte đúng một lần và chỉ lưu giá trị băm SHA-256 của nó.
5. Trình lắng nghe loopback chỉ chấp nhận `Host: 127.0.0.1:<port>` hoặc `Host: localhost:<port>` và từ chối mọi yêu cầu mang header `Origin`. Hệ thống xác minh người dùng OS đang kết nối (SID trên Windows, UID trên Linux và macOS) và yêu cầu bearer token hợp lệ của client.

Các thao tác đọc được thực thi trực tiếp trên những hồ sơ đã được cấp quyền tường minh và không bị chặn. Lệnh đọc SQL đi qua cổng kiểm duyệt câu lệnh và sử dụng cơ chế cô lập chỉ đọc ở cấp engine hoặc cơ chế kiểm soát đọc riêng của từng engine như liệt kê bên dưới. Các thao tác đọc trên MongoDB và Redis sử dụng các phép toán có cấu trúc và giới hạn phạm vi.

Theo mặc định, mọi câu lệnh `write_sql` và thao tác `write_nosql` đều yêu cầu phê duyệt tương tác mới ngay trong **Bảng bên Datanoa hoặc Studio toàn màn hình đang hiển thị** (thời gian chờ 45 giây). Bản xem trước phê duyệt gắn tiền tố `[DESTRUCTIVE]` cho các thao tác như `DROP`, `TRUNCATE`, cũng như `DELETE` hoặc `UPDATE` không có bộ lọc; nhấn Escape, từ chối hoặc hết thời gian chờ sẽ hủy yêu cầu và kích hoạt khoảng nghỉ (cooldown) 60 giây. Bạn có thể tùy chọn bật **Tự động phê duyệt thao tác ghi (bỏ qua xác nhận)** (tắt theo mặc định) trong phần cài đặt **Máy chủ MCP cục bộ**; khi bật, các MCP client đã được ủy quyền có thể thực thi `write_sql` và `write_nosql` — bao gồm cả các câu lệnh mang tính phá hủy — mà không hiện hộp thoại xác nhận. Ở cả hai chế độ, quyền đã cấp cho client, lớp bảo vệ `!readOnly` của hồ sơ và chính sách kết nối `readWrite` vẫn luôn được thực thi nghiêm ngặt.

### Cấu hình Client (Orca Protected Headers)

Không bao giờ lưu bearer token trong `orca-plugin.json` hay các tệp dự án được commit. Đoạn JSON trong ứng dụng tại **Cài đặt MCP cục bộ** xuất ra `"type": "http"` và chỉ tạm thời chèn token dùng một lần vừa tạo khi thông báo token đang mở (tự động quay lại `<YOUR_MCP_TOKEN>` khi đóng/ẩn thông báo). Với cấu hình client lâu dài, hãy thay phần giữ chỗ bằng `${env:DATANOA_MCP_TOKEN}` hoặc **Orca protected headers**:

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

### Ma trận năng lực 12 Engine

MCP đăng ký **13 công cụ**.

- Khám phá và danh mục (catalog) — `list_connections`, `list_databases`, `list_schemas`, `list_objects`, `describe_object`, `get_table_ddl`
- SQL — `browse_table`, `count_rows`, `explain_query`, `read_sql`, `write_sql`
- NoSQL — `read_nosql`, `write_nosql`

Các công cụ SQL kiểm soát từng câu lệnh gốc tối đa 100 KiB (yêu cầu HTTP giới hạn 256 KiB, phản hồi công cụ giới hạn 2 MiB và payload ô/nhị phân bị cắt gọn ở 64 KiB). `read_sql` chấp nhận `maxRows` từ 1 đến 50 (mặc định 20), còn `browse_table` chấp nhận `limit` từ 1 đến 1000 (mặc định 100). Mức độ khả dụng của catalog và kế hoạch thực thi tùy thuộc vào từng engine và loại đối tượng. Mỗi kết nối sử dụng đúng tài khoản cơ sở dữ liệu, vai trò và quyền schema đã cấu hình.

| Engine | Quyền truy cập MCP | Hành vi của Engine |
|---|---|---|
| **SQLite** | Đọc & Ghi có kiểm soát | Worker Node cô lập sử dụng file handle chỉ đọc cho thao tác đọc cùng authorizer. Hỗ trợ tệp cục bộ, khóa ngoại, view, trigger, JSON và BLOB. |
| **PostgreSQL** | Đọc & Ghi có kiểm soát | Con trỏ giới hạn trong giao dịch chỉ đọc và giao thức mở rộng cho thao tác ghi. Hỗ trợ vai trò và schema ứng dụng, khóa ngoại, JSONB, BYTEA, view và bảo mật cấp dòng (RLS). |
| **CockroachDB** | Đọc & Ghi có kiểm soát | Giao thức truyền tải PostgreSQL với con trỏ giới hạn và giao dịch chỉ đọc. Sử dụng cơ sở dữ liệu, vai trò và schema đã chọn. |
| **MySQL** | Đọc & Ghi có kiểm soát | Giao dịch chỉ đọc chuyên biệt cho thao tác đọc. Sử dụng tài khoản đã cấu hình và cơ sở dữ liệu đã chọn, bao gồm khóa ngoại, view và JSON. |
| **MariaDB** | Đọc & Ghi có kiểm soát | Giao dịch chỉ đọc chuyên biệt và truyền luồng kết quả có giới hạn. Sử dụng tài khoản đã cấu hình và cơ sở dữ liệu đã chọn, bao gồm khóa ngoại và view. |
| **SQL Server (MSSQL)** | Đọc & Ghi có kiểm soát | Giao dịch ghim theo cơ sở dữ liệu, giới hạn số dòng và rollback cho thao tác đọc. Hỗ trợ bảng có tên schema đầy đủ, view và phân quyền cơ sở dữ liệu bao gồm RLS. |
| **Oracle Database** | Đọc & Ghi có kiểm soát | Phiên Thin sử dụng `SET TRANSACTION READ ONLY` cho thao tác đọc. Sử dụng người dùng, container, quyền schema và view đã cấu hình. |
| **ClickHouse** | Đọc & Ghi có kiểm soát | Ép buộc `readonly=1` và `max_result_rows` cho thao tác đọc (tài khoản không cho phép thay đổi các thiết lập này sẽ từ chối theo cơ chế fail-closed kèm báo lỗi thay vì bỏ qua thiết lập chỉ đọc). Hỗ trợ các bảng MergeTree và DDL. |
| **Cloudflare D1** | Đọc & Ghi có kiểm soát | Một câu lệnh cho mỗi yêu cầu POST tới endpoint HTTPS `/query` đã ghim và xác minh; Local MCP yêu cầu UUID cơ sở dữ liệu Cloudflare D1 (không dùng tên cơ sở dữ liệu). Hỗ trợ khóa ngoại, trigger, cột sinh tự động và view. Thao tác ghi yêu cầu API token có quyền **D1 Write**. |
| **LibSQL / Hosted Turso Cloud** | Đọc & Ghi có kiểm soát | Giao dịch Hrana cho thao tác đọc kèm rollback và đóng luồng. Hỗ trợ HTTP/HTTPS trên loopback và các endpoint lưu trữ `libsql://` hoặc `https://*.turso.io` qua HTTPS đã xác minh kèm kiểm tra nguồn gốc replica. Thao tác ghi yêu cầu token có quyền ghi trên Turso. |
| **MongoDB** | Đọc & Ghi có kiểm soát | Hỗ trợ `mongodb+srv://` và các thao tác có cấu trúc theo phạm vi gồm `find`, `countDocuments` cùng `aggregate` an toàn có giới hạn. Thao tác ghi gồm `insertOne`, `updateOne` và `deleteOne` nhắm theo ID cho cập nhật và xóa. |
| **Redis** | Đọc & Ghi có kiểm soát | Sử dụng chỉ số cơ sở dữ liệu đã chọn và phân quyền ACL. Hỗ trợ đọc khóa tiêu chuẩn, `SCAN` có giới hạn và các thao tác ghi có cấu trúc như `SET`, `HSET`, `DEL` và `EXPIRE`. |

Đối với kết nối Turso lưu trữ đám mây, hãy chạy `turso auth login`, dùng `turso db show <name>` để tìm URL cơ sở dữ liệu, sau đó chạy `turso db tokens create <name>` và lưu token tạo ra vào phần cài đặt kết nối của Datanoa.

---

## Phản hồi & Giấy phép

- Sử dụng nút **`Phản hồi`** ngay trong ứng dụng (**thanh trạng thái Studio** hoặc **Bảng bên → menu `Công cụ & Cài đặt` (biểu tượng cài đặt) → Phản hồi & Báo lỗi**) hoặc tạo issue tại **[github.com/Thanhh2615/datanoa/issues](https://github.com/Thanhh2615/datanoa/issues/new/choose)**.
- Xem thêm [CONTRIBUTING.md](../CONTRIBUTING.md) và [THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
- Phát hành theo [Giấy phép MIT](../LICENSE). Copyright © 2026 Thanhh2615.
