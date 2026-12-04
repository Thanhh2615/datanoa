<p align="center">
  <img src="../assets/icon.png" alt="Logotipo de Datanoa" width="88" height="88" />
</p>

<h1 align="center">Datanoa Studio — Cliente de bases de datos y SQL Studio para Orca</h1>

<p align="center">
  <strong>Conecta, consulta, visualiza y edita en 12 motores integrados (SQLite, PostgreSQL, MySQL, MariaDB, CockroachDB, ClickHouse, Redis, LibSQL/Turso, Cloudflare D1, MSSQL, Oracle, MongoDB) + 7 controladores BYOD — directamente dentro de Orca.</strong>
</p>

<p align="center">
  <a href="https://orca.dev/plugins/thanhh2615.datanoa?catalog=community"><img src="https://img.shields.io/badge/Install%20in%20Orca-Directory-38bdf8?style=flat-square&labelColor=141414" alt="Instalar en Orca" /></a>
  <a href="https://orca.dev/plugins/thanhh2615/datanoa"><img src="https://img.shields.io/badge/Orca%20Directory-Listed-22c55e?style=flat-square&labelColor=141414" alt="Publicado en el directorio de Orca" /></a>
  <a href="https://orca.dev"><img src="https://img.shields.io/badge/Orca-%3E%3D1.4.248-000000?style=flat-square&logoColor=white&labelColor=141414&color=38bdf8" alt="Orca >=1.4.248" /></a>
  <a href="#bases-de-datos-compatibles"><img src="https://img.shields.io/badge/Databases-12%20Built--In%20%2B%207%20BYOD-4ade80?style=flat-square&labelColor=141414" alt="12 motores de bases de datos integrados + 7 BYOD" /></a>
  <a href="../LICENSE"><img src="https://img.shields.io/badge/License-MIT-e6e6e6?style=flat-square&labelColor=141414" alt="Licencia MIT" /></a>
  <a href="https://github.com/Thanhh2615/datanoa/issues/new/choose"><img src="https://img.shields.io/badge/Feedback-Report%20Bug%20%2F%20Request%20Feature-fbbf24?style=flat-square&labelColor=141414" alt="Reportar error / Solicitar función" /></a>
</p>

<p align="center">

