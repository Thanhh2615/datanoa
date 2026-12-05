<p align="center">
  <img src="../assets/icon.png" alt="Datanoa-Logo" width="88" height="88" />
</p>

<h1 align="center">Datanoa Studio</h1>

<p align="center">
  <strong>Ein schneller Multi-Engine-Datenbankclient und SQL-Studio für Orca.</strong>
</p>

<p align="center">
  <a href="https://orca.dev/plugins/thanhh2615.datanoa?catalog=community"><img src="https://img.shields.io/badge/Install%20in%20Orca-Directory-38bdf8?style=flat-square&labelColor=141414" alt="In Orca installieren" /></a>
  <a href="https://orca.dev/plugins/thanhh2615/datanoa"><img src="https://img.shields.io/badge/Orca%20Directory-Listed-22c55e?style=flat-square&labelColor=141414" alt="Im Orca Directory gelistet" /></a>
  <a href="https://orca.dev"><img src="https://img.shields.io/badge/Orca-%3E%3D1.4.248-000000?style=flat-square&logoColor=white&labelColor=141414&color=38bdf8" alt="Orca >=1.4.248" /></a>
  <a href="#supported-databases"><img src="https://img.shields.io/badge/Databases-12%20Built--In%20%2B%207%20BYOD-4ade80?style=flat-square&labelColor=141414" alt="12 integrierte Engines + 7 BYOD-Datenbanktreiber" /></a>
  <a href="../LICENSE"><img src="https://img.shields.io/badge/License-MIT-e6e6e6?style=flat-square&labelColor=141414" alt="MIT-Lizenz" /></a>
  <a href="https://github.com/Thanhh2615/datanoa/issues/new/choose"><img src="https://img.shields.io/badge/Feedback-Issues-fbbf24?style=flat-square&labelColor=141414" alt="Fehler melden / Funktion vorschlagen" /></a>
</p>

<p align="center">

🌐 [English](../README.md) · [Tiếng Việt](README.vi.md) · [中文](README.zh.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Français](README.fr.md) · **Deutsch** · [Português](README.pt.md)

</p>

<p align="center">
  <img src="../images/cover.webp" alt="Datanoa Studio — Datenbankclient und SQL-Studio für Orca" width="100%" />
</p>

---

## Hauptfunktionen

