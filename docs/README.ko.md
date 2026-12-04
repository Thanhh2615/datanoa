<p align="center">
  <img src="../assets/icon.png" alt="Datanoa 로고" width="88" height="88" />
</p>

<h1 align="center">Datanoa Studio — Orca용 데이터베이스 클라이언트 &amp; SQL Studio</h1>

<p align="center">
  <strong>12개 기본 내장 엔진(SQLite, PostgreSQL, MySQL, MariaDB, CockroachDB, ClickHouse, Redis, LibSQL/Turso, Cloudflare D1, MSSQL, Oracle, MongoDB) + 7개 BYOD 드라이버를 Orca 안에서 바로 연결하고, 쿼리하고, 시각화하고, 편집하세요.</strong>
</p>

<p align="center">
  <a href="https://orca.dev/plugins/thanhh2615.datanoa?catalog=community"><img src="https://img.shields.io/badge/Install%20in%20Orca-Directory-38bdf8?style=flat-square&labelColor=141414" alt="Orca에 설치" /></a>
  <a href="https://orca.dev/plugins/thanhh2615/datanoa"><img src="https://img.shields.io/badge/Orca%20Directory-Listed-22c55e?style=flat-square&labelColor=141414" alt="Orca Directory 등록됨" /></a>
  <a href="https://orca.dev"><img src="https://img.shields.io/badge/Orca-%3E%3D1.4.248-000000?style=flat-square&logoColor=white&labelColor=141414&color=38bdf8" alt="Orca >=1.4.248" /></a>
  <a href="#supported-databases"><img src="https://img.shields.io/badge/Databases-12%20Built--In%20%2B%207%20BYOD-4ade80?style=flat-square&labelColor=141414" alt="12개 내장 + 7개 BYOD 데이터베이스 엔진" /></a>
  <a href="../LICENSE"><img src="https://img.shields.io/badge/License-MIT-e6e6e6?style=flat-square&labelColor=141414" alt="MIT 라이선스" /></a>
  <a href="https://github.com/Thanhh2615/datanoa/issues/new/choose"><img src="https://img.shields.io/badge/Feedback-Report%20Bug%20%2F%20Request%20Feature-fbbf24?style=flat-square&labelColor=141414" alt="버그 신고 / 기능 요청" /></a>
</p>

<p align="center">

🌐 **언어:** [English](../README.md) · [Tiếng Việt](README.vi.md) · [中文](README.zh.md) · [日本語](README.ja.md) · **한국어** · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Português](README.pt.md)

</p>

<p align="center">
  <img src="../images/cover.webp" alt="Datanoa Studio — Orca용 데이터베이스 클라이언트 및 SQL Studio" width="100%" />
</p>

---

## 주요 기능 (v1.4.0)

