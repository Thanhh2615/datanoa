// src/editor/theme.ts
// High-craft dark UI + adaptive light mode tokens for Datanoa Studio
// Strict 4-group token hierarchy: Surface Palette, Text Hierarchy, Border Opacity Scale, Accent & Semantic Status

import { GEIST_FONT_DATA_URI } from '../assets/geist-font.js'
import { EDITOR_GRID_STYLE } from './theme-grid.js'
import { EDITOR_MODALS_STYLE } from './theme-modals.js'

export { EDITOR_GRID_STYLE, EDITOR_MODALS_STYLE }

export const EDITOR_BASE_STYLE = `
  @font-face {
    /* impeccable-disable-next-line overused-font -- Native Orca Desktop Geist variable font required for host parity */
    font-family: 'Geist';
    src: url('${GEIST_FONT_DATA_URI}') format('woff2');
    font-weight: 100 900;
    font-style: normal;
    font-display: block;
  }

  :root {
    --bg: var(--orca-background, #000000);
    --text: var(--orca-foreground, #e6e6e6);
    --muted: var(--orca-muted-foreground, color-mix(in srgb, var(--text) 68%, var(--bg)));
    --muted-dim: color-mix(in srgb, var(--muted) 78%, var(--bg));
    --surface: color-mix(in srgb, var(--text) 2%, var(--bg));
    --card: color-mix(in srgb, var(--text) 4.5%, var(--bg));
    --raised: color-mix(in srgb, var(--text) 7.5%, var(--bg));
    --popover: var(--orca-popover, color-mix(in srgb, var(--text) 8%, var(--bg)));
    --hover: color-mix(in srgb, var(--text) 5.5%, var(--bg));
    --border: var(--orca-border, color-mix(in srgb, var(--text) 12%, var(--bg)));
    --border-strong: color-mix(in srgb, var(--text) 20%, var(--bg));
    --input-bg: color-mix(in srgb, var(--bg) 82%, var(--surface));
    --input-border: color-mix(in srgb, var(--text) 18%, var(--bg));
    --primary: var(--orca-primary, #e6e6e6);
    --primary-fg: var(--orca-primary-foreground, #000000);
    --primary-hover: color-mix(in srgb, var(--primary) 88%, var(--bg));
    --accent: var(--orca-accent, var(--hover));
    --accent-ring: var(--orca-ring, var(--primary));
    --danger: var(--orca-destructive, #f87171);
    --danger-fg: var(--orca-destructive-foreground, #1a0606);
    --ok: #4ade80;
    --warn: #fbbf24;
    --info: #38bdf8;
    --connect-fg: #4cc38a;
    --connect-fg-hover: #74dfa8;
    --sel-fill: color-mix(in srgb, var(--accent-ring) 12%, transparent);
    --sel-edge: color-mix(in srgb, var(--accent-ring) 55%, transparent);
    --sel-focus: color-mix(in srgb, var(--accent-ring) 78%, transparent);
    --btn-bg: var(--orca-secondary, color-mix(in srgb, var(--text) 6.5%, var(--bg)));
    --btn-fg: var(--orca-secondary-foreground, var(--text));
    --btn-border: var(--orca-input, color-mix(in srgb, var(--text) 16%, var(--bg)));
    --btn-hover-bg: var(--orca-accent, color-mix(in srgb, var(--text) 11%, var(--bg)));
    --btn-hover-fg: var(--orca-accent-foreground, var(--text));
    --btn-hover-border: color-mix(in srgb, var(--accent-ring) 38%, var(--btn-border));
    --btn-disabled-bg: color-mix(in srgb, var(--text) 2.5%, var(--bg));
    --btn-disabled-border: color-mix(in srgb, var(--text) 9%, var(--bg));
    --btn-disabled-fg: color-mix(in srgb, var(--text) 36%, var(--bg));
    --menu-shadow: 0 10px 28px rgba(0, 0, 0, 0.56);
    --radius: min(var(--orca-radius, 6px), 10px);
    --radius-control: clamp(4px, calc(var(--orca-radius, 6px) - 4px), 6px);
    --ui-font: var(--orca-font-sans, 'Geist', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif);
    --mono-font: var(--orca-font-mono, 'SF Mono', SFMono-Regular, ui-monospace, 'Cascadia Code', Menlo, Consolas, 'Liberation Mono', monospace);

    /* Adaptive dark SQL syntax palette */
    --cm-keyword: #c7a8ff;
    --cm-string: #9ee39e;
    --cm-number: #ffb070;
    --cm-function: #7cc4ff;
    --cm-type: #6fe0d0;
    --cm-comment: #8c8c8c;
    --cm-operator: #d4d4d4;
    --cm-ident: #7dd3fc;
    --warn-fg: #1a1204;
    --warn-tint: color-mix(in srgb, var(--warn) 14%, transparent);
    --warn-border: color-mix(in srgb, var(--warn) 42%, transparent);
    --danger-tint: color-mix(in srgb, var(--danger) 16%, transparent);
    --danger-border: color-mix(in srgb, var(--danger) 40%, transparent);
    --danger-border-strong: color-mix(in srgb, var(--danger) 62%, transparent);
    --cm-sel-match-bg: color-mix(in srgb, var(--accent-ring) 16%, transparent);
    --cm-search-match-bg: color-mix(in srgb, var(--warn) 30%, transparent);
    --cm-search-match-outline: color-mix(in srgb, var(--warn) 55%, transparent);
    --cm-search-selected-bg: color-mix(in srgb, var(--accent-ring) 32%, transparent);
    --cm-bracket-match-bg: color-mix(in srgb, var(--accent-ring) 18%, transparent);
    --cm-bracket-match-focus-bg: color-mix(in srgb, var(--accent-ring) 24%, transparent);
    --cm-bracket-mismatch-bg: color-mix(in srgb, var(--danger) 25%, transparent);
    --cm-bracket-mismatch-outline: var(--danger);
    --db-sqlite: #38bdf8;
    --db-postgres: #5b8def;
    --db-mysql: #f29111;
    --db-mariadb: #d4896a;
    --db-cockroachdb: #8b5cf6;
    --db-clickhouse: #ffcc01;
    --db-clickhouse-accent: #dc382d;
    --db-redis: #dc382d;
    --db-libsql: #4ff8d2;
    --db-d1: #f38020;
    --db-mssql: #cc2927;
    --db-oracle: #f80000;
    --db-mongodb: #47a248;
    --db-duckdb: #e5a000;
    --db-snowflake: #29b5e8;
    --db-bigquery: #4285f4;
    --db-cassandra: #1287b1;
    --db-elasticsearch: #0094a8;
    --db-neo4j: #0a84ff;
    --db-custom: #a855f7;
    color-scheme: dark;
  }

  html.light, body.light {
    --bg: var(--orca-background, #ffffff);
    --text: var(--orca-foreground, #0f172a);
    --muted: var(--orca-muted-foreground, color-mix(in srgb, var(--text) 66%, var(--bg)));
    --muted-dim: color-mix(in srgb, var(--muted) 78%, var(--bg));
    --surface: color-mix(in srgb, var(--text) 2%, var(--bg));
    --card: color-mix(in srgb, var(--text) 4.5%, var(--bg));
    --raised: color-mix(in srgb, var(--text) 7.5%, var(--bg));
    --popover: var(--orca-popover, color-mix(in srgb, var(--text) 4%, var(--bg)));
    --hover: color-mix(in srgb, var(--text) 5.5%, var(--bg));
    --border: var(--orca-border, color-mix(in srgb, var(--text) 14%, var(--bg)));
    --border-strong: color-mix(in srgb, var(--text) 24%, var(--bg));
    --input-bg: var(--bg);
    --input-border: color-mix(in srgb, var(--text) 20%, var(--bg));
    --primary: var(--orca-primary, #0f172a);
    --primary-fg: var(--orca-primary-foreground, #ffffff);
    --primary-hover: color-mix(in srgb, var(--primary) 88%, var(--bg));
    --accent: var(--orca-accent, var(--hover));
    --accent-ring: var(--orca-ring, var(--primary));
    --danger: var(--orca-destructive, #b91c1c);
    --danger-fg: var(--orca-destructive-foreground, #ffffff);
    --ok: #15803d;
    --warn: #b45309;
    --info: #0369a1;
    --connect-fg: #166534;
    --connect-fg-hover: #14532d;
    --sel-fill: color-mix(in srgb, var(--accent-ring) 10%, transparent);
    --sel-edge: color-mix(in srgb, var(--accent-ring) 55%, transparent);
    --sel-focus: color-mix(in srgb, var(--accent-ring) 78%, transparent);
    --btn-bg: var(--orca-secondary, color-mix(in srgb, var(--text) 5%, var(--bg)));
    --btn-fg: var(--orca-secondary-foreground, var(--text));
    --btn-border: var(--orca-input, color-mix(in srgb, var(--text) 18%, var(--bg)));
    --btn-hover-bg: color-mix(in srgb, var(--orca-accent, color-mix(in srgb, var(--text) 9%, var(--bg))) 94%, var(--text));
    --btn-hover-fg: var(--orca-accent-foreground, var(--text));
    --btn-hover-border: color-mix(in srgb, var(--accent-ring) 38%, var(--btn-border));
    --btn-disabled-bg: color-mix(in srgb, var(--text) 3%, var(--bg));
    --btn-disabled-border: color-mix(in srgb, var(--text) 10%, var(--bg));
    --btn-disabled-fg: color-mix(in srgb, var(--text) 40%, var(--bg));
    --menu-shadow: 0 10px 28px rgba(15, 23, 42, 0.16);

    --cm-keyword: #7c3aed;
    --cm-string: #15803d;
    --cm-number: #c2410c;
    --cm-function: #0369a1;
    --cm-type: #0f766e;
    --cm-comment: #64748b;
    --cm-operator: #334155;
    --cm-ident: #0284c7;
    --warn-fg: #ffffff;
    --warn-tint: color-mix(in srgb, var(--warn) 10%, transparent);
    --warn-border: color-mix(in srgb, var(--warn) 32%, transparent);
    --danger-tint: color-mix(in srgb, var(--danger) 10%, transparent);
    --danger-border: color-mix(in srgb, var(--danger) 35%, transparent);
    --danger-border-strong: color-mix(in srgb, var(--danger) 55%, transparent);
    --cm-sel-match-bg: color-mix(in srgb, var(--accent-ring) 14%, transparent);
    --cm-search-match-bg: color-mix(in srgb, var(--warn) 25%, transparent);
    --cm-search-match-outline: color-mix(in srgb, var(--warn) 50%, transparent);
    --cm-search-selected-bg: color-mix(in srgb, var(--accent-ring) 26%, transparent);
    --cm-bracket-match-bg: color-mix(in srgb, var(--accent-ring) 14%, transparent);
    --cm-bracket-match-focus-bg: color-mix(in srgb, var(--accent-ring) 18%, transparent);
    --cm-bracket-mismatch-bg: color-mix(in srgb, var(--danger) 14%, transparent);
    --cm-bracket-mismatch-outline: color-mix(in srgb, var(--danger) 48%, transparent);
    --db-sqlite: #003b57;
    --db-postgres: #336791;
    --db-mysql: #00758f;
    --db-mariadb: #9e5338;
    --db-cockroachdb: #6933ff;
    --db-clickhouse: #d99b00;
    --db-clickhouse-accent: #b91c1c;
    --db-redis: #dc382d;
    --db-libsql: #0f766e;
    --db-d1: #f38020;
    --db-mssql: #b91c1c;
    --db-oracle: #c70000;
    --db-mongodb: #15803d;
    --db-duckdb: #b45309;
    --db-snowflake: #0284c7;
    --db-bigquery: #2563eb;
    --db-cassandra: #0e7490;
    --db-elasticsearch: #0e7490;
    --db-neo4j: #1d4ed8;
    --db-custom: #7e22ce;
    color-scheme: light;
  }

  /* Explicit Command Palette theme override stays legible even when host --orca-* tokens use the opposite scheme */
  html[data-theme-override="light"],
  html[data-theme-override="light"] body {
    --bg: #ffffff;
    --text: #0f172a;
    --muted: #475569;
    --popover: #f8fafc;
    --border: rgba(15, 23, 42, 0.14);
    --primary: #0f172a;
    --primary-fg: #ffffff;
    --accent: var(--hover);
    --accent-ring: var(--primary);
    --btn-bg: color-mix(in srgb, var(--text) 5%, var(--bg));
    --btn-fg: var(--text);
    --btn-border: color-mix(in srgb, var(--text) 18%, var(--bg));
    --btn-hover-bg: color-mix(in srgb, var(--text) 9%, var(--bg));
    --btn-hover-fg: var(--text);
    --btn-hover-border: color-mix(in srgb, var(--text) 28%, var(--bg));
    --danger: #b91c1c;
    --danger-fg: #ffffff;
    color-scheme: light;
  }

  html[data-theme-override="dark"],
  html[data-theme-override="dark"] body {
    --bg: #0b0d10;
    --text: #e6e6e6;
    --muted: #9aa4b2;
    --popover: #14181f;
    --border: rgba(230, 230, 230, 0.12);
    --primary: #e6e6e6;
    --primary-fg: #0b0d10;
    --accent: var(--hover);
    --accent-ring: var(--primary);
    --btn-bg: color-mix(in srgb, var(--text) 6.5%, var(--bg));
    --btn-fg: var(--text);
    --btn-border: color-mix(in srgb, var(--text) 16%, var(--bg));
    --btn-hover-bg: color-mix(in srgb, var(--text) 11%, var(--bg));
    --btn-hover-fg: var(--text);
    --btn-hover-border: color-mix(in srgb, var(--text) 26%, var(--bg));
    --danger: #f87171;
    --danger-fg: #1a0606;
    color-scheme: dark;
  }

  .db-svg {
    display: block;
    flex-shrink: 0;
  }

  html, body {
    margin: 0;
    padding: 0;
    height: 100%;
    width: 100%;
    overflow: hidden;
    background: var(--bg);
    color: var(--text);
    font: 12.5px/1.45 var(--ui-font);
    letter-spacing: 0.01em;
    box-sizing: border-box;
    caret-color: var(--primary);
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
  }

  *, *::before, *::after {
    box-sizing: inherit;
  }

  ::selection {
    background: color-mix(in srgb, var(--accent-ring) 26%, transparent);
    color: var(--text);
  }

  ::-webkit-scrollbar {
    width: 6px;
    height: 6px;
  }

  ::-webkit-scrollbar-track {
    background: transparent;
  }

  ::-webkit-scrollbar-thumb {
    background: var(--border-strong);
    border-radius: 3px;
  }

  ::-webkit-scrollbar-thumb:hover {
    background: var(--muted-dim);
  }

  button, input, select, textarea {
    font: inherit;
    color: inherit;
  }

  :focus-visible,
  button:focus-visible,
  input:focus-visible,
  select:focus-visible,
  textarea:focus-visible,
  .datanoa-combo-item:focus-visible {
    outline: 2px solid var(--accent-ring);
    outline-offset: -1px;
  }

  :focus:not(:focus-visible) {
    outline: none;
  }

  svg {
    flex-shrink: 0;
    display: block;
  }

  .datanoa-editor-root {
    display: flex;
    flex-direction: column;
    height: 100%;
    width: 100%;
    background: var(--bg);
    color: var(--text);
    position: relative;
  }

  /* Top Studio Toolbar */
  .datanoa-toolbar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    min-height: 40px;
    padding: 5px 10px;
    border-bottom: 1px solid var(--border);
    background: var(--bg);
    flex-shrink: 0;
  }

  .datanoa-sidebar-toggle {
    display: inline-flex;
    width: 26px;
    padding: 0;
    justify-content: center;
    flex-shrink: 0;
  }

  .datanoa-brand-pill {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-weight: 600;
    font-size: 12.5px;
    letter-spacing: 0;
    color: var(--text);
    padding-right: 8px;
    border-right: 1px solid var(--border);
    white-space: nowrap;
  }

  .datanoa-brand-logo {
    width: 22px;
    height: 22px;
    border-radius: 5px;
    border: 1px solid var(--btn-border);
    background: #ffffff;
    padding: 1px;
    object-fit: contain;
    display: block;
    flex-shrink: 0;
  }

  .datanoa-conn-cluster {
    display: inline-flex;
    align-items: center;
    flex-wrap: nowrap;
    gap: 6px;
    min-width: 0;
    white-space: nowrap;
  }

  .datanoa-db-logo {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 22px;
    height: 22px;
    border-radius: 5px;
    border: 1px solid var(--btn-border);
    background: var(--btn-bg);
    color: var(--text);
    flex-shrink: 0;
  }

  .datanoa-env-pill {
    display: inline-flex;
    align-items: center;
    flex-shrink: 0;
    height: 20px;
    padding: 0 6px;
    border-radius: 4px;
    font-size: 12px;
    font-weight: 600;
    letter-spacing: 0.02em;
    text-transform: uppercase;
    border: 1px solid var(--border);
    white-space: nowrap;
  }

  .datanoa-env-pill.env-dev {
    color: var(--info);
    border-color: color-mix(in srgb, var(--info) 42%, transparent);
    background: color-mix(in srgb, var(--info) 12%, transparent);
  }

  .datanoa-env-pill.env-staging {
    color: var(--warn);
    border-color: color-mix(in srgb, var(--warn) 42%, transparent);
    background: color-mix(in srgb, var(--warn) 12%, transparent);
  }

  .datanoa-env-pill.env-prod {
    color: var(--danger);
    border-color: color-mix(in srgb, var(--danger) 45%, transparent);
    background: color-mix(in srgb, var(--danger) 14%, transparent);
  }

  .datanoa-ro-badge {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 20px;
    padding: 0 6px;
    border-radius: 4px;
    font-size: 12px;
    font-weight: 600;
    color: var(--warn);
    border: 1px solid color-mix(in srgb, var(--warn) 42%, transparent);
    background: color-mix(in srgb, var(--warn) 10%, transparent);
    white-space: nowrap;
  }

  .datanoa-btn-group {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    flex-wrap: wrap;
  }

  .datanoa-btn {
    font: inherit;
    font-size: 12px;
    font-weight: 500;
    height: 26px;
    padding: 0 9px;
    border-radius: var(--radius-control);
    border: 1px solid var(--btn-border);
    background: var(--btn-bg);
    color: var(--btn-fg);
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    user-select: none;
    white-space: nowrap;
    transition: background 140ms cubic-bezier(0.22, 1, 0.36, 1), border-color 140ms cubic-bezier(0.22, 1, 0.36, 1), color 140ms cubic-bezier(0.22, 1, 0.36, 1), opacity 140ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  .datanoa-btn:hover:not(:disabled) {
    background: var(--btn-hover-bg);
    border-color: var(--btn-hover-border);
    color: var(--btn-hover-fg);
  }

  .datanoa-btn:disabled {
    opacity: 1;
    background: var(--btn-disabled-bg);
    border-color: var(--btn-disabled-border);
    color: var(--btn-disabled-fg);
    cursor: not-allowed;
  }

  .datanoa-btn.active {
    background: color-mix(in srgb, var(--accent-ring) 15%, var(--bg));
    border-color: color-mix(in srgb, var(--accent-ring) 65%, var(--border-strong));
    color: var(--text);
    font-weight: 600;
  }

  .datanoa-btn.is-loading {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    cursor: wait;
    pointer-events: none;
  }

  .datanoa-btn-sm {
    height: 24px;
    padding: 0 8px;
  }

  .datanoa-btn-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    min-width: 24px;
    padding: 0;
  }

  .datanoa-grid-collapse-btn {
    color: var(--muted);
  }

  .datanoa-grid-collapse-btn:hover:not(:disabled) {
    color: var(--text);
  }

  .datanoa-grid-collapse-btn svg {
    transition: transform 140ms ease;
    flex-shrink: 0;
  }

  .datanoa-grid-collapse-btn[aria-expanded='false'] svg {
    transform: rotate(180deg);
  }

  @media (prefers-reduced-motion: reduce) {
    .datanoa-grid-collapse-btn svg {
      transition: none;
    }
  }

  .datanoa-conn-cluster .datanoa-add-conn-btn,
  .datanoa-conn-cluster .datanoa-edit-conn-btn {
    height: 26px;
  }

  .datanoa-btn.datanoa-add-conn-btn {
    color: var(--connect-fg);
    border-color: color-mix(in srgb, var(--connect-fg) 40%, var(--border));
    background: color-mix(in srgb, var(--connect-fg) 10%, var(--bg));
    font-weight: 600;
  }

  .datanoa-btn.datanoa-add-conn-btn:hover:not(:disabled) {
    color: var(--connect-fg-hover);
    border-color: var(--connect-fg);
    background: color-mix(in srgb, var(--connect-fg) 18%, var(--bg));
  }

  .datanoa-btn.datanoa-add-conn-btn:disabled {
    opacity: 1;
    background: var(--btn-disabled-bg);
    border-color: var(--btn-disabled-border);
    color: var(--btn-disabled-fg);
    cursor: not-allowed;
  }

  .datanoa-btn-primary {
    background: var(--primary);
    color: var(--primary-fg);
    border-color: var(--primary);
    font-weight: 600;
  }

  .datanoa-btn-primary.has-staged:not(:disabled) {
    background: var(--primary);
    color: var(--primary-fg);
    border-color: var(--primary);
    box-shadow: none;
  }

  .datanoa-btn-primary:hover:not(:disabled) {
    background: var(--primary-hover, color-mix(in srgb, var(--primary) 88%, var(--bg)));
    color: var(--primary-fg);
    border-color: var(--primary);
    opacity: 1;
  }

  .datanoa-btn-primary.has-staged:hover:not(:disabled) {
    background: var(--primary-hover, color-mix(in srgb, var(--primary) 88%, var(--bg)));
    color: var(--primary-fg);
    border-color: var(--primary);
    opacity: 1;
  }

  .datanoa-btn-primary:disabled {
    opacity: 1;
    background: var(--btn-disabled-bg);
    border-color: var(--btn-disabled-border);
    color: var(--btn-disabled-fg);
    cursor: not-allowed;
  }

  .datanoa-btn-danger {
    color: var(--danger);
    border-color: color-mix(in srgb, var(--danger) 40%, transparent);
    background: color-mix(in srgb, var(--danger) 8%, transparent);
  }

  .datanoa-btn-danger:hover:not(:disabled) {
    background: color-mix(in srgb, var(--danger) 18%, transparent);
    border-color: var(--danger);
    color: var(--danger);
  }

  .datanoa-btn.datanoa-btn-danger-solid:hover:not(:disabled) {
    background: color-mix(in srgb, var(--danger) 88%, var(--bg));
    border-color: var(--danger);
    color: var(--danger-fg);
  }

  .datanoa-btn-danger:disabled {
    opacity: 1;
    background: var(--btn-disabled-bg);
    border-color: var(--btn-disabled-border);
    color: var(--btn-disabled-fg);
    cursor: not-allowed;
  }

  .datanoa-btn-cancel {
    color: color-mix(in srgb, var(--danger) 76%, var(--text));
    background: color-mix(in srgb, var(--danger) 12%, var(--surface));
    border-color: color-mix(in srgb, var(--danger) 42%, var(--border-strong));
    font-weight: 600;
  }

  .datanoa-btn-cancel:hover:not(:disabled) {
    background: color-mix(in srgb, var(--danger) 20%, var(--surface));
    border-color: var(--danger);
    color: var(--text);
  }

  html.light .datanoa-btn-cancel,
  body.light .datanoa-btn-cancel {
    color: color-mix(in srgb, var(--danger) 85%, var(--text));
    background: color-mix(in srgb, var(--danger) 10%, var(--surface));
    border-color: color-mix(in srgb, var(--danger) 42%, var(--border));
  }

  html.light .datanoa-btn-cancel:hover:not(:disabled),
  body.light .datanoa-btn-cancel:hover:not(:disabled) {
    background: color-mix(in srgb, var(--danger) 18%, var(--surface));
    border-color: var(--danger);
    color: var(--text);
  }

  .datanoa-btn-cancel:disabled {
    opacity: 1;
    background: var(--btn-disabled-bg);
    border-color: var(--btn-disabled-border);
    color: var(--btn-disabled-fg);
    cursor: not-allowed;
  }

  .datanoa-select {
    font: inherit;
    font-size: 12px;
    height: 26px;
    padding: 0 8px;
    border-radius: var(--radius-control);
    border: 1px solid var(--input-border);
    background: var(--input-bg);
    color: var(--text);
    cursor: pointer;
    min-width: 155px;
    max-width: 240px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .datanoa-select-sm {
    height: 24px;
    min-width: 112px;
    max-width: 165px;
    padding: 0 6px;
  }

  .datanoa-select-sm.datanoa-export-select {
    width: 96px;
    min-width: 86px;
    max-width: 108px;
    text-overflow: ellipsis;
  }

  .datanoa-select:focus {
    border-color: var(--accent-ring);
  }

  .datanoa-sr-only-select {
    display: none !important;
  }

  .datanoa-custom-select-trigger {
    display: inline-flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    font: inherit;
    font-size: 12px;
    font-weight: 500;
    height: 26px;
    padding: 0 8px;
    border-radius: var(--radius-control);
    border: 1px solid var(--input-border);
    background: var(--input-bg);
    color: var(--text);
    cursor: pointer;
    min-width: 155px;
    max-width: 100%;
    text-align: left;
    overflow: hidden;
  }

  .datanoa-conn-cluster .datanoa-custom-select-trigger {
    max-width: 300px;
  }

  .datanoa-conn-field .datanoa-custom-select-trigger {
    width: 100%;
    min-width: 0;
    height: 28px;
  }

  .datanoa-struct-grid .datanoa-custom-select-trigger {
    width: 100%;
    min-width: 0;
    height: 26px;
    font-family: var(--mono-font);
  }

  .datanoa-custom-select-trigger:hover:not(:disabled) {
    border-color: var(--border-strong);
    background: var(--btn-hover-bg);
  }

  .datanoa-custom-select-trigger:focus-visible {
    outline: 2px solid var(--accent-ring);
    outline-offset: -1px;
  }

  .datanoa-custom-select-lead-icon {
    display: inline-flex;
    align-items: center;
    color: var(--muted);
    flex-shrink: 0;
  }

  .datanoa-custom-select-label {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .datanoa-custom-select-trigger-badges {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
    margin-left: 2px;
  }

  .datanoa-custom-select-chev {
    display: inline-flex;
    align-items: center;
    color: var(--muted);
    flex-shrink: 0;
  }

  .datanoa-custom-select-popover {
    position: fixed;
    z-index: 10060;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 8px;
    border-radius: var(--radius);
    border: 1px solid var(--border-strong);
    background: var(--popover);
    box-shadow: var(--menu-shadow);
    overflow: hidden;
  }

  .datanoa-custom-select-head {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }

  .datanoa-custom-select-head .datanoa-btn {
    flex-shrink: 0;
    height: 28px;
    width: 28px;
    padding: 0;
  }

  .datanoa-custom-select-search {
    flex: 1 1 auto;
    min-width: 0;
    width: 0;
    height: 28px;
    padding: 0 8px;
    border-radius: 4px;
    border: 1px solid var(--input-border);
    background: var(--input-bg);
    color: var(--text);
    font: inherit;
    font-size: 12px;
    box-sizing: border-box;
  }

  .datanoa-custom-select-search:focus {
    outline: none;
    border-color: var(--accent-ring);
  }

  .datanoa-custom-select-list {
    display: flex;
    flex-direction: column;
    gap: 4px;
    overflow-y: auto;
    overflow-x: hidden;
    min-height: 0;
    flex: 1 1 auto;
    padding: 4px 2px 4px 0;
  }

  .datanoa-custom-select-folder-head {
    position: relative;
    display: flex;
    align-items: center;
    flex-shrink: 0;
    gap: 8px;
    width: 100%;
    min-height: 28px;
    padding: 4px 8px;
    margin-top: 6px;
    border: 1px solid transparent;
    border-radius: 4px;
    background: var(--raised);
    color: var(--muted);
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    text-align: left;
    transition: background 140ms cubic-bezier(0.22, 1, 0.36, 1), color 140ms cubic-bezier(0.22, 1, 0.36, 1), opacity 140ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  .datanoa-custom-select-folder-head:first-child {
    margin-top: 0;
  }

  .datanoa-custom-select-folder-head:hover {
    color: var(--text);
    background: var(--btn-hover-bg);
  }

  .datanoa-custom-select-folder-chev {
    font-size: 11px;
    width: 12px;
    text-align: center;
    flex-shrink: 0;
  }

  .datanoa-custom-select-folder-icon {
    display: inline-flex;
    align-items: center;
    color: var(--accent-ring);
    flex-shrink: 0;
  }

  .datanoa-custom-select-folder-name {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .datanoa-custom-select-folder-count {
    font-size: 11px;
    font-family: var(--mono-font);
    font-variant-numeric: tabular-nums;
    color: var(--muted-dim);
    flex-shrink: 0;
  }

  .datanoa-custom-select-item {
    position: relative;
    display: flex;
    align-items: center;
    flex-shrink: 0;
    gap: 8px;
    width: 100%;
    min-height: 32px;
    padding: 6px 8px;
    border: 1px solid transparent;
    border-radius: 4px;
    background: transparent;
    color: var(--text);
    font-size: 12px;
    cursor: pointer;
    text-align: left;
    min-width: 0;
    transition: background 140ms cubic-bezier(0.22, 1, 0.36, 1), border-color 140ms cubic-bezier(0.22, 1, 0.36, 1), opacity 140ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  .datanoa-custom-select-item.is-indented {
    padding-left: 20px;
  }

  .datanoa-custom-select-item:hover:not(:disabled) {
    background: var(--btn-hover-bg);
  }

  .datanoa-custom-select-item.active {
    background: var(--raised);
    border-color: var(--border-strong);
    font-weight: 600;
  }

  .datanoa-custom-select-drag-handle,
  .datanoa-custom-select-drag-spacer {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 12px;
    height: 16px;
    margin-left: -2px;
    flex-shrink: 0;
  }

  .datanoa-custom-select-drag-handle {
    color: var(--muted-dim);
    opacity: 0.34;
    cursor: grab;
    transition: opacity 140ms cubic-bezier(0.22, 1, 0.36, 1), color 140ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  .datanoa-custom-select-item:hover .datanoa-custom-select-drag-handle,
  .datanoa-custom-select-item:focus-visible .datanoa-custom-select-drag-handle,
  .datanoa-custom-select-folder-head:hover .datanoa-custom-select-drag-handle,
  .datanoa-custom-select-folder-head:focus-visible .datanoa-custom-select-drag-handle,
  .datanoa-custom-select-item.is-dragging .datanoa-custom-select-drag-handle,
  .datanoa-custom-select-folder-head.is-dragging .datanoa-custom-select-drag-handle {
    opacity: 0.9;
    color: var(--muted);
  }

  .datanoa-custom-select-item.is-dragging,
  .datanoa-custom-select-folder-head.is-dragging {
    opacity: 0.48;
  }

  .datanoa-custom-select-item.is-dragging .datanoa-custom-select-drag-handle,
  .datanoa-custom-select-folder-head.is-dragging .datanoa-custom-select-drag-handle {
    cursor: grabbing;
  }

  .datanoa-custom-select-item.is-drop-before::before,
  .datanoa-custom-select-item.is-drop-after::after,
  .datanoa-custom-select-folder-head.is-drop-before::before,
  .datanoa-custom-select-folder-head.is-drop-after::after {
    content: '';
    position: absolute;
    left: 4px;
    right: 4px;
    height: 2px;
    border-radius: 2px;
    background: var(--accent-ring);
    pointer-events: none;
    z-index: 4;
  }

  .datanoa-custom-select-item.is-drop-before::before,
  .datanoa-custom-select-folder-head.is-drop-before::before {
    top: -3px;
  }

  .datanoa-custom-select-item.is-drop-after::after,
  .datanoa-custom-select-folder-head.is-drop-after::after {
    bottom: -3px;
  }

  .datanoa-custom-select-item-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--muted);
    flex-shrink: 0;
  }

  .datanoa-custom-select-item-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
    flex: 1 1 auto;
    min-width: 0;
  }

  .datanoa-custom-select-item-label {
    line-height: 1.35;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .datanoa-custom-select-item-sub {
    font-size: 11px;
    line-height: 1.35;
    font-family: var(--mono-font);
    color: var(--muted-dim);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .datanoa-custom-select-item-badges {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
    margin-left: auto;
  }

  .datanoa-cs-badge {
    display: inline-flex;
    align-items: center;
    height: 18px;
    padding: 0 6px;
    border-radius: 4px;
    border: 1px solid var(--border);
    background: var(--raised);
    color: var(--muted);
    font-family: var(--mono-font);
    font-size: 11px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    line-height: 1;
    white-space: nowrap;
    flex-shrink: 0;
  }

  .datanoa-custom-select-trigger-badges .datanoa-cs-badge {
    height: 18px;
    padding: 0 4px;
  }

  .datanoa-cs-badge.is-neutral {
    background: var(--raised);
    color: var(--muted);
    border-color: var(--border);
  }

  .datanoa-cs-badge.is-dev,
  .datanoa-cs-badge.is-info {
    background: color-mix(in srgb, var(--info) 12%, var(--bg));
    color: var(--info);
    border-color: color-mix(in srgb, var(--info) 38%, var(--border));
  }

  .datanoa-cs-badge.is-staging,
  .datanoa-cs-badge.is-warn {
    background: color-mix(in srgb, var(--warn) 12%, var(--bg));
    color: var(--warn);
    border-color: color-mix(in srgb, var(--warn) 38%, var(--border));
  }

  .datanoa-cs-badge.is-prod {
    background: color-mix(in srgb, var(--danger) 14%, var(--bg));
    color: var(--danger);
    border-color: color-mix(in srgb, var(--danger) 42%, var(--border));
  }

  html.light .datanoa-cs-badge.is-neutral,
  body.light .datanoa-cs-badge.is-neutral {
    background: var(--surface);
    color: var(--muted);
    border-color: var(--border);
  }

  html.light .datanoa-cs-badge.is-dev,
  body.light .datanoa-cs-badge.is-dev,
  html.light .datanoa-cs-badge.is-info,
  body.light .datanoa-cs-badge.is-info {
    background: color-mix(in srgb, var(--info) 10%, var(--bg));
    color: color-mix(in srgb, var(--info) 85%, var(--text));
    border-color: color-mix(in srgb, var(--info) 36%, var(--border));
  }

  html.light .datanoa-cs-badge.is-staging,
  body.light .datanoa-cs-badge.is-staging,
  html.light .datanoa-cs-badge.is-warn,
  body.light .datanoa-cs-badge.is-warn {
    background: color-mix(in srgb, var(--warn) 10%, var(--bg));
    color: color-mix(in srgb, var(--warn) 82%, var(--text));
    border-color: color-mix(in srgb, var(--warn) 34%, var(--border));
  }

  html.light .datanoa-cs-badge.is-prod,
  body.light .datanoa-cs-badge.is-prod {
    background: color-mix(in srgb, var(--danger) 10%, var(--bg));
    color: color-mix(in srgb, var(--danger) 85%, var(--text));
    border-color: color-mix(in srgb, var(--danger) 36%, var(--border));
  }

  .datanoa-custom-select-item-check {
    color: var(--accent-ring);
    font-size: 11px;
    font-weight: 700;
    flex-shrink: 0;
  }

  .datanoa-custom-select-empty {
    padding: 10px 8px;
    text-align: center;
    font-size: 11.5px;
    color: var(--muted-dim);
  }

  /* Segmented Tabs Switcher */
  .datanoa-tabs {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    margin-left: auto;
    padding: 2px;
    border-radius: var(--radius-control);
    background: var(--surface);
    border: 1px solid var(--border);
  }

  .datanoa-tab-btn {
    font: inherit;
    font-size: 12px;
    font-weight: 500;
    height: 22px;
    padding: 0 10px;
    border-radius: 4px;
    border: 1px solid transparent;
    background: transparent;
    color: var(--muted);
    cursor: pointer;
    white-space: nowrap;
    transition: background 140ms cubic-bezier(0.22, 1, 0.36, 1), color 140ms cubic-bezier(0.22, 1, 0.36, 1), border-color 140ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  .datanoa-tab-btn:hover {
    color: var(--text);
  }

  .datanoa-tab-btn.active {
    background: var(--raised);
    color: var(--text);
    border-color: var(--border);
    font-weight: 600;
  }

  /* Caution Strip (PROD / Read-Only) */
  .datanoa-caution-strip {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 4px 10px 4px 12px;
    font-size: 12px;
    border-bottom: 1px solid var(--border);
    background: color-mix(in srgb, var(--warn) 10%, var(--bg));
    color: var(--warn);
    flex-shrink: 0;
  }

  .datanoa-caution-strip.prod {
    background: color-mix(in srgb, var(--warn) 10%, var(--bg));
    border-bottom-color: color-mix(in srgb, var(--warn) 36%, var(--border));
    color: var(--warn);
  }

  html.light .datanoa-caution-strip,
  body.light .datanoa-caution-strip,
  html.light .datanoa-caution-strip.prod,
  body.light .datanoa-caution-strip.prod {
    color: color-mix(in srgb, var(--warn) 78%, var(--text));
  }

  .datanoa-caution-strip-text {
    flex: 1 1 auto;
    min-width: 0;
    line-height: 1.35;
  }

  .datanoa-caution-strip-close {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 20px;
    padding: 0;
    border: 1px solid transparent;
    border-radius: 4px;
    background: transparent;
    color: inherit;
    font-size: 15px;
    line-height: 1;
    opacity: 0.78;
    cursor: pointer;
    flex-shrink: 0;
    transition: background 140ms cubic-bezier(0.22, 1, 0.36, 1), opacity 140ms cubic-bezier(0.22, 1, 0.36, 1), border-color 140ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  .datanoa-caution-strip-close:hover {
    opacity: 1;
    background: color-mix(in srgb, currentColor 14%, transparent);
    border-color: color-mix(in srgb, currentColor 28%, transparent);
  }

  /* Three-Pane Studio Body */
  .datanoa-workspace-body {
    display: flex;
    flex: 1 1 auto;
    min-height: 0;
    width: 100%;
    overflow: hidden;
    position: relative;
  }

  /* Left Schema Explorer Sidebar */
  .datanoa-sidebar {
    width: 220px;
    flex-shrink: 0;
    display: flex;
    flex-direction: column;
    border-right: 1px solid var(--border);
    background: var(--surface);
    min-height: 0;
  }

  .datanoa-sidebar.collapsed {
    display: none !important;
  }

  /* Horizontal Top Table Switcher Bar (Mode 2 when Sidebar is collapsed) */
  .datanoa-table-topbar {
    display: none;
    align-items: center;
    gap: 6px;
    height: 36px;
    padding: 0 10px;
    background: var(--surface);
    border-bottom: 1px solid color-mix(in srgb, var(--text) 28%, var(--bg));
    flex-shrink: 0;
    min-width: 0;
    position: relative;
  }

  .datanoa-table-topbar.visible {
    display: flex;
  }

  .datanoa-topbar-schema-wrap {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }

  .datanoa-topbar-schema-icon {
    color: var(--muted);
    flex-shrink: 0;
    display: block;
  }

  .datanoa-table-topbar .datanoa-topbar-schema-select {
    flex: 0 1 auto;
    height: 24px;
    min-width: 76px;
    max-width: 150px;
    font-size: 12px;
  }

  .datanoa-table-topbar .datanoa-topbar-schema-wrap .datanoa-custom-select-trigger {
    flex: 0 1 auto;
    min-width: 76px;
    max-width: 150px;
    height: 24px;
  }

  .datanoa-topbar-filter-wrap {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    flex-shrink: 0;
  }

  .datanoa-topbar-filter {
    width: 144px;
    height: 24px;
    padding: 0 8px;
    border-radius: 4px;
    border: 1px solid var(--input-border);
    background: var(--input-bg);
    color: var(--text);
    font: inherit;
    font-size: 12px;
  }

  .datanoa-topbar-filter:focus {
    border-color: var(--accent-ring);
  }

  .datanoa-topbar-count {
    font-size: 11px;
    font-weight: 600;
    color: var(--muted);
    padding: 1px 5px;
    border-radius: 4px;
    background: var(--card);
    border: 1px solid var(--border);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .datanoa-topbar-nav-btn {
    width: 22px;
    height: 24px;
    padding: 0;
    border-radius: 4px;
    border: 1px solid var(--btn-border);
    background: var(--btn-bg);
    color: var(--muted);
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    font-size: 13px;
    line-height: 1;
  }

  .datanoa-topbar-nav-btn:hover {
    color: var(--text);
    background: var(--btn-hover-bg);
    border-color: var(--btn-hover-border);
  }

  .datanoa-table-topbar-track {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 4px;
    overflow-x: auto;
    scrollbar-width: none;
    white-space: nowrap;
    padding: 2px 0;
    scroll-behavior: smooth;
  }

  .datanoa-table-topbar-track::-webkit-scrollbar {
    display: none;
  }

  .datanoa-topbar-pill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 24px;
    padding: 0 9px;
    border-radius: 4px;
    border: 1px solid var(--btn-border);
    background: var(--btn-bg);
    color: var(--muted);
    font: inherit;
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
    flex-shrink: 0;
    user-select: none;
    transition: background 140ms cubic-bezier(0.22, 1, 0.36, 1), border-color 140ms cubic-bezier(0.22, 1, 0.36, 1), color 140ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  .datanoa-topbar-pill:hover {
    color: var(--text);
    background: var(--btn-hover-bg);
    border-color: var(--btn-hover-border);
  }

  .datanoa-topbar-pill.active,
  .datanoa-topbar-pill.active:hover {
    background: color-mix(in srgb, var(--info) 18%, var(--bg));
    border-color: color-mix(in srgb, var(--info) 72%, var(--border-strong));
    color: color-mix(in srgb, var(--info) 65%, var(--text));
    font-weight: 600;
  }

  .datanoa-topbar-pill-kind {
    font-size: 10px;
    font-weight: 600;
    text-transform: uppercase;
  }

  .datanoa-topbar-all-btn,
  .datanoa-topbar-new-table-btn {
    height: 24px;
    padding: 0 8px;
    flex-shrink: 0;
  }

  .datanoa-topbar-popover {
    position: fixed;
    z-index: 10040;
    width: 300px;
    max-width: calc(100vw - 16px);
    max-height: 380px;
    overflow: hidden;
    background: var(--popover);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius);
    box-shadow: var(--menu-shadow);
    padding: 8px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .datanoa-topbar-popover-head {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }

  .datanoa-topbar-popover-head .datanoa-btn {
    flex-shrink: 0;
    height: 28px;
    width: 28px;
    padding: 0;
  }

  .datanoa-topbar-popover-search {
    flex: 1 1 auto;
    min-width: 0;
    width: 0;
    height: 28px;
    padding: 0 8px;
    border-radius: 4px;
    border: 1px solid var(--input-border);
    background: var(--input-bg);
    color: var(--text);
    font: inherit;
    font-size: 12px;
    box-sizing: border-box;
  }

  .datanoa-topbar-popover-search:focus {
    outline: none;
    border-color: var(--accent-ring);
  }

  .datanoa-topbar-popover-list {
    display: flex;
    flex-direction: column;
    gap: 4px;
    overflow-y: auto;
    overflow-x: hidden;
    min-height: 0;
    flex: 1 1 auto;
    padding-right: 2px;
  }

  .datanoa-topbar-group {
    display: flex;
    flex-direction: column;
    flex-shrink: 0;
    gap: 2px;
  }

  .datanoa-topbar-group-header {
    display: flex;
    align-items: center;
    flex-shrink: 0;
    gap: 8px;
    width: 100%;
    min-height: 28px;
    padding: 4px 8px;
    margin-top: 4px;
    border: 1px solid transparent;
    border-radius: 4px;
    background: var(--raised);
    color: var(--muted);
    font: inherit;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    text-align: left;
    transition: background 140ms cubic-bezier(0.22, 1, 0.36, 1), color 140ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  .datanoa-topbar-group:first-child .datanoa-topbar-group-header {
    margin-top: 0;
  }

  .datanoa-topbar-group-header:hover {
    background: var(--btn-hover-bg);
    color: var(--text);
  }

  .datanoa-topbar-group-chev {
    width: 12px;
    text-align: center;
    font-size: 11px;
    line-height: 1;
    flex-shrink: 0;
  }

  .datanoa-topbar-group-label {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .datanoa-topbar-group-count {
    font-family: var(--mono-font);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
    color: var(--muted-dim);
    flex-shrink: 0;
  }

  .datanoa-topbar-group-items {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .datanoa-topbar-popover-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-shrink: 0;
    gap: 8px;
    width: 100%;
    min-width: 0;
    min-height: 28px;
    padding: 5px 8px 5px 20px;
    border: 1px solid transparent;
    border-radius: 4px;
    background: transparent;
    color: var(--text);
    font: inherit;
    font-size: 12px;
    text-align: left;
    cursor: pointer;
    transition: background-color 140ms cubic-bezier(0.22, 1, 0.36, 1), border-color 140ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  .datanoa-topbar-popover-item:hover {
    background: var(--btn-hover-bg);
  }

  .datanoa-topbar-popover-item.active {
    background: color-mix(in srgb, var(--info) 11%, var(--raised));
    border-color: color-mix(in srgb, var(--info) 20%, var(--border));
    color: color-mix(in srgb, var(--info) 36%, var(--text));
    font-weight: 600;
  }

  .datanoa-topbar-popover-item.active .datanoa-object-kind-badge.datanoa-kind-table {
    color: color-mix(in srgb, var(--info) 42%, var(--text));
    background: color-mix(in srgb, var(--info) 10%, transparent);
    border-color: color-mix(in srgb, var(--info) 18%, transparent);
  }

  html.light .datanoa-topbar-popover-item.active,
  body.light .datanoa-topbar-popover-item.active {
    background: color-mix(in srgb, var(--info) 10%, var(--surface));
    border-color: color-mix(in srgb, var(--info) 22%, var(--border));
    color: color-mix(in srgb, var(--info) 70%, var(--text));
  }

  html.light .datanoa-topbar-popover-item.active .datanoa-object-kind-badge.datanoa-kind-table,
  body.light .datanoa-topbar-popover-item.active .datanoa-object-kind-badge.datanoa-kind-table {
    color: color-mix(in srgb, var(--info) 72%, var(--text));
    background: color-mix(in srgb, var(--info) 8%, transparent);
    border-color: color-mix(in srgb, var(--info) 18%, transparent);
  }

  .datanoa-topbar-popover-item-name {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    line-height: 1.35;
  }

  .datanoa-sidebar-header {
    padding: 8px 10px;
    border-bottom: 1px solid var(--border);
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .datanoa-search-input {
    width: 100%;
    height: 25px;
    padding: 0 8px;
    border-radius: 4px;
    border: 1px solid var(--input-border);
    background: var(--input-bg);
    color: var(--text);
    font: inherit;
    font-size: 12px;
  }

  .datanoa-search-input::placeholder {
    color: var(--muted-dim);
  }

  .datanoa-search-input:focus {
    border-color: var(--accent-ring);
  }

  .datanoa-sidebar-controls {
    display: flex;
    align-items: center;
    flex-wrap: nowrap;
    gap: 6px;
    min-width: 0;
  }

  .datanoa-sidebar-controls .datanoa-custom-select-trigger {
    flex: 1 1 auto;
    min-width: 0;
    height: 25px;
  }

  .datanoa-schema-select {
    flex: 1 1 auto;
    min-width: 0;
    height: 25px;
    padding: 0 6px;
    border-radius: 4px;
    border: 1px solid var(--input-border);
    background: var(--input-bg);
    color: var(--text);
    font: inherit;
    font-size: 12px;
    cursor: pointer;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .datanoa-schema-select:focus {
    border-color: var(--accent-ring);
  }

  .datanoa-export-ddl-btn {
    flex: 0 0 auto;
    height: 25px;
    padding: 0 8px;
    font-size: 11.5px;
    white-space: nowrap;
  }

  .datanoa-sidebar-group {
    display: flex;
    flex-direction: column;
  }

  .datanoa-sidebar-group-header {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    height: 28px;
    padding: 0 10px;
    border: 0;
    background: transparent;
    color: var(--muted);
    font: inherit;
    font-size: 11.5px;
    font-weight: 600;
    letter-spacing: 0.01em;
    cursor: pointer;
  }

  .datanoa-sidebar-group-header:hover {
    background: var(--hover);
    color: var(--text);
  }

  .datanoa-sidebar-group-chevron {
    width: 10px;
    flex-shrink: 0;
    font-size: 10px;
    line-height: 1;
  }

  .datanoa-sidebar-group-label {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-align: left;
  }

  .datanoa-sidebar-group-count {
    flex-shrink: 0;
    padding: 0 6px;
    border-radius: 9px;
    border: 1px solid var(--border);
    background: var(--card);
    color: var(--muted);
    font-size: 10px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .datanoa-sidebar-group-items {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 2px 6px 4px;
  }

  .datanoa-object-kind-badge {
    flex-shrink: 0;
    padding: 2px 4px;
    border-radius: 4px;
    border: 1px solid transparent;
    font-family: var(--mono-font);
    font-size: 10px;
    font-weight: 500;
    letter-spacing: 0;
    line-height: 1.4;
    text-transform: none;
  }

  .datanoa-object-kind-badge.datanoa-kind-table {
    color: var(--muted);
    background: var(--card);
    border-color: var(--border);
  }

  .datanoa-object-kind-badge.datanoa-kind-view {
    color: var(--cm-function);
    background: color-mix(in srgb, var(--cm-function) 12%, transparent);
    border-color: color-mix(in srgb, var(--cm-function) 32%, transparent);
  }

  .datanoa-object-kind-badge.datanoa-kind-materialized_view {
    color: var(--cm-keyword);
    background: color-mix(in srgb, var(--cm-keyword) 14%, transparent);
    border-color: color-mix(in srgb, var(--cm-keyword) 36%, transparent);
  }

  .datanoa-object-kind-badge.datanoa-kind-function {
    color: var(--cm-string);
    background: color-mix(in srgb, var(--cm-string) 12%, transparent);
    border-color: color-mix(in srgb, var(--cm-string) 30%, transparent);
  }

  .datanoa-object-kind-badge.datanoa-kind-procedure {
    color: var(--cm-type);
    background: color-mix(in srgb, var(--cm-type) 12%, transparent);
    border-color: color-mix(in srgb, var(--cm-type) 32%, transparent);
  }

  .datanoa-object-kind-badge.datanoa-kind-trigger {
    color: var(--warn);
    background: color-mix(in srgb, var(--warn) 12%, transparent);
    border-color: color-mix(in srgb, var(--warn) 32%, transparent);
  }

  .datanoa-object-kind-badge.datanoa-kind-sequence {
    color: var(--cm-number);
    background: color-mix(in srgb, var(--cm-number) 12%, transparent);
    border-color: color-mix(in srgb, var(--cm-number) 32%, transparent);
  }

  .datanoa-object-kind-badge.datanoa-kind-type {
    color: var(--info);
    background: color-mix(in srgb, var(--info) 12%, transparent);
    border-color: color-mix(in srgb, var(--info) 32%, transparent);
  }

  .datanoa-sidebar-list {
    flex: 1 1 auto;
    overflow-y: auto;
    padding: 6px 0;
  }

  .datanoa-sidebar-group-title {
    padding: 8px 12px 4px;
    font-size: 11px;
    font-weight: 500;
    letter-spacing: 0;
    color: var(--muted);
    display: flex;
    justify-content: space-between;
  }

  .datanoa-sidebar-entry {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .datanoa-sidebar-row {
    display: flex;
    align-items: center;
    min-width: 0;
    width: 100%;
    height: 28px;
    border: 1px solid transparent;
    border-radius: 6px;
    background: transparent;
    transition:
      background-color 140ms cubic-bezier(0.22, 1, 0.36, 1),
      border-color 140ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  .datanoa-sidebar-row:hover {
    background: var(--hover);
    border-color: color-mix(in srgb, var(--border) 65%, transparent);
  }

  .datanoa-sidebar-row.active,
  .datanoa-sidebar-row:has(> .datanoa-sidebar-item.active) {
    background: color-mix(in srgb, var(--info) 11%, var(--raised));
    border-color: color-mix(in srgb, var(--info) 20%, var(--border));
  }

  .datanoa-sidebar-row.active:hover,
  .datanoa-sidebar-row:has(> .datanoa-sidebar-item.active):hover {
    background: color-mix(in srgb, var(--info) 15%, var(--raised));
    border-color: color-mix(in srgb, var(--info) 30%, var(--border));
  }

  html.light .datanoa-sidebar-row.active,
  body.light .datanoa-sidebar-row.active,
  html.light .datanoa-sidebar-row:has(> .datanoa-sidebar-item.active),
  body.light .datanoa-sidebar-row:has(> .datanoa-sidebar-item.active) {
    background: color-mix(in srgb, var(--info) 10%, var(--surface));
    border-color: color-mix(in srgb, var(--info) 22%, var(--border));
  }

  html.light .datanoa-sidebar-row.active:hover,
  body.light .datanoa-sidebar-row.active:hover,
  html.light .datanoa-sidebar-row:has(> .datanoa-sidebar-item.active):hover,
  body.light .datanoa-sidebar-row:has(> .datanoa-sidebar-item.active):hover {
    background: color-mix(in srgb, var(--info) 14%, var(--surface));
    border-color: color-mix(in srgb, var(--info) 32%, var(--border));
  }

  .datanoa-sidebar-row:has(> .datanoa-sidebar-item:focus-visible) {
    outline: 1.5px solid var(--accent-ring);
    outline-offset: -1px;
  }

  .datanoa-sidebar-expand-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    width: 20px;
    height: 22px;
    margin-left: 2px;
    padding: 0;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--muted-dim);
    cursor: pointer;
    transition: color 140ms cubic-bezier(0.22, 1, 0.36, 1), background-color 140ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  .datanoa-sidebar-row:hover .datanoa-sidebar-expand-btn {
    color: var(--muted);
  }

  .datanoa-sidebar-expand-btn:hover,
  .datanoa-sidebar-expand-btn:focus-visible {
    color: var(--text);
    background: color-mix(in srgb, var(--text) 8%, transparent);
  }

  .datanoa-sidebar-expand-btn:focus-visible {
    outline: 1.5px solid var(--accent-ring);
    outline-offset: 0;
  }

  .datanoa-sidebar-row.active .datanoa-sidebar-expand-btn,
  .datanoa-sidebar-row:has(> .datanoa-sidebar-item.active) .datanoa-sidebar-expand-btn {
    color: color-mix(in srgb, var(--info) 48%, var(--muted));
  }

  .datanoa-sidebar-row.active .datanoa-sidebar-expand-btn:hover,
  .datanoa-sidebar-row.active .datanoa-sidebar-expand-btn:focus-visible,
  .datanoa-sidebar-row:has(> .datanoa-sidebar-item.active) .datanoa-sidebar-expand-btn:hover,
  .datanoa-sidebar-row:has(> .datanoa-sidebar-item.active) .datanoa-sidebar-expand-btn:focus-visible {
    color: var(--text);
    background: color-mix(in srgb, var(--info) 12%, transparent);
  }

  .datanoa-sidebar-expand-btn.open svg {
    transform: rotate(90deg);
  }

  .datanoa-sidebar-expand-btn svg {
    transition: transform 140ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  .datanoa-sidebar-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    flex: 1 1 auto;
    min-width: 0;
    width: 100%;
    height: 100%;
    padding: 0 4px 0 8px;
    border: 0;
    border-radius: inherit;
    background: transparent;
    color: var(--text);
    font: inherit;
    font-size: 12px;
    text-align: left;
    cursor: pointer;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    transition: color 140ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  .datanoa-sidebar-item:focus-visible {
    outline: none;
  }

  .datanoa-sidebar-row > .datanoa-sidebar-expand-btn + .datanoa-sidebar-item {
    padding-left: 4px;
  }

  .datanoa-sidebar-row.active .datanoa-sidebar-item,
  .datanoa-sidebar-row:has(> .datanoa-sidebar-item.active) .datanoa-sidebar-item,
  .datanoa-sidebar-item.active {
    color: color-mix(in srgb, var(--info) 36%, var(--text));
    font-weight: 600;
  }

  html.light .datanoa-sidebar-row.active .datanoa-sidebar-item,
  body.light .datanoa-sidebar-row.active .datanoa-sidebar-item,
  html.light .datanoa-sidebar-row:has(> .datanoa-sidebar-item.active) .datanoa-sidebar-item,
  body.light .datanoa-sidebar-row:has(> .datanoa-sidebar-item.active) .datanoa-sidebar-item,
  html.light .datanoa-sidebar-item.active,
  body.light .datanoa-sidebar-item.active {
    color: color-mix(in srgb, var(--info) 70%, var(--text));
  }

  .datanoa-sidebar-item-name {
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
    flex: 1 1 auto;
    font-family: var(--ui-font);
    font-size: 12.5px;
    font-weight: 500;
    letter-spacing: 0.01em;
  }

  .datanoa-sidebar-row.active .datanoa-sidebar-item-name,
  .datanoa-sidebar-row:has(> .datanoa-sidebar-item.active) .datanoa-sidebar-item-name,
  .datanoa-sidebar-item.active .datanoa-sidebar-item-name {
    font-weight: 600;
  }

  .datanoa-sidebar-item-rows {
    flex-shrink: 0;
    min-width: 0;
    text-align: right;
    white-space: nowrap;
    font-family: var(--mono-font);
    font-size: 10.5px;
    font-weight: 400;
    font-variant-numeric: tabular-nums;
    line-height: 1;
    color: var(--muted);
    padding: 2px 4px;
    border-radius: 4px;
  }

  .datanoa-sidebar-item-rows[data-count-state="unknown"],
  .datanoa-sidebar-item-rows[data-count-zero="true"] {
    color: var(--muted-dim);
    opacity: 0.65;
  }

  .datanoa-sidebar-row:hover .datanoa-sidebar-item-rows,
  .datanoa-sidebar-item:hover .datanoa-sidebar-item-rows {
    color: var(--text);
    opacity: 0.85;
  }

  .datanoa-sidebar-row.active .datanoa-sidebar-item-rows,
  .datanoa-sidebar-row:has(> .datanoa-sidebar-item.active) .datanoa-sidebar-item-rows,
  .datanoa-sidebar-item.active .datanoa-sidebar-item-rows {
    color: color-mix(in srgb, var(--info) 24%, var(--text));
    opacity: 0.88;
  }

  .datanoa-sidebar-row.active .datanoa-sidebar-item-rows[data-count-zero="true"],
  .datanoa-sidebar-row:has(> .datanoa-sidebar-item.active) .datanoa-sidebar-item-rows[data-count-zero="true"],
  .datanoa-sidebar-item.active .datanoa-sidebar-item-rows[data-count-zero="true"] {
    opacity: 0.72;
  }

  .datanoa-sidebar-item-kind {
    font-family: var(--mono-font);
    flex-shrink: 0;
    min-width: 32px;
    text-align: center;
  }

  .datanoa-sidebar-row.active .datanoa-object-kind-badge.datanoa-kind-table,
  .datanoa-sidebar-row:has(> .datanoa-sidebar-item.active) .datanoa-object-kind-badge.datanoa-kind-table,
  .datanoa-sidebar-item.active .datanoa-object-kind-badge.datanoa-kind-table {
    color: color-mix(in srgb, var(--info) 42%, var(--text));
    background: color-mix(in srgb, var(--info) 10%, transparent);
    border-color: color-mix(in srgb, var(--info) 18%, transparent);
  }

  html.light .datanoa-sidebar-row.active .datanoa-object-kind-badge.datanoa-kind-table,
  body.light .datanoa-sidebar-row.active .datanoa-object-kind-badge.datanoa-kind-table,
  html.light .datanoa-sidebar-row:has(> .datanoa-sidebar-item.active) .datanoa-object-kind-badge.datanoa-kind-table,
  body.light .datanoa-sidebar-row:has(> .datanoa-sidebar-item.active) .datanoa-object-kind-badge.datanoa-kind-table,
  html.light .datanoa-sidebar-item.active .datanoa-object-kind-badge.datanoa-kind-table,
  body.light .datanoa-sidebar-item.active .datanoa-object-kind-badge.datanoa-kind-table {
    color: color-mix(in srgb, var(--info) 72%, var(--text));
    background: color-mix(in srgb, var(--info) 8%, transparent);
    border-color: color-mix(in srgb, var(--info) 18%, transparent);
  }

  .datanoa-sidebar-children {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin: 4px 0 4px 12px;
    padding-left: 8px;
    border-left: 1px solid var(--border);
    min-width: 0;
  }

  .datanoa-sidebar-col-leaf {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 6px;
    width: 100%;
    height: 22px;
    padding: 0 6px;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--text);
    font: inherit;
    font-size: 11.5px;
    text-align: left;
    cursor: pointer;
    min-width: 0;
  }

  .datanoa-sidebar-col-leaf:hover,
  .datanoa-sidebar-col-leaf:focus-visible {
    background: var(--hover);
  }

  .datanoa-sidebar-col-left {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
  }

  .datanoa-sidebar-col-name {
    font-family: var(--mono-font);
    font-size: 11.5px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-width: 0;
  }

  .datanoa-sidebar-col-key {
    flex-shrink: 0;
    font-family: var(--mono-font);
    font-size: 9.5px;
    font-weight: 600;
    letter-spacing: 0.02em;
    padding: 0 3px;
    border-radius: 3px;
    line-height: 1.3;
  }

  .datanoa-sidebar-col-key.is-pk {
    color: var(--warn);
    background: color-mix(in srgb, var(--warn) 14%, transparent);
  }

  .datanoa-sidebar-col-key.is-fk {
    color: var(--info);
    background: color-mix(in srgb, var(--info) 14%, transparent);
  }

  .datanoa-sidebar-col-type {
    flex: 0 1 auto;
    max-width: 68px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-align: right;
    font-family: var(--mono-font);
    font-size: 10px;
    color: var(--muted-dim);
  }

  .datanoa-sidebar-col-type[data-type-tone='string'] {
    color: var(--info);
  }

  .datanoa-sidebar-col-type[data-type-tone='number'] {
    color: var(--ok);
  }

  .datanoa-sidebar-col-type[data-type-tone='date'] {
    color: var(--warn);
  }

  .datanoa-sidebar-col-type[data-type-tone='bool'] {
    color: color-mix(in srgb, var(--accent-ring) 65%, var(--muted));
  }

  .datanoa-sidebar-col-type[data-type-tone='json'] {
    color: var(--muted);
  }

  .datanoa-sidebar-col-type[data-type-tone='binary'] {
    color: var(--muted-dim);
  }

  html.light .datanoa-sidebar-col-type:not([data-type-tone]),
  body.light .datanoa-sidebar-col-type:not([data-type-tone]),
  html.light .datanoa-sidebar-col-type[data-type-tone='binary'],
  body.light .datanoa-sidebar-col-type[data-type-tone='binary'] {
    color: var(--muted);
  }

  .datanoa-sidebar-col-skeleton {
    height: 12px;
    margin: 4px 6px;
    border-radius: 3px;
    background: var(--raised);
  }

  .datanoa-sidebar-col-empty {
    padding: 4px 6px;
    font-size: 11px;
    color: var(--muted);
  }

  .datanoa-sidebar-col-empty.is-error {
    color: var(--danger);
  }

  @media (max-width: 640px) {
    .datanoa-sidebar:not(.collapsed) {
      position: absolute;
      left: 0;
      top: 0;
      bottom: 0;
      z-index: 40;
      width: min(260px, 82vw);
      box-shadow: var(--menu-shadow);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .datanoa-topbar-popover-item,
    .datanoa-sidebar-row,
    .datanoa-sidebar-item,
    .datanoa-sidebar-expand-btn,
    .datanoa-sidebar-expand-btn svg {
      transition: none !important;
    }
  }

  /* Main Center View */
  .datanoa-main-view {
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    background: var(--bg);
  }

  .datanoa-sql-toolbar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px;
    padding: 4px 8px;
    border-bottom: 1px solid var(--border);
    background: var(--surface);
    flex-shrink: 0;
  }

  .datanoa-sql-toolbar .datanoa-btn {
    height: 26px;
    padding: 0 8px;
    font-size: 12px;
  }

  .datanoa-toolbar-sep {
    width: 1px;
    height: 16px;
    background: var(--border-strong);
    margin: 0 2px;
    flex-shrink: 0;
  }

  .datanoa-tx-group {
    display: inline-flex;
    align-items: center;
    gap: 0;
    flex-wrap: nowrap;
    flex-shrink: 0;
  }

  .datanoa-tx-toggle-btn {
    gap: 6px;
  }

  .datanoa-tx-dot {
    width: 6px;
    height: 6px;
    border-radius: 999px;
    background: var(--muted-dim);
    flex-shrink: 0;
    transition: background 150ms ease;
  }

  .datanoa-tx-toggle-btn.is-manual .datanoa-tx-dot,
  .datanoa-tx-toggle-btn.is-open .datanoa-tx-dot {
    background: var(--warn);
  }

  .datanoa-tx-toggle-btn.is-manual,
  .datanoa-tx-toggle-btn.is-open {
    border-color: color-mix(in srgb, var(--warn) 44%, var(--border-strong));
    background: color-mix(in srgb, var(--warn) 10%, var(--btn-bg));
    color: var(--text);
  }

  .datanoa-tx-toggle-chev {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 12px;
    height: 12px;
    color: var(--muted);
    flex-shrink: 0;
    transition: transform 180ms cubic-bezier(0.22, 1, 0.36, 1), color 150ms ease;
  }

  .datanoa-tx-group.is-expanded .datanoa-tx-toggle-chev {
    color: var(--text);
    transform: rotate(180deg);
  }

  .datanoa-tx-tray {
    display: grid;
    grid-template-columns: 0fr;
    opacity: 0;
    transform: translateX(-4px);
    overflow: hidden;
    pointer-events: none;
    transition:
      opacity 150ms cubic-bezier(0.22, 1, 0.36, 1),
      transform 160ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  .datanoa-tx-group.is-expanded .datanoa-tx-tray {
    grid-template-columns: 1fr;
    opacity: 1;
    transform: translateX(0);
    pointer-events: auto;
  }

  .datanoa-tx-tray-inner {
    min-width: 0;
    display: inline-flex;
    align-items: center;
    padding-left: 4px;
    gap: 4px;
    overflow: hidden;
    white-space: nowrap;
  }

  .datanoa-tx-group .datanoa-btn {
    height: 26px;
    padding: 0 8px;
    font-size: 12px;
    font-weight: 500;
  }

  .datanoa-tx-autocommit-btn.active {
    background: color-mix(in srgb, var(--warn) 16%, var(--surface));
    border-color: color-mix(in srgb, var(--warn) 48%, var(--border-strong));
    color: var(--warn);
    font-weight: 600;
  }

  .datanoa-tx-autocommit-btn.active:hover:not(:disabled) {
    background: color-mix(in srgb, var(--warn) 22%, var(--surface));
    border-color: var(--warn);
    color: var(--warn);
  }

  .datanoa-tx-badge {
    display: inline-flex;
    align-items: center;
    height: 20px;
    padding: 0 8px;
    border-radius: 999px;
    background: var(--warn-tint);
    border: 1px solid var(--warn-border);
    color: var(--warn);
    font-size: 10.5px;
    font-weight: 600;
    letter-spacing: 0;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .datanoa-tx-rollback-btn:not(:disabled) {
    color: var(--danger);
    border-color: var(--danger-border);
  }

  .datanoa-tx-rollback-btn:not(:disabled):hover {
    background: var(--danger-tint);
    border-color: var(--danger-border-strong);
    color: var(--danger);
  }

  .datanoa-sql-area {
    flex: 0 0 34%;
    min-height: 80px;
    width: 100%;
    min-width: 0;
    overflow: hidden;
    position: relative;
    background: var(--bg);
    contain: style;
  }

  .datanoa-split-resizer {
    height: 6px;
    flex-shrink: 0;
    cursor: row-resize;
    background: var(--surface);
    border-top: 1px solid var(--border);
    border-bottom: 1px solid var(--border);
    position: relative;
    z-index: 4;
    touch-action: none;
    transition: background-color 140ms ease, border-color 140ms ease;
    user-select: none;
  }

  .datanoa-split-resizer::before {
    content: '';
    position: absolute;
    left: 0;
    right: 0;
    top: -4px;
    bottom: -4px;
  }

  .datanoa-split-resizer::after {
    content: '';
    position: absolute;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    width: 36px;
    height: 2px;
    border-radius: 2px;
    background: var(--border-strong);
    transition: background-color 140ms ease, transform 140ms ease;
  }

  .datanoa-split-resizer:hover,
  .datanoa-split-resizer:focus-visible,
  .datanoa-split-resizer.resizing {
    background: color-mix(in srgb, var(--accent-ring) 14%, var(--surface));
    border-color: color-mix(in srgb, var(--accent-ring) 45%, var(--border));
  }

  .datanoa-split-resizer:hover::after,
  .datanoa-split-resizer:focus-visible::after,
  .datanoa-split-resizer.resizing::after {
    background: var(--accent-ring);
    transform: translate(-50%, -50%) scaleX(1.35);
  }

  .datanoa-split-resizer.resizing,
  .datanoa-split-resizer.resizing::after {
    transition: none;
  }

  .datanoa-split-resizer:focus-visible {
    outline: 1px solid var(--accent-ring);
    outline-offset: -1px;
  }

  .datanoa-main-view.datanoa-split-resizing .datanoa-sql-area,
  .datanoa-main-view.datanoa-split-resizing .datanoa-sql-toolbar,
  .datanoa-main-view.datanoa-split-resizing .datanoa-console-tabs,
  .datanoa-main-view.datanoa-split-resizing .datanoa-result-sets-bar,
  .datanoa-main-view.datanoa-split-resizing .datanoa-grid-area,
  .datanoa-main-view.datanoa-split-resizing .datanoa-grid-subbar,
  .datanoa-main-view.datanoa-split-resizing .datanoa-grid-toolbar,
  .datanoa-main-view.datanoa-split-resizing .datanoa-query-banner,
  .datanoa-main-view.datanoa-split-resizing .datanoa-dml-preview,
  .datanoa-main-view.datanoa-split-resizing .datanoa-value-inspector,
  .datanoa-main-view.datanoa-split-resizing .datanoa-ai-explain-panel,
  .datanoa-main-view.datanoa-split-resizing .datanoa-ai-fix-panel,
  .datanoa-main-view.datanoa-split-resizing .datanoa-inspector-area {
    pointer-events: none;
  }

  .datanoa-main-view.datanoa-split-resizing .datanoa-split-resizer,
  .datanoa-main-view.datanoa-split-resizing .datanoa-value-inspector-resizer,
  .datanoa-main-view.datanoa-split-resizing .datanoa-ai-resizer {
    pointer-events: auto;
  }

  .datanoa-sql-area .cm-editor {
    height: 100%;
    width: 100%;
    max-width: 100%;
    font-family: var(--mono-font);
    font-size: 12.5px;
  }

  .datanoa-sql-area .cm-scroller {
    overflow: auto !important;
  }

  /* CodeMirror Find & Replace + Folding (Phase 5A) */
  .datanoa-sql-area .cm-panels {
    background: var(--surface);
    color: var(--text);
    border-bottom: 1px solid var(--border);
    font-family: var(--ui-font);
    font-size: 12px;
  }

  .datanoa-sql-area .cm-panels.cm-panels-top {
    border-bottom: 1px solid var(--border);
  }

  .datanoa-sql-area .cm-search {
    position: relative;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0;
    row-gap: 6px;
    padding: 6px 10px;
    line-height: 1;
  }

  .datanoa-sql-area .cm-search br {
    display: none;
  }

  .datanoa-sql-area .cm-search input,
  .datanoa-sql-area .cm-search button,
  .datanoa-sql-area .cm-search label {
    margin: 0;
  }

  .datanoa-sql-area .cm-search .cm-textfield {
    height: 24px;
    min-width: 156px;
    box-sizing: border-box;
    background: var(--input-bg);
    color: var(--text);
    border: 1px solid var(--input-border);
    border-radius: 4px;
    padding: 0 8px;
    margin-right: 6px;
    font-family: var(--mono-font);
    font-size: 12px;
    line-height: 1;
    transition: border-color 140ms ease, box-shadow 140ms ease;
  }

  .datanoa-sql-area .cm-search .cm-textfield:focus-visible {
    position: relative;
    z-index: 1;
    border-color: var(--accent-ring);
    outline: none;
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--accent-ring) 35%, transparent);
  }

  .datanoa-sql-area .cm-search input[type='checkbox'] {
    appearance: none;
    -webkit-appearance: none;
    width: 12px;
    height: 12px;
    margin: 0;
    border-radius: 3px;
    border: 1px solid var(--border-strong);
    background: var(--input-bg);
    display: inline-grid;
    place-items: center;
    cursor: pointer;
    flex-shrink: 0;
    transition: background 120ms ease, border-color 120ms ease;
  }

  .datanoa-sql-area .cm-search input[type='checkbox']:checked {
    background: var(--accent-ring);
    border-color: var(--accent-ring);
  }

  .datanoa-sql-area .cm-search input[type='checkbox']:checked::after {
    content: '';
    width: 6px;
    height: 3.5px;
    border-left: 1.6px solid var(--primary-fg);
    border-bottom: 1.6px solid var(--primary-fg);
    transform: rotate(-45deg) translate(0.5px, -0.5px);
  }

  .datanoa-sql-area .cm-search .cm-button {
    height: 24px;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    background: var(--btn-bg);
    background-image: none;
    color: var(--text);
    border: 1px solid var(--btn-border);
    border-radius: 0;
    padding: 0 8px;
    font-family: var(--ui-font);
    font-size: 11.5px;
    font-weight: 500;
    line-height: 1;
    cursor: pointer;
    transition: background 140ms ease, border-color 140ms ease;
  }

  .datanoa-sql-area .cm-search .cm-button:hover,
  .datanoa-sql-area .cm-search .cm-button:focus-visible {
    position: relative;
    z-index: 1;
    background: var(--btn-hover-bg);
    border-color: var(--btn-hover-border);
  }

  .datanoa-sql-area .cm-search [name='next'] {
    border-radius: 4px 0 0 4px;
  }

  .datanoa-sql-area .cm-search [name='prev'] {
    margin-left: -1px;
    border-radius: 0;
  }

  .datanoa-sql-area .cm-search [name='select'] {
    margin-left: -1px;
    margin-right: 8px;
    border-radius: 0 4px 4px 0;
  }

  .datanoa-sql-area .cm-search button[name='replace'] {
    border-radius: 4px 0 0 4px;
  }

  .datanoa-sql-area .cm-search button[name='replaceAll'] {
    margin-left: -1px;
    margin-right: 8px;
    border-radius: 0 4px 4px 0;
  }

  .datanoa-sql-area .cm-search label {
    height: 24px;
    padding: 0 8px;
    border: 1px solid var(--btn-border);
    background: var(--btn-bg);
    color: var(--muted);
    font-size: 11.5px;
    font-weight: 500;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    line-height: 1;
    cursor: pointer;
    user-select: none;
    transition: background 140ms ease, border-color 140ms ease, color 140ms ease;
  }

  .datanoa-sql-area .cm-search label:first-of-type {
    border-radius: 4px 0 0 4px;
  }

  .datanoa-sql-area .cm-search label + label {
    margin-left: -1px;
    border-radius: 0;
  }

  .datanoa-sql-area .cm-search label:last-of-type {
    border-radius: 0 4px 4px 0;
    margin-right: 8px;
  }

  .datanoa-sql-area .cm-search label:hover {
    position: relative;
    z-index: 1;
    background: var(--btn-hover-bg);
    border-color: var(--btn-hover-border);
    color: var(--text);
  }

  .datanoa-sql-area .cm-search label:has(input:checked) {
    position: relative;
    z-index: 1;
    background: color-mix(in srgb, var(--accent-ring) 14%, var(--btn-bg));
    border-color: color-mix(in srgb, var(--accent-ring) 48%, var(--btn-border));
    color: var(--text);
  }

  .datanoa-sql-area .cm-search [name='close'],
  .datanoa-sql-area .cm-panel.cm-search [name='close'] {
    position: static;
    margin-left: auto;
    width: 24px;
    height: 24px;
    padding: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 4px;
    border: 1px solid transparent;
    background: transparent;
    color: var(--muted);
    font-size: 15px;
    line-height: 1;
    cursor: pointer;
    flex-shrink: 0;
  }

  .datanoa-sql-area .cm-search [name='close']:hover,
  .datanoa-sql-area .cm-panel.cm-search [name='close']:hover {
    color: var(--text);
    background: var(--hover);
    border-color: var(--border);
  }

  .datanoa-sql-area .cm-foldGutter .cm-gutterElement {
    color: var(--muted-dim);
    cursor: pointer;
    padding: 0 2px;
  }

  .datanoa-sql-area .cm-foldGutter .cm-gutterElement:hover {
    color: var(--text);
  }

  .datanoa-sql-area .cm-foldPlaceholder {
    background: var(--hover);
    border: 1px solid var(--border-strong);
    border-radius: 4px;
    color: var(--muted);
    padding: 0 6px;
    margin: 0 2px;
  }

  .datanoa-sql-area .cm-selectionMatch {
    background: var(--cm-sel-match-bg);
  }

  .datanoa-sql-area .cm-searchMatch {
    background: var(--cm-search-match-bg);
    outline: 1px solid var(--cm-search-match-outline);
  }

  .datanoa-sql-area .cm-searchMatch-selected {
    background: var(--cm-search-selected-bg);
    outline: 1px solid var(--accent-ring);
  }

  .datanoa-sql-area .cm-matchingBracket,
  .datanoa-sql-area .cm-nonmatchingBracket {
    background: var(--cm-bracket-match-bg);
    outline: 1px solid var(--sel-edge);
  }

  .datanoa-sql-area .cm-nonmatchingBracket,
  .datanoa-sql-area .cm-editor.cm-focused .cm-nonmatchingBracket {
    background: var(--cm-bracket-mismatch-bg);
    outline: 1px solid var(--cm-bracket-mismatch-outline);
  }

  .datanoa-sql-area .cm-editor.cm-focused .cm-matchingBracket {
    background: var(--cm-bracket-match-focus-bg);
    outline: 1px solid var(--sel-edge);
  }

  .datanoa-sql-area .cm-indent-guide-stop {
    box-shadow: inset 1px 0 0 color-mix(in srgb, var(--muted-dim) 32%, transparent);
  }

  html.light .datanoa-sql-area .cm-indent-guide-stop,
  body.light .datanoa-sql-area .cm-indent-guide-stop {
    box-shadow: inset 1px 0 0 color-mix(in srgb, var(--muted-dim) 26%, transparent);
  }

  /* Query History Drawer */
  .datanoa-history-drawer {
    max-height: 175px;
    overflow: hidden;
    border-bottom: 1px solid var(--border);
    background: var(--surface);
    display: flex;
    flex-direction: column;
    flex-shrink: 0;
    container-type: inline-size;
  }

  .datanoa-history-list {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
  }

  .datanoa-drawer-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-width: 0;
    padding: 5px 12px;
    border-bottom: 1px solid var(--border);
    background: var(--card);
    font-size: 12px;
    font-weight: 600;
    color: var(--text);
    position: sticky;
    top: 0;
    z-index: 2;
    flex-shrink: 0;
  }

  .datanoa-drawer-head > span {
    flex: 0 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .datanoa-drawer-head .datanoa-btn-group {
    flex: 0 1 auto;
    flex-wrap: nowrap;
    min-width: 0;
  }

  .datanoa-drawer-head .datanoa-btn {
    flex-shrink: 0;
  }

  @container (max-width: 340px) {
    .datanoa-history-meta {
      display: none;
    }
  }

  @container (max-width: 240px) {
    .datanoa-drawer-head {
      padding: 5px 8px;
      gap: 4px;
    }

    .datanoa-drawer-head > span {
      display: none;
    }

    .datanoa-drawer-head .datanoa-btn-group {
      flex: 1 1 auto;
    }
  }

  .datanoa-history-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    width: 100%;
    min-width: 0;
    padding: 5px 12px;
    border: 0;
    border-bottom: 1px solid var(--border);
    background: transparent;
    color: var(--text);
    text-align: left;
    cursor: pointer;
    font-size: 12px;
  }

  .datanoa-history-row:hover {
    background: var(--hover);
  }

  .datanoa-history-sql {
    font-family: var(--mono-font);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    flex: 1 1 0;
    min-width: 0;
  }

  .datanoa-history-meta {
    color: var(--muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    flex: 0 1 auto;
    min-width: 0;
    max-width: 42%;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .datanoa-history-actions {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
    flex-wrap: nowrap;
  }


  /* Status Bar */
  .datanoa-status-bar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    height: 28px;
    padding: 0 12px;
    font-size: 11.5px;
    color: var(--muted);
    background: var(--surface);
    border-top: 1px solid var(--border);
    flex-shrink: 0;
    user-select: none;
    font-variant-numeric: tabular-nums;
  }

  .datanoa-status-state {
    flex: 0 1 auto;
    min-width: 0;
    max-width: 45%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    cursor: default;
    transition: color 120ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  .datanoa-status-state:hover {
    color: var(--text);
  }

  .datanoa-vim-mode-pill {
    display: inline-flex;
    align-items: center;
    height: 18px;
    padding: 0 6px;
    border-radius: 4px;
    border: 1px solid var(--border);
    background: var(--raised);
    color: var(--muted);
    font-family: var(--mono-font);
    font-size: 11px;
    font-weight: 500;
    line-height: 1;
    letter-spacing: 0.02em;
    flex-shrink: 0;
  }

  .datanoa-vim-mode-pill[data-vim-mode='insert'] {
    border-color: color-mix(in srgb, var(--ok) 48%, var(--border));
    background: color-mix(in srgb, var(--ok) 14%, var(--surface));
    color: var(--ok);
  }

  .datanoa-vim-mode-pill[data-vim-mode='visual'],
  .datanoa-vim-mode-pill[data-vim-mode='visual-line'],
  .datanoa-vim-mode-pill[data-vim-mode='visual-block'] {
    border-color: color-mix(in srgb, var(--warn) 48%, var(--border));
    background: color-mix(in srgb, var(--warn) 14%, var(--surface));
    color: var(--warn);
  }

  .datanoa-vim-mode-pill[data-vim-mode='replace'] {
    border-color: color-mix(in srgb, var(--danger) 48%, var(--border));
    background: color-mix(in srgb, var(--danger) 14%, var(--surface));
    color: var(--danger);
  }

  html.light .datanoa-vim-mode-pill,
  body.light .datanoa-vim-mode-pill {
    background: var(--surface);
    color: var(--text);
  }

  html.light .datanoa-vim-mode-pill[data-vim-mode='insert'],
  body.light .datanoa-vim-mode-pill[data-vim-mode='insert'] {
    border-color: color-mix(in srgb, var(--ok) 45%, var(--border));
    background: color-mix(in srgb, var(--ok) 12%, var(--surface));
    color: color-mix(in srgb, var(--ok) 75%, var(--text));
  }

  html.light .datanoa-vim-mode-pill[data-vim-mode='visual'],
  body.light .datanoa-vim-mode-pill[data-vim-mode='visual'],
  html.light .datanoa-vim-mode-pill[data-vim-mode='visual-line'],
  body.light .datanoa-vim-mode-pill[data-vim-mode='visual-line'],
  html.light .datanoa-vim-mode-pill[data-vim-mode='visual-block'],
  body.light .datanoa-vim-mode-pill[data-vim-mode='visual-block'] {
    border-color: color-mix(in srgb, var(--warn) 45%, var(--border));
    background: color-mix(in srgb, var(--warn) 12%, var(--surface));
    color: color-mix(in srgb, var(--warn) 75%, var(--text));
  }

  html.light .datanoa-vim-mode-pill[data-vim-mode='replace'],
  body.light .datanoa-vim-mode-pill[data-vim-mode='replace'] {
    border-color: color-mix(in srgb, var(--danger) 45%, var(--border));
    background: color-mix(in srgb, var(--danger) 12%, var(--surface));
    color: color-mix(in srgb, var(--danger) 80%, var(--text));
  }

  .datanoa-status-metrics {
    margin-left: auto;
    flex: 0 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    cursor: default;
    transition: color 120ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  .datanoa-status-metrics:hover {
    color: var(--text);
  }

  .datanoa-status-actions {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }

  .datanoa-status-actions .datanoa-btn,
  .datanoa-status-actions .datanoa-btn-sm,
  .datanoa-status-actions .datanoa-feedback-btn {
    height: 20px;
    padding: 0 7px;
    font-size: 11px;
    line-height: 1;
    border-radius: 4px;
    background: transparent;
    border-color: var(--border);
    color: var(--muted);
  }

  .datanoa-status-actions .datanoa-btn:hover:not(:disabled),
  .datanoa-status-actions .datanoa-btn-sm:hover:not(:disabled),
  .datanoa-status-actions .datanoa-feedback-btn:hover:not(:disabled) {
    background: var(--btn-hover-bg);
    border-color: var(--btn-hover-border);
    color: var(--text);
  }

  .datanoa-status-actions .datanoa-status-ai-btn,
  .datanoa-status-actions .datanoa-mcp-btn {
    height: 20px;
    min-height: 20px;
    padding: 0 6px;
    gap: 5px;
    border-radius: 4px;
    font-size: 11px;
    font-weight: 500;
    line-height: 1;
    background: color-mix(in srgb, var(--text) 3%, transparent);
    border: 1px solid var(--border);
    color: color-mix(in srgb, var(--text) 82%, var(--muted));
  }

  .datanoa-status-actions .datanoa-status-ai-btn:hover:not(:disabled),
  .datanoa-status-actions .datanoa-mcp-btn:hover:not(:disabled) {
    background: var(--btn-hover-bg);
    border-color: var(--btn-hover-border);
    color: var(--text);
  }

  .datanoa-status-actions .datanoa-status-ai-btn.tone-neutral,
  .datanoa-status-actions .datanoa-mcp-btn.tone-neutral {
    background: transparent;
    color: var(--muted);
  }

  .datanoa-status-actions .datanoa-status-ai-btn .datanoa-ai-robot {
    width: 12px;
    height: 12px;
    color: var(--muted);
    opacity: 0.82;
    transition: color 150ms cubic-bezier(0.22, 1, 0.36, 1), opacity 150ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  .datanoa-status-actions .datanoa-status-ai-btn:hover:not(:disabled) .datanoa-ai-robot {
    color: var(--text);
    opacity: 1;
  }

  .datanoa-status-actions .datanoa-status-ai-btn .datanoa-ai-role-item {
    gap: 4px;
    letter-spacing: 0.01em;
  }

  .datanoa-status-actions .datanoa-status-ai-btn .datanoa-ai-role-item[data-state='off'] {
    color: var(--muted);
    opacity: 0.72;
  }

  .datanoa-status-actions .datanoa-status-ai-btn .datanoa-ai-role-full {
    display: none;
  }

  .datanoa-status-actions .datanoa-status-ai-btn .datanoa-ai-role-short {
    display: inline;
  }

  .datanoa-status-actions .datanoa-status-ai-btn .datanoa-ai-dot {
    width: 6px;
    height: 6px;
  }

  html.light .datanoa-status-actions .datanoa-status-ai-btn,
  body.light .datanoa-status-actions .datanoa-status-ai-btn,
  html.light .datanoa-status-actions .datanoa-mcp-btn,
  body.light .datanoa-status-actions .datanoa-mcp-btn {
    background: var(--bg);
    border-color: var(--border);
  }

  .datanoa-mcp-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    flex-shrink: 0;
    background: var(--muted);
  }

  .datanoa-mcp-dot.tone-neutral {
    background: var(--muted);
  }

  .datanoa-mcp-dot.tone-ok {
    background: var(--ok);
  }

  .datanoa-mcp-dot.tone-danger {
    background: var(--danger);
  }

  .datanoa-status-actions .datanoa-lang-btn {
    height: 20px;
    padding: 0 7px;
    gap: 4px;
    border-radius: 4px;
    background: transparent;
    border-color: var(--border);
    color: var(--muted);
    font-family: var(--mono-font);
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.03em;
  }

  .datanoa-status-actions .datanoa-lang-btn:hover:not(:disabled),
  .datanoa-status-actions .datanoa-lang-btn[aria-expanded='true'] {
    background: var(--btn-hover-bg);
    border-color: var(--btn-hover-border);
    color: var(--text);
  }

  .datanoa-status-actions .datanoa-logs-btn {
    height: 20px;
    padding: 0 7px;
    gap: 5px;
    border-radius: 4px;
    background: transparent;
    border-color: var(--border);
    color: var(--muted);
  }

  .datanoa-status-actions .datanoa-logs-btn:hover:not(:disabled) {
    background: var(--btn-hover-bg);
    border-color: var(--btn-hover-border);
    color: var(--text);
  }

  .datanoa-logs-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    flex-shrink: 0;
    background: var(--muted);
  }
  .datanoa-logs-dot[hidden] {
    display: none !important;
  }
  .datanoa-logs-dot.tone-warn {
    background: var(--warn);
  }
  .datanoa-logs-dot.tone-error {
    background: var(--danger);
  }

  .datanoa-shortcut-hint {
    color: var(--muted);
    font-size: 11.5px;
    line-height: 1.2;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-align: right;
    margin-left: auto;
    flex: 0 1 auto;
    min-width: 0;
  }

  .datanoa-status-left, .datanoa-status-right {
    display: flex;
    align-items: center;
    gap: 12px;
  }


  /* Multi-Tab SQL Console & Multi Result-Set Switcher */
  .datanoa-console-tabs {
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 3px 6px;
    background: var(--surface);
    border-bottom: 1px solid var(--border);
    overflow-x: auto;
    flex-shrink: 0;
    scrollbar-width: thin;
    user-select: none;
  }

  .datanoa-console-tab {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 24px;
    max-width: 220px;
    padding: 0 6px 0 9px;
    border: 1px solid transparent;
    border-radius: 4px 4px 0 0;
    background: transparent;
    color: var(--muted);
    font-size: 11.5px;
    white-space: nowrap;
    cursor: pointer;
    flex-shrink: 0;
  }

  .datanoa-console-tab:hover {
    background: var(--hover);
    color: var(--text);
  }

  .datanoa-console-tab.active {
    background: var(--raised);
    color: var(--text);
    border-color: var(--border);
    border-bottom-color: var(--raised);
    font-weight: 600;
  }

  .datanoa-console-tab-title {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 160px;
  }

  .datanoa-console-tab-close {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 16px;
    height: 16px;
    padding: 0;
    border: none;
    border-radius: 3px;
    background: transparent;
    color: var(--muted);
    font-size: 13px;
    line-height: 1;
    opacity: 0.6;
    cursor: pointer;
  }

  .datanoa-console-tab-close:hover {
    background: var(--btn-hover-bg);
    color: var(--danger);
    opacity: 1;
  }

  .datanoa-console-tab-add {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 24px;
    padding: 0;
    margin-left: 2px;
    border: 1px solid transparent;
    border-radius: 4px;
    background: var(--surface);
    color: var(--muted);
    font-size: 15px;
    line-height: 1;
    cursor: pointer;
    flex-shrink: 0;
    position: sticky;
    right: 0;
    z-index: 1;
  }

  .datanoa-console-tab-add:hover {
    background: var(--btn-hover-bg);
    border-color: var(--btn-hover-border);
    color: var(--text);
  }

  .datanoa-console-tab-rename {
    height: 20px;
    width: 130px;
    padding: 0 4px;
    border: 1px solid var(--accent-ring);
    border-radius: 3px;
    background: var(--input-bg);
    color: var(--text);
    font-size: 11.5px;
    outline: none;
  }

  .datanoa-result-sets-bar {
    display: none;
    align-items: center;
    gap: 6px;
    padding: 4px 8px;
    background: var(--surface);
    border-bottom: 1px solid var(--border);
    overflow-x: auto;
    flex-shrink: 0;
    scrollbar-width: thin;
  }

  .datanoa-result-set-btn {
    display: inline-flex;
    align-items: center;
    height: 22px;
    padding: 0 9px;
    border: 1px solid var(--btn-border);
    border-radius: 4px;
    background: var(--btn-bg);
    color: var(--muted);
    font-size: 11.5px;
    white-space: nowrap;
    cursor: pointer;
    flex-shrink: 0;
  }

  .datanoa-result-set-btn:hover {
    background: var(--btn-hover-bg);
    border-color: var(--btn-hover-border);
    color: var(--text);
  }

  .datanoa-result-set-btn.active {
    background: color-mix(in srgb, var(--accent-ring) 15%, var(--bg));
    border-color: color-mix(in srgb, var(--accent-ring) 65%, var(--border-strong));
    color: var(--text);
    font-weight: 600;
  }

  .datanoa-result-set-btn.is-error {
    color: var(--danger);
    border-color: color-mix(in srgb, var(--danger) 42%, var(--border));
  }

  .datanoa-result-set-btn.is-error.active {
    background: color-mix(in srgb, var(--danger) 12%, var(--bg));
    border-color: var(--danger);
    color: var(--danger);
  }

  html.light .datanoa-console-tab.active,
  body.light .datanoa-console-tab.active {
    background: var(--bg);
    box-shadow: inset 0 -2px 0 var(--accent-ring);
  }

  html.light .datanoa-result-set-btn.active,
  body.light .datanoa-result-set-btn.active {
    background: color-mix(in srgb, var(--accent-ring) 12%, var(--bg));
  }

  /* Responsive Toolbar Adjustments under 720px */
  @media (max-width: 720px) {
    .datanoa-tabs {
      margin-left: 0;
    }
  }

  /* AI Inline Ghost & Config / EXPLAIN Analysis UI */
  .cm-ai-ghost {
    color: var(--muted-dim);
    opacity: 0.58;
    white-space: pre;
    pointer-events: none;
    user-select: none;
    font-style: normal;
  }

  .cm-ai-replace-strike {
    text-decoration: line-through;
    text-decoration-color: rgba(248, 113, 113, 0.78);
    text-decoration-thickness: 1.4px;
    opacity: 0.58;
  }

  html.light .cm-ai-replace-strike,
  body.light .cm-ai-replace-strike {
    text-decoration-color: rgba(220, 38, 38, 0.78);
  }

  .cm-ai-diff-insert {
    color: rgba(74, 222, 128, 0.92);
    background: rgba(34, 197, 94, 0.14);
    border-radius: 3px;
    padding: 0 2px;
    margin-left: 2px;
    white-space: pre;
    pointer-events: none;
    user-select: none;
  }

  html.light .cm-ai-diff-insert,
  body.light .cm-ai-diff-insert {
    color: #15803d;
    background: rgba(22, 163, 74, 0.12);
  }

  .cm-sql-diag-error {
    text-decoration-line: underline;
    text-decoration-style: wavy;
    text-decoration-color: rgba(248, 113, 113, 0.72);
    text-underline-offset: 3px;
    text-decoration-thickness: 1.25px;
  }

  html.light .cm-sql-diag-error,
  body.light .cm-sql-diag-error {
    text-decoration-color: rgba(220, 38, 38, 0.75);
  }

  .cm-sql-diag-warn {
    text-decoration-line: underline;
    text-decoration-style: wavy;
    text-decoration-color: rgba(251, 191, 36, 0.72);
    text-underline-offset: 3px;
    text-decoration-thickness: 1.25px;
  }

  html.light .cm-sql-diag-warn,
  body.light .cm-sql-diag-warn {
    text-decoration-color: rgba(217, 119, 6, 0.75);
  }

  .cm-sql-diag-tooltip {
    font-size: 11.5px;
    padding: 5px 8px;
    max-width: 340px;
    line-height: 1.4;
    white-space: pre-wrap;
    color: var(--text);
  }

  .datanoa-ai-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    height: 28px;
    padding: 0 12px;
    border-radius: 6px;
    border: 1px solid var(--btn-border);
    background: var(--btn-bg);
    color: var(--text);
    font-family: inherit;
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
    white-space: nowrap;
    transition: color 150ms cubic-bezier(0.22, 1, 0.36, 1), background-color 150ms cubic-bezier(0.22, 1, 0.36, 1), border-color 150ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  .datanoa-ai-btn:hover:not(:disabled) {
    background: var(--btn-hover-bg);
    border-color: var(--btn-hover-border);
    color: var(--text);
  }

  .datanoa-ai-btn:disabled,
  .datanoa-ai-btn.btn-primary:disabled,
  .datanoa-ai-btn.btn-ghost:disabled {
    opacity: 1;
    background: var(--btn-disabled-bg);
    border-color: var(--btn-disabled-border);
    color: var(--btn-disabled-fg);
    cursor: not-allowed;
  }

  .datanoa-ai-btn.btn-primary {
    background: var(--primary);
    color: var(--primary-fg);
    border-color: var(--primary);
    font-weight: 600;
  }

  .datanoa-ai-btn.btn-primary:hover:not(:disabled) {
    background: var(--primary-hover, color-mix(in srgb, var(--primary) 88%, var(--bg)));
    color: var(--primary-fg);
    border-color: var(--primary);
    opacity: 1;
  }

  .datanoa-ai-btn.btn-ghost {
    background: var(--btn-ghost-bg, transparent);
    color: var(--btn-ghost-fg, var(--muted));
    border-color: var(--btn-ghost-border, var(--border));
  }

  .datanoa-ai-btn.btn-ghost:hover:not(:disabled) {
    background: var(--btn-hover-bg);
    color: var(--text);
    border-color: var(--btn-hover-border);
  }

  .datanoa-ai-toolbar-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 24px;
    padding: 0 8px;
    border-radius: 6px;
    border: 1px solid var(--border);
    background: var(--surface);
    color: var(--text);
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    transition: color 150ms cubic-bezier(0.22, 1, 0.36, 1), background-color 150ms cubic-bezier(0.22, 1, 0.36, 1), border-color 150ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  .datanoa-ai-toolbar-btn:hover:not(:disabled) {
    background: var(--btn-hover-bg);
    border-color: var(--btn-hover-border);
    color: var(--text);
  }

  .datanoa-ai-toolbar-btn.tone-neutral {
    color: var(--muted);
  }

  .datanoa-ai-toolbar-btn .datanoa-ai-label {
    color: inherit;
    font-size: inherit;
    font-weight: inherit;
    line-height: 1;
  }

  .datanoa-ai-role-item {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    line-height: 1;
    white-space: nowrap;
  }

  .datanoa-ai-role-item[data-state='off'] {
    color: var(--muted);
  }

  .datanoa-ai-role-text {
    display: inline-flex;
    align-items: center;
    line-height: 1;
  }

  .datanoa-ai-role-full {
    display: inline;
  }

  .datanoa-ai-role-short {
    display: none;
  }

  @media (max-width: 720px) {
    .datanoa-ai-role-full {
      display: none;
    }
    .datanoa-ai-role-short {
      display: inline;
    }
  }

  .datanoa-ai-role-sep {
    display: inline-block;
    width: 1px;
    height: 10px;
    background: var(--border-strong, var(--border));
    opacity: 0.75;
    margin: 0 1px;
    flex-shrink: 0;
    font-size: 0;
    line-height: 0;
    overflow: hidden;
  }

  .datanoa-ai-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    flex-shrink: 0;
    display: inline-block;
    box-sizing: border-box;
  }

  .datanoa-ai-dot.tone-success { background: var(--ok); }
  .datanoa-ai-dot.tone-warn { background: var(--warn); }
  .datanoa-ai-dot.tone-danger { background: var(--danger); }
  .datanoa-ai-dot.tone-neutral {
    background: transparent;
    border: 1.5px solid var(--muted);
  }

  @keyframes datanoa-ai-dot-busy {
    0%, 100% { opacity: 1; }
    50% { opacity: 0.35; }
  }

  .datanoa-ai-toolbar-btn.is-ai-busy {
    border-color: var(--border-strong);
  }

  .datanoa-ai-toolbar-btn.is-ai-busy .datanoa-ai-dot {
    animation: datanoa-ai-dot-busy 1.2s cubic-bezier(0.22, 1, 0.36, 1) infinite;
  }

  .datanoa-ai-toolbar-btn .datanoa-ai-robot {
    width: 13px;
    height: 13px;
    color: currentColor;
    opacity: 0.86;
  }

  .datanoa-ai-toolbar-btn.tone-neutral .datanoa-ai-robot {
    opacity: 0.72;
  }

  .datanoa-ai-toolbar-btn:not(.is-ai-busy) .datanoa-ai-robot-antenna,
  .datanoa-ai-toolbar-btn:not(.is-ai-busy) .datanoa-ai-robot-eye {
    animation: none;
    opacity: 1;
  }

  .datanoa-ai-toolbar-btn.is-ai-busy .datanoa-ai-robot {
    color: var(--info);
    opacity: 1;
  }

  .datanoa-ai-explain-panel {
    border-top: 1px solid var(--border);
    background: var(--surface);
    padding: 0;
    max-height: 52%;
    min-height: 0;
    overflow: hidden;
    flex: 0 1 auto;
    display: flex;
    flex-direction: column;
    gap: 0;
  }

  .datanoa-ai-explain-panel[hidden] {
    display: none;
  }

  .datanoa-ai-explain-panel[data-phase='ready'],
  .datanoa-ai-explain-panel[data-phase='error'] {
    min-height: min(132px, 28vh);
  }

  .datanoa-ai-explain-panel[data-phase='idle'],
  .datanoa-ai-explain-panel[data-phase='loading'],
  .datanoa-ai-explain-panel[data-collapsed='true'] {
    flex-shrink: 0;
    min-height: 0;
  }

  .datanoa-ai-explain-panel[data-explain-view='visual']:not([data-collapsed='true']),
  .datanoa-ai-explain-panel[data-explain-view='raw']:not([data-collapsed='true']),
  .datanoa-ai-explain-panel[data-phase='idle']:not([data-collapsed='true']):has(> .datanoa-ai-panel-scroll) {
    flex-shrink: 1;
    min-height: 0;
  }

  .datanoa-ai-fix-panel {
    margin: 0 12px 8px 12px;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius);
    background: var(--surface);
    color: var(--text);
    padding: 0;
    max-height: 44%;
    min-height: 0;
    overflow: hidden;
    flex: 0 1 auto;
    display: flex;
    flex-direction: column;
    gap: 0;
  }

  .datanoa-ai-fix-panel[hidden] {
    display: none;
  }

  .datanoa-ai-fix-panel[data-phase='ready'],
  .datanoa-ai-fix-panel[data-phase='error'] {
    min-height: min(132px, 28vh);
  }

  .datanoa-ai-fix-panel[data-phase='loading'] {
    flex-shrink: 0;
    min-height: 0;
  }

  .datanoa-ai-fix-panel:not([hidden]) ~ .datanoa-grid-area {
    flex-basis: 0;
    min-height: 0;
  }

  .datanoa-grid-area:has(~ .datanoa-ai-explain-panel:not([hidden])),
  .datanoa-grid-area.has-explain-ai-panel {
    flex-basis: 0;
    min-height: 0;
  }

  html.light .datanoa-ai-fix-panel,
  body.light .datanoa-ai-fix-panel {
    background: var(--surface);
    border-color: var(--border-strong);
    color: var(--text);
  }

  .datanoa-ai-resizer {
    position: relative;
    height: 12px;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: row-resize;
    user-select: none;
    touch-action: none;
    background: var(--surface);
    transition: background-color 140ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  .datanoa-ai-resizer.is-bottom {
    border-top: 1px solid var(--border);
  }

  .datanoa-ai-resizer-grip {
    width: 40px;
    height: 3px;
    border-radius: 999px;
    background: var(--border-strong);
    transition: background-color 140ms cubic-bezier(0.22, 1, 0.36, 1), transform 140ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  .datanoa-ai-resizer:hover,
  .datanoa-ai-resizer:focus-visible,
  .datanoa-ai-resizer.is-resizing {
    background: var(--hover);
  }

  .datanoa-ai-resizer:hover .datanoa-ai-resizer-grip,
  .datanoa-ai-resizer:focus-visible .datanoa-ai-resizer-grip,
  .datanoa-ai-resizer.is-resizing .datanoa-ai-resizer-grip {
    background: var(--accent-ring);
    transform: scaleX(1.3);
  }

  .datanoa-ai-resizer:focus-visible {
    outline: 1.5px solid var(--accent-ring);
    outline-offset: -1px;
  }

  .datanoa-ai-panel-scroll {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    padding: 12px;
    border-top: 1px solid var(--border);
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .datanoa-ai-fix-footer {
    flex-shrink: 0;
    padding: 6px 12px;
    border-top: 1px solid var(--border);
    background: var(--surface);
  }

  .datanoa-ai-fix-changes {
    color: var(--muted);
  }

  .datanoa-ai-explain-bar,
  .datanoa-ai-explain-title-group,
  .datanoa-ai-explain-controls,
  .datanoa-ai-row-actions,
  .datanoa-ai-item-top,
  .datanoa-ai-inline-row {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  .datanoa-ai-explain-bar {
    flex-shrink: 0;
    padding: 8px 12px;
    background: var(--surface);
  }

  .datanoa-ai-explain-bar,
  .datanoa-ai-item-top {
    justify-content: space-between;
  }

  .datanoa-ai-explain-title {
    font-size: 12px;
    font-weight: 500;
    color: var(--text);
  }

  .datanoa-ai-lang-pill {
    font-size: 11px;
    color: var(--muted);
  }

  .datanoa-ai-lang-select,
  .datanoa-ai-input {
    height: 28px;
    padding: 0 8px;
    border: 1px solid var(--input-border);
    border-radius: 6px;
    background: var(--input-bg);
    color: var(--text);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    transition: border-color 150ms cubic-bezier(0.22, 1, 0.36, 1), background-color 150ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  .datanoa-ai-pill {
    font-size: 11px;
    font-variant-numeric: tabular-nums;
    padding: 2px 8px;
    border-radius: 6px;
    border: 1px solid var(--border);
    color: var(--muted);
    background: var(--card);
    white-space: nowrap;
  }

  .datanoa-ai-dest-pill[data-destination='local'] {
    color: var(--ok);
    border-color: color-mix(in srgb, var(--ok) 40%, var(--border));
  }

  .datanoa-ai-dest-pill[data-destination='remote'] {
    color: var(--warn);
    border-color: color-mix(in srgb, var(--warn) 40%, var(--border));
  }

  .datanoa-ai-hint,
  .datanoa-ai-scope-note,
  .datanoa-ai-item-detail {
    margin: 0;
    font-size: 12px;
    color: var(--muted);
    line-height: 1.45;
  }
  @keyframes datanoa-ai-robot-pulse {
    0%, 100% {
      opacity: 0.4;
    }
    45% {
      opacity: 1;
    }
  }
  @keyframes datanoa-ai-char-wave {
    0%, 48%, 100% {
      color: var(--muted);
      opacity: 0.36;
    }
    10%, 34% {
      color: color-mix(in srgb, var(--text) 72%, var(--info));
      opacity: 0.88;
    }
    18%, 24% {
      color: var(--text);
      opacity: 1;
    }
  }
  @keyframes datanoa-ai-progress-sweep {
    0% {
      transform: translateX(-100%);
    }
    100% {
      transform: translateX(340%);
    }
  }
  .datanoa-ai-loading-box {
    display: flex;
    flex-direction: column;
    gap: 8px;
    width: 100%;
    padding: 4px 0;
  }
  .datanoa-ai-loading-box.is-compact {
    padding: 0;
    gap: 0;
  }
  .datanoa-ai-loading-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 20px;
  }
  .datanoa-ai-loading {
    margin: 0;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    font-size: 12px;
    font-weight: 500;
    color: var(--muted);
    line-height: 16px;
  }
  .datanoa-ai-loading.is-compact { gap: 8px; }
  .datanoa-ai-robot {
    display: block;
    width: 15px;
    height: 15px;
    color: var(--info);
    flex-shrink: 0;
  }
  .datanoa-ai-robot-antenna {
    animation: datanoa-ai-robot-pulse 1100ms cubic-bezier(0.22, 1, 0.36, 1) infinite;
  }
  .datanoa-ai-robot-eye {
    animation: datanoa-ai-robot-pulse 1100ms cubic-bezier(0.22, 1, 0.36, 1) 180ms infinite;
  }
  .datanoa-ai-robot-eye:last-of-type { animation-delay: 340ms; }
  .datanoa-ai-loading-text {
    display: inline;
  }
  .datanoa-ai-loading-char {
    display: inline;
    color: var(--muted);
    opacity: 0.36;
    will-change: color, opacity;
    animation: datanoa-ai-char-wave var(--datanoa-wave-duration, 1600ms) cubic-bezier(0.22, 1, 0.36, 1) var(--datanoa-char-delay, 0ms) infinite both;
  }
  .datanoa-ai-loading-elapsed {
    flex-shrink: 0;
    font-family: var(--mono-font);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
    color: var(--muted);
    line-height: 16px;
  }
  .datanoa-ai-progress-track {
    position: relative;
    width: 100%;
    height: 2px;
    border-radius: 999px;
    background: var(--border);
    overflow: hidden;
  }
  .datanoa-ai-progress-bar {
    display: block;
    width: 32%;
    height: 100%;
    border-radius: 999px;
    background: var(--info);
    animation: datanoa-ai-progress-sweep 1500ms cubic-bezier(0.22, 1, 0.36, 1) infinite;
  }
  .datanoa-ai-btn.is-loading {
    opacity: 0.72;
    cursor: progress;
  }
  @media (prefers-reduced-motion: reduce) {
    .datanoa-ai-robot-antenna,
    .datanoa-ai-robot-eye {
      animation: none !important;
      opacity: 1;
    }
    .datanoa-ai-progress-bar {
      animation: none !important;
      transform: none;
      width: 36%;
      opacity: 0.75;
    }
    /* datanoa-ai-char-wave uses only color/opacity shimmer with zero spatial motion; keep it visible. */
    .datanoa-ai-toolbar-btn.is-ai-busy .datanoa-ai-dot {
      animation: none !important;
      opacity: 1;
    }
  }

  .datanoa-ai-error-box {
    border: 1px solid color-mix(in srgb, var(--danger) 45%, var(--border));
    background: color-mix(in srgb, var(--danger) 8%, var(--bg));
    border-radius: 6px;
    padding: 8px 12px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .datanoa-ai-error-text {
    font-size: 12px;
    color: var(--danger);
    white-space: pre-wrap;
  }

  .datanoa-ai-explain-body {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding-bottom: 4px;
  }

  .datanoa-ai-list,
  .datanoa-ai-section {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .datanoa-ai-section-label {
    font-size: 11px;
    font-weight: 600;
    color: var(--muted);
  }

  .datanoa-ai-summary {
    margin: 0;
    width: 100%;
    font-size: 12.5px;
    color: var(--text);
    line-height: 1.55;
    white-space: pre-line;
    overflow-wrap: anywhere;
  }

  .datanoa-ai-item {
    border: 1px solid var(--border);
    border-radius: 6px;
    background: var(--card);
    padding: 8px 12px;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .datanoa-ai-item.sev-high {
    border: 1px solid color-mix(in srgb, var(--danger) 35%, var(--border));
    background: color-mix(in srgb, var(--danger) 8%, var(--surface));
    border-radius: var(--r-sm, 6px);
  }

  .datanoa-ai-item.sev-medium {
    border: 1px solid color-mix(in srgb, var(--warn) 35%, var(--border));
    background: color-mix(in srgb, var(--warn) 8%, var(--surface));
    border-radius: var(--r-sm, 6px);
  }

  .datanoa-ai-sev {
    font-size: 10px;
    font-weight: 500;
    letter-spacing: 0;
    padding: 2px 6px;
    border-radius: 4px;
    border: 1px solid var(--border);
    color: var(--muted);
  }

  .datanoa-ai-sev.sev-high { color: var(--danger); border-color: color-mix(in srgb, var(--danger) 45%, var(--border)); }
  .datanoa-ai-sev.sev-medium { color: var(--warn); border-color: color-mix(in srgb, var(--warn) 45%, var(--border)); }
  .datanoa-ai-item-title { font-size: 12px; font-weight: 600; color: var(--text); }

  .datanoa-ai-code {
    margin: 0;
    padding: 8px 12px;
    border: 1px solid var(--border);
    border-radius: 4px;
    background: var(--bg);
    color: var(--text);
    font-family: var(--mono-font, ui-monospace, SFMono-Regular, Menlo, monospace);
    font-size: 11.5px;
    line-height: 1.45;
    overflow-x: auto;
    white-space: pre-wrap;
    word-break: break-word;
  }
  .datanoa-ai-code .datanoa-sql-kw { color: var(--cm-keyword); font-weight: 600; }
  .datanoa-ai-code .datanoa-sql-str { color: var(--cm-string); }
  .datanoa-ai-code .datanoa-sql-num { color: var(--cm-number); }
  .datanoa-ai-code .datanoa-sql-fn { color: var(--cm-function); }
  .datanoa-ai-code .datanoa-sql-type { color: var(--cm-type); }
  .datanoa-ai-code .datanoa-sql-ident { color: var(--cm-ident); }
  .datanoa-ai-code .datanoa-sql-cmt { color: var(--cm-comment); font-style: italic; }
  .datanoa-ai-code .datanoa-sql-op { color: var(--cm-operator); }

  .datanoa-ai-caveats {
    margin: 0;
    padding-left: 16px;
    font-size: 11.5px;
    color: var(--muted);
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .datanoa-ai-modal [hidden],
  .datanoa-ai-btn[hidden],
  .datanoa-ai-models-panel[hidden],
  .datanoa-ai-inline-tip[hidden],
  .datanoa-ai-inline-warn[hidden],
  .datanoa-ai-stats-box[hidden],
  .datanoa-ai-feedback[hidden],
  .datanoa-ai-explain-panel[hidden],
  .datanoa-ai-fix-panel[hidden] {
    display: none !important;
  }

  .datanoa-ai-modal {
    width: min(640px, 94vw);
    max-height: 92vh;
    background: var(--bg);
    color: var(--text);
    border: 1px solid var(--border-strong);
    border-radius: 12px;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    box-shadow: 0 16px 40px rgba(0, 0, 0, 0.48);
  }

  html.light .datanoa-ai-modal,
  body.light .datanoa-ai-modal {
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.08);
  }

  .datanoa-ai-modal-head,
  .datanoa-ai-modal-actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 12px 16px;
    background: var(--surface);
  }

  .datanoa-ai-modal-head { border-bottom: 1px solid var(--border); }
  .datanoa-ai-modal-actions { border-top: 1px solid var(--border); justify-content: flex-start; flex-wrap: wrap; }
  .datanoa-ai-modal-title-wrap { display: flex; align-items: center; gap: 8px; min-width: 0; }
  .datanoa-ai-modal-title { margin: 0; font-size: 14px; font-weight: 600; line-height: 1.25; color: var(--text); }
  .datanoa-ai-spacer { flex: 1; }

  .datanoa-ai-modal-body {
    padding: 16px;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .datanoa-ai-role-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }

  .datanoa-ai-role-tabs {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 4px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 10px;
  }

  .datanoa-ai-role-tab {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 28px;
    padding: 0 12px;
    border-radius: 6px;
    border: 1px solid transparent;
    background: transparent;
    color: var(--muted);
    font-family: inherit;
    font-size: 12px;
    font-weight: 500;
    line-height: 1;
    cursor: pointer;
    white-space: nowrap;
    transition: color 150ms cubic-bezier(0.22, 1, 0.36, 1), background-color 150ms cubic-bezier(0.22, 1, 0.36, 1), border-color 150ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  .datanoa-ai-role-tab:hover:not([aria-selected='true']) {
    color: var(--text);
    background: var(--hover);
  }

  .datanoa-ai-role-tab[aria-selected='true'] {
    background: var(--raised);
    color: var(--text);
    border-color: var(--border-strong);
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08);
  }

  html.light .datanoa-ai-role-tab[aria-selected='true'],
  body.light .datanoa-ai-role-tab[aria-selected='true'] {
    background: var(--bg);
    color: var(--text);
    border-color: var(--border-strong);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.05);
  }

  .datanoa-ai-role-tabs.is-synced .datanoa-ai-role-tab {
    color: var(--muted);
    opacity: 0.78;
  }

  .datanoa-ai-role-tabs.is-synced .datanoa-ai-role-tab:hover {
    opacity: 1;
    color: var(--text);
    background: var(--hover);
  }

  .datanoa-ai-role-tabs.is-synced .datanoa-ai-role-tab[aria-selected='true'] {
    background: transparent;
    border-color: transparent;
    box-shadow: none;
  }

  .datanoa-ai-sync-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 32px;
    padding: 0 12px;
    border-radius: 6px;
    border: 1px solid var(--border);
    background: var(--surface);
    color: var(--muted);
    font-family: inherit;
    font-size: 12px;
    font-weight: 500;
    line-height: 1;
    cursor: pointer;
    white-space: nowrap;
    transition: color 150ms cubic-bezier(0.22, 1, 0.36, 1), background-color 150ms cubic-bezier(0.22, 1, 0.36, 1), border-color 150ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  .datanoa-ai-sync-btn:hover {
    color: var(--text);
    background: var(--hover);
    border-color: var(--border-strong);
  }

  .datanoa-ai-sync-btn[aria-pressed='true'] {
    background: var(--raised);
    color: var(--text);
    border-color: var(--border-strong);
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08);
  }

  html.light .datanoa-ai-sync-btn[aria-pressed='true'],
  body.light .datanoa-ai-sync-btn[aria-pressed='true'] {
    background: var(--bg);
    color: var(--text);
    border-color: var(--border-strong);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.05);
  }

  .datanoa-ai-sync-indicator {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    flex-shrink: 0;
    display: inline-block;
    box-sizing: border-box;
    background: transparent;
    border: 1.5px solid var(--muted);
    transition: background-color 150ms cubic-bezier(0.22, 1, 0.36, 1), border-color 150ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  .datanoa-ai-sync-btn[aria-pressed='true'] .datanoa-ai-sync-indicator {
    background: var(--ok);
    border-color: var(--ok);
  }

  .datanoa-ai-sync-banner {
    font-size: 12px;
    line-height: 1.45;
    padding: 8px 12px;
    border-radius: 6px;
    border: 1px solid var(--border);
    background: var(--card);
    color: var(--muted);
  }

  .datanoa-ai-role-card {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 12px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--surface);
  }

  .datanoa-ai-role-card-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
  }

  .datanoa-ai-sync-toggles {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
    flex: 1;
    min-width: 0;
  }

  .datanoa-ai-toggle-row {
    flex: 1 1 220px;
    min-width: 0;
    display: flex;
    align-items: flex-start;
    gap: 8px;
    padding: 8px 12px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: var(--bg);
    cursor: pointer;
    transition: border-color 150ms cubic-bezier(0.22, 1, 0.36, 1), background-color 150ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  .datanoa-ai-toggle-row:hover {
    border-color: var(--border-strong);
  }

  .datanoa-ai-toggle-row input[type='checkbox'] {
    margin: 2px 0 0 0;
    flex-shrink: 0;
    accent-color: var(--primary);
  }

  .datanoa-ai-toggle-text { display: flex; flex-direction: column; gap: 2px; font-size: 12px; line-height: 1.4; }
  .datanoa-ai-toggle-text strong { font-weight: 600; }
  .datanoa-ai-form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px 8px; }
  .datanoa-ai-field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
  .datanoa-ai-field-full { grid-column: 1 / -1; }
  .datanoa-ai-field .datanoa-ai-input { width: 100%; box-sizing: border-box; }
  .datanoa-ai-inline-row .datanoa-ai-input { flex: 1; min-width: 0; }
  .datanoa-ai-label { font-size: 11px; color: var(--muted); font-weight: 500; }

  .datanoa-ai-inline-tip {
    font-size: 12px;
    line-height: 1.5;
    padding: 8px 12px;
    border-radius: var(--r-sm, 6px);
    border: 1px solid color-mix(in srgb, var(--info) 30%, var(--border));
    border-left: 3px solid var(--info);
    background: color-mix(in srgb, var(--info) 7%, var(--surface));
    color: var(--muted);
  }

  .datanoa-ai-inline-tip-title {
    color: var(--text);
    font-weight: 600;
  }

  .datanoa-ai-inline-tip code {
    font-family: var(--mono-font, ui-monospace, SFMono-Regular, Menlo, monospace);
    font-size: 11px;
    padding: 1px 5px;
    border-radius: 4px;
    border: 1px solid var(--border);
    background: var(--card);
    color: var(--text);
  }

  .datanoa-ai-inline-warn {
    font-size: 12px;
    line-height: 1.45;
    padding: 8px 12px;
    border-radius: var(--r-sm, 6px);
    border: 1px solid color-mix(in srgb, var(--warn) 35%, var(--border));
    background: color-mix(in srgb, var(--warn) 8%, var(--surface));
    color: var(--warn);
  }

  .datanoa-ai-models-panel {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 8px 12px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: var(--bg);
  }
  .datanoa-ai-models-bar { display: flex; align-items: center; gap: 8px; }
  .datanoa-ai-model-search { flex: 1; min-width: 0; }
  .datanoa-ai-models-count {
    font-size: 11px;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .datanoa-ai-models-strip { display: flex; flex-wrap: wrap; gap: 4px; max-height: 196px; overflow-y: auto; }
  .datanoa-ai-chip {
    border: 1px solid var(--btn-border);
    background: var(--btn-bg);
    color: var(--text);
    border-radius: 4px;
    padding: 4px 8px;
    font-size: 11px;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
    transition: color 150ms cubic-bezier(0.22, 1, 0.36, 1), background-color 150ms cubic-bezier(0.22, 1, 0.36, 1), border-color 150ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  .datanoa-ai-chip:hover { background: var(--btn-hover-bg); border-color: var(--btn-hover-border); }
  .datanoa-ai-chip.is-selected {
    border-color: var(--text);
    background: var(--btn-hover-bg);
    font-weight: 600;
  }

  .datanoa-ai-feedback {
    flex-shrink: 0;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    padding: 8px 12px;
    border-radius: 6px;
    border: 1px solid var(--border);
  }
  .datanoa-ai-feedback.tone-loading {
    color: var(--text);
    border-color: var(--border-strong);
    background: var(--raised);
  }
  .datanoa-ai-feedback.tone-ok { color: var(--ok); border-color: color-mix(in srgb, var(--ok) 40%, var(--border)); }
  .datanoa-ai-feedback.tone-error { color: var(--danger); border-color: color-mix(in srgb, var(--danger) 40%, var(--border)); }

  .datanoa-ai-stats-box {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 12px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: var(--bg);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
    color: var(--muted);
  }

  .datanoa-ai-toolbar-btn:focus-visible,
  .datanoa-ai-role-tab:focus-visible,
  .datanoa-ai-sync-btn:focus-visible,
  .datanoa-ai-btn:focus-visible,
  .datanoa-ai-chip:focus-visible,
  .datanoa-ai-input:focus-visible,
  .datanoa-ai-lang-select:focus-visible,
  .datanoa-ai-toggle-row input:focus-visible {
    outline: 1.5px solid var(--accent-ring);
    outline-offset: 1px;
  }

  @media (max-width: 560px) {
    .datanoa-ai-sync-toggles,
    .datanoa-ai-form-grid {
      grid-template-columns: 1fr;
    }
  }

  .datanoa-tab-lifecycle-banner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 8px 12px;
    border-bottom: 1px solid var(--border, rgba(255, 255, 255, 0.1));
    background: rgba(245, 158, 11, 0.14);
    color: var(--text, #f4f4f5);
    font-size: 12px;
    line-height: 1.4;
    flex-shrink: 0;
  }

  .datanoa-tab-lifecycle-banner[data-kind="deleted"] {
    background: rgba(239, 68, 68, 0.14);
  }

  .datanoa-tab-lifecycle-banner[data-kind="duplicate"] {
    background: rgba(59, 130, 246, 0.14);
  }

  .datanoa-tab-lifecycle-banner-msg {
    flex: 1;
    min-width: 0;
  }

  .datanoa-tab-lifecycle-banner-btn {
    padding: 4px 10px;
    border-radius: 5px;
    border: 1px solid var(--border-strong, var(--border, rgba(255, 255, 255, 0.2)));
    background: var(--raised, rgba(255, 255, 255, 0.08));
    color: inherit;
    font-size: 11px;
    font-weight: 500;
    cursor: pointer;
    white-space: nowrap;
  }

  .datanoa-tab-lifecycle-banner-btn:hover {
    background: var(--hover, rgba(255, 255, 255, 0.15));
  }

  html.light .datanoa-tab-lifecycle-banner,
  body.light .datanoa-tab-lifecycle-banner {
    border-bottom-color: var(--border, rgba(15, 23, 42, 0.12));
    background: rgba(245, 158, 11, 0.12);
    color: var(--text, #09090b);
  }

  html.light .datanoa-tab-lifecycle-banner[data-kind="deleted"],
  body.light .datanoa-tab-lifecycle-banner[data-kind="deleted"] {
    background: rgba(220, 38, 38, 0.1);
  }

  html.light .datanoa-tab-lifecycle-banner[data-kind="duplicate"],
  body.light .datanoa-tab-lifecycle-banner[data-kind="duplicate"] {
    background: rgba(37, 99, 235, 0.1);
  }

  html.light .datanoa-tab-lifecycle-banner-btn,
  body.light .datanoa-tab-lifecycle-banner-btn {
    border-color: var(--border-strong, rgba(15, 23, 42, 0.18));
    background: var(--raised, rgba(15, 23, 42, 0.05));
    color: var(--text, #09090b);
  }

  html.light .datanoa-tab-lifecycle-banner-btn:hover,
  body.light .datanoa-tab-lifecycle-banner-btn:hover {
    background: var(--hover, rgba(15, 23, 42, 0.1));
  }
`

export const EDITOR_STYLE = `${EDITOR_BASE_STYLE}
${EDITOR_GRID_STYLE}
${EDITOR_MODALS_STYLE}
`
