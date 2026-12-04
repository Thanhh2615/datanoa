// src/shared-mcp-ui.js
// Shared 4-tab Connect-style Local MCP Settings & live operation approval modals for Fullscreen Studio.
// Pure Browser/Studio ESM: zero Node built-ins, zero .ts imports, zero innerHTML.

import {
  MCP_TOOL_CATALOG,
  MCP_SUPPORTED_ENGINE_LIST,
  MCP_UNSUPPORTED_ENGINE_LIST,
  filterMcpProfiles,
  groupMcpProfilesByFolder,
  buildMcpClientConfigJson,
  resolveMcpUnsupportedHintKey,
  tokenizeMcpHighlightSegments,
  normalizeStatusKind,
  parseValidPort,
  extractHostPort,
  isProfileEligibleForClient,
  getEligibleClientProfiles,
} from './shared-mcp-catalog.js'
import { t, onLocaleChange } from './shared-i18n.js'

const SVG_NS = 'http://www.w3.org/2000/svg'
const STYLE_ELEMENT_ID = 'datanoa-mcp-modal-styles'
const ACCESS_VALUES = ['blocked', 'readOnly', 'readWrite']
const MCP_TABS = ['server', 'connections', 'clients', 'tools']
const TOOL_CATEGORIES = ['all', 'catalog', 'read', 'write']
const MIN_PORT = 1024
const MAX_PORT = 65535
const DEFAULT_PORT = 38337
const MAX_CLIENTS = 32
const COPY_FEEDBACK_MS = 1200
const FOCUSABLE_SELECTOR =
  'button:not(:disabled), [href], input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'