- **19 Datenbank-Engines + automatische Erkennung:** 12 sofort einsatzbereite integrierte Engines plus 7 lokale BYOD-Treiber-Slots, Verbindungsordner mit Drag-and-Drop-Sortierung sowie **Auto-Erkennung** per Klick für `.env`, Docker Compose und lokale SQLite-Dateien.
- **Vollbild-Studio & angedocktes Seitenpanel:** Bis zu 20 persistente SQL-Tabs, schemabewusste Autovervollständigung, Live-SQL-Diagnose, SQL-Formatierer (`Shift+Alt+F`), Bind-Parameter (`?`, `:name`, `@name`, `{{name}}`, `$1`), Bibliothek für **gespeicherte Abfragen**, **manuelle Transaktionen** (Commit / Rollback / Auto-Commit-Umschalter), optionaler **Vim-Modus** und anpassbare Tastenkürzel.
- **Leistungsstarkes Datenraster & Tabelleninspektor:** Flüssiges virtuelles Scrollen für große Tabellen, **vorgemerkte Inline-Bearbeitungen** mit SQL-Vorschau, **JSON- & Werteinspektor**, **transponierte Zeilenansicht**, **Live-Spaltenaggregate** (Summe, Durchschnitt, Min, Max, Anzahl), angeheftete Spalten, Zeilenumbruch in Zellen, **bedingte Hervorhebung**, **Fremdschlüssel-Sprung (`Ctrl+Click`)** sowie Import/Export (`CSV`, `TSV`, `JSON`, `NDJSON`, `SQL`, `Markdown`).
- **Visueller Tabellendesigner, ER-Diagramme & Visual EXPLAIN:** Spalten, Indizes und Fremdschlüssel mit Live-Migrations-SQL-Vorschau bearbeiten; interaktive **ER-Diagramme** erkunden (Suche, gespeicherte Layouts, Export nach `SVG`, `PNG`, `Mermaid`, `DOT`); und **Visual EXPLAIN-Bäume** mit Engpass-Badges und Hinweisen auf fehlende Indizes analysieren.
- **Optionaler KI-SQL-Assistent:** Standardmäßig deaktiviert. Verbinde OpenAI, Anthropic, Ollama oder Mistral (auch mit separaten Modellen für Vervollständigung und Analyse) für **Inline-Ghost-Autovervollständigung (`Tab`)**, **Inline-Abfragebearbeitung (`Alt+\`)**, **`Mit KI beheben`** und **KI-Ausführungsplan-Analyse**.
- **Optionaler lokaler MCP-Server (13 Tools × 12 Engines):** Standardmäßig deaktiviert. Ermöglicht lokalen KI-Coding-Agenten das Durchsuchen von Schemata und Ausführen von Abfragen mit Richtlinien pro Verbindung (**Blockiert**, **Nur Lesen**, **Lesen & Schreiben**) sowie interaktiver Schreibfreigabe.
- **Für den Entwickleralltag gebaut:** **Helles & dunkles Design**, Live-Ansicht für **Plugin-Logs**, **9 UI-Sprachen** (Englisch, Vietnamesisch, Chinesisch, Japanisch, Koreanisch, Spanisch, Französisch, Deutsch, Portugiesisch + Auto), Multi-Hop-SSH-Jump-Tunnel, TLS/mTLS und Speicherung von Zugangsdaten im System-Schlüsselbund.

---

<a id="supported-databases"></a>
## Unterstützte Datenbanken

**Integriert (12):** SQLite · PostgreSQL · MySQL · MariaDB · CockroachDB · ClickHouse · Redis · LibSQL / Turso · Cloudflare D1 · SQL Server (MSSQL) · Oracle Database · MongoDB

**Lokale BYOD-Treiber (7):** DuckDB · Snowflake · Google BigQuery · Apache Cassandra · Elasticsearch · Neo4j · Benutzerdefinierter Adapter

> Um eine BYOD-Engine zu nutzen, öffne **Neue Verbindung** oder den **Treiber-Manager**, installiere das zugehörige Node.js-Paket lokal und vertraue dem Treiberordner.

---

## Installation & Schnellstart

- **Orca Directory:** **[Datanoa Studio in Orca installieren →](https://orca.dev/plugins/thanhh2615.datanoa?catalog=community)** oder suche in **Settings → Plugins → Community Plugins** nach **`Datanoa Studio`**.
- **Orca CLI:**
  ```bash
  orca plugin install https://github.com/Thanhh2615/datanoa#v1.4.1
  ```

1. Öffne **Datanoa Studio** (`+` → **Datanoa Studio**, oder öffne eine beliebige `.sql`- / `.datanoa`-Datei) oder blende das **Datanoa**-Seitenpanel in der rechten Seitenleiste ein.
2. Klicke auf **`+ Verbinden`**, füge eine beliebige Datenbank-URI ein oder klicke auf **Auto-Erkennung**, um Verbindungen aus `.env`, Docker Compose oder lokalen `.db`- / `.sqlite`-Dateien zu importieren.

---

## Screenshots

### Geteilte Ansicht — SQL-Konsole, Inline-KI-Ghost-Vervollständigung, Transaktionen & JSON-Inspektor
<p align="center">
  <img src="../images/studio-split-view.webp" alt="Geteilte Ansicht von Datanoa Studio mit SQL-Konsole, Inline-KI-Vervollständigung, manuellen Transaktionen, Datenraster und JSON-Werteinspektor" width="100%" />
</p>

### Interaktives ER-Diagramm — PK/FK/UK-Badges, Crow's-Foot-Kanten & Export
<p align="center">
  <img src="../images/er-diagram.webp" alt="Interaktives ER-Diagramm von Datanoa mit Crow's-Foot-Beziehungen und SVG/PNG/Mermaid/DOT-Export" width="100%" />
</p>

### Visual EXPLAIN-Baum & KI-Ausführungsplan-Analyse
<p align="center">
  <img src="../images/visual-explain.webp" alt="Visual EXPLAIN-Baum von Datanoa mit Engpass-Badges, Hinweisen auf fehlende Indizes und KI-Plan-Analyse" width="100%" />
</p>

### Verbindungsmanager — 19 Engines, Ordner & automatische Erkennung
<p align="center">
  <img src="../images/studio-connection-modal.webp" alt="Verbindungsmanager von Datanoa mit 12 integrierten Engines, 7 BYOD-Treibern, Ordnern und automatischer Workspace-Erkennung" width="100%" />
</p>

### Visueller Tabellendesigner & Migrations-SQL-Vorschau
<p align="center">
  <img src="../images/schema-designer.webp" alt="Tabellendesigner von Datanoa mit vorgemerkten Spalten-, Index- und Fremdschlüssel-Änderungen sowie Live-Migrations-SQL-Vorschau" width="100%" />
</p>

### Helles Design — Schneller Tabellenwechsel, angeheftete Spalten & bedingte Hervorhebung
<p align="center">
  <img src="../images/studio-light-theme.webp" alt="Helles Design von Datanoa Studio mit schnellem Tabellenwechsel, angehefteten Spalten und bedingter Hervorhebung" width="100%" />
</p>

### Angedocktes Seitenpanel — Schema-Explorer, vorgemerktes Raster & Visual EXPLAIN
<p align="center">
  <img src="../images/side-panel-explorer.webp" alt="Angedocktes Seitenpanel von Datanoa mit Schema-Explorer, vorgemerkten Raster-Bearbeitungen, Live-Aggregaten und Visual EXPLAIN" width="100%" />
</p>

---

## Lokaler MCP-Server (optional)

Aktiviere den integrierten lokalen MCP-Server, damit lokale KI-Coding-Agenten Schemata untersuchen und Abfragen über alle 12 integrierten Engines ausführen können (`list_connections`, `list_databases`, `list_schemas`, `list_objects`, `describe_object`, `get_table_ddl`, `browse_table`, `count_rows`, `explain_query`, `read_sql`, `write_sql`, `read_nosql`, `write_nosql`).

1. Öffne die **Lokalen MCP-Einstellungen** über das Einstellungsmenü im Seitenpanel oder die Schaltfläche **`MCP`** in der Statusleiste von Studio, aktiviere den Server und speichere.
2. Lege den Zugriff pro Verbindung fest (**Blockiert**, **Nur Lesen** oder **Lesen & Schreiben**) und erzeuge ein Client-Token.
3. Füge Datanoa zur Konfiguration deines MCP-Clients hinzu:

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

Standardmäßig erfordert jeder Schreibvorgang deine interaktive Freigabe direkt in Datanoa.

---

## Tastenkürzel

| Tastenkürzel | Aktion |
|---|---|
| `Ctrl+Enter` / `Cmd+Enter` | SQL an Cursorposition oder Auswahl ausführen (`Ctrl+Shift+Enter` führt alles aus) |
| `Tab` | KI-Ghost-Vervollständigung übernehmen oder einrücken |
| `Alt+\` | Inline-KI-Abfragebearbeitung auslösen |
| `Ctrl+Right` / `Ctrl+Alt+Right` | Nächstes Wort / nächste Zeile der KI-Vervollständigung übernehmen |
| `Shift+Alt+F` | SQL formatieren |
| `Ctrl+S` / `Cmd+S` | Vorgemerkte Datenänderungen oder Schemamigration anwenden |
| `Ctrl+K` / `Ctrl+P` | Befehlspalette / Schneller Tabellenwechsel |
| `Ctrl+Click` (oder `↗`) | Zur referenzierten Fremdschlüssel-Zeile springen |

---

## Sicherheit & Datenschutz

- **Zugangsdaten im System-Schlüsselbund:** Datenbankpasswörter, Tokens, SSH-Geheimnisse und KI-API-Schlüssel bleiben im System-Schlüsselbund von Orca — niemals im Klartext in Projektdateien.
- **Sichere Verbindungen:** Unterstützt TLS/mTLS sowie Multi-Hop-SSH-Jump-Tunnel mit Host-Key-Prüfung.
- **Nur-Lesen-Modus:** Schützt vor versehentlichen Schreibvorgängen in der Oberfläche und warnt vor Anweisungen ohne `SELECT` oder mit Nebeneffekten. Verbinde dich bei Produktionsdatenbanken stets mit einem schreibgeschützten Datenbankkonto.
- **Opt-in-KI & keine Telemetrie:** KI-Funktionen und der lokale MCP-Server sind standardmäßig aus, KI-Anfragen senden niemals Tabellenzeilen, und Datanoa übermittelt keinerlei Telemetrie.

---

## Mitwirken & Lizenz

- Melde Fehler oder schlage Funktionen direkt in der App (**Feedback**) oder über [GitHub Issues](https://github.com/Thanhh2615/datanoa/issues/new/choose) vor.
- Entwicklerleitfaden: [CONTRIBUTING.md](../CONTRIBUTING.md) · Hinweise zu Drittanbietern: [THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
- Veröffentlicht unter der [MIT-Lizenz](../LICENSE). Copyright © 2026 Thanhh2615.
