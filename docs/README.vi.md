<p align="center">
  <img src="../assets/icon.png" alt="Logo Datanoa" width="88" height="88" />
</p>

<h1 align="center">Datanoa Studio</h1>

<p align="center">
  <strong>Trình quản lý cơ sở dữ liệu đa hệ và SQL Studio tốc độ cao, xây dựng dành riêng cho Orca.</strong>
</p>

<p align="center">
  <a href="https://orca.dev/plugins/thanhh2615.datanoa?catalog=community"><img src="https://img.shields.io/badge/Install%20in%20Orca-Directory-38bdf8?style=flat-square&labelColor=141414" alt="Cài đặt trong Orca" /></a>
  <a href="https://orca.dev/plugins/thanhh2615/datanoa"><img src="https://img.shields.io/badge/Orca%20Directory-Listed-22c55e?style=flat-square&labelColor=141414" alt="Đã niêm yết trên Orca Directory" /></a>
  <a href="https://orca.dev"><img src="https://img.shields.io/badge/Orca-%3E%3D1.4.248-000000?style=flat-square&logoColor=white&labelColor=141414&color=38bdf8" alt="Orca >=1.4.248" /></a>
  <a href="#supported-databases"><img src="https://img.shields.io/badge/Databases-12%20Built--In%20%2B%207%20BYOD-4ade80?style=flat-square&labelColor=141414" alt="12 hệ CSDL tích hợp sẵn + 7 BYOD" /></a>
  <a href="../LICENSE"><img src="https://img.shields.io/badge/License-MIT-e6e6e6?style=flat-square&labelColor=141414" alt="Giấy phép MIT" /></a>
  <a href="https://github.com/Thanhh2615/datanoa/issues/new/choose"><img src="https://img.shields.io/badge/Feedback-Issues-fbbf24?style=flat-square&labelColor=141414" alt="Báo lỗi / Đề xuất tính năng" /></a>
</p>

<p align="center">

🌐 [English](../README.md) · **Tiếng Việt** · [中文](README.zh.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Português](README.pt.md)

</p>

<p align="center">
  <img src="../images/cover.webp" alt="Datanoa Studio — Trình quản lý cơ sở dữ liệu và SQL Studio cho Orca" width="100%" />
</p>

---

## Tính năng nổi bật

