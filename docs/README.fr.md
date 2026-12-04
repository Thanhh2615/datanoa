<p align="center">
  <img src="../assets/icon.png" alt="Logo Datanoa" width="88" height="88" />
</p>

<h1 align="center">Datanoa Studio — Client de bases de données &amp; SQL Studio pour Orca</h1>

<p align="center">
  <strong>Connectez, interrogez, visualisez et éditez sur 12 moteurs intégrés (SQLite, PostgreSQL, MySQL, MariaDB, CockroachDB, ClickHouse, Redis, LibSQL/Turso, Cloudflare D1, MSSQL, Oracle, MongoDB) + 7 pilotes BYOD — directement dans Orca.</strong>
</p>

<p align="center">
  <a href="https://orca.dev/plugins/thanhh2615.datanoa?catalog=community"><img src="https://img.shields.io/badge/Install%20in%20Orca-Directory-38bdf8?style=flat-square&labelColor=141414" alt="Installer dans Orca" /></a>
  <a href="https://orca.dev/plugins/thanhh2615/datanoa"><img src="https://img.shields.io/badge/Orca%20Directory-Listed-22c55e?style=flat-square&labelColor=141414" alt="Référencé dans le répertoire Orca" /></a>
  <a href="https://orca.dev"><img src="https://img.shields.io/badge/Orca-%3E%3D1.4.248-000000?style=flat-square&logoColor=white&labelColor=141414&color=38bdf8" alt="Orca >=1.4.248" /></a>
  <a href="#bases-de-données-prises-en-charge"><img src="https://img.shields.io/badge/Databases-12%20Built--In%20%2B%207%20BYOD-4ade80?style=flat-square&labelColor=141414" alt="12 moteurs intégrés + 7 pilotes BYOD" /></a>
  <a href="../LICENSE"><img src="https://img.shields.io/badge/License-MIT-e6e6e6?style=flat-square&labelColor=141414" alt="Licence MIT" /></a>
  <a href="https://github.com/Thanhh2615/datanoa/issues/new/choose"><img src="https://img.shields.io/badge/Feedback-Report%20Bug%20%2F%20Request%20Feature-fbbf24?style=flat-square&labelColor=141414" alt="Signaler un bug / Suggérer une fonctionnalité" /></a>
</p>

<p align="center">