- **19개 데이터베이스 엔진(12개 기본 내장 + 7개 BYOD):** SQLite, PostgreSQL, MySQL, MariaDB, CockroachDB, ClickHouse, Redis, LibSQL/Turso, Cloudflare D1, SQL Server (MSSQL), Oracle, MongoDB를 외부 바이너리 설치 없이 바로 사용할 수 있으며, 7개의 로컬 BYOD 드라이버 슬롯(DuckDB, Snowflake, BigQuery, Cassandra, Elasticsearch, Neo4j, Custom Adapter)을 추가로 제공합니다.
- **선택형 로컬 MCP 서버(13개 도구 × 12개 엔진):** 기본값은 비활성화입니다. 루프백 전용(`127.0.0.1`) Streamable HTTP MCP 서버로 동작하며, OS 수준의 피어 사용자 검증, 클라이언트별 SHA-256 해시 스코프 Bearer 토큰, 연결별 `차단됨`(`Blocked`) / `읽기 전용`(`Read-Only`) / `읽기 및 쓰기`(`Read & Write`) 정책, 페일 클로즈(fail-closed) 방식의 대화형 쓰기 승인 모달(`autoApproveWrites` 기본 비활성화 — 클라이언트 권한 부여나 프로필 읽기 전용 모드를 절대 우회하지 않음), 그리고 패시브 Orca **`MCP`(`local-mcp`)** 상태 표시줄 인디케이터를 제공합니다.
- **9개 언어 UI 현지화(`Auto` + 9개 로케일):** 전체 화면 Studio와 도킹 사이드 패널 전반에 걸친 완전한 다국어 지원(`English`, `Tiếng Việt`, `中文`, `日本語`, `한국어`, `Español`, `Français`, `Deutsch`, `Português` 및 Orca UI를 따르는 `Auto`). 컴파일된 CSP 안전 런타임 번들로 구동되며 **Studio 상태 표시줄**, **사이드 패널 `도구 및 설정` 메뉴**(설정 아이콘), 또는 **명령 팔레트(`Ctrl+K`)**에서 새로고침 없이 즉시 전환할 수 있습니다.
- **프로덕션 읽기 전용 심층 방어 & 제로 로우(Zero-Row) 개인정보 보호:** 시작 옵션과 URI 간에 충돌하는 읽기 전용 재정의는 페일 클로즈로 즉시 거부되며, `SELECT` 이외의 문이나 부작용 가능성이 있는 SQL 함수는 명시적인 확인 프롬프트를 표시합니다(클라이언트 측 읽기 전용 모드는 심층 방어 수단이며, 프로덕션 안전을 위해서는 반드시 읽기 전용 권한이 부여된 데이터베이스 계정이 필요합니다). 테이블 행 데이터, 쿼리 결과 및 EXPLAIN 페이로드는 **`localStorage`에 절대 영구 저장되지 않으며**(이전 버전의 캐시 행은 자동으로 삭제되고, 메모리 내 세션 캐시는 화면 닫기·연결 해제·프로필 삭제 시 즉시 초기화됨), 오류·URI·SQL·Redis 자격 증명에 대한 재귀적 마스킹을 적용합니다.
- **시각적 데이터베이스 아키텍처 & 쿼리 분석:** 대화형 **ER 다이어그램**(FK 그래프, 실시간 검색, 연결 테이블 접기, 배치 좌표 저장, `.mmd`/`.gv`/`.svg`/`.png` 내보내기)과 오프라인 우선 SVG **시각적 EXPLAIN 트리**(MSSQL `SHOWPLAN`을 포함한 다중 엔진 지원, 병목 배지, `SVG 복사`, `원본 계획`, **AI로 분석**)를 제공합니다.
- **SQL 콘솔, 수동 트랜잭션, 저장된 쿼리 & 플러그인 로그:** **전체 화면 Studio**(`.datanoa`/`.sql`)와 **도킹 사이드 패널**에서 최대 20개의 영구 저장 CodeMirror 6 탭, 스키마 인식 자동 완성, 선택형 **Vim 키맵**(`NORMAL`/`INSERT`/`VISUAL`), 사용자 지정 단축키, 바인드 매개변수(`?`, `{{name}}`, `${name}`, `:name`, `@name`, `$1`), 실시간 진단, 포매터(`Shift+Alt+F`), Studio와 사이드 패널 모두에서 이용 가능한 **저장된 쿼리** 라이브러리 및 **수동 트랜잭션**(자동 커밋 토글 및 언로드 시 롤백 보호 포함), 파괴적 SQL 확인 프롬프트, 실시간 스트리밍 마스킹 **플러그인 로그** 뷰어를 지원합니다.
- **선택형 듀얼 역할 AI SQL 어시스턴트:** 기본값은 비활성화(`aiEnabled: false`, `aiExplainEnabled: false`)입니다. OpenAI 호환, Anthropic 호환, Ollama 및 Mistral Codestral FIM(`7`개 프리셋)을 지원하며, 역할별 공유/분리 모델 및 OS 키링 저장 API 키, **인라인 고스트 자동 완성**(`Tab`), 워커 AST 문법 검사가 결합된 **Mini-NEP** 다중 헝크 인라인 문 편집(`Alt+\`), **`AI로 수정`**, **AI로 EXPLAIN 분석**(9개 언어 + 자동), 자격 증명 마스킹, 그리고 페일 클로즈 `prod` `aiPolicy`를 제공합니다.
- **스트리밍 가상화 데이터 그리드, 스키마 도구 & 보안:** 제한된 청크 단위 페이지 스트리밍 가상 스크롤, **열 관리자**(필터링, 표시/숨김, 드래그/`Alt+Arrow` 순서 변경, 뷰포트 너비의 최대 2/3까지 열 고정, **셀 줄 바꿈** + 최대 줄 수, **조건부 강조**), 행/열 전치 보기, 스테이징 인라인 편집 + `DML 미리보기`, 실시간 집계, 외래 키 점프(`Ctrl+Click`/`↗`), 무손실 `BIGINT` JSON/값 인스펙터, `CSV`/`TSV`/`JSON`/`NDJSON` 가져오기(+ 스트리밍 PostgreSQL `COPY`), `CSV`/`TSV`/`JSON`/`NDJSON`/`SQL`/`Markdown` 내보내기, 연결/폴더 드래그 재정렬, 마이그레이션 SQL 미리보기가 포함된 **Table Designer**, 멀티홉 **SSH 점프 터널**(내장 `ssh2` 기반 0–4홉 + `~/.ssh/known_hosts` 신뢰 모달), 페일 클로즈 **TLS/mTLS**(MSSQL `strict` TDS 8.0 포함), **워크스페이스 자동 감지**(`.env`, 10개 엔진 대상 Docker Compose, 로컬 `.db`/`.sqlite`)를 지원합니다.

---

<a id="supported-databases"></a>
## 지원 데이터베이스

### 기본 내장 엔진 (12)

| 엔진 | 기본 포트 | 전송 및 보안 | 주요 기능 |
|---|---|---|---|
| **SQLite** | 로컬 / `:memory:` | 로컬 `.db` / `.sqlite` / `.sqlite3` 자동 감지 | 트랜잭션, 테이블 재구성 마이그레이션(`GENERATED`, `CHECK`, `STRICT`, `WITHOUT ROWID`) |
| **PostgreSQL** | `5432` | Auto-SSL, 페일 클로즈 TLS/mTLS, SSH 터널 | 다중 스키마 브라우저, 쿼리 취소, `EXPLAIN`, 세이브포인트 TX, `COPY` 스트리밍 가져오기 |
| **MySQL** | `3306` | Auto-SSL, 페일 클로즈 TLS/mTLS, SSH 터널 | 커넥션 풀, 쿼리 취소, `EXPLAIN`, 트랜잭션 |
| **MariaDB** | `3306` | Auto-SSL, 페일 클로즈 TLS/mTLS, SSH 터널 | 카탈로그 인트로스펙션, `EXPLAIN`, 트랜잭션, Table Designer |
| **CockroachDB** | `26257` | 기본 TLS, 사용자 지정 TLS/mTLS, SSH 터널 | 클러스터 URI 지원, 분산 트랜잭션, `EXPLAIN` |
| **ClickHouse** | `8123` / `8443` | HTTP(S), Auto-HTTPS, TLS/mTLS, SSH 터널 | 스트리밍 쿼리, 검증된 뮤테이션, 청크 삽입, `EXPLAIN` |
| **Redis** | `6379` | TCP / TLS(`rediss://`), TLS/mTLS, SSH 터널 | `SCAN` 키스페이스 브라우저(`db0`–`db15`), 타입 인스펙터, 명령 실행기 |
| **LibSQL / Turso** | `443` | HTTPS / `libsql://`(키링 토큰) | 배치 파이프라인 쓰기, SQLite 호환 스키마 및 `EXPLAIN` |
| **Cloudflare D1** | `443` | HTTPS API(`d1://`, 키링 토큰) | 배치 REST 커밋, 무손실 `BIGINT` 파싱, 스키마 및 `EXPLAIN` |
| **SQL Server (MSSQL)** | `1433` | TLS/mTLS + TDS 8.0 `strict`, SSH 터널 | `mssql`/`tedious` 내장, `GO` 배치, 풀링 TX, `SET SHOWPLAN_XML` / `SHOWPLAN_ALL` |
| **Oracle Database** | `1521` | Thin TCP/TCPS, Easy Connect 및 TNS, SSH 터널 | `oracledb` 내장, PL/SQL 및 `/` 스크립트, `EXPLAIN PLAN` |
| **MongoDB** | `27017` | `mongodb://` 및 `mongodb+srv://`, TLS/mTLS, SSH | `mongodb` 내장, MQL 콘솔, 트랜잭션, BSON 그리드, `explain()` |

### 로컬 BYOD 엔진(7개 드라이버 슬롯)

로컬에 설치된 Node.js 어댑터로 Datanoa를 확장할 수 있으며 자동 네트워크 다운로드는 전혀 수행하지 않습니다.

| 슬롯 | 기본 포트 | 스타터 패키지 |
|---|---|---|
| **DuckDB** (`duckdb`) | 로컬 파일 | `@duckdb/node-api` |
| **Snowflake** (`snowflake`) | `443` | `snowflake-sdk` |
| **Google BigQuery** (`bigquery`) | `443` | `@google-cloud/bigquery` |
| **Apache Cassandra** (`cassandra`) | `9042` | `cassandra-driver` |
| **Elasticsearch** (`elasticsearch`) | `9200` | `@elastic/elasticsearch` |
| **Neo4j** (`neo4j`) | `7687` | `neo4j-driver` |
| **Custom Adapter** (`custom`) | `5432` | 사용자 지정 `IDatabaseDriver` 모듈 |

> **설정 및 신뢰:** **새 데이터베이스 연결** 또는 **드라이버 관리자** 열기 -> **폴더 생성 및 명령 복사**(`npm install --ignore-scripts`) -> SHA-256 확인 -> **신뢰 및 검증**. SHA-256은 엔트리 파일의 바이트를 검증하며, 신뢰 승인 후에는 해당 폴더 내의 상대 경로 import와 `node_modules`가 Node를 통해 로드됩니다.

---

## 설치 및 빠른 시작

- **Orca Directory:** **[Orca에서 Datanoa Studio 열기 및 설치 →](https://orca.dev/plugins/thanhh2615.datanoa?catalog=community)**([디렉터리 페이지](https://orca.dev/plugins/thanhh2615/datanoa)) 또는 **Settings → Plugins → Community Plugins**에서 **`Datanoa Studio`** 검색.
- **Orca CLI:**
  ```bash
  orca plugin install https://github.com/Thanhh2615/datanoa#v1.4.0
  ```
- **로컬 개발:** `git clone https://github.com/Thanhh2615/datanoa.git && cd datanoa && npm install && npm run verify && orca plugin dev load .`

1. **전체 화면 Studio**(`+` -> **Datanoa Studio**, 또는 아무 `.sql` / `.datanoa` 파일 열기)나 **사이드 패널**(오른쪽 사이드바 **Datanoa** 아이콘)을 엽니다.
2. **`+ 연결`**을 클릭해 URI(`postgres://`, `mysql://`, `mssql://`, `oracle://`, `mongodb://`, `redis://`, `libsql://`, `d1://`, `clickhouse://`, `sqlite://`, `duckdb://`, `snowflake://`, `bigquery://`, `cassandra://`, `elasticsearch://`, `neo4j://`, 또는 `jdbc:*`)를 붙여넣거나 **`자동 감지 (.env, Docker, .db)`**를 실행하세요.

---

## 스크린샷

### 분할 보기 — SQL 콘솔, 인라인 AI 고스트 자동 완성, 트랜잭션 & JSON 인스펙터
<p align="center">
  <img src="../images/studio-split-view.webp" alt="5개의 보기 탭, 인라인 AI 고스트 자동 완성, 수동 TX 도구 모음, 데이터 그리드 및 JSON 값 인스펙터가 포함된 Datanoa Studio 분할 보기" width="100%" />
</p>

### 대화형 ER 다이어그램 — PK/FK/UK 배지, Crow's Foot 관계선 & 스키마 내보내기
<p align="center">
  <img src="../images/er-diagram.webp" alt="PostgreSQL 스키마 그래프, Crow's Foot 마커 및 Mermaid/DOT/SVG/PNG 내보내기를 보여 주는 Datanoa 대화형 ER 다이어그램" width="100%" />
</p>

### 시각적 EXPLAIN 트리 & AI 실행 계획 분석
<p align="center">
  <img src="../images/visual-explain.webp" alt="누락된 인덱스 DDL 힌트 및 AI 실행 계획 분석과 함께 Seq Scan 병목을 강조 표시하는 Datanoa 시각적 EXPLAIN 트리" width="100%" />
</p>

### 연결 관리자 — 12개 내장 + 7개 BYOD 엔진 & 자동 감지
<p align="center">
  <img src="../images/studio-connection-modal.webp" alt="12개 기본 내장 엔진, 7개 로컬 BYOD 드라이버, 검증된 TLS/SSH 설정, 폴더 및 워크스페이스 자동 감지를 갖춘 Datanoa 연결 관리자" width="100%" />
</p>

### 시각적 테이블 디자이너 & 마이그레이션 SQL 미리보기
<p align="center">
  <img src="../images/schema-designer.webp" alt="스테이징된 열 편집, 데이터 형식, 외래 키, 인덱스 및 실시간 SQL 마이그레이션 미리보기를 보여 주는 Datanoa Schema Inspector 테이블 디자이너" width="100%" />
</p>

### 라이트 테마 — 빠른 테이블 전환기, 고정 열 & 조건부 강조
<p align="center">
  <img src="../images/studio-light-theme.webp" alt="간결한 테이블 전환 바, 고정 열 및 3단계 조건부 강조를 적용한 라이트 테마의 Datanoa Studio" width="100%" />
</p>

### 도킹 사이드 패널 — 다중 엔진 탐색기, 스테이징 그리드 & 시각적 EXPLAIN
<p align="center">
  <img src="../images/side-panel-explorer.webp" alt="다중 엔진 스키마 탐색기, 실시간 집계가 포함된 스테이징 데이터 그리드 편집 및 SQL 시각적 EXPLAIN 트리를 갖춘 Datanoa 사이드 패널" width="100%" />
</p>

---

## 키보드 단축키

| 단축키 / 제스처 | 동작 | 범위 |
|---|---|---|
| `Ctrl+Enter` / `Cmd+Enter` | 커서 위치 또는 선택한 SQL 문 실행(`Ctrl+Shift+Enter`로 전체 실행) | SQL 콘솔 및 사이드 패널 |
| `Tab` | AI 고스트 자동 완성 / 문 diff 수락, SQL 뒤에서 AI 트리거 또는 들여쓰기 | SQL 콘솔 및 사이드 패널 |
| `Alt+\` | AI 문 편집 트리거(Mini-NEP 오타/문법 수정 및 완성) | SQL 콘솔 및 사이드 패널 |
| `Ctrl+Right` / `Ctrl+Alt+Right` | AI 고스트 자동 완성의 다음 단어 / 다음 줄 수락 | SQL 콘솔 및 사이드 패널 |
| `Ctrl+F` / `Ctrl+H` | SQL 편집기에서 찾기 / 찾기 및 바꾸기(`Shift+Alt+F`로 SQL 서식 정리) | Studio 및 사이드 패널 |
| `Ctrl+S` / `Cmd+S` | 스테이징된 데이터 편집 또는 스키마 마이그레이션 제출 | 데이터 그리드 및 Table Designer |
| `Ctrl+K`(Studio에서는 `Ctrl+P`) / `Ctrl+/` | 명령 팔레트(`Ctrl+P`: Studio 빠른 전환기) / 키보드 단축키 | Studio 및 사이드 패널 |
| `Enter` / `F2` / `Delete` | 셀 인라인 편집 / 선택한 NULL 허용 셀을 `NULL`로 설정 | 데이터 그리드 및 사이드 패널 |
| `Ctrl+Click`(또는 `↗`) | 참조된 외래 키 행으로 이동(`Escape`로 닫기 또는 취소) | 데이터 그리드 및 사이드 패널 |

---

## 보안, 개인정보 보호 및 권한

Datanoa는 엄격한 최소 권한 스토리지와 제로 텔레메트리 원칙을 따르는 Orca `trusted-worker` 플러그인으로 실행됩니다.

| 권한 | 목적 |
|---|---|
| `storage:own` | 연결 프로필, 저장된 쿼리, 쿼리 기록, 그리드 표시 상태, ER 레이아웃 좌표, BYOD 신뢰 기록 및 세션 상태 저장. |
| `secrets:own` | 비밀번호, 토큰, TLS 암호문, 각 홉의 SSH 비밀 정보 및 호스트 고정 AI API 키를 Orca OS 키링에 보관. |
| `workspace:read` | 사용자 요청 시 `.env`, `docker-compose*.yml`/`compose*.yml` 및 로컬 SQLite `.db` 파일 스캔. |
| `workspace:write` | `.datanoa/` 세션, 사용자 요청 내보내기(데이터, DDL, ER `.mmd`/`.gv`/`.svg`/`.png`) 및 BYOD 드라이버 스캐폴드 작성. |
| `settings:own` | `uiLanguage`(`auto` + 9개 로케일), `maxRows`(`1–50000`), `queryTimeoutSeconds`(`1–110`), AI 설정(기본값 `aiEnabled: false`, `aiExplainEnabled: false`) 및 키맵 읽기. |

### 데이터 흐름 및 안전장치

- **AI 개인정보 보호 및 정책:** 두 AI 역할 모두 **기본적으로 비활성화**되어 있습니다(`aiEnabled: false`, `aiExplainEnabled: false`). 인라인 자동 완성과 `EXPLAIN`/`AI로 수정`은 크기 제한이 적용된 SQL/실행 계획 컨텍스트와 관련 스키마 식별자만 전송하며, 원본 테이블 행 데이터는 절대 전송하지 않습니다. API 키는 OS 키링에 호스트별로 고정되며(`3xx` 리디렉션, 클라우드 메타데이터 IP 및 비루프백 `http://` 차단), 비밀 스캐너는 활성 자격 증명에 대해 페일 클로즈로 동작합니다. `aiPolicy`는 `prod`/`production` 연결을 기본적으로 `전송 전 확인`(`허용` / `전송 전 확인` / `허용 안 함`)으로 설정하며, 로컬 루프백 엔드포인트는 백그라운드 편집을 원격 클라우드 엔드포인트로 자동 라우팅하지 않습니다.
- **전송, 읽기 전용 모드 및 실행 보호:** 멀티홉 SSH 점프 터널은 순수 JS 기반 `ssh2`를 통해 프로세스 내에서 실행되며 `~/.ssh/known_hosts` 검증과 `@revoked` 차단을 수행합니다(`ssh` 하위 프로세스를 실행하거나 `~/.ssh/config`를 실행하지 않음). TLS는 페일 클로즈(`verify-full` / MSSQL `strict` TDS 8.0)로 동작하며 자격 증명 없는 프로빙을 사용하고 심각한 인증서 오류에 대한 우회 동작을 제공하지 않습니다. **읽기 전용 모드**는 클라이언트 측 심층 방어입니다. 쿼리 및 드라이버 허용 목록을 적용하고, 저장/테스트/연결 시 충돌하는 시작 또는 URI 쓰기 옵션을 페일 클로즈로 거부하며, `SELECT` 이외의 문이나 부작용 가능성이 있는 SQL 함수에 대해 명시적인 확인 프롬프트를 띄웁니다 — **프로덕션 안전을 위해서는 항상 읽기 전용 권한을 가진 데이터베이스 계정이 필요합니다**. 파괴적인 쿼리는 확인 프롬프트를 표시합니다. 실시간 테이블 행, SQL 쿼리 결과 및 EXPLAIN 페이로드는 **`localStorage`에 절대 영구 저장되지 않으며**(기존 캐시 행은 로드 시 자동 삭제되고, 메모리 내 세션 캐시는 보기 닫기·연결 해제·프로필 삭제 시 초기화됨), 진단 정보·기록·로그에는 오류, URI, SQL 및 Redis 자격 증명의 재귀적 마스킹이 자동으로 적용됩니다.
- **플러그인 로그 및 진단:** **사이드 패널 → `도구 및 설정` 메뉴(설정 아이콘) → 플러그인 로그** 또는 **전체 화면 Studio** 상태 표시줄 / 명령 팔레트(`Ctrl+K`)에서 마스킹된 워커 및 드라이버 로그를 실시간 스트리밍으로 확인할 수 있으며, 수준 필터, 읽지 않은 오류/경고 배지, 지우기 및 복사 작업을 지원합니다.
- **로컬 파일 및 자동 감지:** 사용자가 **자동 감지**를 명시적으로 실행할 때만 Docker Compose 감지가 워크스페이스의 Compose/dotenv 파일을 읽고, Docker CLI가 설치된 경우 선택적으로 읽기 전용 `docker ps` / `docker inspect`(셸 미사용)를 호출합니다. 비밀 정보가 없는 UI 상태 백업(`~/.datanoa/workspace-backup.json`, `0o600`, 비밀번호/토큰 없음)과 사용자가 생성한 BYOD 드라이버 스캐폴드(`~/.datanoa/drivers/`)는 심볼릭 링크에 안전한 원자적 쓰기를 사용합니다.

---

## 로컬 MCP 서버(선택형)

Datanoa에는 로컬 AI 코딩 에이전트가 스키마를 검사하고 정책으로 제어되는 제한된 쿼리를 실행할 수 있도록 선택형 로컬 **Model Context Protocol (MCP)** 서버(**기본 비활성화**)가 포함되어 있습니다. 워커는 편집기 트랜잭션을 공유하지 않고 별도의 데이터베이스 세션을 엽니다. 필요한 경우 Orca OS 키링에 구성된 자격 증명을 사용하며, MCP 클라이언트에는 해당 자격 증명이 전달되지 않습니다.

### 활성화 및 보안 모델

1. **Datanoa 사이드 패널 → `도구 및 설정` 메뉴(설정 아이콘) → 로컬 MCP 설정** 또는 **전체 화면 Studio** 오른쪽 하단 상태 표시줄의 **`MCP`** 버튼 / 명령 팔레트(`Ctrl+K`)에서 **로컬 MCP 서버** 설정을 엽니다. 서버가 활성화되어 수신 대기 상태가 되면 패시브 Orca **`MCP`(`local-mcp`)** 상태 표시줄 인디케이터가 자동으로 표시됩니다.
2. **로컬 MCP 서버 사용**을 체크하고 루프백 포트(기본값 `38337`, 범위 `1024–65535`)를 선택한 뒤 **저장**을 클릭합니다. 엔드포인트는 `http://127.0.0.1:<port>/mcp`이며 MCP Streamable HTTP `2025-11-25` 및 `2025-06-18`용 JSON `POST`를 수신합니다. 인증된 `GET` 요청은 `405`를 반환합니다.
3. 각 연결의 정책을 **차단됨**, **읽기 전용**(기본값), 또는 **읽기 및 쓰기**로 설정합니다. `workspaceScope`, `sshEnabled` 또는 사용자 지정 `options`가 설정된 프로필과 BYOD 드라이버는 MCP에서 제외됩니다. `readOnly: true`로 저장된 프로필은 읽기 액세스만 허용되며 모든 쓰기를 거부합니다.
4. MCP 클라이언트를 생성하고 필요한 연결을 명시적으로 부여합니다. Datanoa는 32바이트 `base64url` Bearer 토큰을 한 번만 표시하며 내부에는 SHA-256 다이제스트만 저장합니다.
5. 루프백 리스너는 `Host: 127.0.0.1:<port>` 또는 `Host: localhost:<port>`만 허용하고 `Origin` 헤더가 포함된 요청은 거부합니다. 연결하는 OS 사용자(Windows의 SID, Linux 및 macOS의 UID)를 검증하고 유효한 클라이언트 Bearer 토큰을 요구합니다.

읽기 작업은 명시적으로 허용되고 차단되지 않은 프로필에서 직접 실행됩니다. SQL 읽기는 문장 게이트를 통과하며 아래 나열된 엔진 수준 읽기 전용 격리 또는 엔진별 읽기 제어를 사용합니다. MongoDB와 Redis 읽기는 구조화되고 범위가 지정된 작업을 사용합니다.

기본적으로 모든 `write_sql` 문과 `write_nosql` 작업은 **표시 중인 Datanoa 사이드 패널 또는 전체 화면 Studio**에서 매번 새로운 대화형 승인을 거쳐야 합니다(45초 제한 시간). `DROP`, `TRUNCATE` 및 필터 없는 `DELETE`나 `UPDATE` 같은 작업의 승인 미리보기에는 `[DESTRUCTIVE]` 접두사가 붙으며, Escape 입력·거부·시간 초과 시 요청이 거절되고 60초 쿨다운이 시작됩니다. 필요에 따라 **로컬 MCP 서버** 설정에서 **쓰기 작업 자동 승인(확인 건너뛰기)**(기본 비활성화)을 켤 수 있으며, 활성화되면 승인된 MCP 클라이언트가 파괴적 문을 포함한 `write_sql` 및 `write_nosql`을 대화형 프롬프트 없이 실행할 수 있습니다. 두 모드 모두에서 클라이언트 권한 부여, 프로필 `!readOnly` 보호 및 `readWrite` 연결 정책은 엄격하게 유지됩니다.

### 클라이언트 구성(Orca Protected Headers)

Bearer 토큰을 `orca-plugin.json`이나 커밋되는 프로젝트 파일에 절대 저장하지 마세요. **로컬 MCP 설정**의 앱 내 JSON 스니펫은 `"type": "http"`를 출력하며, 토큰 알림이 열려 있는 동안에만 새로 생성된 일회용 토큰을 임시로 삽입합니다(알림을 닫으면 `<YOUR_MCP_TOKEN>`으로 되돌아감). 영구 클라이언트 구성에서는 자리 표시자를 `${env:DATANOA_MCP_TOKEN}` 또는 **Orca protected headers**로 대체하세요.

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

### 12개 엔진 기능 매트릭스

MCP는 **13개의 도구**를 등록합니다.

- 탐색 및 카탈로그 — `list_connections`, `list_databases`, `list_schemas`, `list_objects`, `describe_object`, `get_table_ddl`
- SQL — `browse_table`, `count_rows`, `explain_query`, `read_sql`, `write_sql`
- NoSQL — `read_nosql`, `write_nosql`

SQL 도구는 최대 100 KiB의 단일 네이티브 문만 허용합니다(HTTP 요청 최대 256 KiB, 도구 응답 최대 2 MiB, 셀/바이너리 페이로드는 64 KiB에서 잘림). `read_sql`은 1~50 범위의 `maxRows`(기본값 20)를, `browse_table`은 1~1000 범위의 `limit`(기본값 100)을 받습니다. 카탈로그 및 실행 계획 지원 여부는 엔진과 객체 유형에 따라 다릅니다. 각 연결은 구성된 데이터베이스 계정, 역할 및 스키마 권한을 사용합니다.

| 엔진 | MCP 액세스 | 엔진 동작 |
|---|---|---|
| **SQLite** | 읽기 및 보호된 쓰기 | 격리된 Node 워커에서 읽기 전용 파일 핸들과 authorizer를 사용해 읽기를 수행합니다. 로컬 파일, 외래 키, 뷰, 트리거, JSON 및 BLOB을 지원합니다. |
| **PostgreSQL** | 읽기 및 보호된 쓰기 | 읽기에는 읽기 전용 트랜잭션 내 제한된 커서를, 쓰기에는 확장 프로토콜을 사용합니다. 애플리케이션 역할 및 스키마, 외래 키, JSONB, BYTEA, 뷰, 행 수준 보안(RLS)을 지원합니다. |
| **CockroachDB** | 읽기 및 보호된 쓰기 | 제한된 커서와 읽기 전용 트랜잭션을 사용하는 PostgreSQL 와이어 프로토콜로 동작합니다. 선택한 데이터베이스, 역할 및 스키마를 사용합니다. |
| **MySQL** | 읽기 및 보호된 쓰기 | 읽기에 전용 읽기 전용 트랜잭션을 사용합니다. 구성된 계정과 선택한 데이터베이스를 따르며 외래 키, 뷰, JSON을 지원합니다. |
| **MariaDB** | 읽기 및 보호된 쓰기 | 전용 읽기 전용 트랜잭션과 제한된 결과 스트리밍을 사용합니다. 구성된 계정과 선택한 데이터베이스를 따르며 외래 키와 뷰를 지원합니다. |
| **SQL Server (MSSQL)** | 읽기 및 보호된 쓰기 | 읽기에 데이터베이스 고정 트랜잭션, 행 수 제한 및 롤백을 사용합니다. 스키마 한정 테이블, 뷰 및 RLS를 포함한 데이터베이스 권한을 지원합니다. |
| **Oracle Database** | 읽기 및 보호된 쓰기 | Thin 세션에서 읽기에 `SET TRANSACTION READ ONLY`를 사용합니다. 구성된 사용자, 컨테이너, 스키마 권한 및 뷰를 따릅니다. |
| **ClickHouse** | 읽기 및 보호된 쓰기 | 읽기에 `readonly=1` 및 `max_result_rows`를 강제합니다(해당 설정 변경이 금지된 계정에서는 읽기 전용 설정을 제거하지 않고 페일 클로즈 오류로 실패함). MergeTree 테이블과 DDL을 지원합니다. |
| **Cloudflare D1** | 읽기 및 보호된 쓰기 | 고정·검증된 HTTPS `/query` 엔드포인트에 POST당 단일 문을 전송합니다. 로컬 MCP에서는 데이터베이스 이름이 아닌 Cloudflare D1 데이터베이스 UUID가 필요합니다. 외래 키, 트리거, 생성 열 및 뷰를 지원합니다. 쓰기에는 **D1 Write** API 토큰이 필요합니다. |
| **LibSQL / Hosted Turso Cloud** | 읽기 및 보호된 쓰기 | 읽기에 롤백 및 스트림 종료가 포함된 Hrana 트랜잭션을 사용합니다. 루프백 HTTP/HTTPS와 복제본 출처 검증이 적용된 검증된 HTTPS 기반 호스팅 `libsql://` 또는 `https://*.turso.io` 엔드포인트를 지원합니다. Turso 쓰기에는 쓰기 권한이 있는 토큰이 필요합니다. |
| **MongoDB** | 읽기 및 보호된 쓰기 | `mongodb+srv://`와 `find`, `countDocuments`, 안전한 제한 `aggregate` 등 범위가 지정된 구조화 작업을 지원합니다. 쓰기에는 `insertOne`, `updateOne`, `deleteOne`이 포함되며 업데이트와 삭제는 ID를 대상으로 지정합니다. |
| **Redis** | 읽기 및 보호된 쓰기 | 선택한 데이터베이스 인덱스와 ACL 권한을 사용합니다. 표준 키 읽기, 제한된 `SCAN`, 그리고 `SET`, `HSET`, `DEL`, `EXPIRE` 같은 구조화된 변경 작업을 지원합니다. |

호스팅된 Turso 연결의 경우 `turso auth login`을 실행하고 `turso db show <name>`으로 데이터베이스 URL을 확인한 뒤, `turso db tokens create <name>`을 실행하여 생성된 토큰을 Datanoa의 연결 설정에 저장하세요.

---

## 피드백 및 라이선스

- 앱 내 **`피드백`** 동작(**Studio 상태 표시줄** 또는 **사이드 패널 → `도구 및 설정` 메뉴(설정 아이콘) → 피드백 및 문제 보고**)을 사용하거나 **[github.com/Thanhh2615/datanoa/issues](https://github.com/Thanhh2615/datanoa/issues/new/choose)**에 이슈를 등록하세요.
- [CONTRIBUTING.md](../CONTRIBUTING.md) 및 [THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md)를 참고하세요.
- [MIT 라이선스](../LICENSE)에 따라 배포됩니다. Copyright © 2026 Thanhh2615.
