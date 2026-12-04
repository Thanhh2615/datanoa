<p align="center">
  <img src="../assets/icon.png" alt="Logo do Datanoa" width="88" height="88" />
</p>

<h1 align="center">Datanoa Studio — Cliente de banco de dados e SQL Studio para o Orca</h1>

<p align="center">
  <strong>Conecte, consulte, visualize e edite em 12 mecanismos integrados (SQLite, PostgreSQL, MySQL, MariaDB, CockroachDB, ClickHouse, Redis, LibSQL/Turso, Cloudflare D1, MSSQL, Oracle, MongoDB) + 7 drivers BYOD — diretamente dentro do Orca.</strong>
</p>

<p align="center">
  <a href="https://orca.dev/plugins/thanhh2615.datanoa?catalog=community"><img src="https://img.shields.io/badge/Install%20in%20Orca-Directory-38bdf8?style=flat-square&labelColor=141414" alt="Instalar no Orca" /></a>
  <a href="https://orca.dev/plugins/thanhh2615/datanoa"><img src="https://img.shields.io/badge/Orca%20Directory-Listed-22c55e?style=flat-square&labelColor=141414" alt="Listado no Diretório do Orca" /></a>
  <a href="https://orca.dev"><img src="https://img.shields.io/badge/Orca-%3E%3D1.4.248-000000?style=flat-square&logoColor=white&labelColor=141414&color=38bdf8" alt="Orca >=1.4.248" /></a>
  <a href="#bancos-de-dados-compatíveis"><img src="https://img.shields.io/badge/Databases-12%20Built--In%20%2B%207%20BYOD-4ade80?style=flat-square&labelColor=141414" alt="12 mecanismos de banco de dados integrados + 7 BYOD" /></a>
  <a href="../LICENSE"><img src="https://img.shields.io/badge/License-MIT-e6e6e6?style=flat-square&labelColor=141414" alt="Licença MIT" /></a>
  <a href="https://github.com/Thanhh2615/datanoa/issues/new/choose"><img src="https://img.shields.io/badge/Feedback-Report%20Bug%20%2F%20Request%20Feature-fbbf24?style=flat-square&labelColor=141414" alt="Relatar bug / Solicitar recurso" /></a>
</p>

<p align="center">