const SHARED_MCP_CSS = `
.datanoa-mcp-backdrop,
.datanoa-mcp-modal,
.datanoa-mcp-approval-modal,
.datanoa-mcp-modal *,
.datanoa-mcp-approval-modal *,
.datanoa-mcp-modal *::before,
.datanoa-mcp-modal *::after,
.datanoa-mcp-approval-modal *::before,
.datanoa-mcp-approval-modal *::after {
  box-sizing: border-box;
}

.datanoa-mcp-backdrop {
  position: fixed;
  inset: 0;
  z-index: 2147482510;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: rgba(0, 0, 0, 0.58);
  backdrop-filter: blur(2px);
  font-family: var(--ui-font, var(--sans, var(--orca-font-sans, system-ui, -apple-system, sans-serif)));
  color: var(--text, var(--t1, var(--orca-foreground, #e6e6e6)));
}

.datanoa-mcp-modal,
.datanoa-mcp-approval-modal {
  width: min(620px, 94vw);
  max-height: 88vh;
  display: flex;
  flex-direction: column;
  border: 1px solid var(--border-strong, var(--border-hi, var(--orca-border, rgba(255, 255, 255, 0.18))));
  border-radius: var(--radius, 8px);
  background: var(--popover, var(--orca-popover, var(--bg, var(--orca-background, #000000))));
  color: var(--text, var(--t1, var(--orca-foreground, #e6e6e6)));
  box-shadow: var(--menu-shadow, 0 16px 40px rgba(0, 0, 0, 0.48));
  font-family: var(--ui-font, var(--sans, var(--orca-font-sans, system-ui, -apple-system, sans-serif)));
  overflow: hidden;
  outline: none;
}

.datanoa-mcp-modal {
  height: min(82vh, 660px);
  min-height: min(400px, calc(100vh - 32px));
}

.datanoa-mcp-approval-modal {
  width: min(460px, 94vw);
}

.datanoa-mcp-head {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  padding: 10px 14px;
  border-bottom: 1px solid var(--border, var(--orca-border, rgba(255, 255, 255, 0.12)));
  background: var(--card, var(--surface, var(--orca-card, rgba(255, 255, 255, 0.04))));
}

.datanoa-mcp-head-left {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.datanoa-mcp-head-icon {
  color: var(--muted, var(--t2, #9ca3af));
  flex-shrink: 0;
}

.datanoa-mcp-title {
  margin: 0;
  font-size: 13.5px;
  font-weight: 600;
  line-height: 1.3;
  color: var(--text, var(--t1, var(--orca-foreground, #e6e6e6)));
}

.datanoa-mcp-head-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.datanoa-mcp-status,
.datanoa-mcp-mode-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 8px;
  border-radius: 4px;
  border: 1px solid var(--border, var(--orca-border, rgba(255, 255, 255, 0.12)));
  background: var(--surface, var(--orca-card, rgba(255, 255, 255, 0.03)));
  font-size: 11px;
  font-weight: 500;
  line-height: 1.3;
  color: var(--muted, var(--t2, #9ca3af));
  white-space: nowrap;
}

.datanoa-mcp-status::before,
.datanoa-mcp-mode-pill::before {
  content: '';
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--muted-dim, var(--muted, #71717a));
  flex-shrink: 0;
}

.datanoa-mcp-status.is-listening {
  border-color: color-mix(in srgb, var(--ok, #4ade80) 36%, var(--border, rgba(255, 255, 255, 0.12)));
  background: color-mix(in srgb, var(--ok, #4ade80) 10%, var(--bg, #000000));
  color: var(--text, var(--orca-foreground, #e6e6e6));
}

.datanoa-mcp-status.is-listening::before {
  background: var(--ok, #4ade80);
}

.datanoa-mcp-status.is-error,
.datanoa-mcp-mode-pill.is-write {
  border-color: color-mix(in srgb, var(--danger, #f87171) 38%, var(--border, rgba(255, 255, 255, 0.12)));
  background: color-mix(in srgb, var(--danger, #f87171) 10%, var(--bg, #000000));
  color: var(--danger, #f87171);
}

.datanoa-mcp-status.is-error::before,
.datanoa-mcp-mode-pill.is-write::before {
  background: var(--danger, #f87171);
}

.datanoa-mcp-mode-pill.is-read {
  border-color: color-mix(in srgb, var(--warn, #fbbf24) 36%, var(--border, rgba(255, 255, 255, 0.12)));
  background: color-mix(in srgb, var(--warn, #fbbf24) 10%, var(--bg, #000000));
  color: var(--text, var(--orca-foreground, #e6e6e6));
}

.datanoa-mcp-mode-pill.is-read::before {
  background: var(--warn, #fbbf24);
}

.datanoa-mcp-notice {
  flex-shrink: 0;
  margin: 8px 14px 0;
  padding: 7px 10px;
  border-radius: 6px;
  border: 1px solid var(--border, var(--orca-border, rgba(255, 255, 255, 0.14)));
  background: var(--surface, var(--orca-card, rgba(255, 255, 255, 0.04)));
  color: var(--text, var(--orca-foreground, #e6e6e6));
  font-size: 11.5px;
  line-height: 1.4;
}

.datanoa-mcp-notice[hidden] {
  display: none !important;
}

.datanoa-mcp-notice.is-success {
  border-color: color-mix(in srgb, var(--ok, #4ade80) 40%, var(--border, rgba(255, 255, 255, 0.14)));
  background: color-mix(in srgb, var(--ok, #4ade80) 10%, var(--bg, #000000));
  color: var(--ok, #4ade80);
}

.datanoa-mcp-notice.is-danger {
  border-color: color-mix(in srgb, var(--danger, #f87171) 45%, var(--border, rgba(255, 255, 255, 0.14)));
  background: color-mix(in srgb, var(--danger, #f87171) 10%, var(--bg, #000000));
  color: var(--danger, #f87171);
}

.datanoa-mcp-tabs {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 2px;
  margin: 8px 14px 0;
  padding: 2px;
  border: 1px solid var(--border, var(--orca-border, rgba(255, 255, 255, 0.12)));
  border-radius: var(--radius, 8px);
  background: var(--surface, var(--orca-card, rgba(255, 255, 255, 0.03)));
  flex-shrink: 0;
  min-width: 0;
  overflow-x: hidden;
}

.datanoa-mcp-tab {
  appearance: none;
  height: 24px;
  border: 1px solid transparent;
  border-radius: var(--r-xs, 4px);
  background: transparent;
  color: var(--muted, var(--t2, #9ca3af));
  font-family: inherit;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 0 6px;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  transition: background-color 140ms cubic-bezier(0.22, 1, 0.36, 1), color 140ms cubic-bezier(0.22, 1, 0.36, 1), border-color 140ms cubic-bezier(0.22, 1, 0.36, 1);
}

.datanoa-mcp-tab > span:first-child {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.datanoa-mcp-tab:hover {
  color: var(--text, var(--orca-foreground, #e6e6e6));
}

.datanoa-mcp-tab.is-active {
  background: var(--raised, var(--card, rgba(255, 255, 255, 0.08)));
  border-color: var(--btn-border, var(--border-strong, rgba(255, 255, 255, 0.16)));
  color: var(--text, var(--orca-foreground, #e6e6e6));
  font-weight: 600;
}

.datanoa-mcp-tab:focus-visible,
.datanoa-mcp-btn:focus-visible,
.datanoa-mcp-filter-pill:focus-visible,
.datanoa-mcp-collapsible-head:focus-visible,
.datanoa-mcp-folder-toggle:focus-visible {
  outline: 1.5px solid var(--accent-ring, var(--primary, var(--orca-foreground, #e6e6e6)));
  outline-offset: 1px;
}

.datanoa-mcp-tab-count {
  font-size: 11px;
  font-family: var(--mono-font, var(--mono, ui-monospace, monospace));
  color: var(--muted-dim, var(--t3, #71717a));
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}

.datanoa-mcp-tab.is-active .datanoa-mcp-tab-count {
  color: var(--muted, var(--t2, #9ca3af));
}

.datanoa-mcp-body {
  flex: 1 1 0;
  min-height: 0;
  min-width: 0;
  overflow-y: auto;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.datanoa-mcp-approval-body {
  flex: 0 1 auto;
  min-height: 0;
  min-width: 0;
  overflow-y: auto;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.datanoa-mcp-tab-panel {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}

.datanoa-mcp-tab-panel[hidden] {
  display: none !important;
}

.datanoa-mcp-card,
.datanoa-mcp-subcard {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
  border: 1px solid var(--border, var(--orca-border, rgba(255, 255, 255, 0.12)));
  border-radius: 6px;
  background: var(--card, var(--surface, var(--orca-card, rgba(255, 255, 255, 0.03))));
  min-width: 0;
}

.datanoa-mcp-subcard {
  gap: 8px;
  background: var(--surface, var(--orca-card, rgba(255, 255, 255, 0.025)));
}

.datanoa-mcp-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
}

.datanoa-mcp-card-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--text, var(--orca-foreground, #e6e6e6));
}

.datanoa-mcp-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.datanoa-mcp-field-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.datanoa-mcp-field-label {
  font-size: 11px;
  font-weight: 500;
  color: var(--muted, var(--t2, #9ca3af));
}

.datanoa-mcp-pill {
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 7px;
  border-radius: 4px;
  border: 1px solid var(--border, var(--orca-border, rgba(255, 255, 255, 0.14)));
  background: var(--bg, var(--orca-background, #000000));
  color: var(--muted, var(--t2, #9ca3af));
  font-family: var(--mono-font, var(--mono, ui-monospace, monospace));
  font-size: 10.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  flex-shrink: 0;
}

.datanoa-mcp-pill[hidden] {
  display: none !important;
}

.datanoa-mcp-pill[data-tone="ok"] {
  border-color: color-mix(in srgb, var(--ok, #4ade80) 38%, var(--border, rgba(255, 255, 255, 0.14)));
  background: color-mix(in srgb, var(--ok, #4ade80) 11%, var(--bg, #000000));
  color: var(--ok, #4ade80);
}

.datanoa-mcp-pill[data-tone="danger"] {
  border-color: color-mix(in srgb, var(--danger, #f87171) 38%, var(--border, rgba(255, 255, 255, 0.14)));
  background: color-mix(in srgb, var(--danger, #f87171) 11%, var(--bg, #000000));
  color: var(--danger, #f87171);
}

.datanoa-mcp-search-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.datanoa-mcp-search-row > .datanoa-mcp-input {
  flex: 1 1 auto;
  min-width: 0;
}

.datanoa-mcp-folder-toggle-all-btn {
  height: 28px;
  padding: 0 8px;
  font-size: 11px;
  line-height: 1;
  white-space: nowrap;
  flex-shrink: 0;
}

.datanoa-mcp-input,
.datanoa-mcp-select {
  height: 28px;
  padding: 0 8px;
  border-radius: 5px;
  border: 1px solid var(--input-border, var(--border, var(--orca-border, rgba(255, 255, 255, 0.16))));
  background: var(--input-bg, var(--bg, var(--orca-background, #000000)));
  color: var(--text, var(--orca-foreground, #e6e6e6));
  font-family: inherit;
  font-size: 12px;
  min-width: 0;
  width: 100%;
}

.datanoa-mcp-input:focus,
.datanoa-mcp-select:focus {
  outline: none;
  border-color: var(--accent-ring, var(--primary, var(--orca-foreground, #e6e6e6)));
}

.datanoa-mcp-input:disabled,
.datanoa-mcp-select:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.datanoa-mcp-btn {
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 28px;
  padding: 0 10px;
  border-radius: 5px;
  border: 1px solid var(--btn-border, var(--border, var(--orca-border, rgba(255, 255, 255, 0.16))));
  background: var(--btn-bg, var(--surface, rgba(255, 255, 255, 0.06)));
  color: var(--btn-fg, var(--text, var(--orca-foreground, #e6e6e6)));
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  flex-shrink: 0;
  transition: background-color 120ms ease, border-color 120ms ease, color 120ms ease;
}

.datanoa-mcp-btn:hover:not(:disabled) {
  background: var(--btn-hover-bg, var(--hover, rgba(255, 255, 255, 0.1)));
  border-color: var(--btn-hover-border, var(--border-strong, rgba(255, 255, 255, 0.24)));
}

.datanoa-mcp-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.datanoa-mcp-btn.is-primary {
  background: var(--primary, var(--orca-primary, #e6e6e6));
  color: var(--primary-fg, var(--orca-primary-foreground, #000000));
  border-color: var(--primary, var(--orca-primary, #e6e6e6));
  font-weight: 600;
}

.datanoa-mcp-btn.is-primary:hover:not(:disabled) {
  background: var(--primary-hover, color-mix(in srgb, var(--primary, #e6e6e6) 88%, var(--bg, #000000)));
  border-color: var(--primary-hover, color-mix(in srgb, var(--primary, #e6e6e6) 88%, var(--bg, #000000)));
}

.datanoa-mcp-btn.is-ghost {
  background: transparent;
  border-color: var(--border, var(--orca-border, rgba(255, 255, 255, 0.12)));
  color: var(--muted, var(--t2, #9ca3af));
}

.datanoa-mcp-btn.is-ghost:hover:not(:disabled) {
  color: var(--text, var(--orca-foreground, #e6e6e6));
  background: var(--hover, rgba(255, 255, 255, 0.07));
}

.datanoa-mcp-btn.is-danger {
  background: transparent;
  border-color: var(--border, var(--orca-border, rgba(255, 255, 255, 0.14)));
  color: var(--muted, var(--t2, #9ca3af));
}

.datanoa-mcp-btn.is-danger:hover:not(:disabled) {
  background: color-mix(in srgb, var(--danger, #f87171) 12%, transparent);
  border-color: color-mix(in srgb, var(--danger, #f87171) 45%, var(--border, rgba(255, 255, 255, 0.14)));
  color: var(--danger, #f87171);
}

.datanoa-mcp-btn.is-danger-solid {
  background: var(--danger, #dc2626);
  border-color: var(--danger, #dc2626);
  color: var(--danger-fg, #ffffff);
  font-weight: 600;
}

.datanoa-mcp-btn.is-danger-solid:hover:not(:disabled) {
  background: color-mix(in srgb, var(--danger, #dc2626) 86%, var(--bg, #000000));
  border-color: color-mix(in srgb, var(--danger, #dc2626) 86%, var(--bg, #000000));
  color: var(--danger-fg, #ffffff);
}

.datanoa-mcp-revoke-confirm {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  flex-shrink: 0;
}

.datanoa-mcp-revoke-prompt {
  font-size: 11px;
  font-weight: 500;
  color: var(--danger, #f87171);
  white-space: nowrap;
}

.datanoa-mcp-server-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
}

.datanoa-mcp-checkbox-row {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  user-select: none;
  font-size: 12px;
  font-weight: 500;
  color: var(--text, var(--orca-foreground, #e6e6e6));
}

.datanoa-mcp-checkbox-row input[type="checkbox"] {
  margin: 0;
  accent-color: var(--primary, var(--orca-primary, #e6e6e6));
}

.datanoa-mcp-server-controls {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.datanoa-mcp-port-field {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.datanoa-mcp-port-input {
  width: 88px;
  font-family: var(--mono-font, var(--mono, ui-monospace, monospace));
  font-variant-numeric: tabular-nums;
}

.datanoa-mcp-copy-row {
  display: flex;
  align-items: stretch;
  gap: 6px;
  min-width: 0;
}

.datanoa-mcp-endpoint-code {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 28px;
  padding: 5px 9px;
  display: flex;
  align-items: center;
  border: 1px solid var(--border, var(--orca-border, rgba(255, 255, 255, 0.14)));
  border-radius: 5px;
  background: var(--bg, var(--orca-background, #000000));
  color: var(--text, var(--orca-foreground, #e6e6e6));
  font-family: var(--mono-font, var(--mono, ui-monospace, monospace));
  font-size: 11.5px;
  overflow-x: auto;
  white-space: nowrap;
  user-select: all;
}

.datanoa-mcp-hint {
  margin: 0;
  font-size: 11px;
  color: var(--muted, var(--t2, #9ca3af));
  line-height: 1.45;
  overflow-wrap: anywhere;
}

.datanoa-mcp-collapsible {
  border: 1px solid var(--border, var(--orca-border, rgba(255, 255, 255, 0.12)));
  border-radius: 6px;
  background: var(--surface, var(--orca-card, rgba(255, 255, 255, 0.025)));
  overflow: hidden;
}

.datanoa-mcp-collapsible-head {
  appearance: none;
  width: 100%;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border: 0;
  background: transparent;
  color: var(--text, var(--orca-foreground, #e6e6e6));
  font-family: inherit;
  font-size: 12px;
  font-weight: 500;
  text-align: left;
  cursor: pointer;
}

.datanoa-mcp-collapsible-head:hover {
  background: var(--hover, rgba(255, 255, 255, 0.05));
}

.datanoa-mcp-collapsible-chevron {
  display: inline-flex;
  color: var(--muted, var(--t2, #9ca3af));
  transition: transform 140ms ease;
}

.datanoa-mcp-collapsible.is-expanded .datanoa-mcp-collapsible-chevron {
  transform: rotate(90deg);
}

.datanoa-mcp-collapsible-title {
  flex: 1 1 auto;
  min-width: 0;
}

.datanoa-mcp-collapsible-summary {
  font-family: var(--mono-font, var(--mono, ui-monospace, monospace));
  font-size: 10.5px;
  color: var(--muted, var(--t2, #9ca3af));
}

.datanoa-mcp-collapsible-body {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px 12px;
  border-top: 1px solid var(--border, var(--orca-border, rgba(255, 255, 255, 0.12)));
}

.datanoa-mcp-collapsible-body[hidden] {
  display: none !important;
}

.datanoa-mcp-code-block {
  margin: 0;
  padding: 8px 10px;
  max-height: 180px;
  border: 1px solid var(--border, var(--orca-border, rgba(255, 255, 255, 0.12)));
  border-radius: 5px;
  background: var(--bg, var(--orca-background, #000000));
  color: var(--text, var(--orca-foreground, #e6e6e6));
  font-family: var(--mono-font, var(--mono, ui-monospace, monospace));
  font-size: 11px;
  line-height: 1.45;
  white-space: pre;
  overflow: auto;
  user-select: all;
}

.datanoa-mcp-note {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px 10px;
  border-radius: var(--r-sm, 6px);
  border: 1px solid color-mix(in srgb, var(--info, #38bdf8) 30%, var(--border, var(--orca-border, rgba(255, 255, 255, 0.12))));
  background: color-mix(in srgb, var(--info, #38bdf8) 7%, var(--surface, rgba(255, 255, 255, 0.02)));
}

.datanoa-mcp-note[data-tone="warn"],
.datanoa-mcp-auto-approve-warn[data-tone="warn"] {
  border: 1px solid color-mix(in srgb, var(--warn, #fbbf24) 35%, var(--border, var(--orca-border, rgba(255, 255, 255, 0.12))));
  background: color-mix(in srgb, var(--warn, #fbbf24) 8%, var(--surface, rgba(255, 255, 255, 0.02)));
  border-radius: var(--r-sm, 6px);
  padding: 8px 10px;
}

.datanoa-mcp-auto-approve-block {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.datanoa-mcp-auto-approve-warn .datanoa-mcp-note-head {
  align-items: flex-start;
  font-weight: 400;
}

.datanoa-mcp-auto-approve-warn .datanoa-mcp-note-dot {
  margin-top: 5px;
}

.datanoa-mcp-auto-approve-warn-text {
  font-size: 11px;
  line-height: 1.45;
  color: var(--text, var(--t1, var(--orca-foreground, #e6e6e6)));
}

html.light .datanoa-mcp-note,
body.light .datanoa-mcp-note {
  border-color: color-mix(in srgb, var(--info, #0284c7) 34%, var(--border, rgba(0, 0, 0, 0.14)));
  background: color-mix(in srgb, var(--info, #0284c7) 8%, var(--surface, #ffffff));
}

html.light .datanoa-mcp-note[data-tone="warn"],
body.light .datanoa-mcp-note[data-tone="warn"],
html.light .datanoa-mcp-auto-approve-warn[data-tone="warn"],
body.light .datanoa-mcp-auto-approve-warn[data-tone="warn"] {
  border-color: color-mix(in srgb, var(--warn, #d97706) 38%, var(--border, rgba(0, 0, 0, 0.14)));
  background: color-mix(in srgb, var(--warn, #d97706) 9%, var(--surface, #ffffff));
}

.datanoa-mcp-note-head {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--text, var(--orca-foreground, #e6e6e6));
}

.datanoa-mcp-note-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--info, #38bdf8);
  flex-shrink: 0;
}

.datanoa-mcp-note[data-tone="warn"] .datanoa-mcp-note-dot {
  background: var(--warn, #fbbf24);
}

.datanoa-mcp-bullet-list {
  margin: 0;
  padding-left: 16px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 11px;
  line-height: 1.5;
  color: var(--muted, var(--t2, #9ca3af));
}

.datanoa-mcp-overview-note[data-tone="info"] {
  padding: 12px;
  gap: 8px;
}

.datanoa-mcp-hl-lead {
  font-weight: 600;
  color: var(--text, var(--t1, var(--orca-foreground, #e6e6e6)));
}

.datanoa-mcp-inline-token {
  display: inline-block;
  padding: 0 4px;
  border-radius: 3px;
  font-family: var(--mono-font, var(--mono, ui-monospace, monospace));
  font-size: 10.5px;
  line-height: 1.4;
  font-weight: 500;
  color: var(--text, var(--t1, var(--orca-foreground, #e6e6e6)));
  background: rgba(255, 255, 255, 0.07);
}

.datanoa-mcp-compat-block {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 4px;
  padding-top: 10px;
  border-top: 1px solid color-mix(in srgb, var(--info, #38bdf8) 18%, var(--border, var(--orca-border, rgba(255, 255, 255, 0.10))));
}

.datanoa-mcp-compat-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.datanoa-mcp-compat-label {
  font-size: 11px;
  font-weight: 600;
  color: var(--text, var(--t1, var(--orca-foreground, #e6e6e6)));
  flex-shrink: 0;
}

.datanoa-mcp-req-chips,
.datanoa-mcp-engine-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.datanoa-mcp-req-chip {
  padding: 2px 7px;
  border-radius: 4px;
  border: 1px solid rgba(255, 255, 255, 0.10);
  background: rgba(255, 255, 255, 0.045);
  color: var(--text, var(--t1, var(--orca-foreground, #e6e6e6)));
  font-size: 10.5px;
  font-weight: 500;
  line-height: 1.35;
}

.datanoa-mcp-engine-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.datanoa-mcp-engine-head {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  font-weight: 600;
  color: var(--text, var(--t1, var(--orca-foreground, #e6e6e6)));
}

.datanoa-mcp-engine-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  flex-shrink: 0;
}

.datanoa-mcp-engine-dot.is-supported {
  background: var(--ok, #34d399);
}

.datanoa-mcp-engine-dot.is-unsupported {
  background: var(--warn, #fbbf24);
}

.datanoa-mcp-engine-chip {
  padding: 2px 7px;
  border-radius: 4px;
  font-size: 10.5px;
  line-height: 1.35;
}

.datanoa-mcp-engine-chip.is-supported {
  font-weight: 500;
  color: var(--text, var(--t1, var(--orca-foreground, #e6e6e6)));
  border: 1px solid rgba(255, 255, 255, 0.10);
  background: rgba(255, 255, 255, 0.045);
}

.datanoa-mcp-engine-chip.is-unsupported {
  font-weight: 400;
  color: var(--muted, var(--t2, #9ca3af));
  border: 1px solid rgba(255, 255, 255, 0.07);
  background: transparent;
}

.datanoa-mcp-note-details {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 8px;
  border-top: 1px solid color-mix(in srgb, var(--info, #38bdf8) 14%, var(--border, var(--orca-border, rgba(255, 255, 255, 0.08))));
}

.datanoa-mcp-note-details-btn {
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  align-self: flex-start;
  padding: 4px 0;
  border: 0;
  background: transparent;
  color: var(--muted, var(--t2, #9ca3af));
  font-family: inherit;
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
  transition: color 140ms cubic-bezier(0.22, 1, 0.36, 1);
}

.datanoa-mcp-note-details-btn:hover {
  color: var(--text, var(--t1, var(--orca-foreground, #e6e6e6)));
}

.datanoa-mcp-note-details-chevron {
  display: inline-flex;
  color: inherit;
  transition: transform 140ms cubic-bezier(0.22, 1, 0.36, 1);
}

.datanoa-mcp-note-details.is-expanded .datanoa-mcp-note-details-chevron {
  transform: rotate(90deg);
}

.datanoa-mcp-note-details-body[hidden] {
  display: none !important;
}

.datanoa-mcp-caption-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.datanoa-mcp-caption-row > .datanoa-mcp-hint {
  flex: 1 1 160px;
  margin: 0;
}

.datanoa-mcp-link-btn {
  appearance: none;
  padding: 4px 8px;
  border-radius: 4px;
  border: 1px solid var(--border, var(--orca-border, rgba(255, 255, 255, 0.14)));
  background: transparent;
  color: var(--text, var(--t1, var(--orca-foreground, #e6e6e6)));
  font-family: inherit;
  font-size: 10.5px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
  flex-shrink: 0;
  transition: background-color 140ms cubic-bezier(0.22, 1, 0.36, 1), border-color 140ms cubic-bezier(0.22, 1, 0.36, 1);
}

.datanoa-mcp-link-btn:hover {
  background: var(--hover, rgba(255, 255, 255, 0.06));
}

html.light .datanoa-mcp-hl-lead,
body.light .datanoa-mcp-hl-lead,
html.light .datanoa-mcp-inline-token,
body.light .datanoa-mcp-inline-token {
  color: var(--text, #0f172a);
}

html.light .datanoa-mcp-inline-token,
body.light .datanoa-mcp-inline-token {
  background: rgba(15, 23, 42, 0.06);
}

html.light .datanoa-mcp-req-chip,
body.light .datanoa-mcp-req-chip,
html.light .datanoa-mcp-engine-chip.is-supported,
body.light .datanoa-mcp-engine-chip.is-supported {
  color: var(--text, #0f172a);
  background: rgba(255, 255, 255, 0.72);
  border-color: rgba(15, 23, 42, 0.12);
}

html.light .datanoa-mcp-engine-chip.is-unsupported,
body.light .datanoa-mcp-engine-chip.is-unsupported {
  color: var(--muted, #475569);
  background: transparent;
  border-color: rgba(15, 23, 42, 0.09);
}

html.light .datanoa-mcp-note-details-btn,
body.light .datanoa-mcp-note-details-btn {
  color: var(--muted, #475569);
}

html.light .datanoa-mcp-note-details-btn:hover,
body.light .datanoa-mcp-note-details-btn:hover {
  color: var(--text, #0f172a);
}

html.light .datanoa-mcp-link-btn,
body.light .datanoa-mcp-link-btn {
  border-color: var(--border, rgba(15, 23, 42, 0.16));
  color: var(--text, #0f172a);
}

.datanoa-mcp-list {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.datanoa-mcp-folder-group {
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  border: 1px solid var(--border, var(--orca-border, rgba(255, 255, 255, 0.12)));
  border-radius: 5px;
  background: var(--bg, var(--orca-background, #000000));
  overflow: hidden;
  min-width: 0;
}

.datanoa-mcp-folder-group + .datanoa-mcp-folder-group {
  margin-top: 8px;
}

.datanoa-mcp-folder-group.is-compact {
  background: transparent;
}

.datanoa-mcp-folder-group.is-compact + .datanoa-mcp-folder-group.is-compact {
  margin-top: 6px;
}

.datanoa-mcp-folder-head {
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 26px;
  padding: 2px 8px;
  border-bottom: 1px solid var(--border, var(--orca-border, rgba(255, 255, 255, 0.12)));
  background: var(--surface, var(--orca-card, rgba(255, 255, 255, 0.03)));
  color: var(--muted, var(--t2, #9ca3af));
  font-size: 11px;
  font-weight: 600;
}

.datanoa-mcp-folder-group.is-collapsed .datanoa-mcp-folder-head {
  border-bottom: 0;
}

.datanoa-mcp-folder-group.is-compact .datanoa-mcp-folder-head {
  min-height: 24px;
  padding: 2px 6px;
}

.datanoa-mcp-folder-checkbox {
  margin: 0;
  flex-shrink: 0;
  cursor: pointer;
}

.datanoa-mcp-folder-checkbox:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.datanoa-mcp-folder-toggle {
  appearance: none;
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 2px 0;
  border: 0;
  background: transparent;
  color: inherit;
  font-family: inherit;
  font-size: inherit;
  font-weight: inherit;
  text-align: left;
  cursor: pointer;
}

.datanoa-mcp-folder-toggle:hover {
  color: var(--text, var(--orca-foreground, #e6e6e6));
}

.datanoa-mcp-folder-chevron {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--muted-dim, var(--muted, #71717a));
  flex-shrink: 0;
  transition: transform 140ms ease;
}

.datanoa-mcp-folder-group.is-collapsed .datanoa-mcp-folder-chevron {
  transform: rotate(-90deg);
}

.datanoa-mcp-folder-name {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.datanoa-mcp-folder-count {
  font-family: var(--mono-font, var(--mono, ui-monospace, monospace));
  font-size: 10.5px;
  font-variant-numeric: tabular-nums;
  color: var(--muted-dim, var(--muted, #71717a));
  flex-shrink: 0;
}

.datanoa-mcp-folder-rows {
  display: flex;
  flex-direction: column;
  padding: 0 10px;
  min-width: 0;
}

.datanoa-mcp-folder-rows[hidden] {
  display: none !important;
}

.datanoa-mcp-folder-group.is-compact .datanoa-mcp-folder-rows {
  padding: 3px;
  gap: 2px;
}

.datanoa-mcp-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 12px;
  padding: 8px 0;
}

.datanoa-mcp-row + .datanoa-mcp-row {
  border-top: 1px solid var(--border, var(--orca-border, rgba(255, 255, 255, 0.12)));
}

.datanoa-mcp-row-info {
  flex: 1 1 180px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.datanoa-mcp-row-title-line {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  min-width: 0;
}

.datanoa-mcp-row-title {
  font-size: 12px;
  font-weight: 500;
  color: var(--text, var(--orca-foreground, #e6e6e6));
  overflow-wrap: anywhere;
}

.datanoa-mcp-row-sub {
  font-size: 11px;
  color: var(--muted, var(--t2, #9ca3af));
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.datanoa-mcp-access-select {
  width: auto;
  min-width: 128px;
  max-width: 100%;
  flex-shrink: 0;
}

.datanoa-mcp-tag {
  display: inline-flex;
  align-items: center;
  height: 18px;
  padding: 0 6px;
  border-radius: 4px;
  border: 1px solid var(--border, var(--orca-border, rgba(255, 255, 255, 0.14)));
  background: var(--raised, rgba(255, 255, 255, 0.06));
  color: var(--muted, var(--t2, #9ca3af));
  font-family: var(--mono-font, var(--mono, ui-monospace, monospace));
  font-size: 10.5px;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
  flex-shrink: 0;
}

.datanoa-mcp-tag[data-tone="unsupported"],
.datanoa-mcp-tag[data-tone="write"] {
  border-color: color-mix(in srgb, var(--warn, #fbbf24) 40%, var(--border, rgba(255, 255, 255, 0.14)));
  background: color-mix(in srgb, var(--warn, #fbbf24) 12%, var(--bg, #000000));
  color: var(--warn, #fbbf24);
  font-family: inherit;
}

.datanoa-mcp-tag[data-tone="ro"],
.datanoa-mcp-tag[data-tone="read"] {
  border-color: color-mix(in srgb, var(--info, #38bdf8) 38%, var(--border, rgba(255, 255, 255, 0.14)));
  background: color-mix(in srgb, var(--info, #38bdf8) 12%, var(--bg, #000000));
  color: var(--info, #38bdf8);
  font-family: inherit;
}

.datanoa-mcp-tag[data-tone="rw"] {
  border-color: color-mix(in srgb, var(--ok, #4ade80) 38%, var(--border, rgba(255, 255, 255, 0.14)));
  background: color-mix(in srgb, var(--ok, #4ade80) 12%, var(--bg, #000000));
  color: var(--ok, #4ade80);
}

.datanoa-mcp-tag[data-tone="blocked"],
.datanoa-mcp-tag[data-tone="catalog"] {
  background: var(--surface, rgba(255, 255, 255, 0.03));
  font-family: inherit;
}

.datanoa-mcp-token-box {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px;
  border: 1px solid color-mix(in srgb, var(--warn, #fbbf24) 35%, var(--border, var(--orca-border, rgba(255, 255, 255, 0.12))));
  border-radius: var(--r-sm, 6px);
  background: color-mix(in srgb, var(--warn, #fbbf24) 8%, var(--surface, rgba(255, 255, 255, 0.02)));
  min-width: 0;
}

html.light .datanoa-mcp-token-box,
body.light .datanoa-mcp-token-box {
  border-color: color-mix(in srgb, var(--warn, #d97706) 38%, var(--border, rgba(0, 0, 0, 0.14)));
  background: color-mix(in srgb, var(--warn, #d97706) 9%, var(--surface, #ffffff));
}

.datanoa-mcp-token-box[hidden] {
  display: none !important;
}

.datanoa-mcp-token-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.datanoa-mcp-token-actions {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.datanoa-mcp-token-value {
  display: block;
  width: 100%;
  padding: 8px;
  border: 1px solid var(--border, var(--orca-border, rgba(255, 255, 255, 0.14)));
  border-radius: 4px;
  background: var(--bg, var(--orca-background, #000000));
  color: var(--text, var(--orca-foreground, #e6e6e6));
  font-family: var(--mono-font, var(--mono, ui-monospace, monospace));
  font-size: 11px;
  overflow-x: auto;
  overflow-wrap: anywhere;
  user-select: all;
  cursor: text;
}

.datanoa-mcp-field-actions {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.datanoa-mcp-select-all-btn {
  height: 20px;
  padding: 0 7px;
  font-size: 11px;
  line-height: 1;
}

.datanoa-mcp-check-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-height: 240px;
  overflow-y: auto;
  padding: 4px;
  border: 1px solid var(--border, var(--orca-border, rgba(255, 255, 255, 0.14)));
  border-radius: 5px;
  background: var(--bg, var(--orca-background, #000000));
}

.datanoa-mcp-check-item {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 26px;
  padding: 3px 6px;
  border-radius: 4px;
  font-size: 11.5px;
  color: var(--text, var(--orca-foreground, #e6e6e6));
  cursor: pointer;
  transition: background-color 120ms ease;
}

.datanoa-mcp-check-item:hover:not(.is-disabled) {
  background: var(--hover, rgba(255, 255, 255, 0.06));
}

.datanoa-mcp-check-item.is-disabled {
  opacity: 0.62;
  cursor: not-allowed;
}

.datanoa-mcp-check-name {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.datanoa-mcp-check-badges {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.datanoa-mcp-create-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.datanoa-mcp-tools-toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.datanoa-mcp-tools-search {
  flex: 1 1 170px;
}

.datanoa-mcp-tool-filters {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}

.datanoa-mcp-filter-pill {
  appearance: none;
  height: 26px;
  padding: 0 9px;
  border: 1px solid var(--border, var(--orca-border, rgba(255, 255, 255, 0.14)));
  border-radius: 4px;
  background: var(--bg, var(--orca-background, #000000));
  color: var(--muted, var(--t2, #9ca3af));
  font-family: inherit;
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: background-color 120ms ease, border-color 120ms ease, color 120ms ease;
}

.datanoa-mcp-filter-pill:hover {
  background: var(--hover, rgba(255, 255, 255, 0.06));
  color: var(--text, var(--orca-foreground, #e6e6e6));
}

.datanoa-mcp-filter-pill.is-active {
  background: var(--raised, rgba(255, 255, 255, 0.1));
  border-color: var(--border-strong, rgba(255, 255, 255, 0.22));
  color: var(--text, var(--orca-foreground, #e6e6e6));
  font-weight: 600;
}

.datanoa-mcp-tools-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.datanoa-mcp-tool-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 8px 10px;
  border: 1px solid var(--border, var(--orca-border, rgba(255, 255, 255, 0.12)));
  border-radius: 5px;
  background: var(--bg, var(--orca-background, #000000));
  min-width: 0;
}

.datanoa-mcp-tool-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px 10px;
}

.datanoa-mcp-tool-name {
  font-family: var(--mono-font, var(--mono, ui-monospace, monospace));
  font-size: 11.5px;
  font-weight: 600;
  color: var(--text, var(--orca-foreground, #e6e6e6));
  overflow-wrap: anywhere;
}

.datanoa-mcp-tool-desc {
  margin: 0;
  font-size: 11px;
  line-height: 1.45;
  color: var(--muted, var(--t2, #9ca3af));
  overflow-wrap: anywhere;
}

.datanoa-mcp-empty {
  font-size: 11.5px;
  color: var(--muted, var(--t2, #9ca3af));
  padding: 8px 4px;
}

.datanoa-mcp-footer {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 14px;
  border-top: 1px solid var(--border, var(--orca-border, rgba(255, 255, 255, 0.12)));
  background: var(--card, var(--surface, var(--orca-card, rgba(255, 255, 255, 0.04))));
}

.datanoa-mcp-footer-meta {
  font-family: var(--mono-font, var(--mono, ui-monospace, monospace));
  font-size: 11px;
  color: var(--muted, var(--t2, #9ca3af));
  font-variant-numeric: tabular-nums;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.datanoa-mcp-approval-meta-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 4px 12px;
  padding: 6px 0;
}

.datanoa-mcp-approval-meta-row + .datanoa-mcp-approval-meta-row {
  border-top: 1px solid var(--border, var(--orca-border, rgba(255, 255, 255, 0.12)));
}

.datanoa-mcp-approval-meta-val {
  font-family: var(--mono-font, var(--mono, ui-monospace, monospace));
  font-size: 12px;
  color: var(--text, var(--orca-foreground, #e6e6e6));
  overflow-wrap: anywhere;
  text-align: right;
}

.datanoa-mcp-approval-actions {
  justify-content: flex-end;
  gap: 8px;
}

html.light .datanoa-mcp-backdrop,
body.light .datanoa-mcp-backdrop {
  background: rgba(15, 23, 42, 0.36);
}

html.light .datanoa-mcp-modal,
body.light .datanoa-mcp-modal,
html.light .datanoa-mcp-approval-modal,
body.light .datanoa-mcp-approval-modal {
  border-color: var(--border-strong, var(--border, rgba(15, 23, 42, 0.16)));
  background: var(--popover, var(--orca-popover, #ffffff));
  color: var(--text, var(--orca-foreground, #09090b));
  box-shadow: var(--menu-shadow, 0 10px 28px rgba(15, 23, 42, 0.16));
}

html.light .datanoa-mcp-head,
body.light .datanoa-mcp-head,
html.light .datanoa-mcp-footer,
body.light .datanoa-mcp-footer {
  background: var(--card, var(--surface, #f4f4f5));
  border-color: var(--border, rgba(15, 23, 42, 0.12));
}

html.light .datanoa-mcp-tabs,
body.light .datanoa-mcp-tabs {
  background: var(--bg, #ffffff);
  border-color: var(--border, rgba(15, 23, 42, 0.12));
}

html.light .datanoa-mcp-tab.is-active,
body.light .datanoa-mcp-tab.is-active {
  background: var(--surface, #f4f4f5);
  border-color: var(--border-strong, rgba(15, 23, 42, 0.18));
}

html.light .datanoa-mcp-card,
body.light .datanoa-mcp-card,
html.light .datanoa-mcp-subcard,
body.light .datanoa-mcp-subcard,
html.light .datanoa-mcp-folder-group,
body.light .datanoa-mcp-folder-group,
html.light .datanoa-mcp-check-list,
body.light .datanoa-mcp-check-list,
html.light .datanoa-mcp-tool-item,
body.light .datanoa-mcp-tool-item,
html.light .datanoa-mcp-endpoint-code,
body.light .datanoa-mcp-endpoint-code,
html.light .datanoa-mcp-token-value,
body.light .datanoa-mcp-token-value,
html.light .datanoa-mcp-code-block,
body.light .datanoa-mcp-code-block,
html.light .datanoa-mcp-filter-pill,
body.light .datanoa-mcp-filter-pill {
  background: var(--surface, #f8fafc);
  border-color: var(--border, rgba(15, 23, 42, 0.14));
}

html.light .datanoa-mcp-filter-pill.is-active,
body.light .datanoa-mcp-filter-pill.is-active {
  background: var(--card, #e4e4e7);
  border-color: var(--border-strong, rgba(15, 23, 42, 0.22));
}

.datanoa-mcp-backdrop[hidden],
.datanoa-mcp-modal[hidden],
.datanoa-mcp-modal [hidden],
.datanoa-mcp-approval-modal[hidden],
.datanoa-mcp-approval-modal [hidden],
.datanoa-mcp-btn[hidden] {
  display: none !important;
}

@media (max-width: 520px) {
  .datanoa-mcp-modal {
    width: 96vw;
    max-height: 92vh;
  }
  .datanoa-mcp-tabs {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .datanoa-mcp-copy-row {
    flex-direction: column;
  }
  .datanoa-mcp-tools-toolbar {
    flex-direction: column;
    align-items: stretch;
  }
}

@media (prefers-reduced-motion: reduce) {
  .datanoa-mcp-modal *,
  .datanoa-mcp-approval-modal * {
    transition: none !important;
  }
}
`

