<p align="center">
  <img src="../assets/icon.png" alt="Datanoa 로고" width="88" height="88" />
</p>

<h1 align="center">Datanoa Studio</h1>

<p align="center">
  <strong>Orca를 위해 만들어진 빠른 멀티 엔진 데이터베이스 클라이언트 & SQL 스튜디오.</strong>
</p>

<p align="center">
  <a href="https://orca.dev/plugins/thanhh2615.datanoa?catalog=community"><img src="https://img.shields.io/badge/Install%20in%20Orca-Directory-38bdf8?style=flat-square&labelColor=141414" alt="Orca에서 설치" /></a>
  <a href="https://orca.dev/plugins/thanhh2615/datanoa"><img src="https://img.shields.io/badge/Orca%20Directory-Listed-22c55e?style=flat-square&labelColor=141414" alt="Orca Directory 등록됨" /></a>
  <a href="https://orca.dev"><img src="https://img.shields.io/badge/Orca-%3E%3D1.4.248-000000?style=flat-square&logoColor=white&labelColor=141414&color=38bdf8" alt="Orca >=1.4.248" /></a>
  <a href="#supported-databases"><img src="https://img.shields.io/badge/Databases-12%20Built--In%20%2B%207%20BYOD-4ade80?style=flat-square&labelColor=141414" alt="12개 내장 엔진 + 7개 BYOD 데이터베이스 엔진" /></a>
  <a href="../LICENSE"><img src="https://img.shields.io/badge/License-MIT-e6e6e6?style=flat-square&labelColor=141414" alt="MIT 라이선스" /></a>
  <a href="https://github.com/Thanhh2615/datanoa/issues/new/choose"><img src="https://img.shields.io/badge/Feedback-Issues-fbbf24?style=flat-square&labelColor=141414" alt="버그 제보 / 기능 요청" /></a>
</p>

<p align="center">

🌐 [English](../README.md) · [Tiếng Việt](README.vi.md) · [中文](README.zh.md) · [日本語](README.ja.md) · **한국어** · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Português](README.pt.md)

</p>

<p align="center">
  <img src="../images/cover.webp" alt="Datanoa Studio — Orca용 데이터베이스 클라이언트 & SQL 스튜디오" width="100%" />
</p>

---

## 주요 기능