- **19 hệ cơ sở dữ liệu & Tự động phát hiện:** 12 hệ quản trị tích hợp sẵn cùng 7 khe cắm driver BYOD cục bộ, thư mục kết nối hỗ trợ kéo-thả sắp xếp, và **Tự động phát hiện (Auto-Detect)** chỉ với một cú nhấp từ `.env`, Docker Compose và các tệp SQLite cục bộ.
- **Studio toàn màn hình & Bảng điều khiển cạnh:** Tối đa 20 tab SQL lưu trữ bền vững, gợi ý tự động theo lược đồ, chẩn đoán lỗi SQL trực tiếp, định dạng SQL (`Shift+Alt+F`), tham số ràng buộc (`?`, `:name`, `@name`, `{{name}}`, `$1`), thư viện **Truy vấn đã lưu (Saved Queries)**, **giao dịch thủ công** (Commit / Rollback / bật-tắt Auto-Commit), **chế độ Vim** tùy chọn và phím tắt tùy biến.
- **Bảng dữ liệu phong phú & Trình kiểm tra bảng:** Cuộn ảo mượt mà cho bảng dữ liệu lớn, **chỉnh sửa trực tiếp theo lô** kèm xem trước SQL, **Trình kiểm tra JSON & Giá trị**, **chế độ xem hàng chuyển vị**, **tính tổng hợp cột trực tiếp** (sum, avg, min, max, count), ghim cột, ngắt dòng ô, **tô màu có điều kiện**, **nhảy tới Khóa ngoại (`Ctrl+Click`)**, và nhập/xuất dữ liệu (`CSV`, `TSV`, `JSON`, `NDJSON`, `SQL`, `Markdown`).
- **Thiết kế bảng trực quan, Sơ đồ ER & Visual EXPLAIN:** Chỉnh sửa cột, chỉ mục và khóa ngoại kèm xem trước SQL migration trực tiếp; khám phá **Sơ đồ ER** tương tác (tìm kiếm, lưu bố cục, xuất `SVG`, `PNG`, `Mermaid`, `DOT`); và phân tích **Cây Visual EXPLAIN** với huy hiệu điểm nghẽn cùng gợi ý chỉ mục còn thiếu.
- **Trợ lý AI SQL (tùy chọn bật):** Tắt theo mặc định. Kết nối OpenAI, Anthropic, Ollama hoặc Mistral (hỗ trợ chọn mô hình riêng cho gợi ý mã và phân tích) để dùng **Gợi ý mã mờ nội tuyến (`Tab`)**, **chỉnh sửa câu lệnh tại chỗ (`Alt+\`)**, **`Fix with AI`** và **Phân tích kế hoạch thực thi bằng AI**.
- **Máy chủ MCP cục bộ (tùy chọn bật — 13 công cụ × 12 hệ CSDL):** Tắt theo mặc định. Cho phép các tác tử AI lập trình cục bộ duyệt lược đồ và chạy truy vấn theo chính sách từng kết nối (**Blocked**, **Read-Only**, **Read & Write**) kèm phê duyệt tương tác trước khi ghi dữ liệu.
- **Thiết kế cho quy trình làm việc hằng ngày:** **Giao diện Sáng & Tối**, trình xem **Plugin Logs** trực tiếp, **9 ngôn ngữ giao diện** (Tiếng Anh, Tiếng Việt, Tiếng Trung, Tiếng Nhật, Tiếng Hàn, Tiếng Tây Ban Nha, Tiếng Pháp, Tiếng Đức, Tiếng Bồ Đào Nha + Tự động), đường hầm SSH nhảy nhiều chặng, TLS/mTLS và lưu trữ thông tin đăng nhập trong OS Keyring.

---

<a id="supported-databases"></a>
## Cơ sở dữ liệu được hỗ trợ

**Tích hợp sẵn (12):** SQLite · PostgreSQL · MySQL · MariaDB · CockroachDB · ClickHouse · Redis · LibSQL / Turso · Cloudflare D1 · SQL Server (MSSQL) · Oracle Database · MongoDB

**Driver BYOD cục bộ (7):** DuckDB · Snowflake · Google BigQuery · Apache Cassandra · Elasticsearch · Neo4j · Custom Adapter

> Để sử dụng hệ CSDL BYOD, hãy mở **New Connection** hoặc **Driver Manager** để cài đặt gói Node.js cục bộ và xác nhận tin cậy thư mục driver.

---

## Cài đặt & Bắt đầu nhanh

- **Orca Directory:** **[Cài đặt Datanoa Studio trong Orca →](https://orca.dev/plugins/thanhh2615.datanoa?catalog=community)** hoặc tìm **`Datanoa Studio`** tại **Settings → Plugins → Community Plugins**.
- **Orca CLI:**
  ```
  orca plugin install https://github.com/Thanhh2615/datanoa#v1.4.0
  ```

1. Mở **Datanoa Studio** (`+` → **Datanoa Studio**, hoặc mở bất kỳ tệp `.sql` / `.datanoa` nào) hoặc bật Bảng điều khiển cạnh **Datanoa** ở thanh bên phải.
2. Nhấn **`+ Connect`**, dán bất kỳ URI cơ sở dữ liệu nào, hoặc nhấn **Auto-Detect** để tự động nhập kết nối từ `.env`, Docker Compose hoặc các tệp `.db` / `.sqlite` cục bộ.

---

## Ảnh chụp màn hình

### Chia màn hình — SQL Console, Gợi ý AI nội tuyến, Giao dịch & Trình kiểm tra JSON
<p align="center">
  <img src="../images/studio-split-view.webp" alt="Chế độ chia màn hình của Datanoa Studio với SQL Console, gợi ý AI nội tuyến, giao dịch thủ công, bảng dữ liệu và Trình kiểm tra giá trị JSON" width="100%" />
</p>

### Sơ đồ ER tương tác — Huy hiệu PK/FK/UK, Liên kết Crow's Foot & Xuất tệp
<p align="center">
  <img src="../images/er-diagram.webp" alt="Sơ đồ ER tương tác của Datanoa với liên kết Crow's Foot và xuất SVG/PNG/Mermaid/DOT" width="100%" />
</p>

### Cây Visual EXPLAIN & Phân tích kế hoạch thực thi bằng AI
<p align="center">
  <img src="../images/visual-explain.webp" alt="Cây Visual EXPLAIN của Datanoa với huy hiệu điểm nghẽn, gợi ý chỉ mục còn thiếu và Phân tích kế hoạch bằng AI" width="100%" />
</p>

### Trình quản lý kết nối — 19 hệ CSDL, Thư mục & Tự động phát hiện
<p align="center">
  <img src="../images/studio-connection-modal.webp" alt="Trình quản lý kết nối của Datanoa với 12 hệ CSDL tích hợp sẵn, 7 driver BYOD, thư mục và tự động phát hiện workspace" width="100%" />
</p>

### Thiết kế bảng trực quan & Xem trước SQL Migration
<p align="center">
  <img src="../images/schema-designer.webp" alt="Trình thiết kế bảng của Datanoa với chỉnh sửa cột/chỉ mục/khóa ngoại theo lô và xem trước SQL migration trực tiếp" width="100%" />
</p>

### Giao diện sáng — Chuyển bảng nhanh, Ghim cột & Tô màu có điều kiện
<p align="center">
  <img src="../images/studio-light-theme.webp" alt="Giao diện sáng Datanoa Studio với chuyển bảng nhanh, ghim cột và tô màu có điều kiện" width="100%" />
</p>

### Bảng điều khiển cạnh — Duyệt lược đồ, Lưới dữ liệu theo lô & Visual EXPLAIN
<p align="center">
  <img src="../images/side-panel-explorer.webp" alt="Bảng điều khiển cạnh Datanoa với trình duyệt lược đồ, chỉnh sửa lưới theo lô, tính tổng hợp trực tiếp và Visual EXPLAIN" width="100%" />
</p>

---

## Máy chủ MCP cục bộ (Tùy chọn)

Bật máy chủ MCP cục bộ tích hợp sẵn để các tác tử AI lập trình trên máy có thể kiểm tra lược đồ và chạy truy vấn trên cả 12 hệ CSDL tích hợp sẵn (`list_connections`, `list_databases`, `list_schemas`, `list_objects`, `describe_object`, `get_table_ddl`, `browse_table`, `count_rows`, `explain_query`, `read_sql`, `write_sql`, `read_nosql`, `write_nosql`).

1. Mở **Local MCP Settings** từ menu cài đặt ở Bảng điều khiển cạnh hoặc nút **`MCP`** trên thanh trạng thái của Studio, bật máy chủ và lưu lại.
2. Thiết lập quyền truy cập cho từng kết nối (**Blocked**, **Read-Only**, hoặc **Read & Write**) và tạo client token.
3. Thêm Datanoa vào cấu hình MCP client của bạn:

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

Mặc định, mọi thao tác ghi dữ liệu đều yêu cầu bạn phê duyệt trực tiếp trong Datanoa.

---

## Phím tắt

| Phím tắt | Chức năng |
|---|---|
| `Ctrl+Enter` / `Cmd+Enter` | Chạy câu lệnh SQL tại con trỏ hoặc vùng chọn (`Ctrl+Shift+Enter` chạy toàn bộ) |
| `Tab` | Chấp nhận gợi ý mờ từ AI hoặc thụt lề |
| `Alt+\` | Kích hoạt chỉnh sửa câu lệnh tại chỗ bằng AI |
| `Ctrl+Right` / `Ctrl+Alt+Right` | Chấp nhận từ tiếp theo / dòng tiếp theo của gợi ý AI |
| `Shift+Alt+F` | Định dạng SQL |
| `Ctrl+S` / `Cmd+S` | Áp dụng các chỉnh sửa dữ liệu theo lô hoặc migration lược đồ |
| `Ctrl+K` / `Ctrl+P` | Bảng lệnh / Chuyển bảng nhanh |
| `Ctrl+Click` (hoặc `↗`) | Nhảy đến hàng Khóa ngoại được tham chiếu |

---

## Bảo mật & Quyền riêng tư

- **Thông tin đăng nhập trong OS Keyring:** Mật khẩu CSDL, token, khóa SSH và khóa API AI được lưu trong OS Keyring của Orca — không bao giờ lưu dạng văn bản thuần trong tệp dự án.
- **Kết nối an toàn:** Hỗ trợ TLS/mTLS và đường hầm SSH nhảy nhiều chặng kèm xác minh host-key.
- **Chế độ Chỉ đọc (Read-Only):** Bảo vệ chống ghi nhầm trên giao diện và nhắc xác nhận trước các câu lệnh không phải `SELECT` hoặc có tác động thay đổi dữ liệu. Với cơ sở dữ liệu production, hãy luôn kết nối bằng tài khoản CSDL chỉ đọc.
- **AI tùy chọn bật & Không thu thập dữ liệu:** Các tính năng AI và máy chủ MCP cục bộ tắt theo mặc định, yêu cầu AI không bao giờ gửi dữ liệu hàng trong bảng, và Datanoa hoàn toàn không gửi dữ liệu đo từ xa (telemetry).

---

## Đóng góp & Giấy phép

- Báo lỗi hoặc đề xuất tính năng ngay trong ứng dụng (**Feedback**) hoặc trên [GitHub Issues](https://github.com/Thanhh2615/datanoa/issues/new/choose).
- Hướng dẫn phát triển: [CONTRIBUTING.md](../CONTRIBUTING.md) · Thông báo bên thứ ba: [THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
- Phát hành theo [Giấy phép MIT](../LICENSE). Copyright © 2026 Thanhh2615.
