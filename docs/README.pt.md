<p align="center">
  <img src="../assets/icon.png" alt="Logo do Datanoa" width="88" height="88" />
</p>

<h1 align="center">Datanoa Studio</h1>

<p align="center">
  <strong>Um cliente de bancos de dados multimotor rápido e estúdio SQL criado para o Orca.</strong>
</p>

<p align="center">
  <a href="https://orca.dev/plugins/thanhh2615.datanoa?catalog=community"><img src="https://img.shields.io/badge/Install%20in%20Orca-Directory-38bdf8?style=flat-square&labelColor=141414" alt="Instalar no Orca" /></a>
  <a href="https://orca.dev/plugins/thanhh2615/datanoa"><img src="https://img.shields.io/badge/Orca%20Directory-Listed-22c55e?style=flat-square&labelColor=141414" alt="Listado no Orca Directory" /></a>
  <a href="https://orca.dev"><img src="https://img.shields.io/badge/Orca-%3E%3D1.4.248-000000?style=flat-square&logoColor=white&labelColor=141414&color=38bdf8" alt="Orca >=1.4.248" /></a>
  <a href="#supported-databases"><img src="https://img.shields.io/badge/Databases-12%20Built--In%20%2B%207%20BYOD-4ade80?style=flat-square&labelColor=141414" alt="12 motores integrados + 7 drivers BYOD" /></a>
  <a href="../LICENSE"><img src="https://img.shields.io/badge/License-MIT-e6e6e6?style=flat-square&labelColor=141414" alt="Licença MIT" /></a>
  <a href="https://github.com/Thanhh2615/datanoa/issues/new/choose"><img src="https://img.shields.io/badge/Feedback-Issues-fbbf24?style=flat-square&labelColor=141414" alt="Relatar bug / Solicitar recurso" /></a>
</p>

<p align="center">