- **19개 데이터베이스 엔진 & 자동 감지:** 바로 사용할 수 있는 12개 내장 엔진과 7개 로컬 BYOD 드라이버 슬롯, 드래그 앤 드롭 정렬을 지원하는 연결 폴더, `.env`·Docker Compose·로컬 SQLite 파일을 한 번에 불러오는 원클릭 **Auto-Detect**를 제공합니다.
- **전체 화면 스튜디오 & 도킹 사이드 패널:** 최대 20개의 영구 SQL 탭, 스키마 인식 자동 완성, 실시간 SQL 진단, SQL 포매터(`Shift+Alt+F`), 바인드 파라미터(`?`, `:name`, `@name`, `{{name}}`, `$1`), **Saved Queries** 라이브러리, **수동 트랜잭션**(Commit / Rollback / Auto-Commit 전환), 선택형 **Vim 모드** 및 사용자 지정 단축키를 지원합니다.
- **강력한 데이터 그리드 & 테이블 인스펙터:** 대용량 테이블을 위한 부드러운 가상 스크롤, SQL 미리보기가 포함된 **스테이징 인라인 편집**, **JSON & 값 인스펙터**, **전치 행 보기**, **실시간 열 집계**(sum, avg, min, max, count), 열 고정, 셀 줄바꿈, **조건부 강조 표시**, **외래 키 점프(`Ctrl+Click`)**, 가져오기/내보내기(`CSV`, `TSV`, `JSON`, `NDJSON`, `SQL`, `Markdown`)를 제공합니다.
- **비주얼 테이블 디자이너, ER 다이어그램 & Visual EXPLAIN:** 컬럼, 인덱스, 외래 키를 편집하면서 마이그레이션 SQL을 실시간으로 미리 보고, 검색·레이아웃 저장·`SVG`/`PNG`/`Mermaid`/`DOT` 내보내기를 지원하는 인터랙티브 **ER 다이어그램**과 병목 배지 및 누락 인덱스 힌트가 표시되는 **Visual EXPLAIN 트리**를 탐색할 수 있습니다.
- **옵트인 AI SQL 어시스턴트:** 기본값은 꺼짐입니다. OpenAI, Anthropic, Ollama 또는 Mistral에 연결(자동 완성과 분석용 모델 분리 설정 가능)하여 **인라인 고스트 자동 완성(`Tab`)**, **인라인 쿼리 편집(`Alt+\`)**, **`Fix with AI`**, **AI 실행 계획 분석**을 사용할 수 있습니다.
- **옵트인 로컬 MCP 서버(13개 도구 × 12개 엔진):** 기본값은 꺼짐입니다. 연결별 접근 정책(**Blocked**, **Read-Only**, **Read & Write**)과 대화형 쓰기 승인 아래 로컬 AI 코딩 에이전트가 스키마를 탐색하고 쿼리를 실행할 수 있습니다.
- **일상 워크플로우에 맞춘 설계:** **라이트 & 다크 테마**, 실시간 **Plugin Logs** 뷰어, **9개 UI 언어**(영어, 베트남어, 중국어, 일본어, 한국어, 스페인어, 프랑스어, 독일어, 포르투갈어 + 자동), 멀티홉 SSH 점프 터널, TLS/mTLS, OS 키링 자격 증명 저장을 지원합니다.

---

<a id="supported-databases"></a>
## 지원 데이터베이스

**내장 엔진 (12):** SQLite · PostgreSQL · MySQL · MariaDB · CockroachDB · ClickHouse · Redis · LibSQL / Turso · Cloudflare D1 · SQL Server (MSSQL) · Oracle Database · MongoDB

**로컬 BYOD 드라이버 (7):** DuckDB · Snowflake · Google BigQuery · Apache Cassandra · Elasticsearch · Neo4j · Custom Adapter

> BYOD 엔진을 사용하려면 **New Connection** 또는 **Driver Manager**를 열어 해당 Node.js 패키지를 로컬에 설치하고 드라이버 폴더를 신뢰하세요.

---

## 설치 및 빠른 시작

- **Orca Directory:** **[Orca에서 Datanoa Studio 설치 →](https://orca.dev/plugins/thanhh2615.datanoa?catalog=community)** 또는 **Settings → Plugins → Community Plugins**에서 **`Datanoa Studio`**를 검색하세요.
- **Orca CLI:**
  ```
  orca plugin install https://github.com/Thanhh2615/datanoa#v1.4.0
  ```

1. **Datanoa Studio**를 열거나(`+` → **Datanoa Studio**, 또는 아무 `.sql` / `.datanoa` 파일 열기) 오른쪽 사이드바에서 **Datanoa** 사이드 패널을 켜세요.
2. **`+ Connect`**를 클릭해 데이터베이스 URI를 붙여넣거나 **Auto-Detect**를 클릭해 `.env`, Docker Compose 또는 로컬 `.db` / `.sqlite` 파일에서 연결을 가져오세요.

---

## 스크린샷

### 분할 보기 — SQL 콘솔, 인라인 AI 고스트 자동 완성, 트랜잭션 & JSON 인스펙터
<p align="center">
  <img src="../images/studio-split-view.webp" alt="SQL 콘솔, 인라인 AI 자동 완성, 수동 트랜잭션, 데이터 그리드, JSON 값 인스펙터를 갖춘 Datanoa Studio 분할 보기" width="100%" />
</p>

### 인터랙티브 ER 다이어그램 — PK/FK/UK 배지, Crow's Foot 관계선 & 내보내기
<p align="center">
  <img src="../images/er-diagram.webp" alt="Crow's Foot 관계선과 SVG/PNG/Mermaid/DOT 내보내기를 지원하는 Datanoa 인터랙티브 ER 다이어그램" width="100%" />
</p>

### Visual EXPLAIN 트리 & AI 실행 계획 분석
<p align="center">
  <img src="../images/visual-explain.webp" alt="병목 배지, 누락 인덱스 힌트, AI 실행 계획 분석을 제공하는 Datanoa Visual EXPLAIN 트리" width="100%" />
</p>

### 연결 관리자 — 19개 엔진, 폴더 & 자동 감지
<p align="center">
  <img src="../images/studio-connection-modal.webp" alt="12개 내장 엔진, 7개 BYOD 드라이버, 폴더 관리 및 워크스페이스 자동 감지를 지원하는 Datanoa 연결 관리자" width="100%" />
</p>

### 비주얼 테이블 디자이너 & 마이그레이션 SQL 미리보기
<p align="center">
  <img src="../images/schema-designer.webp" alt="스테이징 컬럼/인덱스/외래 키 편집과 실시간 마이그레이션 SQL 미리보기를 제공하는 Datanoa 테이블 디자이너" width="100%" />
</p>

### 라이트 테마 — 빠른 테이블 전환, 고정 열 & 조건부 강조 표시
<p align="center">
  <img src="../images/studio-light-theme.webp" alt="빠른 테이블 전환, 고정 열, 조건부 강조 표시를 갖춘 Datanoa Studio 라이트 테마" width="100%" />
</p>

### 도킹 사이드 패널 — 스키마 탐색기, 스테이징 그리드 & Visual EXPLAIN
<p align="center">
  <img src="../images/side-panel-explorer.webp" alt="스키마 탐색기, 스테이징 그리드 편집, 실시간 집계, Visual EXPLAIN을 갖춘 Datanoa 도킹 사이드 패널" width="100%" />
</p>

---

## 로컬 MCP 서버 (선택 사항)

내장 로컬 MCP 서버를 활성화하면 로컬 AI 코딩 에이전트가 12개 내장 엔진 전체에서 스키마를 조회하고 쿼리를 실행할 수 있습니다(`list_connections`, `list_databases`, `list_schemas`, `list_objects`, `describe_object`, `get_table_ddl`, `browse_table`, `count_rows`, `explain_query`, `read_sql`, `write_sql`, `read_nosql`, `write_nosql`).

1. 사이드 패널 설정 메뉴 또는 Studio 상태 표시줄의 **`MCP`** 버튼에서 **Local MCP Settings**를 열고 서버를 활성화한 뒤 저장하세요.
2. 연결별 접근 권한(**Blocked**, **Read-Only** 또는 **Read & Write**)을 설정하고 클라이언트 토큰을 생성하세요.
3. MCP 클라이언트 설정에 Datanoa를 추가하세요:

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

기본적으로 모든 쓰기 작업은 Datanoa 내에서 사용자의 대화형 승인이 필요합니다.

---

## 키보드 단축키

| 단축키 | 동작 |
|---|---|
| `Ctrl+Enter` / `Cmd+Enter` | 커서 위치 또는 선택 영역의 SQL 실행(`Ctrl+Shift+Enter`로 전체 실행) |
| `Tab` | AI 고스트 자동 완성 수락 또는 들여쓰기 |
| `Alt+\` | AI 인라인 쿼리 편집 실행 |
| `Ctrl+Right` / `Ctrl+Alt+Right` | AI 자동 완성 다음 단어 / 다음 줄 수락 |
| `Shift+Alt+F` | SQL 포매팅 |
| `Ctrl+S` / `Cmd+S` | 스테이징된 데이터 편집 또는 스키마 마이그레이션 적용 |
| `Ctrl+K` / `Ctrl+P` | 명령 팔레트 / 빠른 테이블 전환 |
| `Ctrl+Click` (또는 `↗`) | 참조된 외래 키 행으로 이동 |

---

## 보안 및 개인정보 보호

- **OS 키링에 자격 증명 저장:** 데이터베이스 비밀번호, 토큰, SSH 비밀키, AI API 키는 Orca의 OS 키링에 보관되며 프로젝트 파일에 평문으로 저장되지 않습니다.
- **안전한 연결:** TLS/mTLS와 호스트 키 검증이 포함된 멀티홉 SSH 점프 터널을 지원합니다.
- **읽기 전용 모드:** UI에서 실수로 데이터가 변경되는 것을 방지하며 `SELECT`가 아니거나 부작용이 있는 구문 실행 전에 확인을 요청합니다. 프로덕션 데이터베이스에는 항상 읽기 전용 데이터베이스 계정으로 연결하세요.
- **옵트인 AI & 텔레메트리 없음:** AI 기능과 로컬 MCP 서버는 기본적으로 비활성화되어 있으며, AI 요청에 테이블 행 데이터가 전송되지 않고 Datanoa는 어떠한 텔레메트리도 수집하지 않습니다.

---

## 기여 및 라이선스

- 버그 제보나 기능 요청은 앱 내(**Feedback**) 또는 [GitHub Issues](https://github.com/Thanhh2615/datanoa/issues/new/choose)에서 남겨주세요.
- 개발 가이드: [CONTRIBUTING.md](../CONTRIBUTING.md) · 서드파티 고지: [THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
- [MIT 라이선스](../LICENSE)에 따라 배포됩니다. Copyright © 2026 Thanhh2615.
