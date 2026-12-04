<p align="center">
  <img src="../assets/icon.png" alt="Datanoa-Logo" width="88" height="88" />
</p>

<h1 align="center">Datanoa Studio — Datenbank-Client &amp; SQL Studio für Orca</h1>

<p align="center">
  <strong>Verbinden, abfragen, visualisieren und bearbeiten Sie Daten in 12 integrierten Engines (SQLite, PostgreSQL, MySQL, MariaDB, CockroachDB, ClickHouse, Redis, LibSQL/Turso, Cloudflare D1, MSSQL, Oracle, MongoDB) + 7 BYOD-Treibern — direkt in Orca.</strong>
</p>

<p align="center">
  <a href="https://orca.dev/plugins/thanhh2615.datanoa?catalog=community"><img src="https://img.shields.io/badge/Install%20in%20Orca-Directory-38bdf8?style=flat-square&labelColor=141414" alt="In Orca installieren" /></a>
  <a href="https://orca.dev/plugins/thanhh2615/datanoa"><img src="https://img.shields.io/badge/Orca%20Directory-Listed-22c55e?style=flat-square&labelColor=141414" alt="Im Orca-Verzeichnis gelistet" /></a>
  <a href="https://orca.dev"><img src="https://img.shields.io/badge/Orca-%3E%3D1.4.248-000000?style=flat-square&logoColor=white&labelColor=141414&color=38bdf8" alt="Orca >=1.4.248" /></a>
  <a href="#unterstützte-datenbanken"><img src="https://img.shields.io/badge/Databases-12%20Built--In%20%2B%207%20BYOD-4ade80?style=flat-square&labelColor=141414" alt="12 integrierte + 7 BYOD-Datenbank-Engines" /></a>
  <a href="../LICENSE"><img src="https://img.shields.io/badge/License-MIT-e6e6e6?style=flat-square&labelColor=141414" alt="MIT-Lizenz" /></a>
  <a href="https://github.com/Thanhh2615/datanoa/issues/new/choose"><img src="https://img.shields.io/badge/Feedback-Report%20Bug%20%2F%20Request%20Feature-fbbf24?style=flat-square&labelColor=141414" alt="Fehler melden / Funktion vorschlagen" /></a>
</p>

<p align="center">

🌐 **Sprachen:** [English](../README.md) · [Tiếng Việt](README.vi.md) · [中文](README.zh.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Français](README.fr.md) · **Deutsch** · [Português](README.pt.md)

</p>

<p align="center">
  <img src="../images/cover.webp" alt="Datanoa Studio — Datenbank-Client und SQL Studio für Orca" width="100%" />
</p>

---

## Highlights (v1.4.0)

