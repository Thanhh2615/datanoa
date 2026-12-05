<p align="center">
  <img src="../assets/icon.png" alt="Logotipo de Datanoa" width="88" height="88" />
</p>

<h1 align="center">Datanoa Studio</h1>

<p align="center">
  <strong>Un cliente de bases de datos multimotor rápido y estudio SQL creado para Orca.</strong>
</p>

<p align="center">
  <a href="https://orca.dev/plugins/thanhh2615.datanoa?catalog=community"><img src="https://img.shields.io/badge/Install%20in%20Orca-Directory-38bdf8?style=flat-square&labelColor=141414" alt="Instalar en Orca" /></a>
  <a href="https://orca.dev/plugins/thanhh2615/datanoa"><img src="https://img.shields.io/badge/Orca%20Directory-Listed-22c55e?style=flat-square&labelColor=141414" alt="Publicado en Orca Directory" /></a>
  <a href="https://orca.dev"><img src="https://img.shields.io/badge/Orca-%3E%3D1.4.248-000000?style=flat-square&logoColor=white&labelColor=141414&color=38bdf8" alt="Orca >=1.4.248" /></a>
  <a href="#supported-databases"><img src="https://img.shields.io/badge/Databases-12%20Built--In%20%2B%207%20BYOD-4ade80?style=flat-square&labelColor=141414" alt="12 motores integrados + 7 controladores BYOD" /></a>
  <a href="../LICENSE"><img src="https://img.shields.io/badge/License-MIT-e6e6e6?style=flat-square&labelColor=141414" alt="Licencia MIT" /></a>
  <a href="https://github.com/Thanhh2615/datanoa/issues/new/choose"><img src="https://img.shields.io/badge/Feedback-Issues-fbbf24?style=flat-square&labelColor=141414" alt="Reportar error / Solicitar función" /></a>
</p>

<p align="center">

