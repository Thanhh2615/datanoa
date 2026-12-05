<p align="center">
  <img src="../assets/icon.png" alt="Logo de Datanoa" width="88" height="88" />
</p>

<h1 align="center">Datanoa Studio</h1>

<p align="center">
  <strong>Un client de bases de données multimoteur rapide et un studio SQL conçu pour Orca.</strong>
</p>

<p align="center">
  <a href="https://orca.dev/plugins/thanhh2615.datanoa?catalog=community"><img src="https://img.shields.io/badge/Install%20in%20Orca-Directory-38bdf8?style=flat-square&labelColor=141414" alt="Installer dans Orca" /></a>
  <a href="https://orca.dev/plugins/thanhh2615/datanoa"><img src="https://img.shields.io/badge/Orca%20Directory-Listed-22c55e?style=flat-square&labelColor=141414" alt="Référencé sur Orca Directory" /></a>
  <a href="https://orca.dev"><img src="https://img.shields.io/badge/Orca-%3E%3D1.4.248-000000?style=flat-square&logoColor=white&labelColor=141414&color=38bdf8" alt="Orca >=1.4.248" /></a>
  <a href="#supported-databases"><img src="https://img.shields.io/badge/Databases-12%20Built--In%20%2B%207%20BYOD-4ade80?style=flat-square&labelColor=141414" alt="12 moteurs intégrés + 7 pilotes BYOD" /></a>
  <a href="../LICENSE"><img src="https://img.shields.io/badge/License-MIT-e6e6e6?style=flat-square&labelColor=141414" alt="Licence MIT" /></a>
  <a href="https://github.com/Thanhh2615/datanoa/issues/new/choose"><img src="https://img.shields.io/badge/Feedback-Issues-fbbf24?style=flat-square&labelColor=141414" alt="Signaler un bug / Proposer une fonctionnalité" /></a>
</p>

<p align="center">