🌐 **Idiomas:** [English](../README.md) · [Tiếng Việt](README.vi.md) · [中文](README.zh.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · **Português**

</p>

<p align="center">
  <img src="../images/cover.webp" alt="Datanoa Studio — Cliente de banco de dados e SQL Studio para o Orca" width="100%" />
</p>

---

## Destaques (v1.4.0)

- **19 mecanismos de banco de dados (12 integrados + 7 BYOD):** Nenhum binário externo necessário para SQLite, PostgreSQL, MySQL, MariaDB, CockroachDB, ClickHouse, Redis, LibSQL/Turso, Cloudflare D1, SQL Server (MSSQL), Oracle e MongoDB — além de 7 slots para drivers BYOD locais (DuckDB, Snowflake, BigQuery, Cassandra, Elasticsearch, Neo4j e adaptador personalizado).
- **Servidor MCP local opcional (13 ferramentas × 12 mecanismos):** Desativado por padrão. Servidor MCP HTTP com streaming exclusivo em loopback (`127.0.0.1`), com verificação do par do sistema operacional, tokens bearer com escopo e hash SHA-256 por cliente, políticas por conexão (`Bloqueado` / `Somente leitura` / `Leitura e escrita`), modais interativos de aprovação de gravação com falha segura (*fail-closed*; `autoApproveWrites` desativado por padrão — nunca ignora permissões de cliente nem o modo somente leitura do perfil) e um indicador passivo **`MCP` (`local-mcp`)** na barra de status do Orca.
- **Interface localizada em 9 idiomas (`Automático` + 9 idiomas):** Tradução completa no Studio em tela cheia e no painel lateral acoplado (`English`, `Tiếng Việt`, `中文`, `日本語`, `한국어`, `Español`, `Français`, `Deutsch`, `Português`, além de `Automático` acompanhando a interface do Orca), alimentada por pacotes de execução compilados e compatíveis com CSP, alternável ao vivo sem recarregar pela **barra de status do Studio**, pelo menu **`Ferramentas e configurações` do painel lateral** (ícone de configurações) ou pela **Paleta de comandos (`Ctrl+K`)**.
- **Defesa em profundidade para somente leitura em produção e privacidade sem retenção de linhas:** Sobrescritas conflitantes de somente leitura na inicialização ou na URI são rejeitadas com falha segura (*fail-closed*); instruções fora de `SELECT` ou funções SQL potencialmente com efeitos colaterais solicitam confirmação explícita (o modo somente leitura no cliente é defesa em profundidade — a segurança em produção sempre exige uma conta de banco de dados com permissões somente leitura). Linhas de tabela, resultados de consulta e cargas úteis de EXPLAIN **nunca são persistidos em `localStorage`** (linhas em cache herdadas são limpas automaticamente; caches de sessão em memória são descartados ao fechar, desconectar ou excluir o perfil), com remoção recursiva de credenciais em erros, URIs, SQL e Redis.
- **Arquitetura visual de banco de dados e análise de consultas:** **Diagramas ER** interativos (grafo de chaves estrangeiras, busca em tempo real, recolhimento de tabelas de junção, posições salvas, exportação em `.mmd`/`.gv`/`.svg`/`.png`) e **árvores Visual EXPLAIN** em SVG prontas para uso offline (multimecanismo, incluindo `SHOWPLAN` do MSSQL, selos de gargalo, `Copiar SVG`, `Plano bruto` + **Analisar com IA**).
- **Console SQL, transações manuais, Consultas salvas e Registros do plugin:** Até 20 abas persistidas do CodeMirror 6 no **Studio em tela cheia** (`.datanoa`/`.sql`) e no **painel lateral acoplado**, autocompletar ciente do esquema, **mapeamento de teclas Vim** opcional (`NORMAL`/`INSERT`/`VISUAL`), atalhos personalizáveis, parâmetros vinculados (`?`, `{{name}}`, `${name}`, `:name`, `@name`, `$1`), diagnósticos em tempo real, formatador (`Shift+Alt+F`), biblioteca de **Consultas salvas** e **transações manuais** (com alternador de Auto-Commit e proteção de rollback ao fechar) no Studio e no painel lateral, confirmações para SQL destrutivo e um visualizador em tempo real de **Registros do plugin** higienizados.
- **Assistente SQL com IA de papel duplo (opcional):** Desativado por padrão (`aiEnabled: false`, `aiExplainEnabled: false`). Suporta provedores compatíveis com OpenAI, Anthropic, Ollama e Mistral Codestral FIM (`7` predefinições) com modelos e chaves no chaveiro do sistema compartilhados ou separados por papel, **autocompletar fantasma inline** (`Tab`), edições inline multitrecho **Mini-NEP** (`Alt+\`) com verificação gramatical AST no worker, **`Corrigir com IA`**, **Analisar EXPLAIN com IA** (9 idiomas + automático), ocultação de credenciais e `aiPolicy` *fail-closed* para conexões `prod`.
- **Grade de dados virtualizada em streaming, ferramentas de esquema e segurança:** Rolagem virtual com streaming paginado limitado em blocos, **Gerenciador de colunas** (filtrar, mostrar/ocultar, reordenar arrastando ou com `Alt+Arrow`, fixar até 2/3 da largura da janela, **Quebrar células** + limite de linhas, **Destaque condicional**), visualização de linha transposta, edições inline preparadas + `Prévia DML`, agregações em tempo real, salto por chave estrangeira (`Ctrl+Click`/`↗`), Inspetor JSON/de valor `BIGINT` sem perda, importação `CSV`/`TSV`/`JSON`/`NDJSON` (+ streaming `COPY` do PostgreSQL), exportação `CSV`/`TSV`/`JSON`/`NDJSON`/`SQL`/`Markdown`, reordenação de conexões e pastas por arraste, **Designer de tabelas** com prévia SQL de migração, **túneis de salto SSH** multissalto (0–4 saltos via `ssh2` integrado + modal de confiança `~/.ssh/known_hosts`), **TLS/mTLS** *fail-closed* (incluindo MSSQL `strict` TDS 8.0) e **Autodetecção do workspace** (`.env`, Docker Compose em 10 mecanismos, arquivos locais `.db`/`.sqlite`).

---

## Bancos de dados compatíveis

### Mecanismos integrados (12)

| Mecanismo | Porta padrão | Transporte e segurança | Destaques |
|---|---|---|---|
| **SQLite** | Local / `:memory:` | Detecção local de `.db` / `.sqlite` / `.sqlite3` | Transações, migrações com reconstrução de tabela (`GENERATED`, `CHECK`, `STRICT`, `WITHOUT ROWID`) |
| **PostgreSQL** | `5432` | Auto-SSL, TLS/mTLS *fail-closed*, túnel SSH | Navegador multiesquema, cancelamento de consulta, `EXPLAIN`, transações com savepoint, importação em streaming `COPY` |
| **MySQL** | `3306` | Auto-SSL, TLS/mTLS *fail-closed*, túnel SSH | Conexões em pool, cancelamento de consulta, `EXPLAIN`, transações |
| **MariaDB** | `3306` | Auto-SSL, TLS/mTLS *fail-closed*, túnel SSH | Introspecção de catálogo, `EXPLAIN`, transações, Designer de tabelas |
| **CockroachDB** | `26257` | TLS por padrão, TLS/mTLS personalizado, túnel SSH | Suporte a URIs de cluster, transações distribuídas, `EXPLAIN` |
| **ClickHouse** | `8123` / `8443` | HTTP(S), Auto-HTTPS, TLS/mTLS, túnel SSH | Consultas em streaming, mutações verificadas, inserções em blocos, `EXPLAIN` |
| **Redis** | `6379` | TCP / TLS (`rediss://`), TLS/mTLS, túnel SSH | Explorador de espaço de chaves `SCAN` (`db0`–`db15`), inspetor de tipos, executor de comandos |
| **LibSQL / Turso** | `443` | HTTPS / `libsql://` (token no chaveiro) | Gravações em pipeline em lote, esquema compatível com SQLite e `EXPLAIN` |
| **Cloudflare D1** | `443` | API HTTPS (`d1://`, token no chaveiro) | Commits REST em lote, análise de `BIGINT` sem perda, esquema e `EXPLAIN` |
| **SQL Server (MSSQL)** | `1433` | TLS/mTLS + TDS 8.0 `strict`, túnel SSH | `mssql`/`tedious` integrados, lotes `GO`, transações em pool, `SET SHOWPLAN_XML` / `SHOWPLAN_ALL` |
| **Oracle Database** | `1521` | Thin TCP/TCPS, Easy Connect e TNS, túnel SSH | `oracledb` integrado, scripts PL/SQL e `/`, `EXPLAIN PLAN` |
| **MongoDB** | `27017` | `mongodb://` e `mongodb+srv://`, TLS/mTLS, SSH | `mongodb` integrado, console MQL, transações, grade BSON, `explain()` |

### Mecanismos BYOD locais (7 slots de driver)

Estenda o Datanoa com adaptadores Node.js instalados localmente — zero downloads automáticos pela rede:

| Slot | Porta padrão | Pacote inicial |
|---|---|---|
| **DuckDB** (`duckdb`) | Arquivo local | `@duckdb/node-api` |
| **Snowflake** (`snowflake`) | `443` | `snowflake-sdk` |
| **Google BigQuery** (`bigquery`) | `443` | `@google-cloud/bigquery` |
| **Apache Cassandra** (`cassandra`) | `9042` | `cassandra-driver` |
| **Elasticsearch** (`elasticsearch`) | `9200` | `@elastic/elasticsearch` |
| **Neo4j** (`neo4j`) | `7687` | `neo4j-driver` |
| **Adaptador personalizado** (`custom`) | `5432` | Módulo `IDatabaseDriver` personalizado |

> **Configuração e confiança:** Abra **Nova conexão** ou **Gerenciador de drivers** -> **Criar pasta e copiar cmd** (`npm install --ignore-scripts`) -> inspecione o SHA-256 -> **Confiar e verificar**. O SHA-256 verifica os bytes do arquivo de entrada; importações relativas e `node_modules` dentro da pasta são carregados via Node após a aprovação.

---

## Instalação e início rápido

- **Diretório do Orca:** **[Abrir e instalar o Datanoa Studio no Orca →](https://orca.dev/plugins/thanhh2615.datanoa?catalog=community)** ([página no diretório](https://orca.dev/plugins/thanhh2615/datanoa)), ou procure por **`Datanoa Studio`** em **Settings → Plugins → Community Plugins**.
- **CLI do Orca:**
  ```bash
  orca plugin install https://github.com/Thanhh2615/datanoa#v1.4.0
  ```
- **Desenvolvimento local:** `git clone https://github.com/Thanhh2615/datanoa.git && cd datanoa && npm install && npm run verify && orca plugin dev load .`

1. Abra o **Studio em tela cheia** (`+` -> **Datanoa Studio**, ou qualquer arquivo `.sql` / `.datanoa`) ou o **Painel lateral** (ícone **Datanoa** na barra lateral direita).
2. Clique em **`+ Conectar`**, cole uma URI (`postgres://`, `mysql://`, `mssql://`, `oracle://`, `mongodb://`, `redis://`, `libsql://`, `d1://`, `clickhouse://`, `sqlite://`, `duckdb://`, `snowflake://`, `bigquery://`, `cassandra://`, `elasticsearch://`, `neo4j://` ou `jdbc:*`), ou execute **`Autodetectar (.env, Docker, .db)`**.

---

## Capturas de tela

### Visão dividida — Console SQL, preenchimento fantasma por IA inline, transações e Inspetor JSON
<p align="center">
  <img src="../images/studio-split-view.webp" alt="Visão dividida do Datanoa Studio com 5 abas de visualização, preenchimento fantasma por IA inline, barra de transações manuais, grade de dados e Inspetor de valor JSON" width="100%" />
</p>

### Diagrama ER interativo — Selos PK/FK/UK, conectores pé de galinha e exportação de esquema
<p align="center">
  <img src="../images/er-diagram.webp" alt="Diagrama ER interativo do Datanoa exibindo o grafo de esquema do PostgreSQL, marcadores pé de galinha e exportação em Mermaid/DOT/SVG/PNG" width="100%" />
</p>

### Árvore Visual EXPLAIN e análise de plano de execução com IA
<p align="center">
  <img src="../images/visual-explain.webp" alt="Árvore Visual EXPLAIN do Datanoa destacando o gargalo Seq Scan ao lado de sugestões DDL de índices ausentes e análise do plano de execução com IA" width="100%" />
</p>

### Gerenciador de conexões — 12 mecanismos integrados + 7 BYOD e autodetecção
<p align="center">
  <img src="../images/studio-connection-modal.webp" alt="Gerenciador de conexões do Datanoa com 12 mecanismos integrados, 7 drivers BYOD locais, configurações TLS/SSH verificadas, pastas e autodetecção do workspace" width="100%" />
</p>

### Designer visual de tabelas e prévia SQL de migração
<p align="center">
  <img src="../images/schema-designer.webp" alt="Designer de tabelas do Inspetor de esquema do Datanoa exibindo edições de colunas preparadas, tipos de dados, chaves estrangeiras, índices e prévia SQL de migração em tempo real" width="100%" />
</p>

### Tema claro — Alternador rápido de tabelas, colunas fixadas e destaque condicional
<p align="center">
  <img src="../images/studio-light-theme.webp" alt="Datanoa Studio no tema claro com barra compacta de troca rápida de tabelas, colunas fixadas e destaque condicional de 3 estados" width="100%" />
</p>

### Painel lateral acoplado — Explorador multimecanismo, grade preparada e Visual EXPLAIN
<p align="center">
  <img src="../images/side-panel-explorer.webp" alt="Painel lateral do Datanoa com explorador de esquemas multimecanismo, edições preparadas na Grade de dados com agregações ao vivo e árvore SQL Visual EXPLAIN" width="100%" />
</p>

---

## Atalhos de teclado

| Atalho / Gesto | Ação | Escopo |
|---|---|---|
| `Ctrl+Enter` / `Cmd+Enter` | Executar instrução SQL no cursor ou seleção (`Ctrl+Shift+Enter` executa tudo) | Console SQL e Painel lateral |
| `Tab` | Aceitar preenchimento fantasma / diff de instrução de IA, acionar IA após SQL ou recuar | Console SQL e Painel lateral |
| `Alt+\` | Acionar edição de instrução com IA (correção de digitação/gramática Mini-NEP e conclusão) | Console SQL e Painel lateral |
| `Ctrl+Right` / `Ctrl+Alt+Right` | Aceitar próxima palavra / próxima linha do preenchimento fantasma de IA | Console SQL e Painel lateral |
| `Ctrl+F` / `Ctrl+H` | Localizar / Localizar e substituir no editor SQL (`Shift+Alt+F` formata o SQL) | Studio e Painel lateral |
| `Ctrl+S` / `Cmd+S` | Enviar edições de dados preparadas ou migração de esquema | Grade de dados e Designer de tabelas |
| `Ctrl+K` (`Ctrl+P` no Studio) / `Ctrl+/` | Paleta de comandos (`Ctrl+P`: alternador rápido do Studio) / Atalhos de teclado | Studio e Painel lateral |
| `Enter` / `F2` / `Delete` | Editar célula inline / definir células anuláveis selecionadas como `NULL` | Grade de dados e Painel lateral |
| `Ctrl+Click` (ou `↗`) | Saltar para a linha referenciada pela chave estrangeira (`Escape` fecha ou descarta) | Grade de dados e Painel lateral |

---

## Segurança, privacidade e capacidades

O Datanoa é executado como um plugin `trusted-worker` do Orca com armazenamento estrito de menor privilégio e zero telemetria:

| Capacidade | Finalidade |
|---|---|
| `storage:own` | Perfis de conexão, consultas salvas, histórico de consultas, estado visual da grade, posições de layout ER, registros de confiança BYOD e estado de sessão. |
| `secrets:own` | Senhas, tokens, senhas de chave TLS, segredos SSH por salto e chaves de API de IA vinculadas ao host no chaveiro do sistema do Orca. |
| `workspace:read` | Verifica `.env`, `docker-compose*.yml`/`compose*.yml` e arquivos SQLite `.db` locais sob solicitação do usuário. |
| `workspace:write` | Grava sessões `.datanoa/`, exportações solicitadas pelo usuário (dados, DDL, ER `.mmd`/`.gv`/`.svg`/`.png`) e modelos de drivers BYOD. |
| `settings:own` | Lê `uiLanguage` (`auto` + 9 idiomas), `maxRows` (`1–50000`), `queryTimeoutSeconds` (`1–110`), configurações de IA (`aiEnabled: false`, `aiExplainEnabled: false` por padrão) e mapeamentos de teclas. |

### Fluxo de dados e salvaguardas

- **Privacidade e política de IA:** Ambos os papéis de IA vêm **desativados por padrão** (`aiEnabled: false`, `aiExplainEnabled: false`). O preenchimento inline e `EXPLAIN`/`Corrigir com IA` enviam apenas contexto SQL/de plano limitado e identificadores de esquema relevantes filtrados — nunca linhas brutas de tabela. Chaves de API ficam vinculadas ao host no chaveiro do sistema (redirecionamentos `3xx`, IPs de metadados em nuvem e `http://` fora de loopback são bloqueados), scanners de segredos falham de forma segura (*fail-closed*) diante de credenciais ativas, `aiPolicy` define por padrão `ask` (`Permitir` / `Perguntar` / `Nunca`) para conexões `prod`/`production`, e endpoints locais de loopback nunca redirecionam automaticamente edições em segundo plano para endpoints remotos na nuvem.
- **Transporte, somente leitura e proteções de execução:** Túneis de salto SSH multissalto rodam no próprio processo via `ssh2` em JavaScript puro, com verificação de `~/.ssh/known_hosts` e bloqueio de `@revoked` (sem processos filhos de `ssh` nem execução de `~/.ssh/config`). O TLS falha de forma fechada (*fail-closed*: `verify-full` / MSSQL `strict` TDS 8.0) com sondagem sem credenciais e zero ações de contorno para erros críticos de certificado. O **modo Somente leitura** atua como defesa em profundidade no cliente: aplica listas de permissão por consulta/driver, rejeita de modo *fail-closed* opções conflitantes de gravação na inicialização ou na URI ao salvar/testar/conectar e sinaliza instruções fora de `SELECT` ou funções SQL potencialmente com efeitos colaterais com um pedido explícito de confirmação — **a segurança em produção sempre exige uma conta de banco de dados com permissões somente leitura**. Consultas destrutivas pedem confirmação; linhas de tabela ao vivo, resultados SQL e cargas úteis de EXPLAIN **nunca são persistidos em `localStorage`** (linhas em cache antigas são removidas automaticamente ao carregar, e caches de sessão em memória são limpos ao fechar a visualização, desconectar ou excluir o perfil); além disso, diagnósticos, histórico e registros aplicam automaticamente remoção recursiva de credenciais em erros, URIs, SQL e Redis.
- **Registros do plugin e diagnósticos:** Inspecione em tempo real os registros higienizados do worker e dos drivers via **Painel lateral → menu `Ferramentas e configurações` (ícone de configurações) → Registros do plugin** ou pela barra de status do **Studio em tela cheia** / Paleta de comandos (`Ctrl+K`), com filtros de nível, selos de erros/avisos não lidos e ações de limpar e copiar.
- **Arquivos locais e autodetecção:** Ao acionar explicitamente **Autodetectar**, a descoberta do Docker Compose lê os arquivos Compose/dotenv do workspace e, quando o CLI do Docker está instalado, invoca opcionalmente `docker ps` / `docker inspect` somente leitura (sem shell). Backups de estado de interface sem segredos (`~/.datanoa/workspace-backup.json`, `0o600`, zero senhas ou tokens) e modelos de drivers BYOD criados pelo usuário (`~/.datanoa/drivers/`) usam gravações atômicas protegidas contra links simbólicos.

---

## Servidor MCP local (opcional)

O Datanoa inclui um servidor local opcional de **Model Context Protocol (MCP)** (**desativado por padrão**) para que agentes locais de programação com IA inspecionem esquemas e executem consultas limitadas sob controle de políticas. O worker abre sessões de banco de dados separadas em vez de usar as transações do editor. Ele utiliza as credenciais configuradas no chaveiro do sistema do Orca quando necessário; clientes MCP nunca recebem essas credenciais.

### Ativação e modelo de segurança

1. Abra as configurações do **Servidor MCP local** em **Painel lateral do Datanoa → menu `Ferramentas e configurações` (ícone de configurações) → Configurações do MCP local**, ou no **Studio em tela cheia** pelo botão **`MCP`** no canto inferior direito da barra de status / Paleta de comandos (`Ctrl+K`). Assim que estiver ativado e escutando, o indicador passivo **`MCP` (`local-mcp`)** aparece automaticamente na barra de status do Orca.
2. Marque **Ativar servidor MCP local**, escolha uma porta de loopback (padrão `38337`, intervalo `1024–65535`) e clique em **Salvar**. O endpoint é `http://127.0.0.1:<port>/mcp` e aceita requisições JSON `POST` para MCP Streamable HTTP `2025-11-25` e `2025-06-18`. Uma requisição `GET` autenticada retorna `405`.
3. Defina a política de cada conexão como **Bloqueado**, **Somente leitura** (padrão) ou **Leitura e escrita**. O MCP exclui perfis com `workspaceScope`, `sshEnabled` ou `options` personalizadas, bem como drivers BYOD. Um perfil salvo com `readOnly: true` pode receber acesso de leitura e sempre rejeita gravações.
4. Crie um cliente MCP e conceda explicitamente a ele as conexões necessárias. O Datanoa exibe o token bearer `base64url` de 32 bytes uma única vez e armazena apenas seu resumo SHA-256.
5. O listener de loopback aceita `Host: 127.0.0.1:<port>` ou `Host: localhost:<port>` e rejeita requisições com cabeçalho `Origin`. Ele verifica o usuário do sistema operacional conectado (SID no Windows, UID no Linux e macOS) e exige um token bearer de cliente válido.

As leituras executam diretamente em perfis explicitamente autorizados e não bloqueados. Leituras SQL passam pelo filtro de instruções e utilizam isolamento somente leitura do mecanismo ou controles específicos de leitura listados abaixo. Leituras no MongoDB e Redis usam operações estruturadas e delimitadas.

Por padrão, cada instrução `write_sql` e cada operação `write_nosql` exige uma nova aprovação interativa em **um Painel lateral do Datanoa ou Studio em tela cheia visível** (tempo limite de 45 segundos). A prévia de aprovação adiciona o prefixo `[DESTRUCTIVE]` a operações como `DROP`, `TRUNCATE` e `DELETE` ou `UPDATE` sem filtro; Escape, recusa ou tempo esgotado rejeita a solicitação e inicia um período de espera de 60 segundos. Opcionalmente, você pode ativar **Aprovar automaticamente operações de gravação (ignorar confirmação)** (desativado por padrão) nas configurações do **Servidor MCP local**; quando ativada, clientes MCP autorizados podem executar `write_sql` e `write_nosql` — incluindo instruções destrutivas — sem prompts interativos. Em ambos os modos, permissões do cliente, proteção de perfil `!readOnly` e política de conexão `readWrite` continuam rigorosamente aplicadas.

### Configuração do cliente (cabeçalhos protegidos do Orca)

Nunca armazene tokens bearer em `orca-plugin.json` nem em arquivos de projeto versionados. O trecho JSON em **Configurações do MCP local** gera `"type": "http"` e interpola temporariamente um token recém-criado de uso único apenas enquanto o aviso do token estiver aberto (voltando para `<YOUR_MCP_TOKEN>` ao fechar ou dispensar). Para configurações persistentes de cliente, substitua o marcador por `${env:DATANOA_MCP_TOKEN}` ou use **cabeçalhos protegidos do Orca**:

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

### Matriz de capacidades dos 12 mecanismos

O MCP registra **13 ferramentas**.

- Descoberta e catálogo — `list_connections`, `list_databases`, `list_schemas`, `list_objects`, `describe_object`, `get_table_ddl`
- SQL — `browse_table`, `count_rows`, `explain_query`, `read_sql`, `write_sql`
- NoSQL — `read_nosql`, `write_nosql`

As ferramentas SQL restringem uma única instrução nativa de até 100 KiB (com requisições HTTP limitadas a 256 KiB, respostas de ferramentas a 2 MiB e cargas úteis de célula/binárias truncadas em 64 KiB). `read_sql` aceita `maxRows` de 1 a 50 (padrão 20), e `browse_table` aceita `limit` de 1 a 1000 (padrão 100). A disponibilidade de catálogo e planos varia conforme o mecanismo e o tipo de objeto. Cada conexão usa a conta de banco de dados, a função e as permissões de esquema configuradas.

| Mecanismo | Acesso MCP | Comportamento do mecanismo |
|---|---|---|
| **SQLite** | Leitura e gravação protegida | Worker Node isolado com descritor de arquivo somente leitura para leituras e um autorizador. Suporta arquivos locais, chaves estrangeiras, views, triggers, JSON e BLOBs. |
| **PostgreSQL** | Leitura e gravação protegida | Cursores limitados em transações somente leitura e protocolo estendido para gravações. Suporta papéis e esquemas de aplicação, chaves estrangeiras, JSONB, BYTEA, views e segurança em nível de linha (RLS). |
| **CockroachDB** | Leitura e gravação protegida | Protocolo de rede do PostgreSQL com cursores limitados e transações somente leitura. Usa o banco de dados, papéis e esquemas selecionados. |
| **MySQL** | Leitura e gravação protegida | Transações dedicadas somente leitura para leituras. Usa a conta configurada e o banco de dados selecionado, incluindo chaves estrangeiras, views e JSON. |
| **MariaDB** | Leitura e gravação protegida | Transações dedicadas somente leitura e streaming limitado de resultados. Usa a conta configurada e o banco de dados selecionado, incluindo chaves estrangeiras e views. |
| **SQL Server (MSSQL)** | Leitura e gravação protegida | Transações fixadas ao banco de dados, limites de linhas e rollback para leituras. Suporta tabelas qualificadas por esquema, views e permissões de banco de dados, incluindo RLS. |
| **Oracle Database** | Leitura e gravação protegida | Sessões Thin usam `SET TRANSACTION READ ONLY` para leituras. Usa o usuário, contêiner, permissões de esquema e views configurados. |
| **ClickHouse** | Leitura e gravação protegida | Impõe `readonly=1` e `max_result_rows` nas leituras (contas que proíbem alterar essas configurações falham de forma segura com erro em vez de remover as configurações somente leitura). Suporta tabelas MergeTree e DDL. |
| **Cloudflare D1** | Leitura e gravação protegida | Uma instrução por POST para um endpoint HTTPS `/query` fixado e verificado; o MCP local exige um UUID de banco de dados Cloudflare D1 (não o nome do banco). Suporta chaves estrangeiras, triggers, colunas geradas e views. Gravações exigem um token de API **D1 Write**. |
| **LibSQL / Turso Cloud hospedado** | Leitura e gravação protegida | Transações Hrana para leituras com rollback e fechamento do stream. Suporta endpoints loopback HTTP/HTTPS e hospedados `libsql://` ou `https://*.turso.io` sobre HTTPS verificado com validação de origem de réplica. Gravações exigem um token com permissão de gravação no Turso. |
| **MongoDB** | Leitura e gravação protegida | Suporta `mongodb+srv://` e operações estruturadas delimitadas, incluindo `find`, `countDocuments` e `aggregate` seguro e limitado. Gravações incluem `insertOne`, `updateOne` e `deleteOne` com segmentação por ID para atualizações e exclusões. |
| **Redis** | Leitura e gravação protegida | Usa o índice de banco de dados selecionado e permissões ACL. Suporta leituras padrão de chaves, `SCAN` limitado e mutações estruturadas como `SET`, `HSET`, `DEL` e `EXPIRE`. |

Para uma conexão hospedada no Turso, execute `turso auth login`, use `turso db show <name>` para encontrar a URL do banco de dados e, em seguida, execute `turso db tokens create <name>` e salve o token gerado nas configurações de conexão do Datanoa.

---

## Feedback e licença

- Use a ação integrada **`Feedback`** (**barra de status do Studio** ou **Painel lateral → menu `Ferramentas e configurações` (ícone de configurações) → Feedback e problemas**) ou abra uma issue em **[github.com/Thanhh2615/datanoa/issues](https://github.com/Thanhh2615/datanoa/issues/new/choose)**.
- Consulte [CONTRIBUTING.md](../CONTRIBUTING.md) e [THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
- Distribuído sob a [Licença MIT](../LICENSE). Copyright © 2026 Thanhh2615.