🌐 **Langues :** [English](../README.md) · [Tiếng Việt](README.vi.md) · [中文](README.zh.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · **Français** · [Deutsch](README.de.md) · [Português](README.pt.md)

</p>

<p align="center">
  <img src="../images/cover.webp" alt="Datanoa Studio — Client de bases de données et SQL Studio pour Orca" width="100%" />
</p>

---

## Points forts (v1.4.0)

- **19 moteurs de bases de données (12 intégrés + 7 BYOD) :** Aucun binaire externe requis pour SQLite, PostgreSQL, MySQL, MariaDB, CockroachDB, ClickHouse, Redis, LibSQL/Turso, Cloudflare D1, SQL Server (MSSQL), Oracle et MongoDB — plus 7 emplacements de pilotes BYOD locaux (DuckDB, Snowflake, BigQuery, Cassandra, Elasticsearch, Neo4j et adaptateur personnalisé).
- **Serveur MCP local optionnel (13 outils × 12 moteurs) :** Désactivé par défaut. Serveur MCP HTTP en streaming exclusivement sur loopback (`127.0.0.1`), avec vérification du pair système (OS), jetons Bearer cloisonnés hachés en SHA-256 par client, politiques par connexion (`Bloqué` / `Lecture seule` / `Lecture et écriture`), modales interactives d'approbation d'écriture à sécurité positive (*fail-closed* ; `autoApproveWrites` désactivé par défaut, ne contourne jamais les autorisations client ni le mode lecture seule du profil) et indicateur passif **`MCP` (`local-mcp`)** dans la barre d'état d'Orca.
- **Interface traduite en 9 langues (`Automatique` + 9 langues) :** Localisation intégrale dans Studio plein écran et dans le panneau latéral ancré (`English`, `Tiếng Việt`, `中文`, `日本語`, `한국어`, `Español`, `Français`, `Deutsch`, `Português`, plus `Automatique` suivant l'interface d'Orca), reposant sur des bundles compilés compatibles CSP, commutable à chaud sans rechargement depuis la **barre d'état de Studio**, le menu **`Outils et paramètres` du panneau latéral** (icône d'engrenage) ou la **Palette de commandes (`Ctrl+K`)**.
- **Défense en profondeur pour la lecture seule en production et confidentialité zéro ligne :** Les surcharges contradictoires de lecture seule au démarrage ou dans l'URI sont rejetées de manière *fail-closed* ; les instructions hors `SELECT` ou les fonctions SQL potentiellement à effets de bord demandent une confirmation explicite (le mode lecture seule côté client constitue une défense en profondeur — la sécurité en production exige toujours un compte de base de données doté de privilèges en lecture seule). Les lignes de table, résultats de requêtes et charges utiles EXPLAIN **ne sont jamais enregistrés dans `localStorage`** (les anciens caches de lignes sont purgés automatiquement ; les caches de session en mémoire sont effacés à la fermeture, à la déconnexion ou à la suppression du profil), avec nettoyage récursif des identifiants dans les erreurs, URI, SQL et commandes Redis.
- **Architecture visuelle de base de données et analyse de requêtes :** **Diagrammes ER** interactifs (graphe de clés étrangères, recherche en direct, repli des tables de jonction, positions sauvegardées, export `.mmd`/`.gv`/`.svg`/`.png`) et **arbres Visual EXPLAIN** SVG utilisables hors ligne (multi-moteurs incluant `SHOWPLAN` de MSSQL, badges de goulots d'étranglement, `Copier SVG`, `Plan brut` et **Analyser avec l'IA**).
- **Console SQL, transactions manuelles, requêtes enregistrées et journaux du plugin :** Jusqu'à 20 onglets persistants CodeMirror 6 dans **Studio plein écran** (`.datanoa`/`.sql`) et le **panneau latéral ancré**, autocomplétion sensible au schéma, **mode Vim** optionnel (`NORMAL`/`INSERT`/`VISUAL`), raccourcis personnalisables, paramètres liés (`?`, `{{name}}`, `${name}`, `:name`, `@name`, `$1`), diagnostics en temps réel, formateur (`Shift+Alt+F`), bibliothèque de **Requêtes enregistrées** et **transactions manuelles** (avec bascule Auto-Commit et protection de rollback à la fermeture) dans Studio comme dans le panneau latéral, confirmations pour le SQL destructif et visionneuse en direct des **Journaux du plugin** expurgés.
- **Assistant SQL IA double rôle (optionnel) :** Désactivé par défaut (`aiEnabled: false`, `aiExplainEnabled: false`). Prend en charge les fournisseurs compatibles OpenAI, Anthropic, Ollama et Mistral Codestral FIM (`7` préréglages) avec modèles et clés du trousseau OS partagés ou séparés par rôle, **autocomplétion fantôme en ligne** (`Tab`), éditions multi-blocs **Mini-NEP** en ligne (`Alt+\`) avec validation grammaticale AST en worker, **`Corriger avec l'IA`**, **Analyser EXPLAIN avec l'IA** (9 langues + auto), masquage des identifiants et `aiPolicy` *fail-closed* pour les connexions `prod`.
- **Grille de données virtualisée en streaming, outils de schéma et sécurité :** Défilement virtuel avec pagination en flux par blocs bornés, **Gestionnaire de colonnes** (filtrage, afficher/masquer, réorganisation par glisser-déposer ou `Alt+Arrow`, épinglage jusqu'aux 2/3 de la largeur d'affichage, **Retour à la ligne** + nombre maximal de lignes, **Mise en surbrillance conditionnelle**), vue de ligne transposée, modifications en ligne préparées + `Aperçu DML`, agrégats en direct, saut vers clé étrangère (`Ctrl+Click`/`↗`), Inspecteur JSON/de valeurs `BIGINT` sans perte, import `CSV`/`TSV`/`JSON`/`NDJSON` (+ `COPY` en streaming PostgreSQL), export `CSV`/`TSV`/`JSON`/`NDJSON`/`SQL`/`Markdown`, réorganisation par glisser-déposer des connexions et dossiers, **Concepteur de tables** avec aperçu SQL de migration, **tunnels de rebond SSH** multi-sauts (0 à 4 sauts via `ssh2` intégré + modale de confiance `~/.ssh/known_hosts`), **TLS/mTLS** *fail-closed* (y compris MSSQL `strict` TDS 8.0) et **Détection automatique de l'espace de travail** (`.env`, Docker Compose sur 10 moteurs, fichiers locaux `.db`/`.sqlite`).

---

## Bases de données prises en charge

### Moteurs intégrés (12)

| Moteur | Port par défaut | Transport et sécurité | Points forts |
|---|---|---|---|
| **SQLite** | Local / `:memory:` | Découverte locale de `.db` / `.sqlite` / `.sqlite3` | Transactions, migrations par reconstruction de table (`GENERATED`, `CHECK`, `STRICT`, `WITHOUT ROWID`) |
| **PostgreSQL** | `5432` | Auto-SSL, TLS/mTLS *fail-closed*, tunnel SSH | Explorateur multi-schémas, annulation de requêtes, `EXPLAIN`, transactions avec savepoints, import en streaming `COPY` |
| **MySQL** | `3306` | Auto-SSL, TLS/mTLS *fail-closed*, tunnel SSH | Pool de connexions, annulation de requêtes, `EXPLAIN`, transactions |
| **MariaDB** | `3306` | Auto-SSL, TLS/mTLS *fail-closed*, tunnel SSH | Introspection de catalogue, `EXPLAIN`, transactions, Concepteur de tables |
| **CockroachDB** | `26257` | TLS par défaut, TLS/mTLS personnalisé, tunnel SSH | Prise en charge des URI de cluster, transactions distribuées, `EXPLAIN` |
| **ClickHouse** | `8123` / `8443` | HTTP(S), Auto-HTTPS, TLS/mTLS, tunnel SSH | Requêtes en streaming, mutations vérifiées, insertions par lots, `EXPLAIN` |
| **Redis** | `6379` | TCP / TLS (`rediss://`), TLS/mTLS, tunnel SSH | Explorateur d'espace de clés `SCAN` (`db0`–`db15`), inspecteur de types, exécuteur de commandes |
| **LibSQL / Turso** | `443` | HTTPS / `libsql://` (jeton dans le trousseau) | Écritures en pipeline par lots, schéma compatible SQLite et `EXPLAIN` |
| **Cloudflare D1** | `443` | API HTTPS (`d1://`, jeton dans le trousseau) | Commits REST par lots, analyse `BIGINT` sans perte, schéma et `EXPLAIN` |
| **SQL Server (MSSQL)** | `1433` | TLS/mTLS + TDS 8.0 `strict`, tunnel SSH | `mssql`/`tedious` intégrés, lots `GO`, transactions poolées, `SET SHOWPLAN_XML` / `SHOWPLAN_ALL` |
| **Oracle Database** | `1521` | Thin TCP/TCPS, Easy Connect et TNS, tunnel SSH | `oracledb` intégré, scripts PL/SQL et `/`, `EXPLAIN PLAN` |
| **MongoDB** | `27017` | `mongodb://` et `mongodb+srv://`, TLS/mTLS, SSH | `mongodb` intégré, console MQL, transactions, grille BSON, `explain()` |

### Moteurs BYOD locaux (7 emplacements de pilote)

Étendez Datanoa avec des adaptateurs Node.js installés localement — zéro téléchargement réseau automatique :

| Emplacement | Port par défaut | Paquet de démarrage |
|---|---|---|
| **DuckDB** (`duckdb`) | Fichier local | `@duckdb/node-api` |
| **Snowflake** (`snowflake`) | `443` | `snowflake-sdk` |
| **Google BigQuery** (`bigquery`) | `443` | `@google-cloud/bigquery` |
| **Apache Cassandra** (`cassandra`) | `9042` | `cassandra-driver` |
| **Elasticsearch** (`elasticsearch`) | `9200` | `@elastic/elasticsearch` |
| **Neo4j** (`neo4j`) | `7687` | `neo4j-driver` |
| **Adaptateur personnalisé** (`custom`) | `5432` | Module `IDatabaseDriver` personnalisé |

> **Configuration et approbation :** Ouvrez **Nouvelle connexion** ou **Gestionnaire de pilotes** -> **Créer dossier et copier cmd** (`npm install --ignore-scripts`) -> vérifiez le SHA-256 -> **Approuver et vérifier**. Le SHA-256 contrôle les octets du fichier d'entrée ; les imports relatifs et `node_modules` présents dans le dossier se chargent ensuite via Node une fois approuvés.

---

## Installation et démarrage rapide

- **Répertoire Orca :** **[Ouvrir et installer Datanoa Studio dans Orca →](https://orca.dev/plugins/thanhh2615.datanoa?catalog=community)** ([page du répertoire](https://orca.dev/plugins/thanhh2615/datanoa)), ou recherchez **`Datanoa Studio`** dans **Settings → Plugins → Community Plugins**.
- **CLI Orca :**
  ```bash
  orca plugin install https://github.com/Thanhh2615/datanoa#v1.4.0
  ```
- **Développement local :** `git clone https://github.com/Thanhh2615/datanoa.git && cd datanoa && npm install && npm run verify && orca plugin dev load .`

1. Ouvrez **Studio plein écran** (`+` -> **Datanoa Studio**, ou tout fichier `.sql` / `.datanoa`) ou le **Panneau latéral** (icône **Datanoa** dans la barre latérale droite).
2. Cliquez sur **`+ Connecter`**, collez une URI (`postgres://`, `mysql://`, `mssql://`, `oracle://`, `mongodb://`, `redis://`, `libsql://`, `d1://`, `clickhouse://`, `sqlite://`, `duckdb://`, `snowflake://`, `bigquery://`, `cassandra://`, `elasticsearch://`, `neo4j://` ou `jdbc:*`), ou lancez **`Détection auto (.env, Docker, .db)`**.

---

## Captures d'écran

### Vue scindée — Console SQL, complétion fantôme IA en ligne, transactions et Inspecteur JSON
<p align="center">
  <img src="../images/studio-split-view.webp" alt="Vue scindée de Datanoa Studio avec 5 onglets de vue, complétion fantôme IA en ligne, barre de transactions manuelles, grille de données et Inspecteur de valeurs JSON" width="100%" />
</p>

### Diagramme ER interactif — Badges PK/FK/UK, liaisons en patte d'oie et export de schéma
<p align="center">
  <img src="../images/er-diagram.webp" alt="Diagramme ER interactif de Datanoa présentant le graphe de schéma PostgreSQL, les marqueurs en patte d'oie et l'export Mermaid/DOT/SVG/PNG" width="100%" />
</p>

### Arbre Visual EXPLAIN et analyse de plan d'exécution par IA
<p align="center">
  <img src="../images/visual-explain.webp" alt="Arbre Visual EXPLAIN de Datanoa mettant en évidence un goulot d'étranglement Seq Scan avec des suggestions DDL d'index manquants et l'analyse du plan d'exécution par IA" width="100%" />
</p>

### Gestionnaire de connexions — 12 moteurs intégrés + 7 BYOD et détection automatique
<p align="center">
  <img src="../images/studio-connection-modal.webp" alt="Gestionnaire de connexions Datanoa avec 12 moteurs intégrés, 7 pilotes BYOD locaux, réglages TLS/SSH vérifiés, dossiers et détection automatique de l'espace de travail" width="100%" />
</p>

### Concepteur visuel de tables et aperçu SQL de migration
<p align="center">
  <img src="../images/schema-designer.webp" alt="Concepteur de tables de l'Inspecteur de schéma Datanoa montrant les modifications de colonnes préparées, types de données, clés étrangères, index et aperçu SQL de migration en direct" width="100%" />
</p>

### Thème clair — Sélecteur rapide de tables, colonnes épinglées et mise en surbrillance conditionnelle
<p align="center">
  <img src="../images/studio-light-theme.webp" alt="Datanoa Studio en thème clair avec barre compacte de changement rapide de table, colonnes épinglées et mise en surbrillance conditionnelle à 3 états" width="100%" />
</p>

### Panneau latéral ancré — Explorateur multi-moteurs, grille préparée et Visual EXPLAIN
<p align="center">
  <img src="../images/side-panel-explorer.webp" alt="Panneau latéral Datanoa avec explorateur de schéma multi-moteurs, modifications préparées dans la grille de données avec agrégats en direct et arbre SQL Visual EXPLAIN" width="100%" />
</p>

---

## Raccourcis clavier

| Raccourci / Geste | Action | Portée |
|---|---|---|
| `Ctrl+Enter` / `Cmd+Enter` | Exécuter l'instruction SQL au curseur ou la sélection (`Ctrl+Shift+Enter` exécute tout) | Console SQL et Panneau latéral |
| `Tab` | Accepter la complétion fantôme / le diff d'instruction IA, déclencher l'IA après du SQL ou indenter | Console SQL et Panneau latéral |
| `Alt+\` | Déclencher l'édition d'instruction par IA (correction typographique/grammaticale Mini-NEP et complétion) | Console SQL et Panneau latéral |
| `Ctrl+Right` / `Ctrl+Alt+Right` | Accepter le mot suivant / la ligne suivante de la complétion fantôme IA | Console SQL et Panneau latéral |
| `Ctrl+F` / `Ctrl+H` | Rechercher / Rechercher et remplacer dans l'éditeur SQL (`Shift+Alt+F` formate le SQL) | Studio et Panneau latéral |
| `Ctrl+S` / `Cmd+S` | Valider les modifications de données préparées ou la migration de schéma | Grille de données et Concepteur de tables |
| `Ctrl+K` (`Ctrl+P` dans Studio) / `Ctrl+/` | Palette de commandes (`Ctrl+P` : sélecteur rapide Studio) / Raccourcis clavier | Studio et Panneau latéral |
| `Enter` / `F2` / `Delete` | Modifier la cellule en ligne / définir à `NULL` les cellules sélectionnées acceptant NULL | Grille de données et Panneau latéral |
| `Ctrl+Click` (ou `↗`) | Aller à la ligne référencée par clé étrangère (`Escape` ferme ou annule) | Grille de données et Panneau latéral |

---

## Sécurité, confidentialité et capacités

Datanoa fonctionne comme plugin Orca `trusted-worker` avec un stockage au strict moindre privilège et zéro télémétrie :

| Capacité | Finalité |
|---|---|
| `storage:own` | Profils de connexion, requêtes enregistrées, historique des requêtes, état d'affichage de la grille, positions de mise en page ER, enregistrements d'approbation BYOD et état de session. |
| `secrets:own` | Mots de passe, jetons, phrases secrètes TLS, secrets SSH par saut et clés API IA liées à l'hôte dans le trousseau OS d'Orca. |
| `workspace:read` | Analyse `.env`, `docker-compose*.yml`/`compose*.yml` et les fichiers SQLite `.db` locaux à la demande de l'utilisateur. |
| `workspace:write` | Écrit les sessions `.datanoa/`, les exports demandés par l'utilisateur (données, DDL, ER `.mmd`/`.gv`/`.svg`/`.png`) et les modèles de pilotes BYOD. |
| `settings:own` | Lit `uiLanguage` (`auto` + 9 langues), `maxRows` (`1–50000`), `queryTimeoutSeconds` (`1–110`), les réglages IA (`aiEnabled: false`, `aiExplainEnabled: false` par défaut) et les mappages clavier. |

### Flux de données et garde-fous

- **Confidentialité et politique IA :** Les deux rôles IA sont **désactivés par défaut** (`aiEnabled: false`, `aiExplainEnabled: false`). La complétion en ligne ainsi que `EXPLAIN`/`Corriger avec l'IA` transmettent uniquement un contexte SQL ou de plan borné et les identifiants de schéma pertinents élagués — jamais de lignes brutes de table. Les clés API sont liées à l'hôte dans le trousseau OS (redirections `3xx`, adresses IP de métadonnées cloud et `http://` hors loopback bloqués), les détecteurs de secrets basculent en mode *fail-closed* en présence d'identifiants actifs, `aiPolicy` applique par défaut `ask` (`Autoriser` / `Demander` / `Jamais`) aux connexions `prod`/`production`, et les endpoints loopback locaux ne redirigent jamais automatiquement des éditions en arrière-plan vers des endpoints cloud distants.
- **Transport, lecture seule et protections d'exécution :** Les tunnels de rebond SSH multi-sauts s'exécutent dans le processus via `ssh2` en pur JavaScript, avec vérification de `~/.ssh/known_hosts` et blocage de `@revoked` (aucun sous-processus `ssh` ni exécution de `~/.ssh/config`). TLS échoue de manière fermée (*fail-closed* : `verify-full` / MSSQL `strict` TDS 8.0) avec sondage sans identifiants et aucune option de contournement en cas d'erreur grave de certificat. Le **mode Lecture seule** assure une défense en profondeur côté client : il applique des listes blanches par requête/pilote, rejette en mode *fail-closed* les options d'écriture contradictoires au démarrage ou dans l'URI lors de l'enregistrement/du test/de la connexion, et signale les instructions hors `SELECT` ou les fonctions SQL pouvant produire des effets de bord par une demande de confirmation explicite — **la sécurité en production exige toujours un compte de base de données doté de droits en lecture seule**. Les requêtes destructrices demandent confirmation ; les lignes de table en direct, les résultats SQL et les charges utiles EXPLAIN **ne sont jamais stockés dans `localStorage`** (les lignes mises en cache antérieurement sont purgées automatiquement au chargement, et les caches de session en mémoire sont effacés à la fermeture de la vue, à la déconnexion ou à la suppression du profil) ; les diagnostics, l'historique et les journaux appliquent automatiquement un nettoyage récursif des identifiants dans les erreurs, URI, SQL et Redis.
- **Journaux du plugin et diagnostics :** Consultez en direct les journaux nettoyés du worker et des pilotes via **Panneau latéral → menu `Outils et paramètres` (icône d'engrenage) → Journaux du plugin** ou via la barre d'état de **Studio plein écran** / la Palette de commandes (`Ctrl+K`), avec filtres par niveau, badges d'erreurs et d'avertissements non lus, effacement et copie.
- **Fichiers locaux et détection automatique :** Lors d'une **Détection auto** déclenchée explicitement par l'utilisateur, la découverte Docker Compose lit les fichiers Compose/dotenv de l'espace de travail et invoque éventuellement `docker ps` / `docker inspect` en lecture seule (sans shell) si le CLI Docker est installé. Les sauvegardes d'état d'interface sans secret (`~/.datanoa/workspace-backup.json`, `0o600`, zéro mot de passe ni jeton) et les modèles de pilotes BYOD créés par l'utilisateur (`~/.datanoa/drivers/`) emploient des écritures atomiques protégées contre les liens symboliques.

---

## Serveur MCP local (optionnel)

Datanoa inclut un serveur local optionnel **Model Context Protocol (MCP)** (**désactivé par défaut**) afin que les agents de développement IA locaux puissent inspecter les schémas et exécuter des requêtes bornées et encadrées par des politiques. Le worker ouvre des sessions de base de données distinctes plutôt que de réutiliser les transactions de l'éditeur. Il s'appuie si besoin sur les identifiants configurés dans le trousseau OS d'Orca ; les clients MCP ne reçoivent jamais ces identifiants.

### Activation et modèle de sécurité

1. Ouvrez les paramètres du **Serveur MCP local** depuis **Panneau latéral Datanoa → menu `Outils et paramètres` (icône d'engrenage) → Paramètres MCP local**, ou dans **Studio plein écran** via le bouton **`MCP`** en bas à droite de la barre d'état / la Palette de commandes (`Ctrl+K`). Une fois activé et en écoute, l'indicateur passif **`MCP` (`local-mcp`)** apparaît automatiquement dans la barre d'état d'Orca.
2. Cochez **Activer le serveur MCP local**, choisissez un port loopback (par défaut `38337`, plage `1024–65535`) et cliquez sur **Enregistrer**. Le point de terminaison est `http://127.0.0.1:<port>/mcp` et accepte les requêtes JSON `POST` pour MCP Streamable HTTP `2025-11-25` et `2025-06-18`. Une requête `GET` authentifiée renvoie `405`.
3. Définissez la politique de chaque connexion sur **Bloqué**, **Lecture seule** (par défaut) ou **Lecture et écriture**. MCP exclut les profils comportant `workspaceScope`, `sshEnabled` ou des `options` personnalisées, ainsi que les pilotes BYOD. Un profil enregistré avec `readOnly: true` peut recevoir un accès en lecture et rejette systématiquement toute écriture.
4. Créez un client MCP et accordez-lui explicitement les connexions nécessaires. Datanoa affiche le jeton Bearer `base64url` de 32 octets une seule fois et ne conserve que son empreinte SHA-256.
5. L'écouteur loopback accepte `Host: 127.0.0.1:<port>` ou `Host: localhost:<port>` et rejette toute requête comportant un en-tête `Origin`. Il vérifie l'utilisateur système qui se connecte (SID sous Windows, UID sous Linux et macOS) et exige un jeton Bearer client valide.

Les lectures s'exécutent directement sur les profils explicitement autorisés et non bloqués. Les lectures SQL franchissent le filtre d'instructions et reposent sur l'isolation en lecture seule du moteur ou sur ses contrôles dédiés indiqués ci-dessous. Les lectures MongoDB et Redis utilisent des opérations structurées et bornées.

Par défaut, chaque instruction `write_sql` et chaque opération `write_nosql` requiert une nouvelle approbation interactive dans **un Panneau latéral Datanoa ou un Studio plein écran visible** (délai de 45 secondes). L'aperçu d'approbation préfixe `[DESTRUCTIVE]` pour des opérations telles que `DROP`, `TRUNCATE` et `DELETE` ou `UPDATE` sans filtre ; la touche Escape, un refus ou l'expiration du délai rejette la requête et déclenche une période de refroidissement de 60 secondes. Vous pouvez facultativement activer **Approuver automatiquement les opérations d'écriture (ignorer la confirmation)** (désactivé par défaut) dans les paramètres du **Serveur MCP local** ; lorsqu'elle est activée, les clients MCP autorisés peuvent exécuter `write_sql` et `write_nosql` — y compris des instructions destructrices — sans invite interactive. Dans les deux modes, les autorisations client, la protection de profil `!readOnly` et la politique de connexion `readWrite` restent strictement appliquées.

### Configuration client (en-têtes protégés Orca)

Ne stockez jamais de jetons Bearer dans `orca-plugin.json` ni dans des fichiers de projet versionnés. L'extrait JSON intégré dans **Paramètres MCP local** génère `"type": "http"` et n'interpole temporairement un jeton à usage unique nouvellement créé que tant que la notification du jeton reste ouverte (revenant à `<YOUR_MCP_TOKEN>` dès sa fermeture). Pour les configurations client persistantes, remplacez le marqueur par `${env:DATANOA_MCP_TOKEN}` ou utilisez les **en-têtes protégés Orca** :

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

### Matrice de capacités des 12 moteurs

MCP enregistre **13 outils**.

- Découverte et catalogue — `list_connections`, `list_databases`, `list_schemas`, `list_objects`, `describe_object`, `get_table_ddl`
- SQL — `browse_table`, `count_rows`, `explain_query`, `read_sql`, `write_sql`
- NoSQL — `read_nosql`, `write_nosql`

Les outils SQL filtrent une seule instruction native jusqu'à 100 KiB (requêtes HTTP plafonnées à 256 KiB, réponses d'outils à 2 MiB et valeurs de cellule/binaires tronquées à 64 KiB). `read_sql` accepte `maxRows` de 1 à 50 (par défaut 20), et `browse_table` accepte `limit` de 1 à 1000 (par défaut 100). La disponibilité du catalogue et des plans varie selon le moteur et le type d'objet. Chaque connexion utilise le compte, le rôle et les permissions de schéma configurés.

| Moteur | Accès MCP | Comportement du moteur |
|---|---|---|
| **SQLite** | Lecture et écriture encadrée | Worker Node isolé utilisant un descripteur de fichier en lecture seule pour les lectures ainsi qu'un autoriseur. Prend en charge les fichiers locaux, clés étrangères, vues, déclencheurs, JSON et BLOBs. |
| **PostgreSQL** | Lecture et écriture encadrée | Curseurs bornés en transactions lecture seule et protocole étendu pour les écritures. Prend en charge les rôles et schémas applicatifs, clés étrangères, JSONB, BYTEA, vues et sécurité au niveau des lignes (RLS). |
| **CockroachDB** | Lecture et écriture encadrée | Protocole réseau PostgreSQL avec curseurs bornés et transactions en lecture seule. Utilise la base de données, les rôles et les schémas sélectionnés. |
| **MySQL** | Lecture et écriture encadrée | Transactions dédiées en lecture seule pour les lectures. Utilise le compte configuré et la base sélectionnée, y compris clés étrangères, vues et JSON. |
| **MariaDB** | Lecture et écriture encadrée | Transactions dédiées en lecture seule et flux de résultats borné. Utilise le compte configuré et la base sélectionnée, y compris clés étrangères et vues. |
| **SQL Server (MSSQL)** | Lecture et écriture encadrée | Transactions ancrées sur la base, limites de lignes et rollback pour les lectures. Prend en charge les tables qualifiées par schéma, les vues et les permissions de base dont RLS. |
| **Oracle Database** | Lecture et écriture encadrée | Les sessions Thin utilisent `SET TRANSACTION READ ONLY` pour les lectures. Utilise l'utilisateur, le conteneur, les permissions de schéma et les vues configurés. |
| **ClickHouse** | Lecture et écriture encadrée | Impose `readonly=1` et `max_result_rows` pour les lectures (les comptes interdisant la modification de ces réglages échouent de façon *fail-closed* avec une erreur plutôt que de retirer la protection lecture seule). Prend en charge les tables MergeTree et le DDL. |
| **Cloudflare D1** | Lecture et écriture encadrée | Une instruction par POST vers un endpoint HTTPS `/query` épinglé et vérifié ; le MCP local exige un UUID de base Cloudflare D1 (et non un nom de base). Prend en charge les clés étrangères, déclencheurs, colonnes générées et vues. Les écritures exigent un jeton API **D1 Write**. |
| **LibSQL / Turso Cloud hébergé** | Lecture et écriture encadrée | Transactions Hrana en lecture avec rollback et fermeture du flux. Prend en charge les endpoints loopback HTTP/HTTPS ainsi que `libsql://` ou `https://*.turso.io` hébergés via HTTPS vérifié avec validation de l'origine des réplicas. Les écritures nécessitent un jeton autorisé en écriture sur Turso. |
| **MongoDB** | Lecture et écriture encadrée | Prend en charge `mongodb+srv://` et les opérations structurées bornées, notamment `find`, `countDocuments` et un `aggregate` sécurisé et borné. Les écritures incluent `insertOne`, `updateOne` et `deleteOne` avec ciblage par ID pour les mises à jour et suppressions. |
| **Redis** | Lecture et écriture encadrée | Utilise l'index de base sélectionné et les permissions ACL. Prend en charge les lectures standard de clés, le `SCAN` borné et les mutations structurées telles que `SET`, `HSET`, `DEL` et `EXPIRE`. |

Pour une connexion Turso hébergée, exécutez `turso auth login`, utilisez `turso db show <name>` pour récupérer l'URL de la base, puis lancez `turso db tokens create <name>` et enregistrez le jeton obtenu dans les paramètres de connexion de Datanoa.

---

## Retours et licence

- Utilisez l'action intégrée **`Retours`** (**barre d'état de Studio** ou **Panneau latéral → menu `Outils et paramètres` (icône d'engrenage) → Retours et problèmes**) ou ouvrez un ticket sur **[github.com/Thanhh2615/datanoa/issues](https://github.com/Thanhh2615/datanoa/issues/new/choose)**.
- Consultez [CONTRIBUTING.md](../CONTRIBUTING.md) et [THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
- Distribué sous [Licence MIT](../LICENSE). Copyright © 2026 Thanhh2615.