🌐 [English](../README.md) · [Tiếng Việt](README.vi.md) · [中文](README.zh.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · **Français** · [Deutsch](README.de.md) · [Português](README.pt.md)

</p>

<p align="center">
  <img src="../images/cover.webp" alt="Datanoa Studio — Client de bases de données et studio SQL pour Orca" width="100%" />
</p>

---

## Fonctionnalités clés

- **19 moteurs de base de données + détection automatique :** 12 moteurs intégrés prêts à l'emploi et 7 emplacements de pilotes BYOD locaux, dossiers de connexions avec tri par glisser-déposer et **détection automatique** en un clic pour les fichiers `.env`, Docker Compose et SQLite locaux.
- **Studio plein écran et panneau latéral ancré :** Jusqu'à 20 onglets SQL persistants, autocomplétion consciente du schéma, diagnostics SQL en temps réel, formateur SQL (`Shift+Alt+F`), paramètres liés (`?`, `:name`, `@name`, `{{name}}`, `$1`), bibliothèque de **requêtes enregistrées**, **transactions manuelles** (Commit / Rollback / bascule Auto-Commit), **mode Vim** optionnel et raccourcis personnalisables.
- **Grille de données avancée et inspecteur de tables :** Défilement virtuel fluide pour les grandes tables, **modifications en ligne en attente** avec aperçu SQL, **inspecteur JSON et de valeurs**, **vue de ligne transposée**, **agrégats de colonnes en direct** (somme, moyenne, min, max, nombre), colonnes épinglées, retour à la ligne des cellules, **mise en surbrillance conditionnelle**, **saut vers clé étrangère (`Ctrl+Click`)** et import/export (`CSV`, `TSV`, `JSON`, `NDJSON`, `SQL`, `Markdown`).
- **Concepteur visuel de tables, diagrammes ER et Visual EXPLAIN :** Modifiez colonnes, index et clés étrangères avec aperçu SQL de migration en direct ; explorez des **diagrammes ER** interactifs (recherche, dispositions enregistrées, export vers `SVG`, `PNG`, `Mermaid`, `DOT`) ; et inspectez des **arbres Visual EXPLAIN** avec badges de goulots d'étranglement et suggestions d'index manquants.
- **Assistant SQL IA optionnel :** Désactivé par défaut. Connectez OpenAI, Anthropic, Ollama ou Mistral (avec des modèles distincts pour la complétion et l'analyse) pour la **complétion fantôme en ligne (`Tab`)**, l'**édition de requêtes en ligne (`Alt+\`)**, **`Corriger avec l'IA`** et l'**analyse IA des plans d'exécution**.
- **Serveur MCP local optionnel (13 outils × 12 moteurs) :** Désactivé par défaut. Permettez aux agents de code IA locaux de parcourir les schémas et d'exécuter des requêtes selon des politiques par connexion (**Bloqué**, **Lecture seule**, **Lecture et écriture**) avec approbation interactive des écritures.
- **Conçu pour le quotidien :** **Thèmes clair et sombre**, visionneuse en direct des **journaux du plugin**, **9 langues d'interface** (anglais, vietnamien, chinois, japonais, coréen, espagnol, français, allemand, portugais + auto), tunnels SSH multi-sauts, TLS/mTLS et stockage des identifiants dans le trousseau du système.

---

<a id="supported-databases"></a>
## Bases de données prises en charge

**Intégrés (12) :** SQLite · PostgreSQL · MySQL · MariaDB · CockroachDB · ClickHouse · Redis · LibSQL / Turso · Cloudflare D1 · SQL Server (MSSQL) · Oracle Database · MongoDB

**Pilotes BYOD locaux (7) :** DuckDB · Snowflake · Google BigQuery · Apache Cassandra · Elasticsearch · Neo4j · Adaptateur personnalisé

> Pour utiliser un moteur BYOD, ouvrez **Nouvelle connexion** ou le **Gestionnaire de pilotes** afin d'installer son paquet Node.js localement et d'approuver le dossier du pilote.

---

## Installation et démarrage rapide

- **Orca Directory :** **[Installer Datanoa Studio dans Orca →](https://orca.dev/plugins/thanhh2615.datanoa?catalog=community)** ou recherchez **`Datanoa Studio`** dans **Settings → Plugins → Community Plugins**.
- **Orca CLI :**
  ```bash
  orca plugin install https://github.com/Thanhh2615/datanoa#v1.4.1
  ```

1. Ouvrez **Datanoa Studio** (`+` → **Datanoa Studio**, ou ouvrez n'importe quel fichier `.sql` / `.datanoa`) ou affichez le panneau latéral **Datanoa** dans la barre de droite.
2. Cliquez sur **`+ Connecter`**, collez l'URI d'une base de données ou cliquez sur **Détection automatique** pour importer des connexions depuis `.env`, Docker Compose ou des fichiers `.db` / `.sqlite` locaux.

---

## Captures d'écran

### Vue scindée — Console SQL, complétion fantôme IA, transactions et inspecteur JSON
<p align="center">
  <img src="../images/studio-split-view.webp" alt="Vue scindée de Datanoa Studio avec console SQL, complétion IA en ligne, transactions manuelles, grille de données et inspecteur de valeurs JSON" width="100%" />
</p>

### Diagramme ER interactif — Badges PK/FK/UK, liaisons Crow's Foot et export
<p align="center">
  <img src="../images/er-diagram.webp" alt="Diagramme ER interactif de Datanoa avec relations Crow's Foot et export SVG, PNG, Mermaid et DOT" width="100%" />
</p>

### Arbre Visual EXPLAIN et analyse IA des plans d'exécution
<p align="center">
  <img src="../images/visual-explain.webp" alt="Arbre Visual EXPLAIN de Datanoa avec badges de goulots d'étranglement, suggestions d'index manquants et analyse IA de plan" width="100%" />
</p>

### Gestionnaire de connexions — 19 moteurs, dossiers et détection automatique
<p align="center">
  <img src="../images/studio-connection-modal.webp" alt="Gestionnaire de connexions de Datanoa avec 12 moteurs intégrés, 7 pilotes BYOD, dossiers et détection automatique de l'espace de travail" width="100%" />
</p>

### Concepteur visuel de tables et aperçu SQL de migration
<p align="center">
  <img src="../images/schema-designer.webp" alt="Concepteur de tables de Datanoa avec modifications en attente des colonnes, index et clés étrangères et aperçu SQL de migration en direct" width="100%" />
</p>

### Thème clair — Sélecteur rapide de tables, colonnes épinglées et surbrillance conditionnelle
<p align="center">
  <img src="../images/studio-light-theme.webp" alt="Thème clair de Datanoa Studio avec sélecteur rapide de tables, colonnes épinglées et mise en surbrillance conditionnelle" width="100%" />
</p>

### Panneau latéral ancré — Explorateur de schémas, grille en attente et Visual EXPLAIN
<p align="center">
  <img src="../images/side-panel-explorer.webp" alt="Panneau latéral ancré de Datanoa avec explorateur de schémas, modifications en attente dans la grille, agrégats en direct et Visual EXPLAIN" width="100%" />
</p>

---

## Serveur MCP local (optionnel)

Activez le serveur MCP local intégré pour permettre aux agents de code IA locaux d'inspecter les schémas et d'exécuter des requêtes sur les 12 moteurs intégrés (`list_connections`, `list_databases`, `list_schemas`, `list_objects`, `describe_object`, `get_table_ddl`, `browse_table`, `count_rows`, `explain_query`, `read_sql`, `write_sql`, `read_nosql`, `write_nosql`).

1. Ouvrez les **Paramètres MCP locaux** depuis le menu des réglages du panneau latéral ou le bouton **`MCP`** de la barre d'état de Studio, activez le serveur et enregistrez.
2. Définissez l'accès par connexion (**Bloqué**, **Lecture seule** ou **Lecture et écriture**) et générez un jeton client.
3. Ajoutez Datanoa à la configuration de votre client MCP :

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

Par défaut, chaque opération d'écriture nécessite votre approbation interactive dans Datanoa.

---

## Raccourcis clavier

| Raccourci | Action |
|---|---|
| `Ctrl+Enter` / `Cmd+Enter` | Exécuter le SQL au curseur ou la sélection (`Ctrl+Shift+Enter` exécute tout) |
| `Tab` | Accepter la complétion fantôme IA ou indenter |
| `Alt+\` | Lancer l'édition IA de requête en ligne |
| `Ctrl+Right` / `Ctrl+Alt+Right` | Accepter le mot suivant / la ligne suivante de la complétion IA |
| `Shift+Alt+F` | Formater le SQL |
| `Ctrl+S` / `Cmd+S` | Appliquer les modifications de données en attente ou la migration de schéma |
| `Ctrl+K` / `Ctrl+P` | Palette de commandes / Sélecteur rapide de tables |
| `Ctrl+Click` (ou `↗`) | Aller à la ligne référencée par clé étrangère |

---

## Sécurité et confidentialité

- **Identifiants dans le trousseau du système :** Les mots de passe de bases de données, jetons, secrets SSH et clés API IA restent dans le trousseau système d'Orca — jamais en clair dans les fichiers du projet.
- **Connexions sécurisées :** Prend en charge TLS/mTLS et les tunnels SSH multi-sauts avec vérification des clés d'hôte.
- **Mode lecture seule :** Protège contre les écritures accidentelles dans l'interface et demande confirmation avant toute instruction hors `SELECT` ou à effet de bord. En production, connectez-vous toujours avec un compte de base de données en lecture seule.
- **IA optionnelle et zéro télémétrie :** Les fonctionnalités IA et le serveur MCP local sont désactivés par défaut, les requêtes IA n'envoient jamais de lignes de tables et Datanoa n'envoie aucune télémétrie.

---

## Contribution et licence

- Signalez un bug ou proposez une fonctionnalité dans l'application (**Commentaires**) ou sur [GitHub Issues](https://github.com/Thanhh2615/datanoa/issues/new/choose).
- Guide de développement : [CONTRIBUTING.md](../CONTRIBUTING.md) · Mentions tierces : [THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).
- Distribué sous [Licence MIT](../LICENSE). Copyright © 2026 Thanhh2615.