let mcpModalSeq = 0

function ensureStylesInjected() {
  if (typeof document === 'undefined' || !document.head) return
  if (typeof document.getElementById === 'function' && document.getElementById(STYLE_ELEMENT_ID)) {
    return
  }
  const style = document.createElement('style')
  style.id = STYLE_ELEMENT_ID
  style.textContent = SHARED_MCP_CSS
  document.head.appendChild(style)
}

function isDocumentVisible() {
  if (typeof document === 'undefined') return true
  if (typeof document.visibilityState !== 'string') return true
  return document.visibilityState === 'visible'
}

function getNormalizedProfiles(profiles) {
  return (Array.isArray(profiles) ? profiles : []).filter((p) => Boolean(p?.id))
}

function hasFolderedProfiles(items) {
  return items.some((p) => typeof p?.folder === 'string' && p.folder.trim().length > 0)
}

function isVisibleFocusable(el, boundaryEl) {
  if (!el || el.hidden || el.disabled) return false
  let node = el
  while (node && node !== boundaryEl) {
    if (node.hidden) return false
    if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
      const st = window.getComputedStyle(node)
      if (st.display === 'none' || st.visibility === 'hidden') return false
    } else if (node.style?.display === 'none' || node.style?.visibility === 'hidden') {
      return false
    }
    node = node.parentElement
  }
  return typeof el.focus === 'function'
}

function createSvg(tag, attrs) {
  const el = document.createElementNS(SVG_NS, tag)
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, v)
  }
  return el
}

/**
 * Crisp Lucide-style server SVG icon for Studio status bar and MCP modal header.
 */
export function createMcpServerIconSvg(size = 12) {
  const dim = String(Number.isFinite(size) && size > 0 ? size : 12)
  const svg = createSvg('svg', {
    width: dim,
    height: dim,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.9',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
    class: 'datanoa-mcp-icon',
  })
  svg.append(
    createSvg('rect', { x: '3', y: '4', width: '18', height: '6', rx: '2' }),
    createSvg('rect', { x: '3', y: '14', width: '18', height: '6', rx: '2' }),
    createSvg('line', { x1: '7', y1: '7', x2: '7.01', y2: '7' }),
    createSvg('line', { x1: '7', y1: '17', x2: '7.01', y2: '17' })
  )
  return svg
}