🌐 [English](../README.md) · [Tiếng Việt](README.vi.md) · [中文](README.zh.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · **Português**

</p>

<p align="center">
  <img src="../images/cover.webp" alt="Datanoa Studio — Cliente de bancos de dados e estúdio SQL para o Orca" width="100%" />
</p>

---

## Principais recursos

- **19 motores de banco de dados + descoberta automática:** 12 motores integrados prontos para uso e 7 slots para drivers BYOD locais, pastas de conexões com ordenação por arrastar e soltar, e **detecção automática** com um clique para `.env`, Docker Compose e arquivos SQLite locais.
- **Estúdio em tela cheia e painel lateral acoplado:** Até 20 abas SQL persistentes, autocompletar ciente do esquema, diagnósticos SQL em tempo real, formatador SQL (`Shift+Alt+F`), parâmetros vinculados (`?`, `:name`, `@name`, `{{name}}`, `$1`), biblioteca de **consultas salvas**, **transações manuais** (Commit / Rollback / alternância de Auto-Commit), **modo Vim** opcional e atalhos personalizáveis.
- **Grade de dados completa e inspetor de tabelas:** Rolagem virtual fluida para tabelas grandes, **edições inline preparadas** com prévia SQL, **inspetor de JSON e valores**, **visualização de linha transposta**, **agregados de coluna ao vivo** (soma, média, mín., máx., contagem), colunas fixadas, quebra de linha em células, **destaque condicional**, **salto por chave estrangeira (`Ctrl+Click`)** e importação/exportação (`CSV`, `TSV`, `JSON`, `NDJSON`, `SQL`, `Markdown`).
- **Designer visual de tabelas, diagramas ER e Visual EXPLAIN:** Edite colunas, índices e chaves estrangeiras com prévia em tempo real do SQL de migração; explore **diagramas ER** interativos (busca, layouts salvos, exportação para `SVG`, `PNG`, `Mermaid`, `DOT`); e inspecione **árvores Visual EXPLAIN** com selos de gargalo e dicas de índices ausentes.
- **Assistente SQL com IA opcional:** Desativado por padrão. Conecte OpenAI, Anthropic, Ollama ou Mistral (inclusive com modelos separados para autocompletar e análise) para **autocompletar fantasma inline (`Tab`)**, **edições de instruções inline (`Alt+\`)**, **`Corrigir com IA`** e **análise de plano de execução com IA**.
- **Servidor MCP local opcional (13 ferramentas × 12 motores):** Desativado por padrão. Permita que agentes locais de programação com IA explorem esquemas e executem consultas com políticas por conexão (**Bloqueado**, **Somente leitura**, **Leitura e gravação**) e aprovações interativas de escrita.
- **Feito para o fluxo do dia a dia:** **Temas claro e escuro**, visualizador ao vivo de **logs do plugin**, **9 idiomas de interface** (inglês, vietnamita, chinês, japonês, coreano, espanhol, francês, alemão, português + automático), túneis SSH de múltiplos saltos, TLS/mTLS e armazenamento de credenciais no chaveiro do sistema operacional.

---

<a id="supported-databases"></a>
## Bancos de dados suportados

**Integrados (12):** SQLite · PostgreSQL · MySQL · MariaDB · CockroachDB · ClickHouse · Redis · LibSQL / Turso · Cloudflare D1 · SQL Server (MSSQL) · Oracle Database · MongoDB

**Drivers BYOD locais (7):** DuckDB · Snowflake · Google BigQuery · Apache Cassandra · Elasticsearch · Neo4j · Adaptador personalizado

> Para usar um motor BYOD, abra **Nova conexão** ou o **Gerenciador de drivers** para instalar localmente o pacote Node.js correspondente e confiar na pasta do driver.

---

## Instalação e início rápido

- **Orca Directory:** **[Instalar Datanoa Studio no Orca →](https://orca.dev/plugins/thanhh2615.datanoa?catalog=community)** ou procure por **`Datanoa Studio`** em **Settings → Plugins → Community Plugins**.
- **Orca CLI:**
  ```bash
  orca plugin install https://github.com/Thanhh2615/datanoa#v1.4.0
  ```

1. Abra o **Datanoa Studio** (`+` → **Datanoa Studio**, ou abra qualquer arquivo `.sql` / `.datanoa`) ou alterne o painel lateral **Datanoa** na barra direita.
2. Clique em **`+ Conectar`**, cole qualquer URI de banco de dados ou clique em **Detecção automática** para importar conexões de `.env`, Docker Compose ou arquivos `.db` / `.sqlite` locais.

---

## Capturas de tela

### Visualização dividida — Console SQL, autocompletar fantasma com IA, transações e inspetor JSON
<p align="center">
  <img src="../images/studio-split-view.webp" alt="Visualização dividida do Datanoa Studio com console SQL, autocompletar inline com IA, transações manuais, grade de dados e inspetor de valores JSON" width="100%" />
</p>

### Diagrama ER interativo — Selos PK/FK/UK, relações Crow's Foot e exportação
<p align="center">
  <img src="../images/er-diagram.webp" alt="Diagrama ER interativo do Datanoa com relacionamentos Crow's Foot e exportação para SVG, PNG, Mermaid e DOT" width="100%" />
</p>

### Árvore Visual EXPLAIN e análise de plano de execução com IA
<p align="center">
  <img src="../images/visual-explain.webp" alt="Árvore Visual EXPLAIN do Datanoa com selos de gargalo, dicas de índices ausentes e análise de plano com IA" width="100%" />
</p>

### Gerenciador de conexões — 19 motores, pastas e descoberta automática
<p align="center">
  <img src="../images/studio-connection-modal.webp" alt="Gerenciador de conexões do Datanoa com 12 motores integrados, 7 drivers BYOD, pastas e descoberta automática do workspace" width="100%" />
</p>

### Designer visual de tabelas e prévia de SQL de migração
<p align="center">
  <img src="../images/schema-designer.webp" alt="Designer de tabelas do Datanoa com edições preparadas de colunas, índices e chaves estrangeiras e prévia ao vivo do SQL de migração" width="100%" />
</p>

### Tema claro — Seletor rápido de tabelas, colunas fixadas e destaque condicional
<p align="center">
  <img src="../images/studio-light-theme.webp" alt="Tema claro do Datanoa Studio com seletor rápido de tabelas, colunas fixadas e destaque condicional" width="100%" />
</p>

### Painel lateral acoplado — Explorador de esquemas, grade preparada e Visual EXPLAIN
<p align="center">
  <img src="../images/side-panel-explorer.webp" alt="Painel lateral acoplado do Datanoa com explorador de esquemas, edições preparadas na grade, agregados ao vivo e Visual EXPLAIN" width="100%" />
</p>

---

## Servidor MCP local (opcional)

Ative o servidor MCP local integrado para permitir que agentes locais de programação com IA inspecionem esquemas e executem consultas em todos os 12 motores integrados (`list_connections`, `list_databases`, `list_schemas`, `list_objects`, `describe_object`, `get_table_ddl`, `browse_table`, `count_rows`, `explain_query`, `read_sql`, `write_sql`, `read_nosql`, `write_nosql`).

1. Abra as **Configurações de MCP local** no menu de ajustes do painel lateral ou no botão **`MCP`** da barra de status do Studio, ative o servidor e salve.
2. Defina o acesso por conexão (**Bloqueado**, **Somente leitura** ou **Leitura e gravação**) e gere um token de cliente.
3. Adicione o Datanoa à configuração do seu cliente MCP:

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

Por padrão, toda operação de gravação exige sua aprovação interativa dentro do Datanoa.

---

## Atalhos de teclado

| Atalho | Ação |
|---|---|
| `Ctrl+Enter` / `Cmd+Enter` | Executar SQL no cursor ou na seleção (`Ctrl+Shift+Enter` executa tudo) |
| `Tab` | Aceitar autocompletar fantasma da IA ou indentar |
| `Alt+\` | Acionar edição de instrução inline com IA |
| `Ctrl+Right` / `Ctrl+Alt+Right` | Aceitar próxima palavra / próxima linha do autocompletar da IA |
| `Shift+Alt+F` | Formatar SQL |
| `Ctrl+S` / `Cmd+S` | Aplicar edições de dados preparadas ou migração de esquema |
| `Ctrl+K` / `Ctrl+P` | Paleta de comandos / Seletor rápido de tabelas |
| `Ctrl+Click` (ou `↗`) | Ir para a linha referenciada pela chave estrangeira |

---

## Segurança e privacidade

- **Credenciais no chaveiro do sistema:** Senhas de banco de dados, tokens, segredos SSH e chaves de API de IA ficam no chaveiro do sistema operacional do Orca — nunca em texto simples nos arquivos do projeto.
- **Conexões seguras:** Suporta TLS/mTLS e túneis SSH de múltiplos saltos com verificação de chave de host.
- **Modo somente leitura:** Protege contra gravações acidentais na interface e pede confirmação antes de instruções que não sejam `SELECT` ou que tenham efeitos colaterais. Em bancos de produção, conecte-se sempre com uma conta somente leitura.
- **IA opcional e zero telemetria:** Recursos de IA e o servidor MCP local vêm desativados por padrão, solicitações de IA nunca enviam linhas das tabelas e o Datanoa não envia nenhuma telemetria.

---

## Contribuição e licença

- Relate bugs ou solicite recursos no aplicativo (**Feedback**) ou no [GitHub Issues](https://github.com/Thanhh2615/datanoa/issues/new/choose).
- Guia de desenvolvimento: [CONTRIBUTING.md](../CONTRIBUTING.md) · Avisos de terceiros: [THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
- Distribuído sob a [Licença MIT](../LICENSE). Copyright © 2026 Thanhh2615.