- **19 Datenbank-Engines (12 integriert + 7 BYOD):** Keine externen Binärdateien erforderlich für SQLite, PostgreSQL, MySQL, MariaDB, CockroachDB, ClickHouse, Redis, LibSQL/Turso, Cloudflare D1, SQL Server (MSSQL), Oracle und MongoDB — plus 7 lokale BYOD-Treiber-Slots (DuckDB, Snowflake, BigQuery, Cassandra, Elasticsearch, Neo4j, benutzerdefinierter Adapter).
- **Optionaler lokaler MCP-Server (13 Werkzeuge × 12 Engines):** Standardmäßig deaktiviert. Reiner Loopback-Server (`127.0.0.1`) für Streamable-HTTP-MCP mit OS-Peer-Prüfung, pro Client per SHA-256 gehashten Bearer-Tokens mit Geltungsbereich, verbindungsbezogenen Richtlinien (`Blockiert` / `Nur Lesen` / `Lesen & Schreiben`), Fail-Closed-Genehmigungsdialogen für Schreibvorgänge (`autoApproveWrites` standardmäßig deaktiviert — umgeht niemals Client-Freigaben oder den Schreibschutz eines Profils) sowie einem passiven Orca-Statusleistenindikator **`MCP` (`local-mcp`)**.
- **UI-Lokalisierung in 9 Sprachen (`Automatisch` + 9 Sprachen):** Vollständige Übersetzung in Vollbild-Studio und angedocktem Seitenpanel (`English`, `Tiếng Việt`, `中文`, `日本語`, `한국어`, `Español`, `Français`, `Deutsch`, `Português` sowie `Automatisch` entsprechend der Orca-Oberfläche) über kompilierte, CSP-konforme Laufzeitpakete — live und ohne Neuladen umschaltbar über die **Studio-Statusleiste**, das Menü **`Werkzeuge & Einstellungen` im Seitenpanel** (Zahnradsymbol) oder die **Befehlspalette (`Ctrl+K`)**.
- **Mehrstufiger Schreibschutz für Produktion (Defense-in-Depth) & Zero-Row-Datenschutz:** Widersprüchliche Schreibschutz-Überschreibungen beim Start oder in der URI werden Fail-Closed abgewiesen; Anweisungen außerhalb von `SELECT` oder SQL-Funktionen mit möglichen Nebeneffekten erfordern eine ausdrückliche Bestätigung (der clientseitige Schreibschutz ist eine zusätzliche Schutzschicht — für Produktionssicherheit ist stets ein Datenbankkonto mit Nur-Lese-Rechten erforderlich). Tabellenzeilen, Abfrageergebnisse und EXPLAIN-Nutzdaten werden **niemals in `localStorage` gespeichert** (ältere zwischengespeicherte Zeilen werden automatisch bereinigt; Sitzungs-Caches im Arbeitsspeicher werden beim Schließen, Trennen oder Löschen des Profils geleert), ergänzt durch rekursive Bereinigung von Zugangsdaten in Fehlermeldungen, URIs, SQL und Redis-Befehlen.
- **Visuelle Datenbankarchitektur & Abfrageanalyse:** Interaktive **ER-Diagramme** (Fremdschlüsselgraph, Live-Suche, Zusammenklappen von Verknüpfungstabellen, gespeicherte Positionen, Export als `.mmd`/`.gv`/`.svg`/`.png`) und offline-fähige SVG-**Visual-EXPLAIN-Bäume** (engine-übergreifend einschließlich MSSQL `SHOWPLAN`, Engpass-Badges, `SVG kopieren`, `Rohplan` + **Mit KI analysieren**).
- **SQL-Konsole, manuelle Transaktionen, Gespeicherte Abfragen & Plugin-Protokolle:** Bis zu 20 persistente CodeMirror-6-Tabs im **Vollbild-Studio** (`.datanoa`/`.sql`) und im **angedockten Seitenpanel**, schemabasierte Autovervollständigung, optionale **Vim-Tastenbelegung** (`NORMAL`/`INSERT`/`VISUAL`), anpassbare Tastenkürzel, Bind-Parameter (`?`, `{{name}}`, `${name}`, `:name`, `@name`, `$1`), Echtzeitdiagnose, Formatierer (`Shift+Alt+F`), Bibliothek für **Gespeicherte Abfragen** und **manuelle Transaktionen** (mit Auto-Commit-Schalter und Rollback-Schutz beim Schließen) sowohl in Studio als auch im Seitenpanel, Bestätigungsabfragen für destruktives SQL sowie ein Live-Viewer für bereinigte **Plugin-Protokolle**.
- **Optionaler Dual-Role-KI-SQL-Assistent:** Standardmäßig deaktiviert (`aiEnabled: false`, `aiExplainEnabled: false`). Unterstützt OpenAI-kompatible und Anthropic-kompatible Endpunkte, Ollama sowie Mistral Codestral FIM (`7` Voreinstellungen) mit gemeinsamen oder getrennten Modellen und API-Schlüsseln im OS-Schlüsselbund pro Rolle, **Inline-Ghost-Vervollständigung** (`Tab`), mehrteilige **Mini-NEP**-Inline-Bearbeitungen (`Alt+\`) mit Worker-AST-Grammatikprüfung, **`Mit KI beheben`**, **EXPLAIN mit KI analysieren** (9 Sprachen + Auto), Schwärzung von Zugangsdaten und Fail-Closed-`aiPolicy` für `prod`-Verbindungen.
- **Virtualisiertes Streaming-Datenraster, Schema-Werkzeuge & Sicherheit:** Virtuelles Scrollen mit begrenztem seitenweisem Chunk-Streaming, **Spaltenverwaltung** (Filtern, Ein-/Ausblenden, Neuordnen per Drag-and-Drop/`Alt+Arrow`, Anheften bis zu 2/3 der Ansichtsbreite, **Zellen umbrechen** + maximale Zeilenzahl, **Bedingte Hervorhebung**), transponierte Zeilenansicht, vorgemerkte Inline-Änderungen + `DML-Vorschau`, Live-Aggregationen, Fremdschlüssel-Sprung (`Ctrl+Click`/`↗`), verlustfreier `BIGINT`-JSON-/Wert-Inspektor, Import von `CSV`/`TSV`/`JSON`/`NDJSON` (+ Streaming-`COPY` für PostgreSQL), Export als `CSV`/`TSV`/`JSON`/`NDJSON`/`SQL`/`Markdown`, Drag-and-Drop-Sortierung für Verbindungen und Ordner, **Tabellen-Designer** mit SQL-Migrationsvorschau, mehrstufige **SSH-Jump-Tunnel** (0–4 Hops über integriertes `ssh2` + `~/.ssh/known_hosts`-Vertrauensdialog), Fail-Closed-**TLS/mTLS** (einschließlich MSSQL `strict` TDS 8.0) und **Workspace-Auto-Erkennung** (`.env`, Docker Compose über 10 Engines, lokale `.db`/`.sqlite`-Dateien).

---

## Unterstützte Datenbanken

### Integrierte Engines (12)

| Engine | Standardport | Transport & Sicherheit | Highlights |
|---|---|---|---|
| **SQLite** | Lokal / `:memory:` | Lokale Erkennung von `.db` / `.sqlite` / `.sqlite3` | Transaktionen, Tabellen-Rebuild-Migrationen (`GENERATED`, `CHECK`, `STRICT`, `WITHOUT ROWID`) |
| **PostgreSQL** | `5432` | Auto-SSL, Fail-Closed-TLS/mTLS, SSH-Tunnel | Multi-Schema-Browser, Abfrageabbruch, `EXPLAIN`, Savepoint-Transaktionen, `COPY`-Streaming-Import |
| **MySQL** | `3306` | Auto-SSL, Fail-Closed-TLS/mTLS, SSH-Tunnel | Verbindungspools, Abfrageabbruch, `EXPLAIN`, Transaktionen |
| **MariaDB** | `3306` | Auto-SSL, Fail-Closed-TLS/mTLS, SSH-Tunnel | Katalog-Introspektion, `EXPLAIN`, Transaktionen, Tabellen-Designer |
| **CockroachDB** | `26257` | Standardmäßig TLS, benutzerdefiniertes TLS/mTLS, SSH-Tunnel | Cluster-URI-Unterstützung, verteilte Transaktionen, `EXPLAIN` |
| **ClickHouse** | `8123` / `8443` | HTTP(S), Auto-HTTPS, TLS/mTLS, SSH-Tunnel | Streaming-Abfragen, verifizierte Mutationen, blockweise Inserts, `EXPLAIN` |
| **Redis** | `6379` | TCP / TLS (`rediss://`), TLS/mTLS, SSH-Tunnel | `SCAN`-Schlüsselraum-Browser (`db0`–`db15`), Typ-Inspektor, Befehlsausführung |
| **LibSQL / Turso** | `443` | HTTPS / `libsql://` (Token im Schlüsselbund) | Gebündelte Pipeline-Schreibvorgänge, SQLite-kompatibles Schema & `EXPLAIN` |
| **Cloudflare D1** | `443` | HTTPS-API (`d1://`, Token im Schlüsselbund) | Gebündelte REST-Commits, verlustfreies `BIGINT`-Parsing, Schema & `EXPLAIN` |
| **SQL Server (MSSQL)** | `1433` | TLS/mTLS + TDS 8.0 `strict`, SSH-Tunnel | Integriertes `mssql`/`tedious`, `GO`-Batches, gepoolte Transaktionen, `SET SHOWPLAN_XML` / `SHOWPLAN_ALL` |
| **Oracle Database** | `1521` | Thin TCP/TCPS, Easy Connect & TNS, SSH-Tunnel | Integriertes `oracledb`, PL/SQL- & `/`-Skripte, `EXPLAIN PLAN` |
| **MongoDB** | `27017` | `mongodb://` & `mongodb+srv://`, TLS/mTLS, SSH | Integriertes `mongodb`, MQL-Konsole, Transaktionen, BSON-Raster, `explain()` |

### Lokale BYOD-Engines (7 Treiber-Slots)

Erweitern Sie Datanoa um lokal installierte Node.js-Adapter — ohne automatische Netzwerk-Downloads:

| Slot | Standardport | Starter-Paket |
|---|---|---|
| **DuckDB** (`duckdb`) | Lokale Datei | `@duckdb/node-api` |
| **Snowflake** (`snowflake`) | `443` | `snowflake-sdk` |
| **Google BigQuery** (`bigquery`) | `443` | `@google-cloud/bigquery` |
| **Apache Cassandra** (`cassandra`) | `9042` | `cassandra-driver` |
| **Elasticsearch** (`elasticsearch`) | `9200` | `@elastic/elasticsearch` |
| **Neo4j** (`neo4j`) | `7687` | `neo4j-driver` |
| **Benutzerdefinierter Adapter** (`custom`) | `5432` | Eigenes `IDatabaseDriver`-Modul |

> **Einrichtung & Vertrauen:** Öffnen Sie **Neue Verbindung** oder **Treiberverwaltung** -> **Ordner & Befehl erstellen** (`npm install --ignore-scripts`) -> SHA-256 prüfen -> **Vertrauen & Prüfen**. SHA-256 prüft die Bytes der Einstiegsdatei; relative Importe und `node_modules` im Ordner werden nach dem Vertrauen über Node geladen.

---

## Installation & Schnellstart

- **Orca-Verzeichnis:** **[Datanoa Studio in Orca öffnen & installieren →](https://orca.dev/plugins/thanhh2615.datanoa?catalog=community)** ([Verzeichnisseite](https://orca.dev/plugins/thanhh2615/datanoa)), oder suchen Sie nach **`Datanoa Studio`** unter **Settings → Plugins → Community Plugins**.
- **Orca-CLI:**
  ```bash
  orca plugin install https://github.com/Thanhh2615/datanoa#v1.4.0
  ```
- **Lokale Entwicklung:** `git clone https://github.com/Thanhh2615/datanoa.git && cd datanoa && npm install && npm run verify && orca plugin dev load .`

1. Öffnen Sie **Vollbild-Studio** (`+` -> **Datanoa Studio** oder eine beliebige `.sql`- / `.datanoa`-Datei) oder das **Seitenpanel** (**Datanoa**-Symbol in der rechten Seitenleiste).
2. Klicken Sie auf **`+ Verbinden`**, fügen Sie eine URI ein (`postgres://`, `mysql://`, `mssql://`, `oracle://`, `mongodb://`, `redis://`, `libsql://`, `d1://`, `clickhouse://`, `sqlite://`, `duckdb://`, `snowflake://`, `bigquery://`, `cassandra://`, `elasticsearch://`, `neo4j://` oder `jdbc:*`) oder starten Sie **`Auto-Erkennung (.env, Docker, .db)`**.

---

## Screenshots

### Geteilte Ansicht — SQL-Konsole, Inline-KI-Ghost-Vervollständigung, Transaktionen & JSON-Inspektor
<p align="center">
  <img src="../images/studio-split-view.webp" alt="Geteilte Ansicht von Datanoa Studio mit 5 Ansichtstabs, Inline-KI-Ghost-Vervollständigung, manueller Transaktionsleiste, Datenraster und JSON-Wert-Inspektor" width="100%" />
</p>

### Interaktives ER-Diagramm — PK/FK/UK-Badges, Crow's-Foot-Kanten & Schema-Export
<p align="center">
  <img src="../images/er-diagram.webp" alt="Interaktives ER-Diagramm in Datanoa mit PostgreSQL-Schemagraph, Crow's-Foot-Markierungen und Mermaid/DOT/SVG/PNG-Export" width="100%" />
</p>

### Visual-EXPLAIN-Baum & KI-Ausführungsplananalyse
<p align="center">
  <img src="../images/visual-explain.webp" alt="Datanoa Visual-EXPLAIN-Baum mit hervorgehobenem Seq-Scan-Engpass, DDL-Hinweisen für fehlende Indizes und KI-Ausführungsplananalyse" width="100%" />
</p>

### Verbindungsverwaltung — 12 integrierte + 7 BYOD-Engines & Auto-Erkennung
<p align="center">
  <img src="../images/studio-connection-modal.webp" alt="Datanoa-Verbindungsverwaltung mit 12 integrierten Engines, 7 lokalen BYOD-Treibern, verifizierten TLS/SSH-Einstellungen, Ordnern und Workspace-Auto-Erkennung" width="100%" />
</p>

### Visueller Tabellen-Designer & SQL-Migrationsvorschau
<p align="center">
  <img src="../images/schema-designer.webp" alt="Tabellen-Designer im Datanoa-Schema-Inspektor mit vorgemerkten Spaltenänderungen, Datentypen, Fremdschlüsseln, Indizes und Live-SQL-Migrationsvorschau" width="100%" />
</p>

### Helles Design — Schneller Tabellenwechsler, angeheftete Spalten & bedingte Hervorhebung
<p align="center">
  <img src="../images/studio-light-theme.webp" alt="Datanoa Studio im hellen Design mit kompakter Tabellenwechsler-Leiste, angehefteten Spalten und dreistufiger bedingter Hervorhebung" width="100%" />
</p>

### Angedocktes Seitenpanel — Multi-Engine-Explorer, vorgemerktes Raster & Visual EXPLAIN
<p align="center">
  <img src="../images/side-panel-explorer.webp" alt="Datanoa-Seitenpanel mit Multi-Engine-Schema-Explorer, vorgemerkten Datenraster-Änderungen samt Live-Aggregationen und SQL-Visual-EXPLAIN-Baum" width="100%" />
</p>

---

## Tastenkürzel

| Tastenkürzel / Geste | Aktion | Bereich |
|---|---|---|
| `Ctrl+Enter` / `Cmd+Enter` | SQL-Anweisung am Cursor oder Auswahl ausführen (`Ctrl+Shift+Enter` führt alles aus) | SQL-Konsole & Seitenpanel |
| `Tab` | KI-Ghost-Vervollständigung / Anweisungs-Diff annehmen, KI nach SQL auslösen oder einrücken | SQL-Konsole & Seitenpanel |
| `Alt+\` | KI-Anweisungsbearbeitung auslösen (Mini-NEP Tippfehler-/Grammatikkorrektur & Vervollständigung) | SQL-Konsole & Seitenpanel |
| `Ctrl+Right` / `Ctrl+Alt+Right` | Nächstes Wort / nächste Zeile der KI-Ghost-Vervollständigung annehmen | SQL-Konsole & Seitenpanel |
| `Ctrl+F` / `Ctrl+H` | Suchen / Suchen & Ersetzen im SQL-Editor (`Shift+Alt+F` formatiert SQL) | Studio & Seitenpanel |
| `Ctrl+S` / `Cmd+S` | Vorgemerkte Datenänderungen oder Schema-Migration absenden | Datenraster & Tabellen-Designer |
| `Ctrl+K` (`Ctrl+P` in Studio) / `Ctrl+/` | Befehlspalette (`Ctrl+P`: Studio-Schnellwechsler) / Tastenkürzel | Studio & Seitenpanel |
| `Enter` / `F2` / `Delete` | Zelle inline bearbeiten / ausgewählte NULL-fähige Zellen auf `NULL` setzen | Datenraster & Seitenpanel |
| `Ctrl+Click` (oder `↗`) | Zur referenzierten Fremdschlüssel-Zeile springen (`Escape` schließt oder verwirft) | Datenraster & Seitenpanel |

---

## Sicherheit, Datenschutz & Berechtigungen

Datanoa läuft als Orca-`trusted-worker`-Plugin nach dem strengen Prinzip der minimalen Rechte und ohne jegliche Telemetrie:

| Berechtigung | Zweck |
|---|---|
| `storage:own` | Verbindungsprofile, gespeicherte Abfragen, Abfrageverlauf, Raster-Anzeigestatus, ER-Layoutpositionen, BYOD-Vertrauenseinträge, Sitzungsstatus. |
| `secrets:own` | Passwörter, Tokens, TLS-Passphrasen, SSH-Geheimnisse pro Hop und hostgebundene KI-API-Schlüssel im OS-Schlüsselbund von Orca. |
| `workspace:read` | Durchsucht `.env`, `docker-compose*.yml`/`compose*.yml` sowie lokale SQLite-`.db`-Dateien auf ausdrückliche Benutzeranforderung. |
| `workspace:write` | Schreibt `.datanoa/`-Sitzungen, vom Benutzer angeforderte Exporte (Daten, DDL, ER `.mmd`/`.gv`/`.svg`/`.png`) und BYOD-Treibervorlagen. |
| `settings:own` | Liest `uiLanguage` (`auto` + 9 Sprachen), `maxRows` (`1–50000`), `queryTimeoutSeconds` (`1–110`), KI-Einstellungen (standardmäßig `aiEnabled: false`, `aiExplainEnabled: false`) und Tastenbelegungen. |

### Datenfluss & Schutzmaßnahmen

- **KI-Datenschutz & Richtlinien:** Beide KI-Rollen sind **standardmäßig deaktiviert** (`aiEnabled: false`, `aiExplainEnabled: false`). Inline-Vervollständigung sowie `EXPLAIN`/`Mit KI beheben` übermitteln ausschließlich begrenzten SQL-/Plankontext und bereinigte relevante Schema-Bezeichner — niemals rohe Tabellenzeilen. API-Schlüssel sind im OS-Schlüsselbund hostgebunden (`3xx`-Weiterleitungen, Cloud-Metadaten-IPs und Nicht-Loopback-`http://` werden blockiert), Secret-Scanner schlagen bei aktiven Zugangsdaten Fail-Closed an, `aiPolicy` setzt `prod`/`production`-Verbindungen standardmäßig auf `ask` (`Erlauben` / `Fragen` / `Nie`), und lokale Loopback-Endpunkte leiten Hintergrundbearbeitungen niemals automatisch an entfernte Cloud-Endpunkte weiter.
- **Transport, Schreibschutz & Ausführungsschutz:** Mehrstufige SSH-Jump-Tunnel laufen prozessintern über reines JavaScript (`ssh2`) mit `~/.ssh/known_hosts`-Verifizierung und Blockierung von `@revoked` (keine `ssh`-Kindprozesse und keine Ausführung von `~/.ssh/config`). TLS arbeitet Fail-Closed (`verify-full` / MSSQL `strict` TDS 8.0) mit prüfender Verbindung ohne Zugangsdaten und ohne Umgehungsoption bei schwerwiegenden Zertifikatsfehlern. Der **Schreibschutzmodus** dient als clientseitige Defense-in-Depth-Schicht: Er erzwingt Abfrage-/Treiber-Allowlists, weist widersprüchliche Start- oder URI-Schreiboptionen beim Speichern/Testen/Verbinden Fail-Closed ab und fordert bei Nicht-`SELECT`-Anweisungen oder SQL-Funktionen mit möglichen Nebeneffekten eine ausdrückliche Bestätigung an — **für Produktionssicherheit ist stets ein Datenbankkonto mit Nur-Lese-Rechten erforderlich**. Destruktive Abfragen verlangen eine Bestätigung; Live-Tabellenzeilen, SQL-Abfrageergebnisse und EXPLAIN-Nutzdaten werden **niemals in `localStorage` gespeichert** (ältere zwischengespeicherte Zeilen werden beim Laden automatisch entfernt, und Sitzungs-Caches im Arbeitsspeicher werden beim Schließen der Ansicht, Trennen oder Löschen des Profils geleert); Diagnosemeldungen, Verlauf und Protokolle bereinigen Zugangsdaten in Fehlern, URIs, SQL und Redis automatisch rekursiv.
- **Plugin-Protokolle & Diagnose:** Prüfen Sie live gestreamte, bereinigte Worker- und Treiberprotokolle über **Seitenpanel → Menü `Werkzeuge & Einstellungen` (Zahnradsymbol) → Plugin-Protokolle** oder über die Statusleiste / Befehlspalette (`Ctrl+K`) im **Vollbild-Studio**, inklusive Level-Filtern, Badges für ungelesene Fehler/Warnungen sowie Leeren- und Kopierfunktionen.
- **Lokale Dateien & Auto-Erkennung:** Bei explizit vom Benutzer ausgelöster **Auto-Erkennung** liest die Docker-Compose-Erkennung Compose-/Dotenv-Dateien im Workspace und ruft bei installierter Docker-CLI optional schreibgeschützte Befehle `docker ps` / `docker inspect` (ohne Shell) auf. Geheimnisfreie UI-Status-Backups (`~/.datanoa/workspace-backup.json`, `0o600`, keine Passwörter oder Tokens) und vom Benutzer erstellte BYOD-Treibervorlagen (`~/.datanoa/drivers/`) nutzen symlink-sichere atomare Schreibvorgänge.

---

## Lokaler MCP-Server (optional)

Datanoa enthält einen optionalen lokalen **Model Context Protocol (MCP)**-Server (**standardmäßig deaktiviert**), damit lokale KI-Coding-Agenten Schemas prüfen und begrenzte, richtliniengesteuerte Abfragen ausführen können. Der Worker öffnet separate Datenbanksitzungen anstelle von Editor-Transaktionen. Bei Bedarf nutzt er die konfigurierten Zugangsdaten aus dem OS-Schlüsselbund von Orca; MCP-Clients erhalten diese Zugangsdaten niemals.

### Aktivierung & Sicherheitsmodell

1. Öffnen Sie die Einstellungen für den **Lokalen MCP-Server** über **Datanoa-Seitenpanel → Menü `Werkzeuge & Einstellungen` (Zahnradsymbol) → Lokale MCP-Einstellungen** oder im **Vollbild-Studio** über die Schaltfläche **`MCP`** unten rechts in der Statusleiste / die Befehlspalette (`Ctrl+K`). Sobald der Server aktiviert ist und lauscht, erscheint automatisch der passive Orca-Statusleistenindikator **`MCP` (`local-mcp`)**.
2. Aktivieren Sie **Lokalen MCP-Server aktivieren**, wählen Sie einen Loopback-Port (Standard `38337`, Bereich `1024–65535`) und klicken Sie auf **Speichern**. Der Endpunkt lautet `http://127.0.0.1:<port>/mcp` und akzeptiert JSON-`POST`-Anfragen für MCP Streamable HTTP `2025-11-25` und `2025-06-18`. Ein authentifiziertes `GET` liefert `405` zurück.
3. Legen Sie für jede Verbindung die Richtlinie auf **Blockiert**, **Nur Lesen** (Standard) oder **Lesen & Schreiben** fest. MCP schließt Profile mit `workspaceScope`, `sshEnabled` oder benutzerdefinierten `options` sowie BYOD-Treiber aus. Ein mit `readOnly: true` gespeichertes Profil kann Lesezugriff erhalten und lehnt Schreibvorgänge stets ab.
4. Erstellen Sie einen MCP-Client und geben Sie ihm explizit die benötigten Verbindungen frei. Datanoa zeigt das 32-Byte-`base64url`-Bearer-Token genau einmal an und speichert ausschließlich dessen SHA-256-Hash.
5. Der Loopback-Listener akzeptiert nur `Host: 127.0.0.1:<port>` oder `Host: localhost:<port>` und lehnt Anfragen mit einem `Origin`-Header ab. Er verifiziert den verbindenden OS-Benutzer (SID unter Windows, UID unter Linux und macOS) und verlangt ein gültiges Client-Bearer-Token.

Lesevorgänge laufen direkt auf explizit freigegebenen, nicht blockierten Profilen. SQL-Lesevorgänge durchlaufen das Anweisungs-Gate und nutzen die schreibgeschützte Isolation der Engine oder die unten aufgeführten enginespezifischen Lesekontrollen. MongoDB- und Redis-Lesevorgänge verwenden strukturierte, eingegrenzte Operationen.

Standardmäßig erfordert jede `write_sql`-Anweisung und jede `write_nosql`-Operation eine neue interaktive Genehmigung in **einem sichtbaren Datanoa-Seitenpanel oder Vollbild-Studio** (Zeitlimit: 45 Sekunden). Die Genehmigungsvorschau stellt `[DESTRUCTIVE]` vor Operationen wie `DROP`, `TRUNCATE` sowie ungefilterte `DELETE`- oder `UPDATE`-Befehle; Escape, Ablehnung oder Zeitüberschreitung weist die Anfrage ab und startet eine 60-sekündige Abkühlzeit. Optional können Sie in den Einstellungen des **Lokalen MCP-Servers** die Option **Schreibvorgänge automatisch genehmigen (Bestätigung überspringen)** aktivieren (standardmäßig deaktiviert); ist sie aktiv, können autorisierte MCP-Clients `write_sql` und `write_nosql` — einschließlich destruktiver Anweisungen — ohne interaktive Rückfrage ausführen. In beiden Modi bleiben Client-Freigaben, der Profilschutz `!readOnly` sowie die Verbindungsrichtlinie `readWrite` strikt durchgesetzt.

### Client-Konfiguration (geschützte Orca-Header)

Speichern Sie Bearer-Tokens niemals in `orca-plugin.json` oder in eingecheckten Projektdateien. Das JSON-Snippet in den **Lokalen MCP-Einstellungen** gibt `"type": "http"` aus und setzt ein neu erstelltes Einmal-Token nur vorübergehend ein, solange der Token-Hinweis geöffnet ist (beim Schließen wird wieder `<YOUR_MCP_TOKEN>` eingesetzt). Ersetzen Sie für dauerhafte Client-Konfigurationen den Platzhalter durch `${env:DATANOA_MCP_TOKEN}` oder verwenden Sie **geschützte Orca-Header**:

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

### Funktionsmatrix der 12 Engines

MCP registriert **13 Werkzeuge**.

- Erkennung & Katalog — `list_connections`, `list_databases`, `list_schemas`, `list_objects`, `describe_object`, `get_table_ddl`
- SQL — `browse_table`, `count_rows`, `explain_query`, `read_sql`, `write_sql`
- NoSQL — `read_nosql`, `write_nosql`

SQL-Werkzeuge lassen jeweils eine einzelne native Anweisung bis 100 KiB zu (HTTP-Anfragen sind auf 256 KiB, Werkzeugantworten auf 2 MiB und Zellen-/Binärdaten auf 64 KiB begrenzt). `read_sql` akzeptiert `maxRows` von 1 bis 50 (Standard 20) und `browse_table` akzeptiert `limit` von 1 bis 1000 (Standard 100). Die Verfügbarkeit von Kataloginformationen und Ausführungsplänen variiert je nach Engine und Objekttyp. Jede Verbindung verwendet das konfigurierte Datenbankkonto sowie dessen Rollen- und Schemaberechtigungen.

| Engine | MCP-Zugriff | Engine-Verhalten |
|---|---|---|
| **SQLite** | Lesen & geschütztes Schreiben | Isolierter Node-Worker mit schreibgeschütztem Datei-Handle für Lesezugriffe und Authorizer. Unterstützt lokale Dateien, Fremdschlüssel, Views, Trigger, JSON und BLOBs. |
| **PostgreSQL** | Lesen & geschütztes Schreiben | Begrenzte Cursor in schreibgeschützten Transaktionen und Extended Protocol für Schreibvorgänge. Unterstützt Anwendungsrollen und Schemas, Fremdschlüssel, JSONB, BYTEA, Views und Row-Level Security (RLS). |
| **CockroachDB** | Lesen & geschütztes Schreiben | PostgreSQL-Wire-Protokoll mit begrenzten Cursorn und schreibgeschützten Transaktionen. Verwendet die gewählte Datenbank, Rollen und Schemas. |
| **MySQL** | Lesen & geschütztes Schreiben | Dedizierte schreibgeschützte Transaktionen für Lesezugriffe. Nutzt das konfigurierte Konto und die gewählte Datenbank einschließlich Fremdschlüsseln, Views und JSON. |
| **MariaDB** | Lesen & geschütztes Schreiben | Dedizierte schreibgeschützte Transaktionen und begrenztes Ergebnis-Streaming. Nutzt das konfigurierte Konto und die gewählte Datenbank einschließlich Fremdschlüsseln und Views. |
| **SQL Server (MSSQL)** | Lesen & geschütztes Schreiben | Datenbankgebundene Transaktionen, Zeilenlimits und Rollback für Lesezugriffe. Unterstützt schemaqualifizierte Tabellen, Views und Datenbankberechtigungen einschließlich RLS. |
| **Oracle Database** | Lesen & geschütztes Schreiben | Thin-Sitzungen nutzen `SET TRANSACTION READ ONLY` für Lesezugriffe. Verwendet den konfigurierten Benutzer, Container, Schemaberechtigungen und Views. |
| **ClickHouse** | Lesen & geschütztes Schreiben | Erzwingt `readonly=1` und `max_result_rows` beim Lesen (Konten, die das Ändern dieser Einstellungen verbieten, schlagen Fail-Closed mit Fehler fehl, statt den Schreibschutz zu entfernen). Unterstützt MergeTree-Tabellen und DDL. |
| **Cloudflare D1** | Lesen & geschütztes Schreiben | Eine Anweisung pro POST an einen festgepinnten, verifizierten HTTPS-`/query`-Endpunkt; lokales MCP erfordert eine Cloudflare-D1-Datenbank-UUID (keinen Datenbanknamen). Unterstützt Fremdschlüssel, Trigger, generierte Spalten und Views. Schreibvorgänge erfordern ein **D1 Write**-API-Token. |
| **LibSQL / Hosted Turso Cloud** | Lesen & geschütztes Schreiben | Hrana-Transaktionen für Lesezugriffe mit Rollback und Schließen des Streams. Unterstützt Loopback-HTTP/HTTPS sowie gehostete `libsql://`- oder `https://*.turso.io`-Endpunkte über verifiziertes HTTPS mit Replica-Origin-Prüfung. Schreibvorgänge erfordern ein schreibberechtigtes Token bei Turso. |
| **MongoDB** | Lesen & geschütztes Schreiben | Unterstützt `mongodb+srv://` und eingegrenzte strukturierte Operationen, darunter `find`, `countDocuments` und ein begrenztes sicheres `aggregate`. Schreibvorgänge umfassen `insertOne`, `updateOne` und `deleteOne` mit ID-Adressierung für Aktualisierungen und Löschungen. |
| **Redis** | Lesen & geschütztes Schreiben | Verwendet den ausgewählten Datenbankindex und die ACL-Berechtigungen. Unterstützt Standard-Schlüssellesen, begrenztes `SCAN` sowie strukturierte Mutationen wie `SET`, `HSET`, `DEL` und `EXPIRE`. |

Für eine gehostete Turso-Verbindung führen Sie `turso auth login` aus, ermitteln die Datenbank-URL mit `turso db show <name>`, erzeugen anschließend per `turso db tokens create <name>` ein Token und speichern dieses in den Verbindungseinstellungen von Datanoa.

---

## Feedback & Lizenz

- Nutzen Sie die integrierte Aktion **`Feedback`** (**Studio-Statusleiste** oder **Seitenpanel → Menü `Werkzeuge & Einstellungen` (Zahnradsymbol) → Feedback & Probleme**) oder erstellen Sie ein Issue unter **[github.com/Thanhh2615/datanoa/issues](https://github.com/Thanhh2615/datanoa/issues/new/choose)**.
- Siehe [CONTRIBUTING.md](../CONTRIBUTING.md) und [THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
- Veröffentlicht unter der [MIT-Lizenz](../LICENSE). Copyright © 2026 Thanhh2615.