function createShieldCheckIconSvg(size = 15) {
  const dim = String(Number.isFinite(size) && size > 0 ? size : 15)
  const svg = createSvg('svg', {
    width: dim,
    height: dim,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.8',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
    class: 'datanoa-mcp-head-icon',
  })
  svg.append(
    createSvg('path', { d: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z' }),
    createSvg('polyline', { points: '9 12 11 14 15 10' })
  )
  return svg
}

function createFolderChevronSvg() {
  const svg = document.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('class', 'datanoa-mcp-folder-chevron')
  svg.setAttribute('width', '12')
  svg.setAttribute('height', '12')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('fill', 'none')
  svg.setAttribute('stroke', 'currentColor')
  svg.setAttribute('stroke-width', '2')
  svg.setAttribute('stroke-linecap', 'round')
  svg.setAttribute('stroke-linejoin', 'round')
  svg.setAttribute('aria-hidden', 'true')
  const polyline = document.createElementNS(SVG_NS, 'polyline')
  polyline.setAttribute('points', '6 9 12 15 18 9')
  svg.appendChild(polyline)
  return svg
}

function createFolderIconSvg() {
  const svg = createSvg('svg', {
    width: '12',
    height: '12',
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.8',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
    class: 'datanoa-mcp-folder-icon',
  })
  svg.append(
    createSvg('path', {
      d: 'M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z',
    })
  )
  return svg
}

function fallbackCopyToClipboard(text) {
  if (typeof navigator !== 'undefined' && typeof navigator.clipboard?.writeText === 'function') {
    return navigator.clipboard.writeText(String(text ?? '')).then(
      () => true,
      () => false
    )
  }
  return Promise.resolve(false)
}

function getAccessLabel(access) {
  if (access === 'readWrite') return t('panel.mcp.accessReadWrite')
  if (access === 'readOnly') return t('panel.mcp.accessReadOnly')
  return t('panel.mcp.accessBlocked')
}

function getUnsupportedHint(profile) {
  if (typeof profile?.unsupportedReason === 'string' && profile.unsupportedReason.trim()) {
    return profile.unsupportedReason.trim()
  }
  return t(resolveMcpUnsupportedHintKey(profile))
}

function renderMcpHighlightedText(targetEl, text) {
  const segments = tokenizeMcpHighlightSegments(text)
  if (segments.length === 0) {
    targetEl.textContent = ''
    return
  }
  const nodes = []
  for (const seg of segments) {
    if (seg.kind === 'plain') {
      nodes.push(document.createTextNode(seg.text))
    } else {
      const span = document.createElement(seg.kind === 'strong' ? 'strong' : 'span')
      span.className = seg.kind === 'strong' ? 'datanoa-mcp-hl-lead' : 'datanoa-mcp-inline-token'
      span.textContent = seg.text
      nodes.push(span)
    }
  }
  targetEl.replaceChildren(...nodes)
}

function getToolModeBadgeLabel(tool) {
  if (tool.category === 'catalog') return t('panel.mcp.toolsFilterCatalog')
  if (tool.requiresApproval || tool.category === 'write') {
    return t('panel.mcp.toolModeWriteApproval')
  }
  return t('panel.mcp.accessReadOnly')
}

/**
 * Open the 4-tab Connect-style Local MCP Settings modal (Server, Connections, Clients, Tools).
 */
export async function openSharedMcpSettingsModal(options) {
  if (typeof document === 'undefined' || !document.body) return
  ensureStylesInjected()

  const { rpc, copyText, mountModal, closeModal, onStatusUpdated } = options || {}
  const modalUid = `datanoa-mcp-modal-${++mcpModalSeq}`
  const previousActiveElement = document.activeElement || null

  let snapshot = null
  let busy = false
  let disposed = false
  let loadSeq = 0
  let revealedToken = ''
  let guideExpanded = true
  let noteDetailsExpanded = false
  let activeTab = 'server'
  let profilesSearchQuery = ''
  let clientProfilesSearchQuery = ''
  let toolsSearchQuery = ''
  let toolsCategory = 'all'
  let pendingRevokeClientId = null
  const selectedClientProfileIds = new Set()
  const collapsedPolicyFolders = new Set()
  const collapsedClientFolders = new Set()
  const copyResetTimers = new Map()
  let standaloneBackdrop = null
  let windowKeyHandler = null
  let unsubLocale = null

  const card = document.createElement('div')
  card.className = 'datanoa-mcp-modal'
  card.setAttribute('role', 'dialog')
  card.setAttribute('aria-modal', 'true')
  card.tabIndex = -1

  // Header
  const head = document.createElement('div')
  head.className = 'datanoa-mcp-head'

  const headLeft = document.createElement('div')
  headLeft.className = 'datanoa-mcp-head-left'
  const headIcon = createMcpServerIconSvg(15)
  headIcon.classList.add('datanoa-mcp-head-icon')
  const titleEl = document.createElement('h3')
  titleEl.id = `${modalUid}-title`
  titleEl.className = 'datanoa-mcp-title'
  card.setAttribute('aria-labelledby', titleEl.id)
  headLeft.append(headIcon, titleEl)

  const headRight = document.createElement('div')
  headRight.className = 'datanoa-mcp-head-right'
  const statusBadgeEl = document.createElement('span')
  statusBadgeEl.className = 'datanoa-mcp-status'
  const headCloseBtn = document.createElement('button')
  headCloseBtn.type = 'button'
  headCloseBtn.className = 'datanoa-mcp-btn is-ghost'
  headCloseBtn.setAttribute('data-mcp-modal-close', '1')
  headRight.append(statusBadgeEl, headCloseBtn)
  head.append(headLeft, headRight)

  // Pinned notice
  const noticeEl = document.createElement('div')
  noticeEl.className = 'datanoa-mcp-notice'
  noticeEl.setAttribute('role', 'status')
  noticeEl.hidden = true

  // 4-tab bar
  const tabsBar = document.createElement('div')
  tabsBar.className = 'datanoa-mcp-tabs'
  tabsBar.setAttribute('role', 'tablist')

  const tabRefs = new Map()
  const tabDefs = [
    { id: 'server', labelKey: 'panel.mcp.tabServer', withCount: false },
    { id: 'connections', labelKey: 'panel.mcp.tabConnections', withCount: true },
    { id: 'clients', labelKey: 'panel.mcp.tabClients', withCount: true },
    { id: 'tools', labelKey: 'panel.mcp.tabTools', withCount: true },
  ]
  for (const def of tabDefs) {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.id = `${modalUid}-tab-${def.id}`
    btn.className = `datanoa-mcp-tab${def.id === activeTab ? ' is-active' : ''}`
    btn.setAttribute('role', 'tab')
    btn.dataset.mcpTab = def.id
    btn.setAttribute('aria-selected', def.id === activeTab ? 'true' : 'false')
    btn.setAttribute('aria-controls', `${modalUid}-panel-${def.id}`)
    btn.tabIndex = def.id === activeTab ? 0 : -1
    const labelSpan = document.createElement('span')
    btn.appendChild(labelSpan)
    let countSpan = null
    if (def.withCount) {
      countSpan = document.createElement('span')
      countSpan.className = 'datanoa-mcp-tab-count'
      countSpan.textContent = def.id === 'tools' ? String(MCP_TOOL_CATALOG.length) : '0'
      btn.appendChild(countSpan)
    }
    tabsBar.appendChild(btn)
    tabRefs.set(def.id, { btn, labelSpan, countSpan, labelKey: def.labelKey })
  }

  // Scrollable body
  const body = document.createElement('div')
  body.className = 'datanoa-mcp-body'

  const panelRefs = new Map()
  for (const id of MCP_TABS) {
    const panel = document.createElement('div')
    panel.id = `${modalUid}-panel-${id}`
    panel.className = 'datanoa-mcp-tab-panel'
    panel.setAttribute('role', 'tabpanel')
    panel.setAttribute('aria-labelledby', `${modalUid}-tab-${id}`)
    panel.dataset.mcpPanel = id
    panel.hidden = id !== activeTab
    body.appendChild(panel)
    panelRefs.set(id, panel)
  }

  // --- Tab 1: Server ---
  const serverPanel = panelRefs.get('server')

  const serverCard = document.createElement('section')
  serverCard.className = 'datanoa-mcp-card'
  const serverCardHead = document.createElement('div')
  serverCardHead.className = 'datanoa-mcp-card-head'
  const serverCardTitle = document.createElement('span')
  serverCardTitle.className = 'datanoa-mcp-card-title'
  const bindPillEl = document.createElement('span')
  bindPillEl.className = 'datanoa-mcp-pill'
  bindPillEl.dataset.tone = 'neutral'
  serverCardHead.append(serverCardTitle, bindPillEl)

  const serverRow = document.createElement('div')
  serverRow.className = 'datanoa-mcp-server-row'
  const enableLabel = document.createElement('label')
  enableLabel.className = 'datanoa-mcp-checkbox-row'
  const enabledCheckbox = document.createElement('input')
  enabledCheckbox.type = 'checkbox'
  enabledCheckbox.setAttribute('data-mcp-field', 'enabled')
  const enableTextEl = document.createElement('span')
  enableLabel.append(enabledCheckbox, enableTextEl)

  const serverControls = document.createElement('div')
  serverControls.className = 'datanoa-mcp-server-controls'
  const portField = document.createElement('label')
  portField.className = 'datanoa-mcp-port-field'
  const portLabelEl = document.createElement('span')
  portLabelEl.className = 'datanoa-mcp-field-label'
  const portInput = document.createElement('input')
  portInput.type = 'number'
  portInput.className = 'datanoa-mcp-input datanoa-mcp-port-input'
  portInput.min = String(MIN_PORT)
  portInput.max = String(MAX_PORT)
  portInput.step = '1'
  portInput.setAttribute('data-mcp-field', 'port')
  portField.append(portLabelEl, portInput)

  const saveBtn = document.createElement('button')
  saveBtn.type = 'button'
  saveBtn.className = 'datanoa-mcp-btn is-primary'
  saveBtn.setAttribute('data-mcp-action', 'save')
  serverControls.append(portField, saveBtn)
  serverRow.append(enableLabel, serverControls)

  const autoApproveBlock = document.createElement('div')
  autoApproveBlock.className = 'datanoa-mcp-auto-approve-block'
  const autoApproveLabel = document.createElement('label')
  autoApproveLabel.className = 'datanoa-mcp-checkbox-row'
  const autoApproveCheckbox = document.createElement('input')
  autoApproveCheckbox.type = 'checkbox'
  autoApproveCheckbox.setAttribute('data-mcp-field', 'autoApproveWrites')
  const autoApproveTextEl = document.createElement('span')
  autoApproveLabel.append(autoApproveCheckbox, autoApproveTextEl)
  const autoApproveWarn = document.createElement('div')
  autoApproveWarn.className = 'datanoa-mcp-note datanoa-mcp-auto-approve-warn'
  autoApproveWarn.setAttribute('role', 'note')
  autoApproveWarn.dataset.tone = 'warn'
  const autoApproveWarnHead = document.createElement('div')
  autoApproveWarnHead.className = 'datanoa-mcp-note-head'
  const autoApproveWarnDot = document.createElement('span')
  autoApproveWarnDot.className = 'datanoa-mcp-note-dot'
  autoApproveWarnDot.setAttribute('aria-hidden', 'true')
  const autoApproveWarnText = document.createElement('span')
  autoApproveWarnText.className = 'datanoa-mcp-auto-approve-warn-text'
  autoApproveWarnHead.append(autoApproveWarnDot, autoApproveWarnText)
  autoApproveWarn.append(autoApproveWarnHead)
  autoApproveBlock.append(autoApproveLabel, autoApproveWarn)

  const endpointBox = document.createElement('div')
  endpointBox.className = 'datanoa-mcp-field'
  const endpointLabelEl = document.createElement('span')
  endpointLabelEl.className = 'datanoa-mcp-field-label'
  const endpointCopyRow = document.createElement('div')
  endpointCopyRow.className = 'datanoa-mcp-copy-row'
  const endpointValueEl = document.createElement('code')
  endpointValueEl.className = 'datanoa-mcp-endpoint-code'
  endpointValueEl.tabIndex = 0
  const copyEndpointBtn = document.createElement('button')
  copyEndpointBtn.type = 'button'
  copyEndpointBtn.className = 'datanoa-mcp-btn'
  copyEndpointBtn.setAttribute('data-mcp-action', 'copy-endpoint')
  copyEndpointBtn.disabled = true
  endpointCopyRow.append(endpointValueEl, copyEndpointBtn)
  const headerGuideEl = document.createElement('p')
  headerGuideEl.className = 'datanoa-mcp-hint'
  endpointBox.append(endpointLabelEl, endpointCopyRow, headerGuideEl)
  serverCard.append(serverCardHead, serverRow, autoApproveBlock, endpointBox)

  // Collapsible Quick Client Config
  const guideGroup = document.createElement('div')
  guideGroup.className = 'datanoa-mcp-collapsible is-expanded'
  const guideToggleBtn = document.createElement('button')
  guideToggleBtn.type = 'button'
  guideToggleBtn.className = 'datanoa-mcp-collapsible-head'
  guideToggleBtn.setAttribute('aria-expanded', 'true')
  guideToggleBtn.setAttribute('aria-controls', `${modalUid}-guide-body`)
  const guideChevron = document.createElement('span')
  guideChevron.className = 'datanoa-mcp-collapsible-chevron'
  guideChevron.setAttribute('aria-hidden', 'true')
  guideChevron.textContent = '\u25B8'
  const guideTitleEl = document.createElement('span')
  guideTitleEl.className = 'datanoa-mcp-collapsible-title'
  const guideSummaryEl = document.createElement('span')
  guideSummaryEl.className = 'datanoa-mcp-collapsible-summary'
  guideToggleBtn.append(guideChevron, guideTitleEl, guideSummaryEl)

  const guideBody = document.createElement('div')
  guideBody.id = `${modalUid}-guide-body`
  guideBody.className = 'datanoa-mcp-collapsible-body'
  guideBody.hidden = false
  const snippetHead = document.createElement('div')
  snippetHead.className = 'datanoa-mcp-field-head'
  const snippetLabelEl = document.createElement('span')
  snippetLabelEl.className = 'datanoa-mcp-field-label'
  const copyConfigBtn = document.createElement('button')
  copyConfigBtn.type = 'button'
  copyConfigBtn.className = 'datanoa-mcp-btn'
  copyConfigBtn.setAttribute('data-mcp-action', 'copy-config')
  snippetHead.append(snippetLabelEl, copyConfigBtn)
  const configSnippetEl = document.createElement('pre')
  configSnippetEl.className = 'datanoa-mcp-code-block'
  const guideRulesList = document.createElement('ul')
  guideRulesList.className = 'datanoa-mcp-bullet-list'
  const guideRule1 = document.createElement('li')
  const guideRule2 = document.createElement('li')
  const guideRule3 = document.createElement('li')
  guideRulesList.append(guideRule1, guideRule2, guideRule3)
  guideBody.append(snippetHead, configSnippetEl, guideRulesList)
  guideGroup.append(guideToggleBtn, guideBody)

  // Security overview & database compatibility note
  const overviewNote = document.createElement('div')
  overviewNote.className = 'datanoa-mcp-note datanoa-mcp-overview-note'
  overviewNote.setAttribute('role', 'note')
  overviewNote.dataset.tone = 'info'
  const overviewHead = document.createElement('div')
  overviewHead.className = 'datanoa-mcp-note-head'
  const overviewDot = document.createElement('span')
  overviewDot.className = 'datanoa-mcp-note-dot'
  overviewDot.setAttribute('aria-hidden', 'true')
  const overviewTitleEl = document.createElement('span')
  overviewHead.append(overviewDot, overviewTitleEl)
  const overviewList = document.createElement('ul')
  overviewList.className = 'datanoa-mcp-bullet-list'
  const overviewAuthLi = document.createElement('li')
  const overviewPoliciesLi = document.createElement('li')
  const overviewEligibilityLi = document.createElement('li')
  overviewList.append(overviewAuthLi, overviewPoliciesLi, overviewEligibilityLi)

  const compatBlock = document.createElement('div')
  compatBlock.className = 'datanoa-mcp-compat-block'
  const compatReqRow = document.createElement('div')
  compatReqRow.className = 'datanoa-mcp-compat-row'
  const compatRulesLabelEl = document.createElement('span')
  compatRulesLabelEl.className = 'datanoa-mcp-compat-label'
  const compatReqChips = document.createElement('div')
  compatReqChips.className = 'datanoa-mcp-req-chips'
  const reqChipDefs = [
    'panel.mcp.compatChipGlobal',
    'panel.mcp.compatChipNoSsh',
    'panel.mcp.compatChipNoOptions',
    'panel.mcp.compatChipSaved',
  ]
  const compatReqChipEls = reqChipDefs.map((key) => {
    const chip = document.createElement('span')
    chip.className = 'datanoa-mcp-req-chip'
    compatReqChips.appendChild(chip)
    return { el: chip, key }
  })
  compatReqRow.append(compatRulesLabelEl, compatReqChips)

  const supportedGroup = document.createElement('div')
  supportedGroup.className = 'datanoa-mcp-engine-group'
  const supportedHead = document.createElement('div')
  supportedHead.className = 'datanoa-mcp-engine-head'
  const supportedDot = document.createElement('span')
  supportedDot.className = 'datanoa-mcp-engine-dot is-supported'
  supportedDot.setAttribute('aria-hidden', 'true')
  const compatSupportedHeadingEl = document.createElement('span')
  supportedHead.append(supportedDot, compatSupportedHeadingEl)
  const supportedChips = document.createElement('div')
  supportedChips.className = 'datanoa-mcp-engine-chips'
  for (const entry of MCP_SUPPORTED_ENGINE_LIST) {
    const chip = document.createElement('span')
    chip.className = 'datanoa-mcp-engine-chip is-supported'
    chip.dataset.engine = entry.id
    chip.textContent = entry.label || ''
    supportedChips.appendChild(chip)
  }
  supportedGroup.append(supportedHead, supportedChips)

  const unsupportedGroup = document.createElement('div')
  unsupportedGroup.className = 'datanoa-mcp-engine-group'
  const unsupportedHead = document.createElement('div')
  unsupportedHead.className = 'datanoa-mcp-engine-head'
  const unsupportedDot = document.createElement('span')
  unsupportedDot.className = 'datanoa-mcp-engine-dot is-unsupported'
  unsupportedDot.setAttribute('aria-hidden', 'true')
  const compatUnsupportedHeadingEl = document.createElement('span')
  unsupportedHead.append(unsupportedDot, compatUnsupportedHeadingEl)
  const unsupportedChips = document.createElement('div')
  unsupportedChips.className = 'datanoa-mcp-engine-chips'
  const dynamicEngineChipEls = []
  for (const entry of MCP_UNSUPPORTED_ENGINE_LIST) {
    const chip = document.createElement('span')
    chip.className = 'datanoa-mcp-engine-chip is-unsupported'
    chip.dataset.engine = entry.id
    if (entry.labelKey) {
      dynamicEngineChipEls.push({ el: chip, key: entry.labelKey })
    } else {
      chip.textContent = entry.label || ''
    }
    unsupportedChips.appendChild(chip)
  }
  unsupportedGroup.append(unsupportedHead, unsupportedChips)

  const noteDetailsGroup = document.createElement('div')
  noteDetailsGroup.className = 'datanoa-mcp-note-details'
  const noteDetailsBtn = document.createElement('button')
  noteDetailsBtn.type = 'button'
  noteDetailsBtn.className = 'datanoa-mcp-note-details-btn'
  noteDetailsBtn.setAttribute('aria-expanded', 'false')
  noteDetailsBtn.setAttribute('aria-controls', `${modalUid}-note-details-body`)
  const noteDetailsChevron = document.createElement('span')
  noteDetailsChevron.className = 'datanoa-mcp-note-details-chevron'
  noteDetailsChevron.setAttribute('aria-hidden', 'true')
  noteDetailsChevron.textContent = '\u25B8'
  const noteDetailsLabelEl = document.createElement('span')
  noteDetailsBtn.append(noteDetailsChevron, noteDetailsLabelEl)

  const noteDetailsBody = document.createElement('div')
  noteDetailsBody.id = `${modalUid}-note-details-body`
  noteDetailsBody.className = 'datanoa-mcp-note-details-body'
  noteDetailsBody.hidden = true
  const noteDetailsList = document.createElement('ul')
  noteDetailsList.className = 'datanoa-mcp-bullet-list'
  const compatRuleKeys = [
    'panel.mcp.compatRuleNetworkSql',
    'panel.mcp.compatRuleSqlite',
    'panel.mcp.compatRuleCloud',
    'panel.mcp.compatRuleNosql',
  ]
  const compatRuleItems = compatRuleKeys.map((key) => {
    const li = document.createElement('li')
    noteDetailsList.appendChild(li)
    return { el: li, key }
  })
  noteDetailsBody.appendChild(noteDetailsList)
  noteDetailsGroup.append(noteDetailsBtn, noteDetailsBody)

  compatBlock.append(compatReqRow, supportedGroup, unsupportedGroup, noteDetailsGroup)
  overviewNote.append(overviewHead, overviewList, compatBlock)

  serverPanel.append(serverCard, overviewNote, guideGroup)

  // --- Tab 2: Connections ---
  const connectionsPanel = panelRefs.get('connections')
  const profilesCard = document.createElement('section')
  profilesCard.className = 'datanoa-mcp-card'
  const profilesCardHead = document.createElement('div')
  profilesCardHead.className = 'datanoa-mcp-card-head'
  const profilesTitleEl = document.createElement('span')
  profilesTitleEl.className = 'datanoa-mcp-card-title'
  const profilesCountPill = document.createElement('span')
  profilesCountPill.className = 'datanoa-mcp-pill'
  profilesCountPill.dataset.tone = 'neutral'
  profilesCardHead.append(profilesTitleEl, profilesCountPill)
  const profilesCaptionRow = document.createElement('div')
  profilesCaptionRow.className = 'datanoa-mcp-caption-row'
  const profilesCaptionEl = document.createElement('p')
  profilesCaptionEl.className = 'datanoa-mcp-hint'
  const viewCompatBtn = document.createElement('button')
  viewCompatBtn.type = 'button'
  viewCompatBtn.className = 'datanoa-mcp-link-btn'
  viewCompatBtn.setAttribute('data-mcp-action', 'view-compat')
  profilesCaptionRow.append(profilesCaptionEl, viewCompatBtn)
  const profilesSearchRow = document.createElement('div')
  profilesSearchRow.className = 'datanoa-mcp-search-row'
  const profilesSearchInput = document.createElement('input')
  profilesSearchInput.type = 'search'
  profilesSearchInput.className = 'datanoa-mcp-input'
  profilesSearchInput.autocomplete = 'off'
  profilesSearchInput.setAttribute('data-mcp-search', 'profiles')
  const profilesToggleFoldersBtn = document.createElement('button')
  profilesToggleFoldersBtn.type = 'button'
  profilesToggleFoldersBtn.className = 'datanoa-mcp-btn is-ghost datanoa-mcp-folder-toggle-all-btn'
  profilesToggleFoldersBtn.setAttribute('data-mcp-action', 'toggle-policy-folders')
  profilesToggleFoldersBtn.hidden = true
  profilesSearchRow.append(profilesSearchInput, profilesToggleFoldersBtn)
  const profilesListEl = document.createElement('div')
  profilesListEl.className = 'datanoa-mcp-list'
  profilesCard.append(profilesCardHead, profilesCaptionRow, profilesSearchRow, profilesListEl)
  connectionsPanel.appendChild(profilesCard)

  // --- Tab 3: Clients ---
  const clientsPanel = panelRefs.get('clients')

  const tokenRevealBox = document.createElement('div')
  tokenRevealBox.className = 'datanoa-mcp-token-box'
  tokenRevealBox.setAttribute('role', 'region')
  tokenRevealBox.hidden = true
  const tokenHead = document.createElement('div')
  tokenHead.className = 'datanoa-mcp-token-head'
  const tokenTitleEl = document.createElement('span')
  tokenTitleEl.id = `${modalUid}-token-title`
  tokenTitleEl.className = 'datanoa-mcp-card-title'
  tokenRevealBox.setAttribute('aria-labelledby', tokenTitleEl.id)
  const tokenActions = document.createElement('div')
  tokenActions.className = 'datanoa-mcp-token-actions'
  const tokenCopyBtn = document.createElement('button')
  tokenCopyBtn.type = 'button'
  tokenCopyBtn.className = 'datanoa-mcp-btn is-primary'
  tokenCopyBtn.setAttribute('data-mcp-action', 'copy-token')
  const tokenDismissBtn = document.createElement('button')
  tokenDismissBtn.type = 'button'
  tokenDismissBtn.className = 'datanoa-mcp-btn is-ghost'
  tokenDismissBtn.setAttribute('data-mcp-action', 'dismiss-token')
  tokenActions.append(tokenCopyBtn, tokenDismissBtn)
  tokenHead.append(tokenTitleEl, tokenActions)
  const tokenWarnEl = document.createElement('p')
  tokenWarnEl.className = 'datanoa-mcp-hint'
  const tokenValueEl = document.createElement('code')
  tokenValueEl.className = 'datanoa-mcp-token-value'
  tokenValueEl.tabIndex = 0
  tokenValueEl.setAttribute('role', 'textbox')
  tokenValueEl.setAttribute('aria-readonly', 'true')
  tokenRevealBox.append(tokenHead, tokenWarnEl, tokenValueEl)

  const createClientCard = document.createElement('div')
  createClientCard.className = 'datanoa-mcp-subcard'
  const createClientTitleEl = document.createElement('div')
  createClientTitleEl.className = 'datanoa-mcp-card-title'

  const clientNameField = document.createElement('label')
  clientNameField.className = 'datanoa-mcp-field'
  const clientNameLabelEl = document.createElement('span')
  clientNameLabelEl.className = 'datanoa-mcp-field-label'
  const clientLabelInput = document.createElement('input')
  clientLabelInput.type = 'text'
  clientLabelInput.maxLength = 80
  clientLabelInput.autocomplete = 'off'
  clientLabelInput.className = 'datanoa-mcp-input'
  clientLabelInput.setAttribute('data-mcp-field', 'client-label')
  clientNameField.append(clientNameLabelEl, clientLabelInput)

  const clientProfilesField = document.createElement('div')
  clientProfilesField.className = 'datanoa-mcp-field'
  const clientProfilesHead = document.createElement('div')
  clientProfilesHead.className = 'datanoa-mcp-field-head'
  const allowedProfilesLabelEl = document.createElement('span')
  allowedProfilesLabelEl.className = 'datanoa-mcp-field-label'
  const clientProfilesActions = document.createElement('div')
  clientProfilesActions.className = 'datanoa-mcp-field-actions'
  const clientSelectAllBtn = document.createElement('button')
  clientSelectAllBtn.type = 'button'
  clientSelectAllBtn.className = 'datanoa-mcp-btn is-ghost datanoa-mcp-select-all-btn'
  clientSelectAllBtn.setAttribute('data-mcp-action', 'toggle-select-all')
  const clientSelectedPill = document.createElement('span')
  clientSelectedPill.className = 'datanoa-mcp-pill'
  clientSelectedPill.hidden = true
  clientProfilesActions.append(clientSelectAllBtn, clientSelectedPill)
  clientProfilesHead.append(allowedProfilesLabelEl, clientProfilesActions)

  const clientProfilesSearchRow = document.createElement('div')
  clientProfilesSearchRow.className = 'datanoa-mcp-search-row'
  const clientProfilesSearchInput = document.createElement('input')
  clientProfilesSearchInput.type = 'search'
  clientProfilesSearchInput.className = 'datanoa-mcp-input'
  clientProfilesSearchInput.autocomplete = 'off'
  clientProfilesSearchInput.setAttribute('data-mcp-search', 'client-profiles')
  const clientToggleFoldersBtn = document.createElement('button')
  clientToggleFoldersBtn.type = 'button'
  clientToggleFoldersBtn.className = 'datanoa-mcp-btn is-ghost datanoa-mcp-folder-toggle-all-btn'
  clientToggleFoldersBtn.setAttribute('data-mcp-action', 'toggle-client-folders')
  clientToggleFoldersBtn.hidden = true
  clientProfilesSearchRow.append(clientProfilesSearchInput, clientToggleFoldersBtn)
  const clientProfilesListEl = document.createElement('div')
  clientProfilesListEl.className = 'datanoa-mcp-check-list'
  const clientProfilesHintEl = document.createElement('p')
  clientProfilesHintEl.className = 'datanoa-mcp-hint'
  clientProfilesField.append(
    clientProfilesHead,
    clientProfilesSearchRow,
    clientProfilesListEl,
    clientProfilesHintEl
  )

  const createActions = document.createElement('div')
  createActions.className = 'datanoa-mcp-create-actions'
  const createClientBtn = document.createElement('button')
  createClientBtn.type = 'button'
  createClientBtn.className = 'datanoa-mcp-btn is-primary'
  createClientBtn.setAttribute('data-mcp-action', 'create-client')
  createActions.appendChild(createClientBtn)
  createClientCard.append(createClientTitleEl, clientNameField, clientProfilesField, createActions)

  const clientsCard = document.createElement('section')
  clientsCard.className = 'datanoa-mcp-card'
  const clientsCardHead = document.createElement('div')
  clientsCardHead.className = 'datanoa-mcp-card-head'
  const clientsTitleEl = document.createElement('span')
  clientsTitleEl.className = 'datanoa-mcp-card-title'
  const clientsCountPill = document.createElement('span')
  clientsCountPill.className = 'datanoa-mcp-pill'
  clientsCardHead.append(clientsTitleEl, clientsCountPill)
  const clientsListEl = document.createElement('div')
  clientsListEl.className = 'datanoa-mcp-list'
  clientsCard.append(clientsCardHead, clientsListEl)

  clientsPanel.append(tokenRevealBox, createClientCard, clientsCard)

  // --- Tab 4: Tools ---
  const toolsPanel = panelRefs.get('tools')
  const toolsCard = document.createElement('section')
  toolsCard.className = 'datanoa-mcp-card'
  const toolsCardHead = document.createElement('div')
  toolsCardHead.className = 'datanoa-mcp-card-head'
  const toolsTitleEl = document.createElement('span')
  toolsTitleEl.className = 'datanoa-mcp-card-title'
  const toolsCountPill = document.createElement('span')
  toolsCountPill.className = 'datanoa-mcp-pill'
  toolsCountPill.textContent = String(MCP_TOOL_CATALOG.length)
  toolsCardHead.append(toolsTitleEl, toolsCountPill)
  const toolsCaptionEl = document.createElement('p')
  toolsCaptionEl.className = 'datanoa-mcp-hint'
  const toolsToolbar = document.createElement('div')
  toolsToolbar.className = 'datanoa-mcp-tools-toolbar'
  const toolsSearchInput = document.createElement('input')
  toolsSearchInput.type = 'search'
  toolsSearchInput.className = 'datanoa-mcp-input datanoa-mcp-tools-search'
  toolsSearchInput.autocomplete = 'off'
  toolsSearchInput.setAttribute('data-mcp-search', 'tools')
  const toolsFilterGroup = document.createElement('div')
  toolsFilterGroup.className = 'datanoa-mcp-tool-filters'
  toolsFilterGroup.setAttribute('role', 'group')

  const filterPillRefs = new Map()
  const filterCatDefs = [
    { id: 'all', key: 'panel.mcp.toolsFilterAll' },
    { id: 'catalog', key: 'panel.mcp.toolsFilterCatalog' },
    { id: 'read', key: 'panel.mcp.modeRead' },
    { id: 'write', key: 'panel.mcp.modeWrite' },
  ]
  for (const def of filterCatDefs) {
    const pill = document.createElement('button')
    pill.type = 'button'
    pill.className = `datanoa-mcp-filter-pill${def.id === toolsCategory ? ' is-active' : ''}`
    pill.dataset.mcpToolCat = def.id
    pill.setAttribute('aria-pressed', def.id === toolsCategory ? 'true' : 'false')
    toolsFilterGroup.appendChild(pill)
    filterPillRefs.set(def.id, { pill, key: def.key })
  }
  toolsToolbar.append(toolsSearchInput, toolsFilterGroup)
  const toolsListEl = document.createElement('div')
  toolsListEl.className = 'datanoa-mcp-tools-list'
  toolsCard.append(toolsCardHead, toolsCaptionEl, toolsToolbar, toolsListEl)
  toolsPanel.appendChild(toolsCard)

  // Footer
  const footer = document.createElement('div')
  footer.className = 'datanoa-mcp-footer'
  const footerMetaEl = document.createElement('span')
  footerMetaEl.className = 'datanoa-mcp-footer-meta'
  const doneBtn = document.createElement('button')
  doneBtn.type = 'button'
  doneBtn.className = 'datanoa-mcp-btn'
  doneBtn.setAttribute('data-mcp-modal-close', '1')
  footer.append(footerMetaEl, doneBtn)

  card.append(head, noticeEl, tabsBar, body, footer)

  // --- Helpers ---
  function clearCopyTimers() {
    for (const [btn, entry] of copyResetTimers.entries()) {
      clearTimeout(entry.timerId)
      if (btn) btn.textContent = t(entry.origKey)
    }
    copyResetTimers.clear()
  }

  function setCopyFeedback(btn, origKey) {
    if (!btn) return
    const existing = copyResetTimers.get(btn)
    if (existing) clearTimeout(existing.timerId)
    btn.textContent = t('common.copied')
    const timerId = setTimeout(() => {
      copyResetTimers.delete(btn)
      if (!disposed) btn.textContent = t(origKey)
    }, COPY_FEEDBACK_MS)
    copyResetTimers.set(btn, { timerId, origKey })
  }

  function setNotice(message, tone = 'info') {
    if (!message) {
      noticeEl.textContent = ''
      noticeEl.hidden = true
      noticeEl.className = 'datanoa-mcp-notice'
      return
    }
    noticeEl.textContent = String(message)
    const isSuccess = tone === 'ok' || tone === 'success'
    noticeEl.className =
      tone === 'danger'
        ? 'datanoa-mcp-notice is-danger'
        : isSuccess
          ? 'datanoa-mcp-notice is-success'
          : 'datanoa-mcp-notice'
    noticeEl.setAttribute('role', tone === 'danger' ? 'alert' : 'status')
    noticeEl.hidden = false
  }

  async function performCopy(text, triggerBtn, origKey, successNoticeKey) {
    const val = String(text ?? '')
    if (!val) return false
    let copied = false
    if (typeof copyText === 'function') {
      try {
        const res = await copyText(val)
        copied = res !== false
      } catch {
        copied = false
      }
    } else {
      copied = await fallbackCopyToClipboard(val)
    }
    if (disposed) return copied
    if (copied) {
      setCopyFeedback(triggerBtn, origKey)
      setNotice(t(successNoticeKey), 'success')
    } else {
      setNotice(t('panel.mcp.copyFailed'), 'danger')
    }
    return copied
  }

  function setActiveTab(tabId, focusTab = false) {
    const nextTab = MCP_TABS.includes(tabId) ? tabId : 'server'
    if (nextTab !== 'clients' && pendingRevokeClientId !== null) {
      pendingRevokeClientId = null
      renderClients(snapshot?.clients, snapshot?.profiles)
    }
    activeTab = nextTab
    for (const [id, ref] of tabRefs.entries()) {
      const active = id === nextTab
      ref.btn.classList.toggle('is-active', active)
      ref.btn.setAttribute('aria-selected', active ? 'true' : 'false')
      ref.btn.tabIndex = active ? 0 : -1
      if (focusTab && active && typeof ref.btn.focus === 'function') {
        ref.btn.focus()
      }
    }
    for (const [id, panel] of panelRefs.entries()) {
      panel.hidden = id !== nextTab
    }
  }

  function resolveSnippetEndpoint() {
    const portInputVal = parseValidPort(portInput.value)
    const snapshotPort = parseValidPort(snapshot?.port)
    if (portInputVal !== null && (!snapshot?.endpoint || portInputVal !== snapshotPort)) {
      return `http://127.0.0.1:${portInputVal}/mcp`
    }
    if (snapshot?.endpoint) return String(snapshot.endpoint)
    const fallbackPort = snapshotPort ?? portInputVal ?? DEFAULT_PORT
    return `http://127.0.0.1:${fallbackPort}/mcp`
  }

  function updateConfigSnippet() {
    configSnippetEl.textContent = buildMcpClientConfigJson(resolveSnippetEndpoint(), revealedToken)
  }

  function setGuideExpanded(expanded) {
    guideExpanded = Boolean(expanded)
    guideGroup.classList.toggle('is-expanded', guideExpanded)
    guideToggleBtn.setAttribute('aria-expanded', guideExpanded ? 'true' : 'false')
    guideBody.hidden = !guideExpanded
  }

  function setNoteDetailsExpanded(expanded) {
    noteDetailsExpanded = Boolean(expanded)
    noteDetailsGroup.classList.toggle('is-expanded', noteDetailsExpanded)
    noteDetailsBtn.setAttribute('aria-expanded', noteDetailsExpanded ? 'true' : 'false')
    noteDetailsBody.hidden = !noteDetailsExpanded
  }

  function clearTokenReveal() {
    revealedToken = ''
    tokenValueEl.textContent = ''
    tokenRevealBox.hidden = true
    updateConfigSnippet()
  }

  function showTokenReveal(token) {
    revealedToken = String(token || '')
    if (revealedToken) {
      setActiveTab('clients')
    }
    tokenValueEl.textContent = revealedToken
    tokenRevealBox.hidden = !revealedToken
    if (revealedToken && typeof tokenValueEl.focus === 'function') {
      tokenValueEl.focus()
    }
    updateConfigSnippet()
  }

  function setBusy(nextBusy) {
    busy = Boolean(nextBusy)
    enabledCheckbox.disabled = busy
    autoApproveCheckbox.disabled = busy
    portInput.disabled = busy
    saveBtn.disabled = busy
    createClientBtn.disabled = busy
    for (const sel of profilesListEl.querySelectorAll('.datanoa-mcp-access-select')) {
      sel.disabled = busy || sel.dataset.unsupported === 'true'
    }
    for (const cb of clientProfilesListEl.querySelectorAll('input[type="checkbox"]')) {
      cb.disabled = busy || cb.dataset.ineligible === 'true'
    }
    updateClientSelectedPill()
    for (const btn of clientsListEl.querySelectorAll(
      '[data-mcp-revoke], [data-mcp-revoke-cancel], [data-mcp-revoke-confirm]'
    )) {
      btn.disabled = busy
    }
  }

  function renderStatusBadge(status) {
    const kind = normalizeStatusKind(status)
    statusBadgeEl.dataset.status = kind
    statusBadgeEl.className =
      kind === 'listening'
        ? 'datanoa-mcp-status is-listening'
        : kind === 'error'
          ? 'datanoa-mcp-status is-error'
          : 'datanoa-mcp-status'
    statusBadgeEl.textContent =
      kind === 'listening'
        ? t('panel.mcp.statusListening')
        : kind === 'error'
          ? t('panel.mcp.statusError')
          : t('panel.mcp.statusOff')
  }

  function renderBindPill(snap) {
    const kind = normalizeStatusKind(snap?.status)
    const portNum = parseValidPort(snap?.port) ?? DEFAULT_PORT
    const hostPort = extractHostPort(snap?.endpoint, portNum)
    if (kind === 'listening') {
      bindPillEl.textContent = hostPort
      bindPillEl.dataset.tone = 'ok'
      return
    }
    if (kind === 'error') {
      bindPillEl.textContent = `${hostPort} · ${t('panel.mcp.statusError')}`
      bindPillEl.dataset.tone = 'danger'
      return
    }
    bindPillEl.textContent = t('panel.mcp.endpointUnavailable')
    bindPillEl.dataset.tone = 'neutral'
  }

  function syncSelectedFromDom() {
    for (const cb of clientProfilesListEl.querySelectorAll(
      '.datanoa-mcp-check-item input[type="checkbox"]'
    )) {
      if (cb.dataset.ineligible === 'true' || !cb.checked) {
        selectedClientProfileIds.delete(cb.value)
      } else {
        selectedClientProfileIds.add(cb.value)
      }
    }
  }

  function pruneIneligibleSelected(items) {
    const eligible = new Set(
      items.filter((p) => isProfileEligibleForClient(p)).map((p) => String(p.id))
    )
    for (const id of Array.from(selectedClientProfileIds)) {
      if (!eligible.has(id)) selectedClientProfileIds.delete(id)
    }
  }

  function syncFolderCheckboxes() {
    for (const groupEl of clientProfilesListEl.querySelectorAll('.datanoa-mcp-folder-group')) {
      const folderCb = groupEl.querySelector('.datanoa-mcp-folder-checkbox')
      if (!folderCb) continue
      const itemCbs = Array.from(
        groupEl.querySelectorAll('.datanoa-mcp-check-item input[type="checkbox"]')
      ).filter((cb) => cb.dataset.ineligible !== 'true')
      if (itemCbs.length === 0) {
        folderCb.dataset.ineligible = 'true'
        folderCb.disabled = true
        folderCb.checked = false
        folderCb.indeterminate = false
        continue
      }
      delete folderCb.dataset.ineligible
      folderCb.disabled = busy
      const checkedCount = itemCbs.filter((cb) => selectedClientProfileIds.has(cb.value)).length
      folderCb.checked = checkedCount === itemCbs.length
      folderCb.indeterminate = checkedCount > 0 && checkedCount < itemCbs.length
    }
  }

  function updateClientSelectedPill() {
    const items = getNormalizedProfiles(snapshot?.profiles)
    const allEligible = getEligibleClientProfiles(items, '')
    const visibleEligible = getEligibleClientProfiles(items, clientProfilesSearchQuery)
    if (allEligible.length === 0) {
      clientSelectedPill.textContent = ''
      clientSelectedPill.removeAttribute('aria-label')
      clientSelectedPill.hidden = true
    } else {
      clientSelectedPill.textContent = `${selectedClientProfileIds.size}/${allEligible.length}`
      clientSelectedPill.setAttribute(
        'aria-label',
        t('panel.mcp.clientSelectedCount', { count: selectedClientProfileIds.size })
      )
      clientSelectedPill.hidden = false
    }
    const allVisibleSelected =
      visibleEligible.length > 0 &&
      visibleEligible.every((p) => selectedClientProfileIds.has(String(p.id)))
    clientSelectAllBtn.textContent = allVisibleSelected
      ? t('panel.mcp.clearSelection')
      : t('panel.mcp.selectAll')
    clientSelectAllBtn.dataset.state = allVisibleSelected ? 'clear' : 'select'
    clientSelectAllBtn.disabled = busy || visibleEligible.length === 0
  }

  function handleToggleSelectAllClients() {
    if (busy) return
    const items = getNormalizedProfiles(snapshot?.profiles)
    const visibleEligible = getEligibleClientProfiles(items, clientProfilesSearchQuery)
    if (visibleEligible.length === 0) return
    const allVisibleSelected = visibleEligible.every((p) =>
      selectedClientProfileIds.has(String(p.id))
    )
    for (const profile of visibleEligible) {
      const id = String(profile.id)
      if (allVisibleSelected) {
        selectedClientProfileIds.delete(id)
      } else {
        selectedClientProfileIds.add(id)
      }
    }
    for (const cb of clientProfilesListEl.querySelectorAll(
      '.datanoa-mcp-check-item input[type="checkbox"]'
    )) {
      if (cb.dataset.ineligible !== 'true') {
        cb.checked = selectedClientProfileIds.has(cb.value)
      }
    }
    syncFolderCheckboxes()
    updateClientSelectedPill()
  }

  function buildFolderGroupEl(group, options = {}) {
    const {
      compact = false,
      collapsedSet = null,
      enableSelectAll = false,
      onToggleFolder = null,
    } = options
    const isCollapsed = collapsedSet ? collapsedSet.has(group.key) : false
    const folderLabel = group.isDefault ? t('panel.mcp.ungroupedFolder') : group.folder

    const wrapper = document.createElement('div')
    wrapper.className = compact ? 'datanoa-mcp-folder-group is-compact' : 'datanoa-mcp-folder-group'
    if (isCollapsed) wrapper.classList.add('is-collapsed')
    wrapper.dataset.folderKey = group.key

    const fHead = document.createElement('div')
    fHead.className = 'datanoa-mcp-folder-head'

    if (enableSelectAll) {
      const folderEligibleIds = group.profiles
        .filter((p) => isProfileEligibleForClient(p))
        .map((p) => String(p.id))
      const folderCb = document.createElement('input')
      folderCb.type = 'checkbox'
      folderCb.className = 'datanoa-mcp-folder-checkbox'
      folderCb.setAttribute('aria-label', t('panel.mcp.folderSelectAllAria', { folder: folderLabel }))
      if (folderEligibleIds.length === 0) {
        folderCb.dataset.ineligible = 'true'
        folderCb.disabled = true
      } else {
        folderCb.disabled = busy
        const selectedCount = folderEligibleIds.filter((id) =>
          selectedClientProfileIds.has(id)
        ).length
        folderCb.checked = selectedCount === folderEligibleIds.length
        folderCb.indeterminate = selectedCount > 0 && selectedCount < folderEligibleIds.length
      }
      folderCb.addEventListener('click', (e) => {
        e.stopPropagation()
      })
      folderCb.addEventListener('change', () => {
        if (folderCb.disabled) return
        const shouldSelect = folderCb.checked
        for (const id of folderEligibleIds) {
          if (shouldSelect) {
            selectedClientProfileIds.add(id)
          } else {
            selectedClientProfileIds.delete(id)
          }
        }
        for (const cb of rows.querySelectorAll('.datanoa-mcp-check-item input[type="checkbox"]')) {
          if (cb.dataset.ineligible !== 'true') {
            cb.checked = selectedClientProfileIds.has(cb.value)
          }
        }
        folderCb.indeterminate = false
        updateClientSelectedPill()
      })
      fHead.appendChild(folderCb)
    }

    const toggleBtn = document.createElement('button')
    toggleBtn.type = 'button'
    toggleBtn.className = 'datanoa-mcp-folder-toggle'
    toggleBtn.setAttribute('aria-expanded', isCollapsed ? 'false' : 'true')
    toggleBtn.appendChild(createFolderChevronSvg())
    toggleBtn.appendChild(createFolderIconSvg())

    const fName = document.createElement('span')
    fName.className = 'datanoa-mcp-folder-name'
    fName.textContent = folderLabel
    toggleBtn.appendChild(fName)

    const fCount = document.createElement('span')
    fCount.className = 'datanoa-mcp-folder-count'
    fCount.textContent = String(group.profiles.length)
    toggleBtn.appendChild(fCount)

    const rows = document.createElement('div')
    rows.className = 'datanoa-mcp-folder-rows'
    rows.hidden = isCollapsed

    toggleBtn.addEventListener('click', () => {
      const nextCollapsed = !rows.hidden
      rows.hidden = nextCollapsed
      wrapper.classList.toggle('is-collapsed', nextCollapsed)
      toggleBtn.setAttribute('aria-expanded', nextCollapsed ? 'false' : 'true')
      if (collapsedSet) {
        if (nextCollapsed) collapsedSet.add(group.key)
        else collapsedSet.delete(group.key)
      }
      if (typeof onToggleFolder === 'function') onToggleFolder()
    })

    fHead.appendChild(toggleBtn)
    wrapper.append(fHead, rows)
    return { wrapper, rows }
  }

  function buildProfilePolicyRow(profile) {
    const id = String(profile.id)
    const name = String(profile.name || id)
    const driver = String(profile.driver || '').toUpperCase()
    const supported = profile.supported !== false
    const writable = profile.writable !== false
    const rawAccess = ACCESS_VALUES.includes(profile.access) ? profile.access : 'blocked'
    const access = !writable && rawAccess === 'readWrite' ? 'readOnly' : rawAccess

    const row = document.createElement('div')
    row.className = 'datanoa-mcp-row'

    const info = document.createElement('div')
    info.className = 'datanoa-mcp-row-info'

    const titleLine = document.createElement('div')
    titleLine.className = 'datanoa-mcp-row-title-line'

    const nameEl = document.createElement('span')
    nameEl.className = 'datanoa-mcp-row-title'
    nameEl.textContent = name
    titleLine.appendChild(nameEl)

    if (driver) {
      const enginePill = document.createElement('span')
      enginePill.className = 'datanoa-mcp-tag'
      enginePill.textContent = driver
      titleLine.appendChild(enginePill)
    }

    if (!supported) {
      const unsupPill = document.createElement('span')
      unsupPill.className = 'datanoa-mcp-tag'
      unsupPill.dataset.tone = 'unsupported'
      unsupPill.textContent = t('panel.mcp.unsupportedBadge')
      titleLine.appendChild(unsupPill)
    }
    info.appendChild(titleLine)

    if (!supported) {
      const sub = document.createElement('span')
      sub.className = 'datanoa-mcp-row-sub'
      sub.textContent = getUnsupportedHint(profile)
      info.appendChild(sub)
    } else if (!writable) {
      const sub = document.createElement('span')
      sub.className = 'datanoa-mcp-row-sub'
      sub.textContent = t('panel.mcp.profileReadOnlySourceHint')
      info.appendChild(sub)
    }

    const select = document.createElement('select')
    select.className = 'datanoa-mcp-select datanoa-mcp-access-select'
    select.setAttribute('aria-label', t('panel.mcp.profilePolicyAria', { name }))
    if (!supported) select.dataset.unsupported = 'true'
    select.disabled = !supported || busy
    for (const optVal of ACCESS_VALUES) {
      if (!writable && optVal === 'readWrite') continue
      const opt = document.createElement('option')
      opt.value = optVal
      opt.textContent = getAccessLabel(optVal)
      opt.selected = optVal === access
      select.appendChild(opt)
    }
    select.addEventListener('change', () => {
      void handleProfileAccessChange(id, select.value)
    })

    row.append(info, select)
    return row
  }

  function buildClientCheckItem(profile) {
    const id = String(profile.id)
    const name = String(profile.name || id)
    const driver = String(profile.driver || '').toUpperCase()
    const supported = profile.supported !== false
    const writable = profile.writable !== false
    const rawAccess = ACCESS_VALUES.includes(profile.access) ? profile.access : 'blocked'
    const access = !writable && rawAccess === 'readWrite' ? 'readOnly' : rawAccess
    const canAssign = supported && access !== 'blocked'

    const checkRow = document.createElement('label')
    checkRow.className = canAssign ? 'datanoa-mcp-check-item' : 'datanoa-mcp-check-item is-disabled'

    const cb = document.createElement('input')
    cb.type = 'checkbox'
    cb.value = id
    if (!canAssign) cb.dataset.ineligible = 'true'
    cb.disabled = !canAssign || busy
    cb.checked = canAssign && selectedClientProfileIds.has(id)
    cb.addEventListener('change', () => {
      if (!cb.disabled && cb.checked) {
        selectedClientProfileIds.add(id)
      } else {
        selectedClientProfileIds.delete(id)
      }
      syncFolderCheckboxes()
      updateClientSelectedPill()
    })

    const nameEl = document.createElement('span')
    nameEl.className = 'datanoa-mcp-check-name'
    nameEl.textContent = name

    const badges = document.createElement('span')
    badges.className = 'datanoa-mcp-check-badges'
    if (driver) {
      const eng = document.createElement('span')
      eng.className = 'datanoa-mcp-tag'
      eng.textContent = driver
      badges.appendChild(eng)
    }
    const accTag = document.createElement('span')
    accTag.className = 'datanoa-mcp-tag'
    if (!supported) {
      accTag.dataset.tone = 'unsupported'
      accTag.textContent = t('panel.mcp.unsupportedBadge')
    } else if (access === 'blocked') {
      accTag.dataset.tone = 'blocked'
      accTag.textContent = t('panel.mcp.accessBlocked')
    } else if (access === 'readWrite') {
      accTag.dataset.tone = 'rw'
      accTag.textContent = t('panel.mcp.badgeRw')
      accTag.title = t('panel.mcp.accessReadWrite')
    } else {
      accTag.dataset.tone = 'ro'
      accTag.textContent = t('panel.mcp.badgeRo')
      accTag.title = t('panel.mcp.accessReadOnly')
    }
    badges.appendChild(accTag)

    checkRow.append(cb, nameEl, badges)
    return checkRow
  }

  function syncToggleFoldersButton(btn, listEl, collapsedSet) {
    if (!btn) return
    const groupEls = listEl ? Array.from(listEl.querySelectorAll('.datanoa-mcp-folder-group')) : []
    if (groupEls.length === 0) {
      btn.hidden = true
      return
    }
    btn.hidden = false
    const allCollapsed = groupEls.every((el) => collapsedSet.has(el.dataset.folderKey))
    btn.dataset.state = allCollapsed ? 'collapsed' : 'expanded'
    btn.textContent = allCollapsed
      ? t('panel.mcp.expandAllFolders')
      : t('panel.mcp.collapseAllFolders')
  }

  function handleToggleAllFolders(listEl, collapsedSet, btn) {
    if (!listEl) return
    const groupEls = Array.from(listEl.querySelectorAll('.datanoa-mcp-folder-group'))
    if (groupEls.length === 0) return
    const allCollapsed = groupEls.every((el) => collapsedSet.has(el.dataset.folderKey))
    const nextCollapsed = !allCollapsed
    for (const wrapper of groupEls) {
      const key = wrapper.dataset.folderKey
      if (nextCollapsed) collapsedSet.add(key)
      else collapsedSet.delete(key)
      wrapper.classList.toggle('is-collapsed', nextCollapsed)
      const rows = wrapper.querySelector('.datanoa-mcp-folder-rows')
      if (rows) rows.hidden = nextCollapsed
      const toggleBtn = wrapper.querySelector('.datanoa-mcp-folder-toggle')
      if (toggleBtn) toggleBtn.setAttribute('aria-expanded', nextCollapsed ? 'false' : 'true')
    }
    syncToggleFoldersButton(btn, listEl, collapsedSet)
  }

  function renderProfilePolicyList(items) {
    profilesListEl.replaceChildren()
    if (items.length === 0) {
      const empty = document.createElement('div')
      empty.className = 'datanoa-mcp-empty'
      empty.textContent = t('panel.mcp.noProfiles')
      profilesListEl.appendChild(empty)
      syncToggleFoldersButton(profilesToggleFoldersBtn, profilesListEl, collapsedPolicyFolders)
      return
    }
    const filtered = filterMcpProfiles(items, profilesSearchQuery)
    if (filtered.length === 0) {
      const empty = document.createElement('div')
      empty.className = 'datanoa-mcp-empty'
      empty.textContent = t('panel.mcp.noSearchMatches', { query: profilesSearchQuery.trim() })
      profilesListEl.appendChild(empty)
      syncToggleFoldersButton(profilesToggleFoldersBtn, profilesListEl, collapsedPolicyFolders)
      return
    }
    if (hasFolderedProfiles(items)) {
      const groups = groupMcpProfilesByFolder(filtered)
      for (const group of groups) {
        const { wrapper, rows } = buildFolderGroupEl(group, {
          compact: false,
          collapsedSet: collapsedPolicyFolders,
          enableSelectAll: false,
          onToggleFolder: () =>
            syncToggleFoldersButton(profilesToggleFoldersBtn, profilesListEl, collapsedPolicyFolders),
        })
        for (const profile of group.profiles) {
          rows.appendChild(buildProfilePolicyRow(profile))
        }
        profilesListEl.appendChild(wrapper)
      }
      syncToggleFoldersButton(profilesToggleFoldersBtn, profilesListEl, collapsedPolicyFolders)
      return
    }
    for (const profile of filtered) {
      profilesListEl.appendChild(buildProfilePolicyRow(profile))
    }
    syncToggleFoldersButton(profilesToggleFoldersBtn, profilesListEl, collapsedPolicyFolders)
  }

  function renderClientChecklist(items) {
    clientProfilesListEl.replaceChildren()
    pruneIneligibleSelected(items)
    updateClientSelectedPill()
    clientProfilesHintEl.hidden = items.length === 0

    if (items.length === 0) {
      const empty = document.createElement('div')
      empty.className = 'datanoa-mcp-empty'
      empty.textContent = t('panel.mcp.noProfiles')
      clientProfilesListEl.appendChild(empty)
      syncToggleFoldersButton(clientToggleFoldersBtn, clientProfilesListEl, collapsedClientFolders)
      return
    }
    const filtered = filterMcpProfiles(items, clientProfilesSearchQuery)
    if (filtered.length === 0) {
      const empty = document.createElement('div')
      empty.className = 'datanoa-mcp-empty'
      empty.textContent = t('panel.mcp.noSearchMatches', {
        query: clientProfilesSearchQuery.trim(),
      })
      clientProfilesListEl.appendChild(empty)
      syncToggleFoldersButton(clientToggleFoldersBtn, clientProfilesListEl, collapsedClientFolders)
      return
    }
    if (hasFolderedProfiles(items)) {
      const groups = groupMcpProfilesByFolder(filtered)
      for (const group of groups) {
        const { wrapper, rows } = buildFolderGroupEl(group, {
          compact: true,
          collapsedSet: collapsedClientFolders,
          enableSelectAll: true,
          onToggleFolder: () =>
            syncToggleFoldersButton(clientToggleFoldersBtn, clientProfilesListEl, collapsedClientFolders),
        })
        for (const profile of group.profiles) {
          rows.appendChild(buildClientCheckItem(profile))
        }
        clientProfilesListEl.appendChild(wrapper)
      }
      syncToggleFoldersButton(clientToggleFoldersBtn, clientProfilesListEl, collapsedClientFolders)
      return
    }
    for (const profile of filtered) {
      clientProfilesListEl.appendChild(buildClientCheckItem(profile))
    }
    syncToggleFoldersButton(clientToggleFoldersBtn, clientProfilesListEl, collapsedClientFolders)
  }

  function renderProfiles(profiles) {
    const items = getNormalizedProfiles(profiles)
    const eligible = items.filter((p) => p?.supported !== false).length
    profilesCountPill.textContent = t('panel.mcp.profilesCountPill', {
      eligible,
      total: items.length,
    })
    const connTab = tabRefs.get('connections')
    if (connTab?.countSpan) connTab.countSpan.textContent = String(items.length)
    renderProfilePolicyList(items)
    renderClientChecklist(items)
  }

  function findClientActionButton(attr, clientId) {
    for (const el of clientsListEl.querySelectorAll(`[${attr}]`)) {
      if (el.getAttribute(attr) === clientId) return el
    }
    return null
  }

  function captureFocusedClientAction() {
    if (typeof document === 'undefined') return null
    const activeEl = document.activeElement
    if (!activeEl || typeof activeEl.getAttribute !== 'function') return null
    for (const attr of ['data-mcp-revoke', 'data-mcp-revoke-cancel', 'data-mcp-revoke-confirm']) {
      const clientId = activeEl.getAttribute(attr)
      if (clientId && findClientActionButton(attr, clientId) === activeEl) {
        return { attr, clientId }
      }
    }
    return null
  }

  function restoreFocusedClientAction(action) {
    if (!action) return
    const target = findClientActionButton(action.attr, action.clientId)
    target?.focus?.()
  }

  function buildClientRow(client, profileNameById) {
    const id = String(client.id)
    const label = String(client.label || id)
    const profileIds = Array.isArray(client.profileIds) ? client.profileIds : []
    const profileNames = profileIds.map((pid) => profileNameById.get(String(pid)) || String(pid))

    const row = document.createElement('div')
    row.className = 'datanoa-mcp-row'

    const info = document.createElement('div')
    info.className = 'datanoa-mcp-row-info'
    const cTitle = document.createElement('span')
    cTitle.className = 'datanoa-mcp-row-title'
    cTitle.textContent = label
    const cSub = document.createElement('span')
    cSub.className = 'datanoa-mcp-row-sub'
    cSub.textContent =
      profileNames.length > 0
        ? t('panel.mcp.clientProfilesSummary', { profiles: profileNames.join(', ') })
        : t('panel.mcp.clientNoProfiles')
    info.append(cTitle, cSub)

    if (pendingRevokeClientId !== id) {
      const revokeBtn = document.createElement('button')
      revokeBtn.type = 'button'
      revokeBtn.className = 'datanoa-mcp-btn is-danger'
      revokeBtn.setAttribute('data-mcp-revoke', id)
      revokeBtn.setAttribute('aria-label', t('panel.mcp.revokeClientAria', { label }))
      revokeBtn.textContent = t('panel.mcp.revokeBtn')
      revokeBtn.disabled = busy
      revokeBtn.addEventListener('click', () => {
        if (busy || disposed) return
        pendingRevokeClientId = id
        renderClients(snapshot?.clients, snapshot?.profiles)
        findClientActionButton('data-mcp-revoke-cancel', id)?.focus?.()
      })
      row.append(info, revokeBtn)
      return row
    }

    const confirmGroup = document.createElement('div')
    confirmGroup.className = 'datanoa-mcp-revoke-confirm'
    confirmGroup.setAttribute('role', 'group')
    confirmGroup.setAttribute('aria-label', t('panel.mcp.confirmRevokeAria', { label }))

    const promptEl = document.createElement('span')
    promptEl.className = 'datanoa-mcp-revoke-prompt'
    promptEl.textContent = t('panel.mcp.confirmRevokePrompt')

    const cancelBtn = document.createElement('button')
    cancelBtn.type = 'button'
    cancelBtn.className = 'datanoa-mcp-btn is-ghost'
    cancelBtn.setAttribute('data-mcp-revoke-cancel', id)
    cancelBtn.setAttribute('aria-label', t('panel.mcp.cancelRevokeAria', { label }))
    cancelBtn.textContent = t('common.cancel')
    cancelBtn.disabled = busy
    cancelBtn.addEventListener('click', () => {
      if (busy || disposed) return
      pendingRevokeClientId = null
      renderClients(snapshot?.clients, snapshot?.profiles)
      findClientActionButton('data-mcp-revoke', id)?.focus?.()
    })

    const confirmBtn = document.createElement('button')
    confirmBtn.type = 'button'
    confirmBtn.className = 'datanoa-mcp-btn is-danger-solid'
    confirmBtn.setAttribute('data-mcp-revoke-confirm', id)
    confirmBtn.setAttribute('aria-label', t('panel.mcp.confirmRevokeAria', { label }))
    confirmBtn.textContent = t('panel.mcp.confirmRevokeBtn')
    confirmBtn.disabled = busy
    confirmBtn.addEventListener('click', () => {
      void handleRevokeClient(id)
    })

    confirmGroup.append(promptEl, cancelBtn, confirmBtn)
    row.append(info, confirmGroup)
    return row
  }

  function renderClients(clients, profiles) {
    clientsListEl.replaceChildren()
    const items = (Array.isArray(clients) ? clients : []).filter((c) => Boolean(c?.id))
    clientsCountPill.textContent = `${items.length} / ${MAX_CLIENTS}`
    clientsCountPill.setAttribute(
      'aria-label',
      t('panel.mcp.clientsCountAria', { count: items.length, max: MAX_CLIENTS })
    )
    const clientsTab = tabRefs.get('clients')
    if (clientsTab?.countSpan) clientsTab.countSpan.textContent = String(items.length)

    if (items.length === 0) {
      pendingRevokeClientId = null
      const empty = document.createElement('div')
      empty.className = 'datanoa-mcp-empty'
      empty.textContent = t('panel.mcp.noClients')
      clientsListEl.appendChild(empty)
      return
    }

    if (
      pendingRevokeClientId !== null &&
      !items.some((client) => String(client.id) === pendingRevokeClientId)
    ) {
      pendingRevokeClientId = null
    }

    const profileNameById = new Map()
    for (const p of Array.isArray(profiles) ? profiles : []) {
      if (p?.id) profileNameById.set(String(p.id), String(p.name || p.id))
    }

    for (const client of items) {
      clientsListEl.appendChild(buildClientRow(client, profileNameById))
    }
  }

  function renderTools() {
    toolsListEl.replaceChildren()
    const total = MCP_TOOL_CATALOG.length
    const toolsTab = tabRefs.get('tools')
    if (toolsTab?.countSpan) toolsTab.countSpan.textContent = String(total)

    const query = toolsSearchQuery.trim().toLowerCase()
    const filtered = MCP_TOOL_CATALOG.filter((tool) => {
      if (toolsCategory !== 'all' && tool.category !== toolsCategory) return false
      if (!query) return true
      const desc = String(t(tool.descKey) || '').toLowerCase()
      const badge = String(getToolModeBadgeLabel(tool) || '').toLowerCase()
      return tool.name.toLowerCase().includes(query) || desc.includes(query) || badge.includes(query)
    })

    toolsCountPill.textContent = filtered.length === total ? String(total) : `${filtered.length} / ${total}`

    if (filtered.length === 0) {
      const empty = document.createElement('div')
      empty.className = 'datanoa-mcp-empty'
      empty.textContent = t('panel.mcp.noToolsMatch')
      toolsListEl.appendChild(empty)
      return
    }

    for (const tool of filtered) {
      const item = document.createElement('div')
      item.className = 'datanoa-mcp-tool-item'
      item.dataset.toolName = tool.name
      item.dataset.toolCategory = tool.category

      const tHead = document.createElement('div')
      tHead.className = 'datanoa-mcp-tool-head'

      const nameEl = document.createElement('code')
      nameEl.className = 'datanoa-mcp-tool-name'
      nameEl.textContent = tool.name

      const badge = document.createElement('span')
      badge.className = 'datanoa-mcp-tag'
      badge.dataset.tone = tool.category
      badge.textContent = getToolModeBadgeLabel(tool)
      tHead.append(nameEl, badge)

      const desc = document.createElement('p')
      desc.className = 'datanoa-mcp-tool-desc'
      desc.textContent = t(tool.descKey)

      item.append(tHead, desc)
      toolsListEl.appendChild(item)
    }
  }

  function setToolsCategory(cat) {
    toolsCategory = TOOL_CATEGORIES.includes(cat) ? cat : 'all'
    for (const [id, ref] of filterPillRefs.entries()) {
      const active = id === toolsCategory
      ref.pill.classList.toggle('is-active', active)
      ref.pill.setAttribute('aria-pressed', active ? 'true' : 'false')
    }
    renderTools()
  }

  function applyStaticLabels() {
    titleEl.textContent = t('panel.mcp.title')
    headCloseBtn.textContent = t('common.close')
    tabsBar.setAttribute('aria-label', t('panel.mcp.tabsAria'))
    for (const ref of tabRefs.values()) {
      ref.labelSpan.textContent = t(ref.labelKey)
    }

    serverCardTitle.textContent = t('panel.mcp.serverCardTitle')
    enableTextEl.textContent = t('panel.mcp.enableLabel')
    autoApproveTextEl.textContent = t('panel.mcp.autoApproveLabel')
    autoApproveWarnText.textContent = t('panel.mcp.autoApproveWarn')
    portLabelEl.textContent = t('panel.mcp.portLabel')
    portInput.setAttribute('aria-label', t('panel.mcp.portAria'))
    saveBtn.textContent = t('common.save')
    endpointLabelEl.textContent = t('panel.mcp.endpointLabel')
    if (!copyResetTimers.has(copyEndpointBtn)) {
      copyEndpointBtn.textContent = t('common.copy')
    }
    headerGuideEl.textContent = t('panel.mcp.headerGuide')

    guideTitleEl.textContent = t('panel.mcp.guideTitle')
    guideSummaryEl.textContent = t('panel.mcp.guideSummary')
    snippetLabelEl.textContent = t('panel.mcp.snippetLabel')
    if (!copyResetTimers.has(copyConfigBtn)) {
      copyConfigBtn.textContent = t('panel.mcp.copyJsonBtn')
    }
    guideRule1.textContent = t('panel.mcp.guideToolsRule')
    guideRule2.textContent = t('panel.mcp.guideApprovalRule')
    guideRule3.textContent = t('panel.mcp.guideEligibilityRule')

    overviewTitleEl.textContent = t('panel.mcp.overviewTitle')
    renderMcpHighlightedText(overviewAuthLi, t('panel.mcp.overviewAuth'))
    renderMcpHighlightedText(overviewPoliciesLi, t('panel.mcp.overviewPolicies'))
    renderMcpHighlightedText(overviewEligibilityLi, t('panel.mcp.overviewEligibility'))
    compatRulesLabelEl.textContent = t('panel.mcp.compatRulesLabel')
    for (const item of compatReqChipEls) {
      item.el.textContent = t(item.key)
    }
    compatSupportedHeadingEl.textContent = t('panel.mcp.compatSupportedHeading')
    compatUnsupportedHeadingEl.textContent = t('panel.mcp.compatUnsupportedHeading')
    for (const item of dynamicEngineChipEls) {
      item.el.textContent = t(item.key)
    }
    noteDetailsLabelEl.textContent = t('panel.mcp.compatDetailsToggle')
    for (const item of compatRuleItems) {
      renderMcpHighlightedText(item.el, t(item.key))
    }

    profilesTitleEl.textContent = t('panel.mcp.profilesTitle')
    profilesCaptionEl.textContent = t('panel.mcp.profilesCaption')
    viewCompatBtn.textContent = t('panel.mcp.viewCompatBtn')
    profilesSearchInput.placeholder = t('panel.mcp.searchConnectionsPlaceholder')
    profilesSearchInput.setAttribute('aria-label', t('panel.mcp.searchConnectionsAria'))

    tokenTitleEl.textContent = t('panel.mcp.tokenOnceTitle')
    if (!copyResetTimers.has(tokenCopyBtn)) {
      tokenCopyBtn.textContent = t('panel.mcp.copyTokenBtn')
    }
    tokenDismissBtn.textContent = t('common.dismiss')
    tokenWarnEl.textContent = t('panel.mcp.tokenOnceWarn')
    tokenValueEl.setAttribute('aria-label', t('panel.mcp.tokenValueAria'))

    createClientTitleEl.textContent = t('panel.mcp.createClientSubTitle')
    clientNameLabelEl.textContent = t('panel.mcp.clientLabelField')
    clientLabelInput.placeholder = t('panel.mcp.clientLabelPlaceholder')
    allowedProfilesLabelEl.textContent = t('panel.mcp.allowedProfilesLabel')
    clientProfilesSearchInput.placeholder = t('panel.mcp.searchClientProfilesPlaceholder')
    clientProfilesSearchInput.setAttribute('aria-label', t('panel.mcp.searchClientProfilesAria'))
    clientProfilesHintEl.textContent = t('panel.mcp.clientEligibleHint')
    createClientBtn.textContent = t('panel.mcp.createClientBtn')
    clientsTitleEl.textContent = t('panel.mcp.clientsTitle')

    toolsTitleEl.textContent = t('panel.mcp.tabTools')
    toolsCaptionEl.textContent = t('panel.mcp.toolsCaption')
    toolsSearchInput.placeholder = t('panel.mcp.searchToolsPlaceholder')
    toolsSearchInput.setAttribute('aria-label', t('panel.mcp.searchToolsAria'))
    toolsFilterGroup.setAttribute('aria-label', t('panel.mcp.toolsFilterAria'))
    for (const ref of filterPillRefs.values()) {
      ref.pill.textContent = t(ref.key)
    }

    footerMetaEl.textContent = t('panel.mcp.footerSecurityMeta')
    doneBtn.textContent = t('common.close')
  }

  function renderSettings(nextSnap) {
    snapshot = nextSnap || null
    enabledCheckbox.checked = Boolean(snapshot?.enabled)
    autoApproveCheckbox.checked = Boolean(snapshot?.autoApproveWrites)
    const portNum = Number(snapshot?.port)
    portInput.value = Number.isInteger(portNum) && portNum > 0 ? String(portNum) : ''
    const endpointStr = snapshot?.endpoint ? String(snapshot.endpoint) : ''
    endpointValueEl.textContent = endpointStr || t('panel.mcp.endpointUnavailable')
    copyEndpointBtn.disabled = !endpointStr

    renderStatusBadge(snapshot?.status)
    renderBindPill(snapshot)
    renderProfiles(snapshot?.profiles)
    renderClients(snapshot?.clients, snapshot?.profiles)
    renderTools()
    updateConfigSnippet()
    if (snapshot && typeof onStatusUpdated === 'function') {
      try {
        onStatusUpdated(snapshot)
      } catch {
        // Ignore callback errors
      }
    }
  }

  const modalAbort = typeof AbortController === 'function' ? new AbortController() : null

  async function refreshSettings(isInitialOpen = false) {
    if (disposed || typeof rpc !== 'function') return
    const seq = ++loadSeq
    setBusy(true)
    try {
      const rpcOpts = modalAbort ? { signal: modalAbort.signal, timeoutMs: 10000 } : { timeoutMs: 10000 }
      const data = await rpc('mcp.settings.get', {}, rpcOpts)
      if (disposed || seq !== loadSeq) return
      renderSettings(data)
    } catch {
      if (disposed || seq !== loadSeq) return
      setNotice(t('panel.mcp.loadFailed'), 'danger')
    } finally {
      if (!disposed && seq === loadSeq) {
        setBusy(false)
        if (isInitialOpen && activeTab === 'server' && !enabledCheckbox.disabled) {
          const active = typeof document !== 'undefined' ? document.activeElement : null
          const insideCard = active && active !== document.body && card.contains?.(active)
          if (!insideCard) {
            enabledCheckbox.focus?.()
          }
        }
      }
    }
  }

  async function handleSaveSettings() {
    if (busy || disposed || typeof rpc !== 'function') return
    const enabled = Boolean(enabledCheckbox.checked)
    const autoApproveWrites = Boolean(autoApproveCheckbox.checked)
    const port = Number(String(portInput.value ?? '').trim())
    if (!Number.isInteger(port) || port < MIN_PORT || port > MAX_PORT) {
      setNotice(t('panel.mcp.invalidPort', { min: MIN_PORT, max: MAX_PORT }), 'danger')
      return
    }
    setNotice('')
    setBusy(true)
    try {
      const res = await rpc('mcp.settings.save', { enabled, port, autoApproveWrites })
      if (disposed) return
      if (res?.ok === false || normalizeStatusKind(res?.status) === 'error') {
        setNotice(t('panel.mcp.saveFailed'), 'danger')
      } else {
        setNotice(t('panel.mcp.savedNotice'), 'success')
      }
      await refreshSettings()
    } catch {
      if (disposed) return
      setNotice(t('panel.mcp.saveFailed'), 'danger')
      setBusy(false)
    }
  }

  async function handleProfileAccessChange(profileId, access) {
    if (busy || disposed || !ACCESS_VALUES.includes(access) || typeof rpc !== 'function') return
    syncSelectedFromDom()
    const preserved = new Set(selectedClientProfileIds)
    setNotice('')
    setBusy(true)
    try {
      await rpc('mcp.profile.set', { profileId, access })
      if (disposed) return
      setNotice(t('panel.mcp.profileUpdated'), 'success')
      await refreshSettings()
      if (!disposed) {
        for (const id of preserved) selectedClientProfileIds.add(id)
        renderClientChecklist(getNormalizedProfiles(snapshot?.profiles))
      }
    } catch {
      if (disposed) return
      if (snapshot) {
        renderProfiles(snapshot.profiles)
      }
      setNotice(t('panel.mcp.profileUpdateFailed'), 'danger')
      setBusy(false)
    }
  }

  async function handleCreateClient() {
    if (busy || disposed || typeof rpc !== 'function') return
    const label = String(clientLabelInput.value ?? '').trim()
    if (!label) {
      setNotice(t('panel.mcp.clientLabelRequired'), 'danger')
      clientLabelInput.focus?.()
      return
    }
    syncSelectedFromDom()
    pruneIneligibleSelected(getNormalizedProfiles(snapshot?.profiles))
    const profileIds = Array.from(selectedClientProfileIds)
    if (profileIds.length === 0) {
      setNotice(t('panel.mcp.clientProfilesRequired'), 'danger')
      return
    }

    if (pendingRevokeClientId !== null) {
      pendingRevokeClientId = null
      if (snapshot) {
        renderClients(snapshot.clients, snapshot.profiles)
      }
    }
    setNotice('')
    clearTokenReveal()
    setBusy(true)
    try {
      const res = await rpc('mcp.client.create', { label, profileIds })
      if (disposed) return
      clientLabelInput.value = ''
      selectedClientProfileIds.clear()
      clientProfilesSearchQuery = ''
      clientProfilesSearchInput.value = ''
      updateClientSelectedPill()
      if (isDocumentVisible() && res && typeof res.token === 'string' && res.token.length > 0) {
        showTokenReveal(res.token)
      }
      setNotice(t('panel.mcp.clientCreated'), 'success')
      await refreshSettings()
    } catch {
      if (disposed) return
      setNotice(t('panel.mcp.clientCreateFailed'), 'danger')
      setBusy(false)
    }
  }

  async function handleRevokeClient(clientId) {
    if (busy || disposed || !clientId || typeof rpc !== 'function') return
    const wasConfirmFocused = captureFocusedClientAction()
    setNotice('')
    setBusy(true)
    try {
      await rpc('mcp.client.revoke', { clientId })
      if (disposed) return
      pendingRevokeClientId = null
      setNotice(t('panel.mcp.clientRevoked'), 'success')
      await refreshSettings()
      if (!disposed && wasConfirmFocused) {
        const nextRevoke = clientsListEl.querySelector('[data-mcp-revoke]')
        if (nextRevoke && typeof nextRevoke.focus === 'function') {
          nextRevoke.focus()
        } else {
          clientLabelInput.focus?.()
        }
      }
    } catch {
      if (disposed) return
      pendingRevokeClientId = null
      if (snapshot) {
        renderClients(snapshot.clients, snapshot.profiles)
      }
      setNotice(t('panel.mcp.clientRevokeFailed'), 'danger')
      setBusy(false)
      if (wasConfirmFocused) {
        findClientActionButton('data-mcp-revoke', String(clientId))?.focus?.()
      }
    }
  }

  function onVisibilityChange() {
    if (!isDocumentVisible()) {
      clearTokenReveal()
    }
  }

  function cleanup() {
    if (disposed) return
    disposed = true
    pendingRevokeClientId = null
    loadSeq += 1
    modalAbort?.abort()
    clearCopyTimers()
    clearTokenReveal()
    if (unsubLocale) {
      unsubLocale()
      unsubLocale = null
    }
    if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
    if (windowKeyHandler && typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      window.removeEventListener('keydown', windowKeyHandler, true)
      windowKeyHandler = null
    }
    if (standaloneBackdrop) {
      standaloneBackdrop.remove()
      standaloneBackdrop = null
      if (previousActiveElement && typeof previousActiveElement.focus === 'function') {
        try {
          previousActiveElement.focus()
        } catch {
          // Ignore focus restore errors
        }
      }
    }
  }

  function close() {
    if (disposed) return
    cleanup()
    if (typeof closeModal === 'function') {
      closeModal()
    }
  }

  // Wire events
  headCloseBtn.addEventListener('click', close)
  doneBtn.addEventListener('click', close)
  saveBtn.addEventListener('click', () => {
    void handleSaveSettings()
  })
  copyEndpointBtn.addEventListener('click', () => {
    const endpoint = snapshot?.endpoint ? String(snapshot.endpoint) : ''
    if (!endpoint) return
    void performCopy(endpoint, copyEndpointBtn, 'common.copy', 'panel.mcp.endpointCopied')
  })
  guideToggleBtn.addEventListener('click', () => {
    setGuideExpanded(!guideExpanded)
  })
  noteDetailsBtn.addEventListener('click', () => {
    setNoteDetailsExpanded(!noteDetailsExpanded)
  })
  viewCompatBtn.addEventListener('click', () => {
    setActiveTab('server')
    setNoteDetailsExpanded(true)
    if (typeof noteDetailsGroup.scrollIntoView === 'function') {
      noteDetailsGroup.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }
    if (typeof noteDetailsBtn.focus === 'function') {
      noteDetailsBtn.focus()
    }
  })
  copyConfigBtn.addEventListener('click', () => {
    const snippet = configSnippetEl.textContent || ''
    void performCopy(snippet, copyConfigBtn, 'panel.mcp.copyJsonBtn', 'panel.mcp.configCopied')
  })
  portInput.addEventListener('input', updateConfigSnippet)
  portInput.addEventListener('change', updateConfigSnippet)

  for (const [id, ref] of tabRefs.entries()) {
    ref.btn.addEventListener('click', () => setActiveTab(id))
  }
  tabsBar.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
    const idx = MCP_TABS.indexOf(activeTab)
    let nextIdx = idx >= 0 ? idx : 0
    if (e.key === 'ArrowRight') nextIdx = (nextIdx + 1) % MCP_TABS.length
    else if (e.key === 'ArrowLeft') nextIdx = (nextIdx - 1 + MCP_TABS.length) % MCP_TABS.length
    else if (e.key === 'Home') nextIdx = 0
    else if (e.key === 'End') nextIdx = MCP_TABS.length - 1
    e.preventDefault()
    setActiveTab(MCP_TABS[nextIdx], true)
  })

  profilesSearchInput.addEventListener('input', () => {
    profilesSearchQuery = String(profilesSearchInput.value || '')
    renderProfilePolicyList(getNormalizedProfiles(snapshot?.profiles))
  })
  profilesToggleFoldersBtn.addEventListener('click', () => {
    handleToggleAllFolders(profilesListEl, collapsedPolicyFolders, profilesToggleFoldersBtn)
  })
  clientProfilesSearchInput.addEventListener('input', () => {
    syncSelectedFromDom()
    clientProfilesSearchQuery = String(clientProfilesSearchInput.value || '')
    renderClientChecklist(getNormalizedProfiles(snapshot?.profiles))
  })
  clientToggleFoldersBtn.addEventListener('click', () => {
    handleToggleAllFolders(clientProfilesListEl, collapsedClientFolders, clientToggleFoldersBtn)
  })
  toolsSearchInput.addEventListener('input', () => {
    toolsSearchQuery = String(toolsSearchInput.value || '')
    renderTools()
  })
  for (const [catId, ref] of filterPillRefs.entries()) {
    ref.pill.addEventListener('click', () => setToolsCategory(catId))
  }

  tokenCopyBtn.addEventListener('click', () => {
    const val = revealedToken || tokenValueEl.textContent || ''
    if (!val) return
    void performCopy(val, tokenCopyBtn, 'panel.mcp.copyTokenBtn', 'panel.mcp.tokenCopied')
  })
  tokenDismissBtn.addEventListener('click', clearTokenReveal)
  clientSelectAllBtn.addEventListener('click', handleToggleSelectAllClients)
  createClientBtn.addEventListener('click', () => {
    void handleCreateClient()
  })

  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', onVisibilityChange)
  }

  unsubLocale = onLocaleChange(() => {
    if (disposed) return
    clearCopyTimers()
    const focusedClientAction = captureFocusedClientAction()
    const draftEnabled = enabledCheckbox.checked
    const draftAutoApprove = autoApproveCheckbox.checked
    const draftPort = portInput.value
    const draftLabel = clientLabelInput.value
    applyStaticLabels()
    if (snapshot) {
      renderStatusBadge(snapshot.status)
      renderBindPill(snapshot)
      const endpointStr = snapshot.endpoint ? String(snapshot.endpoint) : ''
      endpointValueEl.textContent = endpointStr || t('panel.mcp.endpointUnavailable')
      renderProfiles(snapshot.profiles)
      renderClients(snapshot.clients, snapshot.profiles)
      restoreFocusedClientAction(focusedClientAction)
      enabledCheckbox.checked = draftEnabled
      autoApproveCheckbox.checked = draftAutoApprove
      portInput.value = draftPort
      clientLabelInput.value = draftLabel
    } else {
      renderStatusBadge('off')
      renderBindPill(null)
      endpointValueEl.textContent = t('panel.mcp.endpointUnavailable')
    }
    renderTools()
    updateConfigSnippet()
  })

  // Initial static render
  applyStaticLabels()
  renderStatusBadge('off')
  renderBindPill(null)
  endpointValueEl.textContent = t('panel.mcp.endpointUnavailable')
  renderProfiles([])
  renderClients([], [])
  renderTools()
  updateConfigSnippet()

  if (typeof mountModal === 'function') {
    mountModal(card, () => true, cleanup)
    if (disposed) return
    enabledCheckbox.focus?.()
  } else {
    for (const stale of Array.from(document.querySelectorAll('.datanoa-mcp-backdrop'))) {
      if (typeof stale._closeMcpSettingsModal === 'function') {
        stale._closeMcpSettingsModal()
      } else if (stale.querySelector?.('.datanoa-mcp-modal') && stale.parentNode) {
        stale.parentNode.removeChild(stale)
      }
    }
    standaloneBackdrop = document.createElement('div')
    standaloneBackdrop.className = 'datanoa-mcp-backdrop'
    standaloneBackdrop._closeMcpSettingsModal = close
    let pointerDownTarget = null
    standaloneBackdrop.addEventListener('pointerdown', (e) => {
      pointerDownTarget = e.target
    })
    standaloneBackdrop.addEventListener('mousedown', (e) => {
      pointerDownTarget = e.target
    })
    standaloneBackdrop.addEventListener('click', (e) => {
      const startedOnBackdrop = !pointerDownTarget || pointerDownTarget === standaloneBackdrop
      pointerDownTarget = null
      if (e.target === standaloneBackdrop && startedOnBackdrop) close()
    })
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      windowKeyHandler = (ev) => {
        if (disposed) return
        if (ev.key === 'Escape') {
          ev.preventDefault()
          ev.stopPropagation()
          close()
          return
        }
        if (ev.key === 'Tab') {
          const focusables = Array.from(card.querySelectorAll(FOCUSABLE_SELECTOR)).filter((el) =>
            isVisibleFocusable(el, card)
          )
          if (focusables.length === 0) return
          const first = focusables[0]
          const last = focusables[focusables.length - 1]
          const active = document.activeElement
          const inside = active && active !== card && card.contains?.(active)
          if (ev.shiftKey) {
            if (active === first || !inside) {
              ev.preventDefault()
              last.focus()
            }
          } else if (active === last || !inside) {
            ev.preventDefault()
            first.focus()
          }
        }
      }
      window.addEventListener('keydown', windowKeyHandler, true)
    }
    standaloneBackdrop.appendChild(card)
    document.body.appendChild(standaloneBackdrop)
    enabledCheckbox.focus?.()
  }

  await refreshSettings(true)
}