🌐 **Idiomas:** [English](../README.md) · [Tiếng Việt](README.vi.md) · [中文](README.zh.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · **Español** · [Français](README.fr.md) · [Deutsch](README.de.md) · [Português](README.pt.md)

</p>

<p align="center">
  <img src="../images/cover.webp" alt="Datanoa Studio — Cliente de bases de datos y SQL Studio para Orca" width="100%" />
</p>

---

## Aspectos destacados (v1.4.0)

- **19 motores de bases de datos (12 integrados + 7 BYOD):** Sin binarios externos para SQLite, PostgreSQL, MySQL, MariaDB, CockroachDB, ClickHouse, Redis, LibSQL/Turso, Cloudflare D1, SQL Server (MSSQL), Oracle y MongoDB — además de 7 ranuras para controladores BYOD locales (DuckDB, Snowflake, BigQuery, Cassandra, Elasticsearch, Neo4j y adaptador personalizado).
- **Servidor MCP local opcional (13 herramientas × 12 motores):** Desactivado por defecto. Servidor MCP HTTP con streaming exclusivo en loopback (`127.0.0.1`), con verificación de usuario del sistema operativo, tokens portadores con alcance y hash SHA-256 por cliente, políticas por conexión (`Bloqueado` / `Solo lectura` / `Lectura y escritura`), diálogos interactivos de aprobación de escritura con cierre seguro (*fail-closed*; `autoApproveWrites` está desactivado por defecto y nunca omite los permisos del cliente ni el modo de solo lectura del perfil) y un indicador pasivo **`MCP` (`local-mcp`)** en la barra de estado de Orca.
- **Interfaz localizada en 9 idiomas (`Automático` + 9 idiomas):** Traducción completa en Studio a pantalla completa y en el panel lateral acoplado (`English`, `Tiếng Việt`, `中文`, `日本語`, `한국어`, `Español`, `Français`, `Deutsch`, `Português`, además de `Automático` siguiendo el idioma de la interfaz de Orca), impulsada por paquetes en tiempo de ejecución compilados y compatibles con CSP, con cambio en vivo sin recargar desde la **barra de estado de Studio**, el menú **`Herramientas y ajustes` del panel lateral** (icono de configuración) o la **Paleta de comandos (`Ctrl+K`)**.
- **Defensa en profundidad para solo lectura en producción y privacidad sin almacenamiento de filas:** Las anulaciones conflictivas de solo lectura en el arranque o la URI se rechazan con cierre seguro (*fail-closed*); las sentencias que no son `SELECT` o las funciones SQL con posibles efectos secundarios solicitan confirmación explícita (el modo de solo lectura en el cliente es defensa en profundidad: la seguridad en producción siempre requiere una cuenta de base de datos con permisos de solo lectura). Las filas de tablas, los resultados de consultas y las cargas útiles de EXPLAIN **nunca se guardan en `localStorage`** (las filas en caché heredadas se depuran automáticamente; las cachés de sesión en memoria se limpian al cerrar, desconectar o eliminar un perfil), con saneamiento recursivo de credenciales en errores, URIs, SQL y Redis.
- **Arquitectura visual de bases de datos y análisis de consultas:** **Diagramas ER** interactivos (grafo de claves foráneas, búsqueda en vivo, colapso de tablas intermedias, posiciones guardadas y exportación a `.mmd`/`.gv`/`.svg`/`.png`) y **árboles Visual EXPLAIN** en SVG sin conexión (multimotor, incluido `SHOWPLAN` de MSSQL, insignias de cuellos de botella, `Copiar SVG`, `Plan sin procesar` y **Analizar con IA**).
- **Consola SQL, transacciones manuales, consultas guardadas y registros del plugin:** Hasta 20 pestañas persistentes de CodeMirror 6 en **Studio a pantalla completa** (`.datanoa`/`.sql`) y en el **panel lateral acoplado**, autocompletado consciente del esquema, **mapa de teclas Vim** opcional (`NORMAL`/`INSERT`/`VISUAL`), atajos personalizables, parámetros enlazados (`?`, `{{name}}`, `${name}`, `:name`, `@name`, `$1`), diagnósticos en tiempo real, formateador (`Shift+Alt+F`), biblioteca de **Consultas guardadas** y **transacciones manuales** (con interruptor de Auto-Commit y protección de reversión al descargar la vista) tanto en Studio como en el panel lateral, avisos para SQL destructivo y un visor en tiempo real de **Registros del plugin** con datos sensibles saneados.
- **Asistente SQL de IA con doble rol (opcional):** Desactivado por defecto (`aiEnabled: false`, `aiExplainEnabled: false`). Compatible con endpoints de OpenAI, Anthropic, Ollama y Mistral Codestral FIM (`7` preajustes), con modelos y claves en el llavero del SO compartidos o separados por rol, **autocompletado fantasma en línea** (`Tab`), ediciones multifragmento **Mini-NEP** en línea (`Alt+\`) con comprobación gramatical AST en el worker, **`Corregir con IA`**, **Analizar EXPLAIN con IA** (9 idiomas + automático), ocultación de credenciales y `aiPolicy` con cierre seguro para entornos `prod`.
- **Cuadrícula de datos virtualizada con streaming, herramientas de esquema y seguridad:** Desplazamiento virtual con carga paginada acotada por bloques, **Gestor de columnas** (filtrar, mostrar/ocultar, reordenar arrastrando o con `Alt+Arrow`, fijar hasta 2/3 del ancho del visor, **Ajustar celdas** + límite de líneas y **Resaltado condicional**), vista de fila transpuesta, ediciones en línea preparadas + `Vista DML`, agregaciones en vivo, salto por clave foránea (`Ctrl+Click`/`↗`), Inspector JSON/de valores con `BIGINT` sin pérdida, importación `CSV`/`TSV`/`JSON`/`NDJSON` (+ `COPY` en streaming para PostgreSQL), exportación `CSV`/`TSV`/`JSON`/`NDJSON`/`SQL`/`Markdown`, reordenamiento por arrastre de conexiones y carpetas, **Diseñador de tablas** con vista previa SQL de migración, **túneles de salto SSH** multisalto (0–4 saltos mediante `ssh2` integrado + diálogo de confianza `~/.ssh/known_hosts`), **TLS/mTLS** con cierre seguro (incluido MSSQL `strict` TDS 8.0) y **Autodetección del espacio de trabajo** (`.env`, Docker Compose en 10 motores y archivos locales `.db`/`.sqlite`).

---

## Bases de datos compatibles

### Motores integrados (12)

| Motor | Puerto predeterminado | Transporte y seguridad | Aspectos destacados |
|---|---|---|---|
| **SQLite** | Local / `:memory:` | Detección local de `.db` / `.sqlite` / `.sqlite3` | Transacciones, migraciones con reconstrucción de tablas (`GENERATED`, `CHECK`, `STRICT`, `WITHOUT ROWID`) |
| **PostgreSQL** | `5432` | Auto-SSL, TLS/mTLS con cierre seguro, túnel SSH | Explorador multiesquema, cancelación de consultas, `EXPLAIN`, transacciones con puntos de guardado, importación en streaming `COPY` |
| **MySQL** | `3306` | Auto-SSL, TLS/mTLS con cierre seguro, túnel SSH | Conexiones agrupadas (pool), cancelación de consultas, `EXPLAIN`, transacciones |
| **MariaDB** | `3306` | Auto-SSL, TLS/mTLS con cierre seguro, túnel SSH | Introspección de catálogo, `EXPLAIN`, transacciones, Diseñador de tablas |
| **CockroachDB** | `26257` | TLS por defecto, TLS/mTLS personalizado, túnel SSH | Compatibilidad con URIs de clúster, transacciones distribuidas, `EXPLAIN` |
| **ClickHouse** | `8123` / `8443` | HTTP(S), Auto-HTTPS, TLS/mTLS, túnel SSH | Consultas en streaming, mutaciones verificadas, inserciones por bloques, `EXPLAIN` |
| **Redis** | `6379` | TCP / TLS (`rediss://`), TLS/mTLS, túnel SSH | Explorador del espacio de claves con `SCAN` (`db0`–`db15`), inspector de tipos, ejecutor de comandos |
| **LibSQL / Turso** | `443` | HTTPS / `libsql://` (token en el llavero) | Escrituras en pipeline por lotes, esquema compatible con SQLite y `EXPLAIN` |
| **Cloudflare D1** | `443` | API HTTPS (`d1://`, token en el llavero) | Confirmaciones REST por lotes, análisis de `BIGINT` sin pérdida, esquema y `EXPLAIN` |
| **SQL Server (MSSQL)** | `1433` | TLS/mTLS + TDS 8.0 `strict`, túnel SSH | `mssql`/`tedious` integrados, lotes `GO`, transacciones agrupadas, `SET SHOWPLAN_XML` / `SHOWPLAN_ALL` |
| **Oracle Database** | `1521` | Thin TCP/TCPS, Easy Connect y TNS, túnel SSH | `oracledb` integrado, scripts PL/SQL y `/`, `EXPLAIN PLAN` |
| **MongoDB** | `27017` | `mongodb://` y `mongodb+srv://`, TLS/mTLS, SSH | `mongodb` integrado, consola MQL, transacciones, cuadrícula BSON, `explain()` |

### Motores BYOD locales (7 ranuras de controlador)

Amplía Datanoa con adaptadores de Node.js instalados localmente — sin descargas automáticas por red:

| Ranura | Puerto predeterminado | Paquete inicial |
|---|---|---|
| **DuckDB** (`duckdb`) | Archivo local | `@duckdb/node-api` |
| **Snowflake** (`snowflake`) | `443` | `snowflake-sdk` |
| **Google BigQuery** (`bigquery`) | `443` | `@google-cloud/bigquery` |
| **Apache Cassandra** (`cassandra`) | `9042` | `cassandra-driver` |
| **Elasticsearch** (`elasticsearch`) | `9200` | `@elastic/elasticsearch` |
| **Neo4j** (`neo4j`) | `7687` | `neo4j-driver` |
| **Adaptador personalizado** (`custom`) | `5432` | Módulo `IDatabaseDriver` personalizado |

> **Configuración y confianza:** Abre **Nueva conexión** o **Gestor de controladores** -> **Crear carpeta y copiar cmd** (`npm install --ignore-scripts`) -> inspecciona el SHA-256 -> **Confiar y verificar**. El SHA-256 verifica los bytes del archivo de entrada; las importaciones relativas y `node_modules` dentro de la carpeta se cargan mediante Node una vez otorgada la confianza.

---

## Instalación e inicio rápido

- **Directorio de Orca:** **[Abrir e instalar Datanoa Studio en Orca →](https://orca.dev/plugins/thanhh2615.datanoa?catalog=community)** ([página del directorio](https://orca.dev/plugins/thanhh2615/datanoa)), o busca **`Datanoa Studio`** en **Settings → Plugins → Community Plugins**.
- **CLI de Orca:**
  ```bash
  orca plugin install https://github.com/Thanhh2615/datanoa#v1.4.0
  ```
- **Desarrollo local:** `git clone https://github.com/Thanhh2615/datanoa.git && cd datanoa && npm install && npm run verify && orca plugin dev load .`

1. Abre **Studio a pantalla completa** (`+` -> **Datanoa Studio**, o cualquier archivo `.sql` / `.datanoa`) o el **Panel lateral** (icono **Datanoa** en la barra lateral derecha).
2. Haz clic en **`+ Conectar`**, pega una URI (`postgres://`, `mysql://`, `mssql://`, `oracle://`, `mongodb://`, `redis://`, `libsql://`, `d1://`, `clickhouse://`, `sqlite://`, `duckdb://`, `snowflake://`, `bigquery://`, `cassandra://`, `elasticsearch://`, `neo4j://` o `jdbc:*`), o ejecuta **`Autodetectar (.env, Docker, .db)`**.

---

## Capturas de pantalla

### Vista dividida — Consola SQL, autocompletado fantasma de IA en línea, transacciones e Inspector JSON
<p align="center">
  <img src="../images/studio-split-view.webp" alt="Vista dividida de Datanoa Studio con 5 pestañas de vista, autocompletado fantasma de IA en línea, barra de transacciones manuales, cuadrícula de datos e Inspector de valores JSON" width="100%" />
</p>

### Diagrama ER interactivo — Insignias PK/FK/UK, conectores pata de gallo y exportación de esquema
<p align="center">
  <img src="../images/er-diagram.webp" alt="Diagrama ER interactivo de Datanoa mostrando el grafo de esquema de PostgreSQL, marcadores pata de gallo y exportación a Mermaid/DOT/SVG/PNG" width="100%" />
</p>

### Árbol Visual EXPLAIN y análisis de planes de ejecución con IA
<p align="center">
  <img src="../images/visual-explain.webp" alt="Árbol Visual EXPLAIN de Datanoa resaltando el cuello de botella Seq Scan junto con sugerencias DDL de índices faltantes y análisis del plan de ejecución con IA" width="100%" />
</p>

### Gestor de conexiones — 12 motores integrados + 7 BYOD y autodetección
<p align="center">
  <img src="../images/studio-connection-modal.webp" alt="Gestor de conexiones de Datanoa con 12 motores integrados, 7 controladores BYOD locales, configuración TLS/SSH verificada, carpetas y autodetección del espacio de trabajo" width="100%" />
</p>

### Diseñador visual de tablas y vista previa de migración SQL
<p align="center">
  <img src="../images/schema-designer.webp" alt="Diseñador de tablas del Inspector de esquema de Datanoa mostrando ediciones de columnas preparadas, tipos de datos, claves foráneas, índices y vista previa en vivo de migración SQL" width="100%" />
</p>

### Tema claro — Selector rápido de tablas, columnas fijadas y resaltado condicional
<p align="center">
  <img src="../images/studio-light-theme.webp" alt="Datanoa Studio en tema claro con barra compacta de cambio rápido de tablas, columnas fijadas y resaltado condicional de 3 estados" width="100%" />
</p>

### Panel lateral acoplado — Explorador multimotor, cuadrícula con cambios preparados y Visual EXPLAIN
<p align="center">
  <img src="../images/side-panel-explorer.webp" alt="Panel lateral de Datanoa con explorador de esquemas multimotor, ediciones preparadas en la cuadrícula de datos con agregaciones en vivo y árbol SQL Visual EXPLAIN" width="100%" />
</p>

---

## Atajos de teclado

| Atajo / Gesto | Acción | Ámbito |
|---|---|---|
| `Ctrl+Enter` / `Cmd+Enter` | Ejecutar la sentencia SQL en el cursor o la selección (`Ctrl+Shift+Enter` ejecuta todo) | Consola SQL y Panel lateral |
| `Tab` | Aceptar el autocompletado fantasma / diff de sentencia de IA, activar la IA tras SQL o sangrar | Consola SQL y Panel lateral |
| `Alt+\` | Activar la edición de sentencia con IA (corrección de erratas/gramática Mini-NEP y completado) | Consola SQL y Panel lateral |
| `Ctrl+Right` / `Ctrl+Alt+Right` | Aceptar la siguiente palabra / siguiente línea del autocompletado fantasma de IA | Consola SQL y Panel lateral |
| `Ctrl+F` / `Ctrl+H` | Buscar / Buscar y reemplazar en el editor SQL (`Shift+Alt+F` formatea el SQL) | Studio y Panel lateral |
| `Ctrl+S` / `Cmd+S` | Enviar ediciones de datos preparadas o migración de esquema | Cuadrícula de datos y Diseñador de tablas |
| `Ctrl+K` (`Ctrl+P` en Studio) / `Ctrl+/` | Paleta de comandos (`Ctrl+P`: selector rápido de Studio) / Atajos de teclado | Studio y Panel lateral |
| `Enter` / `F2` / `Delete` | Editar celda en línea / establecer en `NULL` las celdas seleccionadas que admiten nulos | Cuadrícula de datos y Panel lateral |
| `Ctrl+Click` (o `↗`) | Saltar a la fila referenciada por clave foránea (`Escape` cierra o descarta) | Cuadrícula de datos y Panel lateral |

---

## Seguridad, privacidad y capacidades

Datanoa se ejecuta como un plugin `trusted-worker` de Orca con almacenamiento de privilegio mínimo estricto y cero telemetría:

| Capacidad | Propósito |
|---|---|
| `storage:own` | Perfiles de conexión, consultas guardadas, historial de consultas, estado visual de la cuadrícula, posiciones de diseño ER, registros de confianza BYOD y estado de sesión. |
| `secrets:own` | Contraseñas, tokens, frases de contraseña TLS, secretos SSH por salto y claves API de IA vinculadas al host en el llavero del SO de Orca. |
| `workspace:read` | Escanea `.env`, `docker-compose*.yml`/`compose*.yml` y archivos SQLite `.db` locales a petición del usuario. |
| `workspace:write` | Escribe sesiones `.datanoa/`, exportaciones solicitadas por el usuario (datos, DDL, ER `.mmd`/`.gv`/`.svg`/`.png`) y plantillas de controladores BYOD. |
| `settings:own` | Lee `uiLanguage` (`auto` + 9 idiomas), `maxRows` (`1–50000`), `queryTimeoutSeconds` (`1–110`), ajustes de IA (`aiEnabled: false`, `aiExplainEnabled: false` por defecto) y mapas de teclas. |

### Flujo de datos y salvaguardas

- **Privacidad y política de IA:** Ambos roles de IA están **desactivados por defecto** (`aiEnabled: false`, `aiExplainEnabled: false`). El completado en línea y `EXPLAIN`/`Corregir con IA` envían únicamente un contexto SQL/de plan acotado e identificadores de esquema relevantes filtrados — nunca filas de tabla sin procesar. Las claves API quedan vinculadas al host en el llavero del SO (se bloquean redirecciones `3xx`, direcciones IP de metadatos en la nube y `http://` que no sea loopback), los escáneres de secretos fallan de forma segura (*fail-closed*) ante credenciales activas, `aiPolicy` asigna por defecto `ask` (`Permitir` / `Preguntar` / `Nunca`) a las conexiones `prod`/`production`, y los endpoints locales de loopback nunca redirigen automáticamente ediciones en segundo plano a endpoints remotos en la nube.
- **Transporte, solo lectura y guardas de ejecución:** Los túneles de salto SSH multisalto se ejecutan en el mismo proceso mediante `ssh2` en JavaScript puro, con verificación de `~/.ssh/known_hosts` y bloqueo de entradas `@revoked` (sin procesos hijo de `ssh` ni ejecución de `~/.ssh/config`). TLS funciona con cierre seguro (`verify-full` / MSSQL `strict` TDS 8.0), sondeo sin credenciales y cero opciones para omitir errores graves de certificado. El **modo de solo lectura** actúa como defensa en profundidad en el cliente: aplica listas de permitidos por consulta/controlador, rechaza de forma segura opciones de escritura conflictivas en el arranque o la URI al guardar/probar/conectar y marca sentencias no `SELECT` o funciones SQL con posibles efectos secundarios con una solicitud de confirmación explícita — **la seguridad en producción siempre requiere una cuenta de base de datos con permisos de solo lectura**. Las consultas destructivas piden confirmación; las filas de tablas en vivo, los resultados SQL y las cargas útiles de EXPLAIN **nunca se guardan en `localStorage`** (las filas en caché heredadas se eliminan automáticamente al cargar, y las cachés de sesión en memoria se vacían al cerrar la vista, desconectar o borrar el perfil); además, los diagnósticos, el historial y los registros aplican automáticamente saneamiento recursivo de credenciales en errores, URIs, SQL y Redis.
- **Registros del plugin y diagnósticos:** Inspecciona en directo los registros saneados del worker y de los controladores desde **Panel lateral → menú `Herramientas y ajustes` (icono de configuración) → Registros del plugin** o desde la barra de estado de **Studio a pantalla completa** / Paleta de comandos (`Ctrl+K`), con filtros por nivel, insignias de errores/advertencias sin leer y acciones para limpiar y copiar.
- **Archivos locales y autodetección:** Cuando el usuario inicia explícitamente **Autodetectar**, la detección de Docker Compose lee los archivos Compose/dotenv del espacio de trabajo y, si el CLI de Docker está instalado, ejecuta opcionalmente `docker ps` / `docker inspect` de solo lectura (sin shell). Las copias de seguridad del estado de la interfaz sin secretos (`~/.datanoa/workspace-backup.json`, `0o600`, cero contraseñas ni tokens) y las plantillas de controladores BYOD creadas por el usuario (`~/.datanoa/drivers/`) utilizan escrituras atómicas protegidas contra enlaces simbólicos.

---

## Servidor MCP local (opcional)

Datanoa incluye un servidor local opcional de **Model Context Protocol (MCP)** (**desactivado por defecto**) para que los agentes de programación con IA locales puedan inspeccionar esquemas y ejecutar consultas acotadas bajo políticas estrictas. El worker abre sesiones de base de datos independientes en lugar de usar las transacciones del editor. Cuando es necesario, utiliza las credenciales configuradas en el llavero del SO de Orca; los clientes MCP nunca reciben esas credenciales.

### Activación y modelo de seguridad

1. Abre la configuración del **Servidor MCP local** desde **Panel lateral de Datanoa → menú `Herramientas y ajustes` (icono de configuración) → Configuración de MCP local**, o en **Studio a pantalla completa** mediante el botón **`MCP`** en la esquina inferior derecha de la barra de estado / Paleta de comandos (`Ctrl+K`). Una vez habilitado y a la escucha, el indicador pasivo **`MCP` (`local-mcp`)** aparece automáticamente en la barra de estado de Orca.
2. Marca **Habilitar servidor MCP local**, elige un puerto loopback (por defecto `38337`, rango `1024–65535`) y haz clic en **Guardar**. El endpoint es `http://127.0.0.1:<port>/mcp` y acepta peticiones JSON `POST` para MCP Streamable HTTP `2025-11-25` y `2025-06-18`. Una petición `GET` autenticada devuelve `405`.
3. Configura la política de cada conexión como **Bloqueado**, **Solo lectura** (predeterminada) o **Lectura y escritura**. MCP excluye perfiles con `workspaceScope`, `sshEnabled` u `options` personalizadas, así como los controladores BYOD. Un perfil guardado con `readOnly: true` puede recibir acceso de lectura y siempre rechaza escrituras.
4. Crea un cliente MCP y concédele explícitamente acceso a las conexiones que necesite. Datanoa muestra una sola vez el token portador `base64url` de 32 bytes y almacena únicamente su resumen SHA-256.
5. El listener loopback acepta `Host: 127.0.0.1:<port>` o `Host: localhost:<port>` y rechaza cualquier petición que incluya una cabecera `Origin`. Verifica el usuario del SO que se conecta (SID en Windows, UID en Linux y macOS) y exige un token portador de cliente válido.

Las lecturas se ejecutan directamente en perfiles con permiso explícito y no bloqueados. Las lecturas SQL pasan por la compuerta de sentencias y utilizan aislamiento de solo lectura del motor o controles de lectura específicos del motor, tal como se detalla más abajo. Las lecturas en MongoDB y Redis utilizan operaciones estructuradas y acotadas.

De forma predeterminada, cada sentencia `write_sql` y cada operación `write_nosql` requiere una nueva aprobación interactiva en **un Panel lateral de Datanoa o en Studio a pantalla completa visibles** (tiempo límite de 45 segundos). La vista previa de aprobación antepone `[DESTRUCTIVE]` a operaciones como `DROP`, `TRUNCATE` y `DELETE` o `UPDATE` sin filtro; pulsar Escape, rechazar o agotar el tiempo cancela la solicitud e inicia un enfriamiento de 60 segundos. Opcionalmente puedes activar **Aprobar automáticamente operaciones de escritura (omitir confirmación)** (desactivado por defecto) en la configuración de **Servidor MCP local**; cuando está activo, los clientes MCP autorizados pueden ejecutar `write_sql` y `write_nosql` —incluidas sentencias destructivas— sin confirmaciones interactivas. En ambos modos se siguen aplicando estrictamente los permisos del cliente, la protección de perfil `!readOnly` y la política de conexión `readWrite`.

### Configuración del cliente (cabeceras protegidas de Orca)

Nunca guardes tokens portadores en `orca-plugin.json` ni en archivos del proyecto bajo control de versiones. El fragmento JSON dentro de **Configuración de MCP local** genera `"type": "http"` e interpola temporalmente un token de un solo uso recién creado únicamente mientras el aviso del token permanece abierto (volviendo a `<YOUR_MCP_TOKEN>` al cerrarlo o descartarlo). Para configuraciones persistentes de clientes, sustituye el marcador por `${env:DATANOA_MCP_TOKEN}` o utiliza **cabeceras protegidas de Orca**:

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

### Matriz de capacidades de los 12 motores

MCP registra **13 herramientas**.

- Descubrimiento y catálogo — `list_connections`, `list_databases`, `list_schemas`, `list_objects`, `describe_object`, `get_table_ddl`
- SQL — `browse_table`, `count_rows`, `explain_query`, `read_sql`, `write_sql`
- NoSQL — `read_nosql`, `write_nosql`

Las herramientas SQL filtran una única sentencia nativa de hasta 100 KiB (con peticiones HTTP limitadas a 256 KiB, respuestas de herramientas a 2 MiB y cargas útiles de celdas o binarias truncadas a 64 KiB). `read_sql` acepta `maxRows` de 1 a 50 (por defecto 20), y `browse_table` acepta `limit` de 1 a 1000 (por defecto 100). La disponibilidad de catálogo y planes varía según el motor y el tipo de objeto. Cada conexión utiliza la cuenta de base de datos, el rol y los permisos de esquema configurados.

| Motor | Acceso MCP | Comportamiento del motor |
|---|---|---|
| **SQLite** | Lectura y escritura protegida | Worker de Node aislado con un descriptor de archivo en solo lectura para lecturas y un autorizador. Admite archivos locales, claves foráneas, vistas, disparadores, JSON y BLOBs. |
| **PostgreSQL** | Lectura y escritura protegida | Cursores acotados en transacciones de solo lectura y protocolo extendido para escrituras. Admite roles y esquemas de aplicación, claves foráneas, JSONB, BYTEA, vistas y seguridad a nivel de fila (RLS). |
| **CockroachDB** | Lectura y escritura protegida | Protocolo de red de PostgreSQL con cursores acotados y transacciones de solo lectura. Utiliza la base de datos, los roles y los esquemas seleccionados. |
| **MySQL** | Lectura y escritura protegida | Transacciones dedicadas de solo lectura para consultas de lectura. Utiliza la cuenta configurada y la base de datos seleccionada, incluidas claves foráneas, vistas y JSON. |
| **MariaDB** | Lectura y escritura protegida | Transacciones dedicadas de solo lectura y transmisión acotada de resultados. Utiliza la cuenta configurada y la base de datos seleccionada, incluidas claves foráneas y vistas. |
| **SQL Server (MSSQL)** | Lectura y escritura protegida | Transacciones fijadas a la base de datos, límites de filas y rollback para lecturas. Admite tablas calificadas por esquema, vistas y permisos de base de datos, incluido RLS. |
| **Oracle Database** | Lectura y escritura protegida | Las sesiones Thin usan `SET TRANSACTION READ ONLY` para lecturas. Utiliza el usuario, contenedor, permisos de esquema y vistas configurados. |
| **ClickHouse** | Lectura y escritura protegida | Fuerza `readonly=1` y `max_result_rows` en lecturas (las cuentas que impiden modificar esos ajustes fallan de forma segura con error en lugar de eliminar los ajustes de solo lectura). Admite tablas MergeTree y DDL. |
| **Cloudflare D1** | Lectura y escritura protegida | Una sentencia por POST a un endpoint HTTPS `/query` fijado y verificado; MCP local requiere un UUID de base de datos de Cloudflare D1 (no el nombre de la base de datos). Admite claves foráneas, disparadores, columnas generadas y vistas. Las escrituras requieren un token de API **D1 Write**. |
| **LibSQL / Turso Cloud alojado** | Lectura y escritura protegida | Transacciones Hrana para lecturas con rollback y cierre del stream. Admite endpoints loopback HTTP/HTTPS y alojados `libsql://` o `https://*.turso.io` sobre HTTPS verificado con validación de origen de réplica. Las escrituras requieren un token con permisos de escritura en Turso. |
| **MongoDB** | Lectura y escritura protegida | Admite `mongodb+srv://` y operaciones estructuradas acotadas, incluyendo `find`, `countDocuments` y `aggregate` seguro y acotado. Las escrituras incluyen `insertOne`, `updateOne` y `deleteOne` dirigidos por ID para actualizaciones y eliminaciones. |
| **Redis** | Lectura y escritura protegida | Utiliza el índice de base de datos seleccionado y los permisos ACL. Admite lecturas estándar de claves, `SCAN` acotado y mutaciones estructuradas como `SET`, `HSET`, `DEL` y `EXPIRE`. |

Para una conexión alojada en Turso, ejecuta `turso auth login`, usa `turso db show <name>` para obtener la URL de la base de datos y luego ejecuta `turso db tokens create <name>` y guarda el token resultante en la configuración de conexión de Datanoa.

---

## Comentarios y licencia

- Usa la acción integrada **`Comentarios`** (**barra de estado de Studio** o **Panel lateral → menú `Herramientas y ajustes` (icono de configuración) → Comentarios y errores**) o abre una incidencia en **[github.com/Thanhh2615/datanoa/issues](https://github.com/Thanhh2615/datanoa/issues/new/choose)**.
- Consulta [CONTRIBUTING.md](../CONTRIBUTING.md) y [THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
- Publicado bajo la [Licencia MIT](../LICENSE). Copyright © 2026 Thanhh2615.