🌐 [English](../README.md) · [Tiếng Việt](README.vi.md) · [中文](README.zh.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · **Español** · [Français](README.fr.md) · [Deutsch](README.de.md) · [Português](README.pt.md)

</p>

<p align="center">
  <img src="../images/cover.webp" alt="Datanoa Studio — Cliente de bases de datos y estudio SQL para Orca" width="100%" />
</p>

---

## Características principales

- **19 motores de bases de datos + detección automática:** 12 motores integrados listos para usar y 7 espacios para controladores BYOD locales, carpetas de conexión con ordenación mediante arrastrar y soltar, y **detección automática** con un clic para archivos `.env`, Docker Compose y bases SQLite locales.
- **Estudio a pantalla completa y panel lateral acoplado:** Hasta 20 pestañas SQL persistentes, autocompletado inteligente basado en esquemas, diagnóstico SQL en tiempo real, formateador SQL (`Shift+Alt+F`), parámetros enlazados (`?`, `:name`, `@name`, `{{name}}`, `$1`), biblioteca de **consultas guardadas**, **transacciones manuales** (Commit / Rollback / alternar Auto-Commit), **modo Vim** opcional y atajos personalizables.
- **Cuadrícula de datos avanzada e inspector de tablas:** Desplazamiento virtual fluido para tablas grandes, **ediciones en línea preparadas** con vista previa SQL, **inspector de JSON y valores**, **vista de fila transpuesta**, **agregados de columna en vivo** (suma, promedio, mín., máx., conteo), columnas fijadas, ajuste de texto en celdas, **resaltado condicional**, **salto por clave foránea (`Ctrl+Click`)** e importación/exportación (`CSV`, `TSV`, `JSON`, `NDJSON`, `SQL`, `Markdown`).
- **Diseñador visual de tablas, diagramas ER y Visual EXPLAIN:** Edita columnas, índices y claves foráneas con vista previa de SQL de migración en vivo; explora **diagramas ER** interactivos (búsqueda, diseños guardados, exportación a `SVG`, `PNG`, `Mermaid`, `DOT`); y analiza **árboles Visual EXPLAIN** con insignias de cuellos de botella y sugerencias de índices faltantes.
- **Asistente SQL con IA opcional:** Desactivado por defecto. Conecta OpenAI, Anthropic, Ollama o Mistral (con modelos independientes para autocompletado y análisis) para **autocompletado fantasma en línea (`Tab`)**, **edición de sentencias en línea (`Alt+\`)**, **`Corregir con IA`** y **análisis de planes de ejecución con IA**.
- **Servidor MCP local opcional (13 herramientas × 12 motores):** Desactivado por defecto. Permite que agentes locales de programación con IA exploren esquemas y ejecuten consultas bajo políticas por conexión (**Bloqueado**, **Solo lectura**, **Lectura y escritura**) y aprobaciones interactivas de escritura.
- **Diseñado para el flujo diario:** **Temas claro y oscuro**, visor de **registros del plugin** en vivo, **9 idiomas de interfaz** (inglés, vietnamita, chino, japonés, coreano, español, francés, alemán, portugués + automático), túneles SSH de salto múltiple, TLS/mTLS y almacenamiento de credenciales en el llavero del sistema operativo.

---

<a id="supported-databases"></a>
## Bases de datos compatibles

**Integrados (12):** SQLite · PostgreSQL · MySQL · MariaDB · CockroachDB · ClickHouse · Redis · LibSQL / Turso · Cloudflare D1 · SQL Server (MSSQL) · Oracle Database · MongoDB

**Controladores BYOD locales (7):** DuckDB · Snowflake · Google BigQuery · Apache Cassandra · Elasticsearch · Neo4j · Adaptador personalizado

> Para usar un motor BYOD, abre **Nueva conexión** o el **Gestor de controladores** para instalar localmente su paquete de Node.js y confiar en la carpeta del controlador.

---

## Instalación e inicio rápido

- **Orca Directory:** **[Instalar Datanoa Studio en Orca →](https://orca.dev/plugins/thanhh2615.datanoa?catalog=community)** o busca **`Datanoa Studio`** en **Settings → Plugins → Community Plugins**.
- **Orca CLI:**
  ```bash
  orca plugin install https://github.com/Thanhh2615/datanoa#v1.4.1
  ```

1. Abre **Datanoa Studio** (`+` → **Datanoa Studio**, o abre cualquier archivo `.sql` / `.datanoa`) o activa el panel lateral **Datanoa** en la barra derecha.
2. Haz clic en **`+ Conectar`**, pega cualquier URI de base de datos o pulsa **Detección automática** para importar conexiones desde `.env`, Docker Compose o archivos `.db` / `.sqlite` locales.

---

## Capturas de pantalla

### Vista dividida — Consola SQL, autocompletado fantasma con IA, transacciones e inspector JSON
<p align="center">
  <img src="../images/studio-split-view.webp" alt="Vista dividida de Datanoa Studio con consola SQL, autocompletado en línea con IA, transacciones manuales, cuadrícula de datos e inspector de valores JSON" width="100%" />
</p>

### Diagrama ER interactivo — Insignias PK/FK/UK, relaciones Crow's Foot y exportación
<p align="center">
  <img src="../images/er-diagram.webp" alt="Diagrama ER interactivo de Datanoa con relaciones Crow's Foot y exportación a SVG, PNG, Mermaid y DOT" width="100%" />
</p>

### Árbol Visual EXPLAIN y análisis de planes de ejecución con IA
<p align="center">
  <img src="../images/visual-explain.webp" alt="Árbol Visual EXPLAIN de Datanoa con insignias de cuellos de botella, sugerencias de índices faltantes y análisis de planes con IA" width="100%" />
</p>

### Gestor de conexiones — 19 motores, carpetas y detección automática
<p align="center">
  <img src="../images/studio-connection-modal.webp" alt="Gestor de conexiones de Datanoa con 12 motores integrados, 7 controladores BYOD, carpetas y detección automática del espacio de trabajo" width="100%" />
</p>

### Diseñador visual de tablas y vista previa de SQL de migración
<p align="center">
  <img src="../images/schema-designer.webp" alt="Diseñador de tablas de Datanoa con ediciones preparadas de columnas, índices y claves foráneas y vista previa de SQL de migración en vivo" width="100%" />
</p>

### Tema claro — Selector rápido de tablas, columnas fijadas y resaltado condicional
<p align="center">
  <img src="../images/studio-light-theme.webp" alt="Tema claro de Datanoa Studio con selector rápido de tablas, columnas fijadas y resaltado condicional" width="100%" />
</p>

### Panel lateral acoplado — Explorador de esquemas, ediciones preparadas y Visual EXPLAIN
<p align="center">
  <img src="../images/side-panel-explorer.webp" alt="Panel lateral acoplado de Datanoa con explorador de esquemas, ediciones preparadas en cuadrícula, agregados en vivo y Visual EXPLAIN" width="100%" />
</p>

---

## Servidor MCP local (opcional)

Activa el servidor MCP local integrado para que los agentes locales de programación con IA inspeccionen esquemas y ejecuten consultas en los 12 motores integrados (`list_connections`, `list_databases`, `list_schemas`, `list_objects`, `describe_object`, `get_table_ddl`, `browse_table`, `count_rows`, `explain_query`, `read_sql`, `write_sql`, `read_nosql`, `write_nosql`).

1. Abre la **Configuración de MCP local** desde el menú de ajustes del panel lateral o el botón **`MCP`** de la barra de estado en Studio, activa el servidor y guarda.
2. Configura el acceso por conexión (**Bloqueado**, **Solo lectura** o **Lectura y escritura**) y genera un token de cliente.
3. Añade Datanoa a la configuración de tu cliente MCP:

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

Por defecto, toda operación de escritura requiere tu aprobación interactiva dentro de Datanoa.

---

## Atajos de teclado

| Atajo | Acción |
|---|---|
| `Ctrl+Enter` / `Cmd+Enter` | Ejecutar SQL en el cursor o la selección (`Ctrl+Shift+Enter` ejecuta todo) |
| `Tab` | Aceptar autocompletado fantasma de IA o sangrar |
| `Alt+\` | Activar edición de sentencia en línea con IA |
| `Ctrl+Right` / `Ctrl+Alt+Right` | Aceptar la siguiente palabra / siguiente línea del autocompletado de IA |
| `Shift+Alt+F` | Formatear SQL |
| `Ctrl+S` / `Cmd+S` | Aplicar ediciones de datos preparadas o migración de esquema |
| `Ctrl+K` / `Ctrl+P` | Paleta de comandos / Selector rápido de tablas |
| `Ctrl+Click` (o `↗`) | Saltar a la fila referenciada por clave foránea |

---

## Seguridad y privacidad

- **Credenciales en el llavero del sistema:** Las contraseñas de bases de datos, tokens, secretos SSH y claves API de IA permanecen en el llavero del sistema operativo de Orca — nunca en archivos de proyecto en texto plano.
- **Conexiones seguras:** Compatible con TLS/mTLS y túneles SSH de salto múltiple con verificación de clave de host.
- **Modo solo lectura:** Protege contra escrituras accidentales en la interfaz y solicita confirmación antes de sentencias distintas de `SELECT` o con efectos secundarios. Para bases de datos de producción, conéctate siempre con una cuenta de solo lectura.
- **IA opcional y cero telemetría:** Las funciones de IA y el servidor MCP local están desactivados por defecto, las solicitudes de IA nunca envían filas de tablas y Datanoa no envía telemetría.

---

## Contribuciones y licencia

- Reporta errores o solicita funciones desde la app (**Comentarios**) o en [GitHub Issues](https://github.com/Thanhh2615/datanoa/issues/new/choose).
- Guía de desarrollo: [CONTRIBUTING.md](../CONTRIBUTING.md) · Avisos de terceros: [THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
- Publicado bajo la [Licencia MIT](../LICENSE). Copyright © 2026 Thanhh2615.