/**
 * Open the live Local MCP operation approval modal (one-shot Approve / Deny).
 */
export function openSharedMcpApprovalModal(options) {
  if (typeof document === 'undefined' || !document.body) return null
  ensureStylesInjected()

  const { rpc, approval, mountModal, closeModal } = options || {}
  const approvalId = approval && typeof approval.id === 'string' ? approval.id : ''
  if (!approvalId) return null

  const modalUid = `datanoa-mcp-approval-${++mcpModalSeq}`
  const previousActiveElement = document.activeElement || null

  let resolved = false
  let resolving = false
  let disposed = false
  let standaloneBackdrop = null
  let windowKeyHandler = null
  let unsubLocale = null

  const card = document.createElement('div')
  card.className = 'datanoa-mcp-approval-modal'
  card.setAttribute('role', 'alertdialog')
  card.setAttribute('aria-modal', 'true')
  card.tabIndex = -1

  // Header
  const head = document.createElement('div')
  head.className = 'datanoa-mcp-head'
  const headLeft = document.createElement('div')
  headLeft.className = 'datanoa-mcp-head-left'
  const titleEl = document.createElement('h3')
  titleEl.id = `${modalUid}-title`
  titleEl.className = 'datanoa-mcp-title'
  card.setAttribute('aria-labelledby', titleEl.id)
  headLeft.append(createShieldCheckIconSvg(15), titleEl)

  const modeBadgeEl = document.createElement('span')
  const isWrite = String(approval.mode || '').toLowerCase() === 'write'
  modeBadgeEl.className = isWrite
    ? 'datanoa-mcp-mode-pill is-write'
    : 'datanoa-mcp-mode-pill is-read'
  head.append(headLeft, modeBadgeEl)

  // Body
  const body = document.createElement('div')
  body.className = 'datanoa-mcp-approval-body'

  const onceNote = document.createElement('div')
  onceNote.className = 'datanoa-mcp-note'
  onceNote.setAttribute('role', 'note')
  onceNote.dataset.tone = 'warn'
  const onceNoteHead = document.createElement('div')
  onceNoteHead.className = 'datanoa-mcp-note-head'
  const onceDot = document.createElement('span')
  onceDot.className = 'datanoa-mcp-note-dot'
  onceDot.setAttribute('aria-hidden', 'true')
  const onceTextEl = document.createElement('span')
  onceNoteHead.append(onceDot, onceTextEl)
  onceNote.appendChild(onceNoteHead)

  const metaCard = document.createElement('div')
  metaCard.className = 'datanoa-mcp-card'
  const clientRow = document.createElement('div')
  clientRow.className = 'datanoa-mcp-approval-meta-row'
  const clientLbl = document.createElement('span')
  clientLbl.className = 'datanoa-mcp-field-label'
  const clientVal = document.createElement('span')
  clientVal.className = 'datanoa-mcp-approval-meta-val'
  clientVal.setAttribute('data-mcp-approval-field', 'client')
  clientVal.textContent = String(approval.clientLabel || '')
  clientRow.append(clientLbl, clientVal)

  const profileRow = document.createElement('div')
  profileRow.className = 'datanoa-mcp-approval-meta-row'
  const profileLbl = document.createElement('span')
  profileLbl.className = 'datanoa-mcp-field-label'
  const profileVal = document.createElement('span')
  profileVal.className = 'datanoa-mcp-approval-meta-val'
  profileVal.setAttribute('data-mcp-approval-field', 'profile')
  profileVal.textContent = String(approval.profileName || approval.profileId || '')
  profileRow.append(profileLbl, profileVal)
  metaCard.append(clientRow, profileRow)

  const previewCard = document.createElement('div')
  previewCard.className = 'datanoa-mcp-card'
  const previewTitleEl = document.createElement('span')
  previewTitleEl.className = 'datanoa-mcp-card-title'
  const previewPreEl = document.createElement('pre')
  previewPreEl.className = 'datanoa-mcp-code-block'
  previewPreEl.setAttribute('data-mcp-approval-field', 'preview')
  previewPreEl.textContent = String(approval.preview || '')
  previewCard.append(previewTitleEl, previewPreEl)

  const errorEl = document.createElement('div')
  errorEl.className = 'datanoa-mcp-notice is-danger'
  errorEl.setAttribute('role', 'alert')
  errorEl.hidden = true

  body.append(onceNote, metaCard, previewCard, errorEl)

  // Footer
  const footer = document.createElement('div')
  footer.className = 'datanoa-mcp-footer datanoa-mcp-approval-actions'
  const denyBtn = document.createElement('button')
  denyBtn.type = 'button'
  denyBtn.className = 'datanoa-mcp-btn'
  denyBtn.setAttribute('data-mcp-approval-action', 'deny')
  const approveBtn = document.createElement('button')
  approveBtn.type = 'button'
  approveBtn.className = 'datanoa-mcp-btn is-primary'
  approveBtn.setAttribute('data-mcp-approval-action', 'approve')
  footer.append(denyBtn, approveBtn)

  card.append(head, body, footer)

  function applyLabels() {
    titleEl.textContent = t('panel.mcp.approvalTitle')
    modeBadgeEl.textContent = isWrite ? t('panel.mcp.modeWrite') : t('panel.mcp.modeRead')
    onceTextEl.textContent = t('panel.mcp.approvalOnceHint')
    clientLbl.textContent = t('panel.mcp.approvalClientLabel')
    profileLbl.textContent = t('panel.mcp.approvalProfileLabel')
    previewTitleEl.textContent = t('panel.mcp.approvalPreviewLabel')
    denyBtn.textContent = t('panel.mcp.approvalDeny')
    approveBtn.textContent = t('panel.mcp.approvalApprove')
  }

  function cleanupDomOnly() {
    if (disposed) return
    disposed = true
    if (unsubLocale) {
      unsubLocale()
      unsubLocale = null
    }
    if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
    if (windowKeyHandler && typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      window.removeEventListener('keydown', windowKeyHandler, true)
      windowKeyHandler = null
    }
    if (standaloneBackdrop) {
      standaloneBackdrop.remove()
      standaloneBackdrop = null
      if (previousActiveElement && typeof previousActiveElement.focus === 'function') {
        try {
          previousActiveElement.focus()
        } catch {
          // Ignore focus restore errors
        }
      }
    }
  }

  let dismissDenyPending = false

  function handleDismiss(resolveDeny) {
    if (resolveDeny && !resolved && resolving && typeof rpc === 'function') {
      dismissDenyPending = true
      cleanupDomOnly()
      return
    }
    const shouldDeny = resolveDeny && !resolved && !resolving && typeof rpc === 'function'
    resolved = true
    cleanupDomOnly()
    if (shouldDeny) {
      void Promise.resolve(rpc('mcp.approval.resolve', { id: approvalId, approved: false })).catch(
        () => {}
      )
    }
  }

  function close(opts) {
    const resolveDeny = opts?.resolveDeny !== false
    if (disposed) return
    handleDismiss(resolveDeny)
    if (typeof closeModal === 'function') {
      closeModal()
    }
  }

  async function resolveDecision(approved) {
    if (resolved || resolving || disposed || typeof rpc !== 'function') return
    if (approved && !isDocumentVisible()) return
    resolving = true
    denyBtn.disabled = true
    approveBtn.disabled = true
    errorEl.hidden = true
    errorEl.textContent = ''
    try {
      await rpc('mcp.approval.resolve', { id: approvalId, approved: Boolean(approved) })
      resolved = true
      resolving = false
      dismissDenyPending = false
      if (disposed) return
      cleanupDomOnly()
      if (typeof closeModal === 'function') {
        closeModal()
      }
    } catch {
      resolving = false
      if (disposed) {
        if (dismissDenyPending && approved && !resolved && typeof rpc === 'function') {
          dismissDenyPending = false
          resolved = true
          void Promise.resolve(
            rpc('mcp.approval.resolve', { id: approvalId, approved: false })
          ).catch(() => {})
        }
        return
      }
      if (approved && !isDocumentVisible()) {
        void resolveDecision(false)
        return
      }
      denyBtn.disabled = false
      approveBtn.disabled = false
      errorEl.textContent = t('panel.mcp.approvalResolveFailed')
      errorEl.hidden = false
    }
  }

  function onVisibilityChange() {
    if (!isDocumentVisible() && !resolved && !resolving) {
      void resolveDecision(false)
    }
  }

  denyBtn.addEventListener('click', () => {
    void resolveDecision(false)
  })
  approveBtn.addEventListener('click', () => {
    void resolveDecision(true)
  })

  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', onVisibilityChange)
  }

  unsubLocale = onLocaleChange(() => {
    if (!disposed) applyLabels()
  })

  applyLabels()

  if (typeof mountModal === 'function') {
    mountModal(card, () => !resolving, () => handleDismiss(true))
    if (disposed) return null
    denyBtn.focus?.()
  } else {
    standaloneBackdrop = document.createElement('div')
    standaloneBackdrop.className = 'datanoa-mcp-backdrop'
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      windowKeyHandler = (ev) => {
        if (disposed) return
        if (ev.key === 'Escape' && !resolving) {
          ev.preventDefault()
          ev.stopPropagation()
          close({ resolveDeny: true })
          return
        }
        if (ev.key === 'Tab') {
          const focusables = Array.from(card.querySelectorAll(FOCUSABLE_SELECTOR)).filter((el) =>
            isVisibleFocusable(el, card)
          )
          if (focusables.length === 0) return
          const first = focusables[0]
          const last = focusables[focusables.length - 1]
          const active = document.activeElement
          const inside = active && active !== card && card.contains?.(active)
          if (ev.shiftKey) {
            if (active === first || !inside) {
              ev.preventDefault()
              last.focus()
            }
          } else if (active === last || !inside) {
            ev.preventDefault()
            first.focus()
          }
        }
      }
      window.addEventListener('keydown', windowKeyHandler, true)
    }
    standaloneBackdrop.appendChild(card)
    document.body.appendChild(standaloneBackdrop)
    denyBtn.focus?.()
  }

  return {
    approvalId,
    close,
  }
}
